# PROTMŪŠIS: viktorina TV ekranui, valdoma telefonais

TV (ar kompiuterio) ekrane rodomas klausimas, 3 variantai ir 60 s laikmatis. Žaidėjai telefonu nuskenuoja QR kodą ir spaudžia A / B / C. Po 20 klausimų parodoma prizininkų pakyla.

## Paleidimas namuose (tas pats Wi-Fi)

```bash
npm install
npm start
```

Terminale bus parodyti adresai, pvz.:

```
TV ekranas:  http://192.168.1.23:3000
Telefonams:  http://192.168.1.23:3000/play
```

1. **TV:** atsidaryk `http://<kompiuterio-IP>:3000` TV naršyklėje. Gali ir kompiuteryje, prijungtame prie TV per HDMI, tada `localhost:3000`.
2. **Telefonai:** nuskenuok QR kodą ekrane arba atsidaryk `/play` ir įvesk 4 skaitmenų kodą.
3. Spausk **„Pradėti žaidimą“** TV ekrane arba telefone. Pirmas prisijungęs žaidėjas tampa ★ vedėju ir gali valdyti žaidimą iš telefono, todėl TV pultelio nereikia.

> Jei telefonai neprisijungia, patikrink, ar jie tame pačiame Wi-Fi, ir leisk Node.js per kompiuterio ugniasienę (Windows Firewall).

## Taisyklės ir taškai

- Kiekvienam klausimui skiriama 60 s. Jei visi atsako anksčiau, žaidimas iškart pereina toliau.
- Sunkumas didėja: klausimai turi 5 lygius (★ – ★★★★★). 20 klausimų žaidime: 2×★, 2×★★, 3×★★★, 5×★★★★ ir 8×★★★★★, nuo lengviausių iki sunkiausių.
- Lentelėse rodomi taškai ir kiek klausimų iš kiek žaidėjas atsakė teisingai.
- Už teisingą atsakymą gauni **500 taškų + iki 500 už greitį**: kuo greičiau atsakai, tuo daugiau taškų.
- Bazėje yra beveik 1400 klausimų: istorija, geografija, mokslas, muzika (rokas, popmuzika, lietuvių muzika), sveikata, sportas ir kt., taip pat klausimai su paveikslais ir šalių vėliavomis.
- Žaidime klausimai subalansuoti: 2 paveikslai, ne daugiau kaip 2 vėliavos ir ne daugiau kaip 4 vienos kategorijos klausimai.
- Viename kambaryje gali žaisti iki 15 žaidėjų (keičiama kintamuoju `MAX_PLAYERS`).
- Kiekvienam žaidimui klausimai parenkami atsitiktinai, o atsakymų variantai sumaišomi.
- Klausimai nesikartoja iš žaidimo į žaidimą, net ir perkrovus TV ar serverį, kol neišnaudojami visi to lygio klausimai. Panaudoti klausimai saugomi faile ~/.protmusis/used.json (kelią galima pakeisti kintamuoju DATA_DIR) ir TV naršyklėje.
- Telefonui užsirakinus ar perkrovus puslapį, žaidėjas grąžinamas į žaidimą su visais taškais.

## TV valdymas klaviatūra / pulteliu

| Klavišas | Veiksmas |
|---|---|
| Enter / OK | Pradėti / žaisti dar kartą |
| → arba N | Toliau (praleisti laukimą) |
| F | Visas ekranas |
| M | Išjungti / įjungti garsą |

## Klausimų keitimas

Klausimai yra faile `questions.json`. Formatas:

```json
{ "level": 1, "category": "Lietuva", "question": "Kuri upė ilgiausia Lietuvoje?", "options": ["Nemunas", "Neris", "Venta"], "answer": 0 }
```

`level` – sunkumas nuo 1 (lengviausias) iki 5 (sunkiausias). Klausimas gali turėti paveikslą: `"image": "https://..."` (arba `/img/flags/lt.svg` vėliavoms).

`answer` – teisingo varianto numeris, skaičiuojant nuo 0 (0 = pirmas, 1 = antras, 2 = trečias). Rodymo metu variantai vis tiek sumaišomi.

## Nustatymai (aplinkos kintamieji)

| Kintamasis | Numatyta | Paskirtis |
|---|---|---|
| `PORT` | 3000 | Serverio portas |
| `QUESTION_TIME` | 60 | Sekundės atsakymui |
| `QUESTIONS_PER_GAME` | 20 | Klausimų skaičius žaidime |
| `REVEAL_TIME` | 3.5 | Kiek sekundžių rodomas teisingas atsakymas |
| `SCORES_TIME` | 2.5 | Kiek sekundžių rodoma lyderių lentelė |
| `MAX_PLAYERS` | 15 | Daugiausia žaidėjų viename kambaryje |
| `PUBLIC_URL` | – | Viešas adresas QR kodui, pvz. `https://protmusis.tavodomenas.lt` |

Pvz.: `QUESTION_TIME=30 QUESTIONS_PER_GAME=10 npm start`

## Įkėlimas į internetą (Hostinger Node.js)

1. hPanel: **Websites → Add website → Node.js app**, įkelk šį aplanką (be `node_modules`) arba prijunk GitHub repo.
2. Entry file: `server.js`, start command: `npm start`.
3. Aplinkos kintamuosiuose nustatyk `PUBLIC_URL=https://tavo-domenas.lt`, kad QR kodas rodytų teisingą adresą.
4. Tada TV atsidarys `https://tavo-domenas.lt`, o telefonai galės jungtis ir per mobilų internetą.

Socket.io pats persijungia į „long-polling“ režimą, jei hostingas neleidžia WebSocket, todėl žaidimas veikia bet kuriuo atveju.

## Struktūra

```
server.js          serveris, kambariai, žaidimo logika (Express + Socket.io)
questions.json     klausimų bazė
public/tv.html     TV ekranas
public/play.html   telefono valdiklis
```

## Licencijos

- Vėliavos – [flag-icons](https://github.com/lipis/flag-icons) (MIT).
- Žemėlapis – [Leaflet](https://leafletjs.com) (BSD-2), palydoviniai žemėlapio vaizdai © Esri, Maxar, Earthstar Geographics.
- Paveikslai – viešojo domeno kūrinių nuotraukos iš Wikimedia Commons.
