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
- Už teisingą atsakymą gauni **500 taškų + iki 500 už greitį**: kuo greičiau atsakai, tuo daugiau taškų.
- Kiekvieną žaidimą iš bazės parenkama 20 atsitiktinių klausimų, o atsakymų variantai sumaišomi.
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
{ "category": "Lietuva", "question": "Kuri upė ilgiausia Lietuvoje?", "options": ["Nemunas", "Neris", "Venta"], "answer": 0 }
```

`answer` – teisingo varianto numeris, skaičiuojant nuo 0 (0 = pirmas, 1 = antras, 2 = trečias). Rodymo metu variantai vis tiek sumaišomi.

## Nustatymai (aplinkos kintamieji)

| Kintamasis | Numatyta | Paskirtis |
|---|---|---|
| `PORT` | 3000 | Serverio portas |
| `QUESTION_TIME` | 60 | Sekundės atsakymui |
| `QUESTIONS_PER_GAME` | 20 | Klausimų skaičius žaidime |
| `REVEAL_TIME` | 7 | Kiek sekundžių rodomas teisingas atsakymas |
| `SCORES_TIME` | 6 | Kiek sekundžių rodoma lyderių lentelė |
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
