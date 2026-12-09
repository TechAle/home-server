# home-server

Monorepo con due progetti:

| Cartella | Stack | Descrizione |
|---|---|---|
| `client/` | React Native 0.79 (bare, TypeScript) | App per Android, iOS e macOS |
| `server/` | Node.js + TypeScript (Express) | API e servizi (AniList, info macchina, ecc.) |

## Documentazione

Apri [`docs/index.html`](docs/index.html) nel browser per la documentazione
completa (architettura, download/player, tema e movimento, offline,
notifiche, API, setup, deploy, troubleshooting). Sorgenti:
[`docs/architecture.md`](docs/architecture.md) e
[`docs/architecture.dot`](docs/architecture.dot).

## Prerequisiti

- Node.js >= 22 (npm per il server, Yarn per il client)
- Xcode + CocoaPods (iOS/macOS)
- Android SDK con `ANDROID_HOME` impostato

## Server

```sh
cd server
npm install
npm run build

# Solo la prima volta: crea il file dei segreti e compilalo
cp .env.example .env

npm start   # oppure la run configuration "Server: Node"
```

Il server parte su `http://127.0.0.1:5000`. Per il reload automatico usa `npm run dev`.

`GET /projects` è pubblico e serve il catalogo del portfolio (sync giornaliera
da GitHub, SQLite in `server/data/projects.db`); `POST /projects/sync` richiede
il token. Il formato del file per repo è in
[`docs/architecture.md`](docs/architecture.md#6b-catalogo-progetti).

### Docker

```sh
cd server
cp .env.example .env   # compila i segreti (solo la prima volta)
mkdir -p data
docker compose up -d --build
```

Il container ascolta solo su `127.0.0.1:5000` (pensato dietro Caddy/nginx), usa il
`.env` del server e salva il database in `server/data`.

### Variabili d'ambiente (`.env`)

I segreti **non** sono nel repository. `server/.env.example` è il modello
versionato; `server/.env` è ignorato da git.

| Variabile | Dove si trova |
|---|---|
| `ANILIST_CLIENT_SECRET` | <https://anilist.co/settings/developer> (si può rigenerare) |
| `ANILIST_ACCESS_TOKEN` | Flusso OAuth AniList (authorization code); dura circa un anno. Può essere sostituito dalla schermata Debug |
| `REGISTRATION_KEY` | Una stringa lunga a tua scelta: serve per registrare un utente (vuota = registrazione disattivata) |
| `NTFY_TOPIC` | Topic ntfy per le notifiche push (vuoto = disattivate) |
| `NTFY_URL` / `NTFY_TOKEN` | Istanza ntfy e token per topic protetti (default `https://ntfy.sh`) |
| `GITHUB_TOKEN` | Token GitHub opzionale per la sync di `/projects` (alza il limite da 60 richieste/ora) |
| `PROJECTS_RATE_LIMIT_MAX` | Richieste per 15 minuti per IP su `/projects` (default 120) |
| `PROJECTS_DATABASE_PATH` | Catalogo progetti in SQLite (default `server/data/projects.db`) |

### Token AniList

Il token AniList può essere sostituito senza toccare il `.env`: nella schermata
**Debug** puoi incollare un token, un codice OAuth o l'URL di redirect, oppure
premere **Genera token** per aprire l'autorizzazione AniList. Dopo
l'autorizzazione AniList torna su `/anilist/oauth/callback` e il server salva il
token in `server/data/anilist-config.json`, che ha priorità su
`ANILIST_ACCESS_TOKEN`. Per il flusso automatico il Redirect URL dell'app
AniList deve essere `https://raspale.duckdns.org/anilist/oauth/callback`, come
in `server/configuration.json`.

### Skip sigle

Per i video **scaricati**, il client legge la durata dal file MP4 locale e il
server interroga AniSkip con MAL ID, episodio e durata; intro/outro/recap
vengono salvati nel job del download. Il player mostra `Skip intro/outro/recap`
e da **Debug → Player** si possono attivare auto-skip e auto-next. Gli stream in
iframe non sono coperti. I dettagli sono in `docs/index.html` → Skip sigle.

### Notifiche

Le notifiche di sistema usano [ntfy](https://ntfy.sh): il server pubblica i
nuovi episodi sul topic configurato in `NTFY_TOPIC`, oppure sul topic salvato
dalla schermata **Debug** (`server/data/notifications-config.json`, che ha
priorità). L'app Home Server non mostra notifiche in-app: per riceverle su
macOS e Android serve un client ntfy iscritto allo stesso topic. Dettagli e
limiti (topic pubblico, permessi) in `docs/index.html` → Notifiche.

Il server crea `server/data/home-server.db` al primo avvio (ignorato da git).
I token di sessione sono salvati solo come hash; il client tiene la chiave
nelle proprie cache e la invia come `Authorization: Bearer`.

Se il token manca, il server parte comunque: `/get_anime` risponde `503` con un
messaggio che indica di copiare `.env.example` in `.env`.

Le impostazioni non segrete (URL API, client ID, redirect URI) restano in
`server/configuration.json`.

> **Nota sicurezza:** client secret e access token erano già presenti nella
> storia git. Vanno considerati compromessi: rigenera il secret e revoca il
> token su AniList.

## Client

```sh
cd client
yarn install

# La prima volta, o dopo un cambio di dipendenze native:
(cd ios   && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install)
(cd macos && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install)
```

Avvio:

| Piattaforma | Comando | Run configuration |
|---|---|---|
| Android | `yarn android` | `Client: Android` |
| iOS | `yarn ios` | `Client: iOS` |
| macOS | `yarn macos` | `Client: macOS` |
| Metro (bundler) | `yarn start` | `Client: Metro` |

Le run configuration sono in `.run/` e vengono caricate automaticamente da
WebStorm. Con Metro attivo le modifiche JS/TS si aggiornano da sole
(Fast Refresh); le modifiche native richiedono un rebuild.

Se l'app era già aperta quando Metro è cambiato, chiudila con `Cmd+Q` e
rilancia: un normale Run riattiva solo la finestra esistente.
