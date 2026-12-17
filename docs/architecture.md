# Home Server — architettura

Diagrammi del monorepo: app React Native (macOS/Android), server Express su
Raspberry Pi (Docker) e servizi esterni.

## 1. Panoramica

![Architettura Home Server](architecture-overview.svg)

Sorgente Graphviz: [`architecture.dot`](architecture.dot) · PNG:
[`architecture-overview.png`](architecture-overview.png)

Dal dispositivo l'app parla con il server locale (`127.0.0.1:5000`) o con quello
remoto dietro Caddy/DuckDNS. Il server risolve i link e gestisce auth, AniList,
metriche, Foundry e notifiche. I video vengono scaricati **sul dispositivo**
direttamente dal CDN, non passano dal Raspberry. Le notifiche passano da ntfy:
il server pubblica, un client ntfy esterno le riceve.

## 2. Download e riproduzione

```mermaid
sequenceDiagram
  autonumber
  actor U as Utente
  participant UI as App React Native
  participant API as Server /anime/media
  participant AU as AnimeUnity / VixCloud
  participant CDN as VixCloud CDN
  participant DL as Downloader locale
  participant FS as DocumentDir/downloads

  U->>UI: Scarica episodio
  UI->>API: POST /anime/media { url }
  API->>AU: pagina episodio + embed
  AU-->>API: HTML / metadati
  API-->>UI: { url MP4 firmato, headers }
  UI->>DL: accoda il job
  DL->>CDN: GET MP4
  CDN-->>DL: bytes
  DL->>FS: ep-hash-episodio.mp4
  DL-->>UI: done + playUrl file://
  U->>UI: Guarda
  UI->>FS: WebView carica il file
  FS-->>UI: media document
  UI->>UI: JS iniettato: fit, tasti, resume
  loop ogni 5 s
    UI->>UI: progress nel buffer
  end
  UI->>UI: salva posizione ogni 30 s
```

Per lo streaming il client chiama `POST /anime/embed`, riceve `hlsUrl` e
riproduce la playlist direttamente dal CDN: il server restituisce solo il link,
nessun byte di video lo attraversa.

Versione SVG: [`architecture-download.svg`](architecture-download.svg)

## 2b. Skip sigle

Solo per i video scaricati: il client legge la durata dal file MP4 locale, il
server interroga AniSkip con MAL ID + episodio + durata e salva intro/outro/recap
nel job del download. Il player mostra i pulsanti `Skip intro/outro/recap`; da
Debug si attivano auto-skip e auto-next. Gli stream in iframe restano esclusi.

## 3. Rotte del server

```mermaid
flowchart LR
  subgraph Auth["Auth"]
    L["POST /auth/login"]
    R["POST /auth/register"]
    O["POST /auth/logout"]
    ME["GET /auth/me"]
  end
  subgraph AniList["AniList"]
    GA["GET /get_anime"]
    W["POST /anime/watched"]
    RW["POST /anime/rewatch"]
    AST["GET /anilist/status"]
    ASC["PUT/DELETE /anilist/config"]
    ASO["POST /anilist/oauth/start"]
    ASB["GET /anilist/oauth/callback"]
  end
  subgraph Anime["Anime"]
    MED["POST /anime/media\nresolver MP4"]
    EMB["POST /anime/embed\nHLS / embed"]
    SRC["GET /anime/source"]
    SK["GET /anime/skip-times\nAniSkip"]
  end
  subgraph System["Sistema"]
    I["GET /get_computer_info"]
    T["GET /get_cpu_temperature"]
    M["GET /get_memory_usage"]
    S["GET /get_system_resource_info"]
    F["GET/POST /foundry/*"]
  end
  subgraph Notifications["Notifiche"]
    NT["POST /notifications/test"]
    NS["GET /notifications/status"]
    NC["PUT /notifications/config"]
    NCH["POST /notifications/check"]
  end
  subgraph Projects["Progetti"]
    P["GET /projects\npubblico"]
    PS["POST /projects/sync"]
    SKILLS["GET /skills\nsolo valutate"]
    SKILLSALL["GET /skills/all"]
    SKILLSUPD["POST /skills"]
  end
```

Il diagramma Mermaid qui sopra è la fonte aggiornata delle rotte.

## 4. Dove vivono i dati

| Dato | Dove |
|---|---|
| Utenti e sessioni | SQLite `server/data/home-server.db` |
| Catalogo progetti | SQLite `server/data/projects.db` |
| Video scaricati | dispositivo: `<DocumentDir>/downloads` |
| Coda/posizioni download | AsyncStorage (macOS/Android) |
| Timestamp skip | job del download + AsyncStorage |
| Downloader Android | MMKV del background downloader |
| Impostazioni e sessione | AsyncStorage |
| Segreti server | `server/.env` (non versionato) |
| Config non segreta | `server/configuration.json` |
| Token AniList runtime | `server/data/anilist-config.json` |
| Topic ntfy runtime | `server/data/notifications-config.json` |
| Ultimo episodio notificato | `server/data/notifications-state.json` |

## 5. Modalità offline

- Il login offline non ottiene un token: solo la schermata AniList resta attiva.
- Le query che richiedono token (`/get_anime`, ecc.) non partono.
- La libreria locale mostra i video scaricati; il player usa il file `file://`.
- Skip intro/outro/recap e auto-next funzionano anche offline, perché i timestamp
  sono salvati con il download.
- Le azioni che richiedono il server (nuovi download, salvataggio progresso su
  AniList) sono disabilitate o saltate.

## 6. Notifiche

- Lo scheduler del server controlla ogni ora i nuovi episodi degli anime in
  visione e pubblica su ntfy (`NTFY_URL` + `NTFY_TOPIC`, o il topic salvato da
  Debug in `server/data/notifications-config.json`).
- L'app Home Server non mostra notifiche in-app: serve un client ntfy iscritto
  allo stesso topic su macOS/Android.
- Il topic è modificabile da **Debug** → **Topic ntfy** e ha priorità sul
  default del `.env`; vuoto = ntfy disattivato.
- Su ntfy.sh il topic è pubblico: per privacy usare un’istanza self-hosted con
  `NTFY_TOKEN`.

## 6b. Catalogo progetti

`GET /projects` e `GET /skills` sono le API pubbliche oltre a login/register:
servono il catalogo e le valutazioni delle competenze, salvati in
`server/data/projects.db`. Durante la richiesta GitHub non viene mai
contattato. La rotta `/projects` è limitata a 120 richieste/15 minuti per IP
(`PROJECTS_RATE_LIMIT_MAX`).

Ogni repo pubblico, anche fork, aderisce con un `portfolio.md` nella root:
frontmatter YAML (`name`, `tagline`, `description`, `highlight`, `stack`,
`languages`, `types`, `priority`, `status`, `start_date`, `end_date`,
`featured`, `cover`, `url`, `live`, `draft`) e corpo Markdown. `stack` accetta
categorie (`dati: [NumPy, pandas]`) e l’API lo restituisce già raggruppato
(`[{category, technologies}]`). Una categoria `linguaggi` viene unita a
`languages` (valori espliciti prima, senza duplicati) e rimossa dallo stack. Il corpo è
diviso sui titoli `##` in `sections` (`{id, title, markdown}`), con
`title: null` per l’introduzione; i `##` dentro i code fence non contano.

La sync parte al boot se l’ultimo successo è più vecchio di 24 ore, poi ogni
24 ore con `scheduledTask`: un container riavviato spesso non salta il turno.
Un errore sul singolo repo conserva la riga precedente, un file sparito la
elimina, un errore sulla lista repo lascia il catalogo intatto.
`POST /projects/sync` è protetta da token e forza l’aggiornamento.

## 7. Client: componenti e flussi

Come si parlano i moduli del client. Il client è organizzato in strati: shell →
schermate → feature → dominio (player/download) → stato → API/piattaforma. Il
flusso principale attraversa strati adiacenti; gli accessi secondari sono
descritti nel testo per non incrociare le frecce.

### 7.1 Mappa dei componenti

```mermaid
flowchart TB
  shell["Shell<br/>AppProviders · RootNavigator<br/>MainNavigator"]
  ui["UI<br/>Screens · Features<br/>EpisodePlayer"]
  domain["Dominio<br/>playerSession · episodeNavigator<br/>downloads"]
  state["Stato<br/>Zustand stores · hydration<br/>React Query"]
  api["API / piattaforma<br/>api/client · server<br/>native / WebView"]

  shell -->|route / onPlay| ui
  ui -->|play / download| domain
  domain -->|read / write| state
  state -->|HTTP / IO| api

  classDef shell fill:#e8f0fe,stroke:#2563eb,color:#10233f,stroke-width:1.5px
  classDef ui fill:#eef2ff,stroke:#6366f1,color:#1e1b4b,stroke-width:1.5px
  classDef domain fill:#ecfdf5,stroke:#059669,color:#052e24,stroke-width:1.5px
  classDef state fill:#f5f3ff,stroke:#7c3aed,color:#2e1065,stroke-width:1.5px
  classDef api fill:#fff1f2,stroke:#e11d48,color:#4c0519,stroke-width:1.5px

  class shell shell
  class ui ui
  class domain domain
  class state state
  class api api

  linkStyle 0 stroke:#2563eb,stroke-width:2.2px
  linkStyle 1 stroke:#6366f1,stroke-width:2.2px
  linkStyle 2 stroke:#059669,stroke-width:2.2px
  linkStyle 3 stroke:#e11d48,stroke-width:2.2px
```

Colori delle frecce: **blu** = avvio/shell, **indaco** = UI/navigazione,
**verde** = player/download, **viola** = stato, **rosso** = API/IO. I nodi
usano la stessa palette.

Il diagramma mostra solo il flusso principale, così le frecce non si
incrociano. Restano fuori tre accessi secondari, descritti qui invece che con
altre linee: `initLocalDownloads` (Shell → Dominio), le query delle schermate
(UI → Stato) e media/AnkiSkip (Dominio → API).

Punti chiave:

- `AppProviders` avvia `initLocalDownloads` una volta: attende l’idratazione
  degli store, riconcilia i job interrotti e riprende la coda.
- `MainNavigator` possiede il player globale, quindi `EpisodePlayer` resta
  aperto sopra qualunque schermata. `onPlay` / `onNext` sostituiscono solo lo
  stream corrente.
- AniList non parla direttamente con il server: `selectAniList` è puro,
  `EpisodeActions` è solo UI e le query passano da React Query → `api/client`.

### 7.2 Player: dettaglio del dominio

```mermaid
flowchart LR
  player["EpisodePlayer"]
  session["playerSession"]
  navigator["episodeNavigator"]
  embed["useEmbedResolution<br/>+ playerScripts"]
  view["PlayerWebView"]
  chrome["Toolbar · FullscreenChrome<br/>EpisodePicker"]
  positions["positions"]
  skip["skip + skipTimes"]
  query["React Query"]
  jobStore["downloads store"]
  settings["settings store"]
  anisaturn["api/anisaturn"]
  webview["react-native-webview"]

  player --> session
  player --> navigator
  player --> embed
  player --> view
  player --> chrome
  session --> positions
  session --> skip
  session --> jobStore
  session --> settings
  navigator --> query
  embed --> anisaturn
  view --> webview

  classDef player fill:#eff6ff,stroke:#2563eb,color:#10233f,stroke-width:1.5px
  classDef domain fill:#ecfdf5,stroke:#059669,color:#052e24,stroke-width:1.5px
  classDef media fill:#fffbeb,stroke:#d97706,color:#451a03,stroke-width:1.5px
  classDef state fill:#f5f3ff,stroke:#7c3aed,color:#2e1065,stroke-width:1.5px
  classDef api fill:#fff1f2,stroke:#e11d48,color:#4c0519,stroke-width:1.5px

  class player player
  class session,navigator domain
  class embed,view,chrome media
  class positions,skip,query,jobStore,settings state
  class anisaturn,webview api

  linkStyle 0,1,2,3,4 stroke:#2563eb,stroke-width:2.2px
  linkStyle 5,6,7,8,9 stroke:#059669,stroke-width:2.2px
  linkStyle 10,11 stroke:#d97706,stroke-width:2.2px
```

Colori delle frecce: **blu** = composizione di `EpisodePlayer`, **verde** =
sessione e navigazione, **ambra** = media/WebView. I nodi seguono lo stesso
schema.

Per non incrociare le frecce il disegno omette cinque richieste, tutte
descritte qui: `EpisodePlayer` legge `startAt` da `positions`; `playerSession`
chiama `seek` su `PlayerWebView` e `next` su `episodeNavigator`;
`episodeNavigator` legge il download locale da `downloads store`;
`useEmbedResolution` inietta lo script in `PlayerWebView`.

`EpisodePlayer` è la composizione: non contiene né le regole di playback né
quelle di navigazione. `playerSession` riceve gli effetti (`seek`, `save`,
`refresh`, `next`) e decide resume, salvataggio ogni 30 s, segmento attivo e
auto-skip/auto-next. `episodeNavigator` produce sempre un `EpisodeStream`
(locale se disponibile, altrimenti stream) e gestisce mark watched/rewatch.
`PlayerWebView` è l’unico punto che conosce le props di `react-native-webview`.

### 7.3 Apertura e riproduzione

```mermaid
sequenceDiagram
  autonumber
  actor U as Utente
  participant AL as AniListScreen
  participant AC as EpisodeActions
  participant MN as MainNavigator
  participant P as EpisodePlayer
  participant E as useEmbedResolution
  participant W as PlayerWebView
  participant S as playerSession
  participant PS as positions
  participant N as episodeNavigator

  U->>AL: sceglie un episodio
  AL->>AC: apre EpisodeActions
  alt Guarda
    U->>AC: Guarda
    AC-->>AL: onStream
    AL->>MN: onPlay(EpisodeStream)
    MN->>P: monta EpisodePlayer
    P->>PS: readPosition dopo hydration
    P->>E: resolve(url, playUrl)
    E-->>P: embedUrl
    P->>W: carica embed o file locale
    W-->>S: progress / ended / duration
    S->>PS: save (max ogni 30 s)
    S->>N: next alla fine
    N-->>MN: onNext(EpisodeStream)
  else Scarica
    U->>AC: Scarica
    AC-->>AL: onDownload
    AL->>AL: apre EpisodeDownloadsOverlay
  end
```

La posizione viene letta una sola volta per file, dopo l’idratazione di
`playback`; senza quell’attesa un cold start ripartirebbe da 0 e
sovrascriverebbe il resume. Il download sceglie `mode: 'file'` e passa
`playUrl`: il player salta l’embed e inietta solo il contratto di
resume/progress.

### 7.4 Tema e movimento

Il tema è fatto di ruoli, non di colori singoli: `accent` è il riempimento
solido, `accentText` il testo; `okText`, `warnText` e `dangerText` separano
i label dagli stati usati come dot o fill; `borderStrong` è il confine dei
controlli e `scrim`/`scrimStrong` sono gli overlay. Testo e bordi sono
verificati rispettivamente a 4,5:1 e 3:1 nei due temi. Il player è l’unica
eccezione voluta: usa la palette scura fissa di `theme/player.ts` per non
invertire il chrome mentre si guarda un video.

Le animazioni stanno in `lib/motion.ts` e nei tre hook condivisi:
`usePressAnimation` (feedback di pressione, 120 ms), `useEnterAnimation`
(superfici che compaiono) e `useVisibilityAnimation` (superfici che devono
uscire prima di smontarsi). `FadeIn` e `PressableScale` sono i wrapper usati
dai componenti; `ProgressBar` anima un reveal con `translateX`, mantenendo il
bordo arrotondato e l’ancoraggio a sinistra senza animare la larghezza. Le due
sheet di AniList condividono un unico scrim: durante il passaggio azione →
download il fondo non cambia. Chiudendo il player si torna alla libreria o alla
lista episodi che lo ha aperto, se presente; altrimenti alla schermata sotto.
`useReducedMotion` salta o accorcia le animazioni quando il sistema lo richiede.

Gli SVG `client-components.svg`, `client-player.svg` e `client-playback.svg`
sono l’export dei tre blocchi Mermaid qui sopra (Mermaid 11, tema default).
