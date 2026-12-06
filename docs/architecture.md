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
  participant AS as AniSaturn
  participant CDN as SaturnCDN
  participant DL as Downloader locale
  participant FS as DocumentDir/downloads

  U->>UI: Scarica episodio
  UI->>API: POST /anime/media { url }
  API->>AS: pagina episodio
  AS-->>API: embed player
  API->>AS: pagina embed
  AS-->>API: playlist cifrata
  API-->>UI: { url MP4 firmato, headers }
  UI->>DL: accoda il job
  DL->>CDN: GET MP4 + Referer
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
    SK["GET /anime/skip-times\nAniSkip"]
    D1["POST /anime/download\nlegacy"]
    D2["GET /anime/downloads"]
    D3["GET /downloads/:file"]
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
```

Il diagramma Mermaid qui sopra è la fonte aggiornata delle rotte.

## 4. Dove vivono i dati

| Dato | Dove |
|---|---|
| Utenti e sessioni | SQLite `server/data/home-server.db` |
| Video scaricati | dispositivo: `<DocumentDir>/downloads` |
| Coda/posizioni download | AsyncStorage (macOS/Android) |
| Timestamp skip | job del download + AsyncStorage |
| Downloader Android | MMKV del background downloader |
| Impostazioni e sessione | AsyncStorage |
| Download legacy del server | `server/data/downloads` |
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
- Su ntfy.sh il topic è pubblico: per privacy usare un'istanza self-hosted con
  `NTFY_TOKEN`.

## 7. Client: componenti e flussi

Come si parlano i moduli del client. Il client è organizzato in strati: shell →
schermate → feature → dominio (player/download) → stato → API/piattaforma. Le
frecce attraversano gli strati solo dove serve davvero: per esempio una
schermata non parla mai direttamente con `api/client`, ma passa da React Query.

### 7.1 Mappa dei componenti

```mermaid
flowchart TB
  subgraph shell["Shell"]
    providers["AppProviders"]
    root["RootNavigator"]
    main["MainNavigator"]
  end

  subgraph ui["UI"]
    screens["Screens"]
    features["Features"]
    player["EpisodePlayer"]
  end

  subgraph domain["Dominio"]
    session["playerSession"]
    navigator["episodeNavigator"]
    downloads["downloads"]
  end

  subgraph data["Stato e API"]
    stores["Zustand stores"]
    query["React Query"]
    hydration["hydration"]
    http["api/client"]
    server["server Express"]
    native["native / WebView"]
  end

  providers -->|boot| root
  providers -->|init| downloads
  providers --> hydration
  root --> main
  main -->|route| screens
  main -->|onPlay| player
  screens --> features
  features --> player
  features --> downloads
  player --> session
  player --> navigator
  player --> query
  player --> hydration
  player --> stores
  session --> stores
  session --> downloads
  navigator --> stores
  navigator --> query
  downloads --> stores
  downloads --> http
  downloads -->|file IO| native
  query --> http
  http --> server
  stores -->|persist| native

  classDef shell fill:#e8f0fe,stroke:#2563eb,color:#10233f,stroke-width:1.5px
  classDef ui fill:#eef2ff,stroke:#6366f1,color:#1e1b4b,stroke-width:1.5px
  classDef domain fill:#ecfdf5,stroke:#059669,color:#052e24,stroke-width:1.5px
  classDef state fill:#f5f3ff,stroke:#7c3aed,color:#2e1065,stroke-width:1.5px
  classDef api fill:#fff1f2,stroke:#e11d48,color:#4c0519,stroke-width:1.5px

  class providers,root,main shell
  class screens,features,player ui
  class session,navigator,downloads domain
  class stores,query,hydration state
  class http,server,native api

  linkStyle 0,1,2,3 stroke:#2563eb,stroke-width:2.2px
  linkStyle 4,5,6,7,8 stroke:#6366f1,stroke-width:2.2px
  linkStyle 9,10,11,12,13,14,15,16,17 stroke:#059669,stroke-width:2.2px
  linkStyle 18,19,20 stroke:#d97706,stroke-width:2.2px
  linkStyle 21,23 stroke:#7c3aed,stroke-width:2.2px
  linkStyle 22 stroke:#e11d48,stroke-width:2.2px

  style shell fill:#f8fbff,stroke:#c7d9f5
  style ui fill:#fafaff,stroke:#dcdcfb
  style domain fill:#f6fdfa,stroke:#c7ebdd
  style data fill:#fcf9ff,stroke:#e8d9f8
```

Colori delle frecce: **blu** = avvio/shell, **indaco** = UI/navigazione,
**verde** = player/dominio, **ambra** = download, **viola** = stato,
**rosso** = API/IO. I nodi usano la stessa palette.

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
  player -->|startAt| positions
  session -->|save / read| positions
  session -->|refresh| skip
  session --> jobStore
  session -->|auto-skip / next| settings
  session -->|seek| view
  session -->|next| navigator
  navigator --> jobStore
  navigator -->|mark / refetch| query
  embed -->|stream| anisaturn
  embed -->|script| view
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

  linkStyle 0,1,2,3,4,5 stroke:#2563eb,stroke-width:2.2px
  linkStyle 6,7,8,9,10,11,12,13 stroke:#059669,stroke-width:2.2px
  linkStyle 14,15,16 stroke:#d97706,stroke-width:2.2px
```

Colori delle frecce: **blu** = composizione di `EpisodePlayer`, **verde** =
sessione e navigazione, **ambra** = media/WebView. I nodi seguono lo stesso
schema.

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

Gli SVG `client-components.svg`, `client-player.svg` e `client-playback.svg`
sono l’export dei tre blocchi Mermaid qui sopra (Mermaid 11, tema default).
