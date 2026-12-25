'use strict';
/*
 * PROTMŪŠIS — viktorina TV ekranui, valdoma telefonais.
 *   TV ekranas:      http://<adresas>/
 *   Žaidėjai (tel.): http://<adresas>/play
 */
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const ALL_QUESTIONS = require('./questions.json');
// Pastovus kiekvieno klausimo ID (pagal tekstą ir vaizdą)
ALL_QUESTIONS.forEach((q) => {
  q.id = crypto.createHash('sha1').update(q.question + '|' + (q.image || '') + '|' + JSON.stringify(q.map || '')).digest('hex').slice(0, 10);
});

// ---- Nustatymai (galima keisti per aplinkos kintamuosius) ----
const PORT = Number(process.env.PORT) || 3000;
const QUESTION_TIME = Number(process.env.QUESTION_TIME) || 60;          // sek. atsakyti
const QUESTIONS_PER_GAME = Number(process.env.QUESTIONS_PER_GAME) || 20;
const REVEAL_TIME = Number(process.env.REVEAL_TIME) || 3.5;             // sek. rodomas teisingas atsakymas
const SCORES_TIME = Number(process.env.SCORES_TIME) || 2.5;             // sek. rodoma lentelė
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');  // pvz. https://zaidimas.mano.lt
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 15;
const ROOM_TTL_MS = 30 * 60 * 1000;
const DATA_DIR = process.env.DATA_DIR || path.join(require('os').homedir(), '.protmusis');
const USED_FILE = path.join(DATA_DIR, 'used.json');

// ---- Jau užduoti klausimai (bendri visiems žaidimams, išlieka po perkrovimo) ----
const USED = new Set();
try { JSON.parse(fs.readFileSync(USED_FILE, 'utf8')).forEach((id) => USED.add(id)); } catch (e) { /* dar nėra */ }
let saveTimer = null;
function saveUsed() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdir(DATA_DIR, { recursive: true }, () => {
      fs.writeFile(USED_FILE, JSON.stringify([...USED]), () => {});
    });
  }, 500);
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

const PUB = path.join(__dirname, 'public');
app.use(express.static(PUB, { index: false }));
app.get(['/', '/tv'], (req, res) => res.sendFile(path.join(PUB, 'tv.html')));
app.get('/play', (req, res) => res.sendFile(path.join(PUB, 'play.html')));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size }));

// ---- Pagalbinės ----
function lanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if ((n.family === 'IPv4' || n.family === 4) && !n.internal) return n.address;
    }
  }
  return 'localhost';
}

function baseUrl(headers) {
  if (PUBLIC_URL) return PUBLIC_URL;
  let host = String(headers['x-forwarded-host'] || headers.host || `localhost:${PORT}`).split(',')[0].trim();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\]|\d+\.\d+\.\d+\.\d+)(:\d+)?$/.test(host);
  // Hostinge (už proxy) adresas su domenu – naudojam https
  const proto = String(headers['x-forwarded-proto'] || (isLocal ? 'http' : 'https')).split(',')[0].trim();
  // Jei TV atidarė „localhost“, telefonams duodam kompiuterio IP vietiniame tinkle
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) {
    const m = host.match(/:(\d+)$/);
    host = `${lanIp()}:${m ? m[1] : PORT}`;
  }
  return `${proto}://${host}`;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Sunkumas didėja: klausimai turi 5 lygius, žaidimas eina nuo lengviausių prie sunkiausių.
// Jau užduoti klausimai įsimenami (diske ir TV naršyklėje), todėl nesikartoja ir po perkrovimo,
// kol neišnaudojami visi to lygio klausimai.
const LEVELS = 5;
// Kiek klausimų iš kiekvieno lygio: trumpa lengva pradžia, daugiausia sunkių pabaigoje.
// 20 klausimų: 2×★, 2×★★, 3×★★★, 5×★★★★, 8×★★★★★
const LEVEL_SHARE = [0.10, 0.10, 0.15, 0.25, 0.40];
function levelPlan(n) {
  const plan = [];
  let acc = 0;
  LEVEL_SHARE.forEach((share, i) => {
    const upto = i === LEVEL_SHARE.length - 1 ? n : Math.round((acc += share) * n);
    while (plan.length < upto) plan.push(i + 1);
  });
  return plan;
}
// Kiek daugiausia vienos kategorijos klausimų gali būti viename žaidime, ir kiek mažiausiai
const CATEGORY_MAX = { 'Vėliavos': 2, 'Menas': 2 };
const CATEGORY_MIN = { 'Menas': 2 };
const DEFAULT_CATEGORY_MAX = 4;
const levelOf = (q) => Math.min(LEVELS, Math.max(1, Number(q.level) || 1));
function prepareQuestions(room) {
  const used = USED;
  const plan = levelPlan(QUESTIONS_PER_GAME);
  const need = {};
  plan.forEach((lv) => { need[lv] = (need[lv] || 0) + 1; });

  const pools = {};
  for (let lv = 1; lv <= LEVELS; lv++) {
    const all = ALL_QUESTIONS.filter((q) => levelOf(q) === lv);
    let fresh = all.filter((q) => !used.has(q.id));
    if (fresh.length < (need[lv] || 0)) {        // lygis išnaudotas – pradedam iš naujo
      all.forEach((q) => used.delete(q.id));
      fresh = all;
    }
    pools[lv] = shuffle(fresh);
  }
  // Kategorijų balansas: ne per daug vėliavų, bent keli paveikslai, jokios kategorijos per daug
  const count = {};
  const cat = (q) => q.category || '';
  const canTake = (q) => (count[cat(q)] || 0) < (CATEGORY_MAX[cat(q)] || DEFAULT_CATEGORY_MAX);
  const picked = [];
  for (const want of plan) {
    // imam norimo lygio klausimą, kurio kategorija dar neviršijo limito; jei tokio nėra – artimiausią lygį
    let q = null;
    for (const strict of [true, false]) {
      for (let d = 0; d < LEVELS && !q; d++) {
        for (const lv of [want + d, want - d]) {
          const pool = pools[lv];
          if (!pool || !pool.length) continue;
          const i = strict ? pool.findIndex(canTake) : pool.length - 1;
          if (i >= 0) { q = pool.splice(i, 1)[0]; break; }
        }
      }
      if (q) break;
    }
    if (!q) break;
    count[cat(q)] = (count[cat(q)] || 0) + 1;
    picked.push(q);
  }
  // Užtikrinam minimalų kiekį (pvz. bent 2 paveikslai): keičiam to paties lygio kitos kategorijos klausimą
  Object.keys(CATEGORY_MIN).forEach((c) => {
    for (let lv = LEVELS; lv >= 1 && (count[c] || 0) < CATEGORY_MIN[c]; lv--) {
      const pool = pools[lv] || [];
      let pi;
      while ((count[c] || 0) < CATEGORY_MIN[c] && (pi = pool.findIndex((q) => cat(q) === c)) >= 0) {
        const slot = picked.findIndex((q) => levelOf(q) === lv && cat(q) !== c && !CATEGORY_MIN[cat(q)]);
        if (slot < 0) break;
        const [repl] = pool.splice(pi, 1);
        count[cat(picked[slot])]--;
        picked[slot] = repl;
        count[c] = (count[c] || 0) + 1;
      }
    }
  });
  // tame pačiame lygyje klausimus sumaišom, kad paveikslai nebūtų vis tose pačiose vietose
  const order = [];
  for (let lv = 1; lv <= LEVELS; lv++) order.push(...shuffle(picked.filter((q) => levelOf(q) === lv)));
  picked.length = 0;
  picked.push(...order);
  picked.forEach((q) => used.add(q.id));
  saveUsed();
  return picked.map((q) => {
    const opts = shuffle(q.options.map((t, i) => ({ t, ok: i === q.answer })));
    return {
      text: q.question,
      id: q.id,
      category: q.category || '',
      level: Number(q.level) || 1,
      image: q.image || null,
      imageType: q.imageType || null,
      map: q.map || null,
      options: opts.map((o) => o.t),
      correct: opts.findIndex((o) => o.ok),
    };
  });
}

// ---- Kambariai ----
const rooms = new Map();

function newCode() {
  let c;
  do { c = String(Math.floor(1000 + Math.random() * 9000)); } while (rooms.has(c));
  return c;
}

async function createRoom(headers) {
  const code = newCode();
  const base = baseUrl(headers);
  const room = {
    code,
    joinBase: `${base}/play`,
    joinUrl: `${base}/play?room=${code}`,
    qr: '',
    tvSockets: new Set(),
    players: new Map(),
    hostPid: null,
    state: 'lobby',          // lobby | question | reveal | scores | final
    questions: [],
    qIndex: -1,
    qStart: 0,
    phaseEnd: 0,
    phaseDur: 0,
    timer: null,
    lastActive: Date.now(),
  };
  rooms.set(code, room);
  room.qr = await QRCode.toDataURL(room.joinUrl, { margin: 1, width: 520, errorCorrectionLevel: 'M' });
  return room;
}

function ranked(room) {
  const arr = [...room.players.values()];
  arr.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'lt'));
  let rank = 0, prev = null;
  arr.forEach((p, i) => { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; });
  return arr;
}

function broadcast(room) {
  const revealed = room.state === 'reveal' || room.state === 'scores' || room.state === 'final';
  const list = ranked(room);
  const q = room.questions[room.qIndex];
  const showQ = room.state === 'question' || room.state === 'reveal' || room.state === 'scores';
  const answeredCount = list.filter((p) => p.answer !== null).length;
  const base = {
    state: room.state,
    code: room.code,
    qIndex: room.qIndex,
    total: room.questions.length || QUESTIONS_PER_GAME,
    question: showQ && q ? { id: q.id, text: q.text, options: q.options, category: q.category, level: q.level, image: q.image, imageType: q.imageType, map: q.map } : null,
    correct: revealed && q ? q.correct : null,
    remainingMs: room.phaseEnd ? Math.max(0, room.phaseEnd - Date.now()) : 0,
    phaseMs: room.phaseDur,
    questionTime: QUESTION_TIME,
    answeredCount,
    playerCount: list.length,
  };

  const tvPayload = Object.assign({}, base, {
    joinUrl: room.joinUrl,
    joinBase: room.joinBase,
    qr: room.qr,
    players: list.map((p) => ({
      id: p.id, name: p.name, score: p.score, rank: p.rank, connected: p.connected,
      answered: p.answer !== null,
      answer: revealed ? p.answer : null,
      gained: revealed ? p.gained : 0,
      correctCount: p.correctCount,
      isHost: p.id === room.hostPid,
    })),
  });
  room.tvSockets.forEach((id) => io.to(id).emit('state', tvPayload));

  const top = list.slice(0, 3).map((p) => ({ name: p.name, score: p.score, rank: p.rank }));
  list.forEach((p) => {
    if (!p.socketId) return;
    io.to(p.socketId).emit('state', Object.assign({}, base, {
      you: {
        id: p.id, name: p.name, score: p.score, rank: p.rank, answer: p.answer,
        gained: revealed ? p.gained : 0, correctCount: p.correctCount, isHost: p.id === room.hostPid,
      },
      top,
    }));
  });
}

// ---- Žaidimo eiga ----
function setPhase(room, state, durMs, next) {
  clearTimeout(room.timer);
  room.state = state;
  room.phaseDur = durMs || 0;
  room.phaseEnd = durMs ? Date.now() + durMs : 0;
  room.timer = durMs && next ? setTimeout(() => next(room), durMs) : null;
  room.lastActive = Date.now();
  broadcast(room);
}

function startGame(room) {
  if (room.players.size === 0) return;
  room.questions = prepareQuestions(room);
  room.qIndex = -1;
  room.players.forEach((p) => { p.score = 0; p.correctCount = 0; p.answer = null; p.gained = 0; });
  nextQuestion(room);
}

function nextQuestion(room) {
  room.qIndex++;
  if (room.qIndex >= room.questions.length) return finish(room);
  room.players.forEach((p) => { p.answer = null; p.answerMs = null; p.gained = 0; });
  room.qStart = Date.now();
  setPhase(room, 'question', QUESTION_TIME * 1000, reveal);
}

function reveal(room) {
  if (room.state !== 'question') return;
  const q = room.questions[room.qIndex];
  const T = QUESTION_TIME * 1000;
  room.players.forEach((p) => {
    if (p.answer === q.correct) {
      // 500 už teisingą + iki 500 už greitį
      const frac = Math.max(0, 1 - p.answerMs / T);
      p.gained = 500 + Math.round(500 * frac);
      p.score += p.gained;
      p.correctCount++;
    } else {
      p.gained = 0;
    }
  });
  const last = room.qIndex >= room.questions.length - 1;
  setPhase(room, 'reveal', REVEAL_TIME * 1000, last ? finish : showScores);
}

function showScores(room) { setPhase(room, 'scores', SCORES_TIME * 1000, nextQuestion); }
function finish(room) { setPhase(room, 'final', 0, null); }

function advance(room) {
  if (room.state === 'question') reveal(room);
  else if (room.state === 'reveal') (room.qIndex >= room.questions.length - 1 ? finish : showScores)(room);
  else if (room.state === 'scores') nextQuestion(room);
}

function checkAllAnswered(room) {
  if (room.state !== 'question') return;
  const active = [...room.players.values()].filter((p) => p.connected);
  if (active.length && active.every((p) => p.answer !== null)) {
    clearTimeout(room.timer);
    room.timer = setTimeout(() => reveal(room), 600);
  }
}

function ensureHost(room) {
  const h = room.players.get(room.hostPid);
  if (h && h.connected) return;
  const next = [...room.players.values()].find((p) => p.connected);
  room.hostPid = next ? next.id : null;
}

function roomOf(socket, needHost) {
  if (socket.data.tvRoom) return rooms.get(socket.data.tvRoom) || null;
  const room = rooms.get(socket.data.room);
  if (!room) return null;
  if (needHost && room.hostPid !== socket.data.pid) return null;
  return room;
}

// ---- Socket.io ----
io.on('connection', (socket) => {
  // TV ekranas
  socket.on('tv:hello', async (data, ack) => {
    // TV naršyklė prisimena, kokie klausimai jau buvo – sujungiam su serverio sąrašu
    if (data && Array.isArray(data.used)) {
      const known = new Set(ALL_QUESTIONS.map((q) => q.id));
      data.used.slice(-3000).forEach((id) => { if (known.has(id)) USED.add(id); });
      saveUsed();
    }
    let room = data && data.code ? rooms.get(String(data.code)) : null;
    if (!room) room = await createRoom(socket.handshake.headers);
    socket.data.tvRoom = room.code;
    room.tvSockets.add(socket.id);
    room.lastActive = Date.now();
    if (typeof ack === 'function') ack({ code: room.code });
    broadcast(room);
  });

  socket.on('tv:newRoom', async (ack) => {
    const old = rooms.get(socket.data.tvRoom);
    if (old) old.tvSockets.delete(socket.id);
    const room = await createRoom(socket.handshake.headers);
    socket.data.tvRoom = room.code;
    room.tvSockets.add(socket.id);
    if (typeof ack === 'function') ack({ code: room.code });
    broadcast(room);
  });

  // Valdymas (TV arba vedėjo telefonas)
  socket.on('host:start', () => {
    const room = roomOf(socket, true);
    if (room && (room.state === 'lobby' || room.state === 'final')) startGame(room);
  });
  socket.on('host:next', () => {
    const room = roomOf(socket, true);
    if (room) advance(room);
  });
  socket.on('host:lobby', () => {
    const room = roomOf(socket, true);
    if (!room) return;
    room.players.forEach((p) => { p.score = 0; p.correctCount = 0; p.answer = null; p.gained = 0; });
    room.qIndex = -1; room.questions = [];
    setPhase(room, 'lobby', 0, null);
  });

  // Žaidėjai
  socket.on('player:join', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    data = data || {};
    const code = String(data.room || '').trim();
    const room = rooms.get(code);
    if (!room) return reply({ ok: false, error: `Kambarys „${code}“ nerastas. Patikrink kodą TV ekrane.` });
    let name = String(data.name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!name) return reply({ ok: false, error: 'Įvesk savo vardą.' });
    const pid = String(data.pid || '').slice(0, 64) || socket.id;

    let p = room.players.get(pid);
    if (!p) {
      if (room.players.size >= MAX_PLAYERS) return reply({ ok: false, error: `Kambarys pilnas – daugiausia ${MAX_PLAYERS} žaidėjų.` });
      const taken = (n) => [...room.players.values()].some((x) => x.name.toLowerCase() === n.toLowerCase());
      const baseName = name; let i = 2;
      while (taken(name)) name = `${baseName.slice(0, 13)} ${i++}`;
      p = { id: pid, name, score: 0, correctCount: 0, answer: null, answerMs: null, gained: 0 };
      room.players.set(pid, p);
    } else if (room.state === 'lobby' && name !== p.name) {
      const taken = [...room.players.values()].some((x) => x !== p && x.name.toLowerCase() === name.toLowerCase());
      if (!taken) p.name = name;
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = io.sockets.sockets.get(p.socketId);
      if (old) { old.data.pid = null; old.disconnect(true); }
    }
    p.socketId = socket.id;
    p.connected = true;
    socket.data.pid = pid;
    socket.data.room = code;
    ensureHost(room);
    room.lastActive = Date.now();
    reply({ ok: true, name: p.name });
    broadcast(room);
  });

  socket.on('player:answer', (choice) => {
    const room = rooms.get(socket.data.room);
    const p = room && room.players.get(socket.data.pid);
    if (!p || room.state !== 'question' || p.answer !== null) return;
    const c = Number(choice);
    if (![0, 1, 2].includes(c) || Date.now() > room.phaseEnd) return;
    p.answer = c;
    p.answerMs = Date.now() - room.qStart;
    broadcast(room);
    checkAllAnswered(room);
  });

  socket.on('player:leave', () => {
    const room = rooms.get(socket.data.room);
    if (!room) return;
    room.players.delete(socket.data.pid);
    socket.data.pid = null; socket.data.room = null;
    ensureHost(room);
    broadcast(room);
    checkAllAnswered(room);
  });

  socket.on('disconnect', () => {
    if (socket.data.tvRoom) {
      const room = rooms.get(socket.data.tvRoom);
      if (room) room.tvSockets.delete(socket.id);
    }
    if (socket.data.pid) {
      const room = rooms.get(socket.data.room);
      const p = room && room.players.get(socket.data.pid);
      if (p && p.socketId === socket.id) {
        p.connected = false;
        p.socketId = null;
        ensureHost(room);
        broadcast(room);
        checkAllAnswered(room);
      }
    }
  });
});

// Senų kambarių valymas
setInterval(() => {
  const now = Date.now();
  rooms.forEach((room, code) => {
    const anyone = room.tvSockets.size > 0 || [...room.players.values()].some((p) => p.connected);
    if (!anyone && now - room.lastActive > ROOM_TTL_MS) {
      clearTimeout(room.timer);
      rooms.delete(code);
    }
  });
}, 5 * 60 * 1000).unref();

server.listen(PORT, () => {
  const ip = lanIp();
  console.log('\n  PROTMŪŠIS paleistas');
  console.log(`  TV ekranas:  http://localhost:${PORT}   arba   http://${ip}:${PORT}`);
  console.log(`  Telefonams:  http://${ip}:${PORT}/play  (tas pats Wi-Fi)`);
  console.log(`  Klausimų bazėje: ${ALL_QUESTIONS.length}, žaidime: ${QUESTIONS_PER_GAME}, laikas: ${QUESTION_TIME}s\n`);
});
