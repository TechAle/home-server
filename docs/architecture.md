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

Versione SVG: [`architecture-routes.svg`](architecture-routes.svg)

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
