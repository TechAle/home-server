# Home Server — backend

Node.js backend for the Home Server. Services declare their own routes,
scheduled tasks and server functions, and the server discovers them at boot
without a central list.

TypeScript sources in `src/`, compiled to `dist/` with `tsc`.

```sh
npm install
npm run dev        # tsx watch, http://0.0.0.0:5000
npm run typecheck  # tsc --noEmit
npm test           # node:test via tsx
npm run build      # tsc -> dist/
npm start          # runs the built dist/
```

## Debug in WebStorm

Two shared run configurations live in the repository root (`.run/`):

- **Server: Node** — runs `src/index.ts` from `server/` (`node --import tsx`) with `PORT=5000`.
  Press **Debug** instead of **Run** to start it with the inspector attached:
  breakpoints in `src/**` work out of the box, including inside the service
  classes loaded dynamically.
- **Server: Node tests** — runs `npm test`; the Debug button works here too, so
  you can step through the loader and the registry while the suite runs.

Environment and configuration live next to the code:

- `configuration.json` — non-secret settings (AniList API, client id, redirect uri)
- `.env` — secrets (`ANILIST_CLIENT_SECRET`, `ANILIST_ACCESS_TOKEN`, `REGISTRATION_KEY`)
- `data/home-server.db` — SQLite users/sessions, created on first boot (gitignored)
- `templates/` — the three HTML stubs

## Provenance (former Flask backend)

| Python | Node |
| --- | --- |
| `flaskMain.py` (`MyFlaskApp`) | `src/app.ts` (`createApp`) + `src/index.ts` |
| `utils/ClassUtils.py` (AST scan) | `src/loader.ts` (directory scan + `import()`) |
| `utils/PathUtils.py` | `readdir` inside `src/loader.ts` |
| `services/Routes.py` | `route()` in `src/rules.ts` |
| `services/Scheduled_Task.py` | `scheduledTask()` in `src/rules.ts` |
| `services/Server_Function.py` | `serverFunction()` in `src/rules.ts` |
| `managers_functions` / scheduler threads | `src/registry.ts` |
| `services/executables/ComputerManager.py` | `src/services/executables/computer-manager.ts` |
| `services/executables/AnilistManager.py` | `src/services/executables/anilist-manager.ts` |

## The core difference

The Flask version read each file with `ast` and found decorated methods **before**
importing the module. JavaScript cannot inspect exports without importing, so the
loader
walks `src/services/executables`, imports every module (`.ts` in development,
`.js` in `dist/`), instantiates its default class and reads the metadata that the
decorators stamped on each handler:

```js
export default class ComputerManager {
  getComputerInfo = route("/get_computer_info", ["GET"])(async () => ({ ... }));
}
```

Adding a service = drop a file into `src/services/executables`. Nothing else to
register.

Only the adapter goes in `executables/`: the loader instantiates every module
there (no subdirectories, and `_`-prefixed files are skipped), so pure logic
lives in `src/services/<domain>/` and is never instantiated.

| File | Role |
| --- | --- |
| `src/services/executables/anilist-manager.ts` | class + `/get_anime` route (the only AniList file the loader sees) |
| `src/services/anilist/client.ts` | `createAniListClient()`: viewer id, current + planning lists |
| `src/services/anilist/links.ts` | AniSaturn search, matching, `nextEpisodeLink()`, cache and pacing |
| `src/services/anilist/next-episode.ts` | `nextEpisodeState()`: waiting + `nextEpisode` schedule |
| `src/services/anilist/queries.ts` | GraphQL documents |
| `src/services/executables/computer-manager.ts` | class + the four metrics routes |
| `src/services/computer/info.ts` | `/get_computer_info` payload |
| `src/services/computer/metrics.ts` | temperature, memory, disk, CPU, resource summary |
| `src/services/computer/platform.ts` | `-591`/`-590` sentinels and OS helpers |
| `src/services/executables/auth-manager.ts` | class + the `auth/*` routes |
| `src/services/auth/passwords.ts` | scrypt hashing and verification |
| `src/services/auth/tokens.ts` | session token generation, SHA-256 and constant-time compare |
| `src/services/auth/store.ts` | SQLite users and sessions |
| `src/services/auth/middleware.ts` | Bearer guard for every protected route |

Factories (`createAniListClient`, `createAnisaturnResolver`) accept
`fetchImpl`/cache options, so the tests inject a fake `fetch` instead of
monkey-patching globals.

## Streaming links

`GET /get_anime` returns, for every title being watched (`CURRENT`), planned
(`PLANNING`) or rewatching (`REPEATING`), the link of the next episode to watch
(`progress + 1`). For each title it searches AniSaturn and builds
`https://www.animesaturn.net/anime/{id}/ep-{progress + 1}`. Planned titles start
at episode 1 and move to `CURRENT` as soon as an episode is marked as watched;
`REPEATING` is preserved when a rewatch progresses. `POST /anime/rewatch` puts
a title back into `REPEATING` from a chosen progress.

AniSaturn names later seasons with a number or with a subtitle, so the exact
AniList title often has no result. The search tries, in order:

1. the full title (`That Time I Got Reincarnated as a Slime Season 4`);
2. the title without the season word (`... Slime 4`);
3. the main title before the colon
   (`Ascendance of a Bookworm: Adopted Daughter of an Archduke` ->
   `Ascendance of a Bookworm`).

### AnimeUnity (spike)

`ANIME_SOURCE=animeunity` is the default on this branch; set
`ANIME_SOURCE=animesaturn` to fall back. The server reads the Inertia
`data-page` and the VixCloud embed, then returns the HLS master playlist
(`hlsUrl`) from `POST /anime/embed`; the client streams the playlist and its
segments directly from the CDN. `ANIMEUNITY_LANGUAGE=jpn` (default) or
`ita`. VixCloud needs `Referer: https://www.animeunity.to/`; `/anime/embed`
returns it for players that still use the iframe. `/anime/source` maps an
episode number to the source URL, used by the picker and the download queue.

## Streaming and downloads

The server resolves links only; it never stores or relays video bytes.

- `POST /anime/embed` returns the player URL and, for VixCloud, the HLS master
  playlist (`hlsUrl`). The client plays it directly from the CDN.
- `POST /anime/media` returns the signed MP4 URL used by the app's download
  queue; the transfer runs on the client.
- `GET /anime/source` maps an episode number to its source page for the picker
  and downloads.

The app keeps its downloads on the device; `server/data/downloads` is no longer
used by the server.

When several results share the base name, the AniList `startDate.year` picks
the right season (`Ascendance of a Bookworm` 2019 vs `... 4` 2026). Requests
are cached for six hours and spaced out, since the search endpoint answers
"Too many requests" under bursts. If nothing matches or the search fails, the
title gets an empty `link` array.

A title is never dropped for waiting on the next episode: when AniList says
the next airing episode is `progress + 1` (the last one is already watched),
`link` stays `[]` and the entry carries the schedule:

```json
{
  "progress": 6,
  "link": [],
  "nextEpisode": { "episode": 7, "airingAt": 1795000000, "airingAtIso": "2026-11-18T12:26:40.000Z" }
}
```

`nextEpisode` is `null` when AniList has no upcoming episode scheduled.

## Auth

Registration and login live in `src/services/executables/auth-manager.ts`.

| Method | Path | Public | Notes |
| --- | --- | --- | --- |
| POST | `/auth/register` | yes | body `{ username, password, registrationKey }`, answers `201` |
| POST | `/auth/login` | yes | body `{ username, password }`, answers `200` |
| POST | `/auth/logout` | no | revokes the current token, answers `204` |
| GET | `/auth/me` | no | returns `{ user }` |

Every other route (`/get_*`) requires `Authorization: Bearer <token>` and
answers `401` without a valid key.

- **Passwords**: scrypt with a random 16-byte salt per user; the parameters and
  salt live inside the stored hash, so the cost can be raised later.
- **Tokens**: 32 random bytes, returned to the client once. The database keeps
  only their SHA-256, so a database leak does not leak usable keys.
- **Sessions**: expire after `SESSION_TTL_DAYS` (default 30) and are cleaned on
  login; logout deletes the single session row.
- **Database**: SQLite at `server/data/home-server.db` (gitignored), created on
  first boot.
- **Registration**: disabled when `REGISTRATION_KEY` is empty; the key is read
  from `.env` only, never from the repository.

## Projects catalog

`GET /projects` is the public portfolio endpoint. It serves the catalog stored
in SQLite; GitHub is never called during a request.

- Every **public** repository of the configured GitHub user (forks included) can
  opt in with a `portfolio.md` file at its root. Repositories without the file
  are ignored (and removed from the catalog if they had one before).
- The file is YAML frontmatter plus a Markdown body:

```md
---
name: Home Server
tagline: Un solo posto per casa
description: Dashboard personale per il Raspberry Pi.
highlight: 7 servizi · 3 piattaforme
stack:
  - frontend: [React Native]
  - backend: [Express]
  - database: [SQLite]
  - devops: [Docker, Linux]
languages: [TypeScript, JavaScript, Python]
types: [fullstack, devops]
priority: 10
status: active          # active | finished | paused
start_date: 2024-01
end_date: 2025-06
featured: true
cover: https://example.com/cover.png
live: https://example.com
draft: false
---

## Il problema

...

## Come funziona

...
```

- `name`, `description` and `live` fall back to GitHub metadata; `priority`
  defaults to `1000` and sorts ascending; `status` falls back to
  `archived → finished`; `draft: true` removes the project.
- `tagline` is the one-line text under the card title; `highlight` is a notable
  fact such as `Tirocinio · Milano` or `45k LOC · 56 stelle`. Both are optional.
- `stack` is a list of category mappings (`dati: [NumPy, pandas]`) or a single
  mapping; a flat list of strings is still accepted. The public API exposes
  `stack` as the grouped categories (`[{ category, technologies }]`); the flat
  list is internal, for the normalized SQLite tables.
- `languages` lists the programming languages (`TypeScript`, `JavaScript`,
  `Python`, …). If the stack contains a `linguaggi`/`languages` category, its
  technologies are merged into `languages` (explicit values first, then the
  category, without duplicates) and the category is removed from `stack`.
- `start_date` and `end_date` are editorial dates (`YYYY`, `YYYY-MM` or
  `YYYY-MM-DD`); leave `end_date` empty while the project is ongoing.
- `url` is the project link: absent, it is the repository root; a path such as
  `/blob/main/src/report.pdf` (or `/tree/main/src`) is appended to the
  repository URL; an absolute `http(s)` URL is used as-is.
- The body is split on `##` headings into `sections` (`{ id, title, markdown }`,
  `title: null` for the intro). Headings inside fenced code blocks are ignored.
- Sync runs at boot when the last success is older than 24h, then every 24h
  through `scheduledTask`; short-lived containers cannot skip it. A failed
  repository fetch keeps the previous row, a `404` removes it, and a failed
  repository list leaves the whole catalog untouched.
- `GET /projects` is public and cacheable (`public, max-age=300`) with
  `Access-Control-Allow-Origin: *`, so a portfolio on another origin can read
  it.
- `POST /projects/sync` is protected and forces a sync (useful after publishing
  a project).
- `GITHUB_TOKEN` is optional: it raises the 60 requests/hour limit of the
  unauthenticated GitHub API. The catalog lives in `server/data/projects.db`
  (`PROJECTS_DATABASE_PATH` moves it).

## Skills ratings

`GET /skills` is public and returns every **rated** technology (score not
`null`) from the project stacks and languages, keyed by slug. Unrated skills are
omitted. The authenticated `GET /skills/all` returns the full catalog, including
unrated skills, for the Home Server editor.

```json
{
  "python": {
    "name": "Python",
    "score": 5,
    "favourite": true,
    "description": "Backend e API, script e automazione."
  },
  "javascript": { "name": "JavaScript", "score": 4.5, "favourite": false, "description": "" },
  "p5.js": { "name": "p5.js", "score": null, "favourite": false, "description": "" }
}
```

- `score` is 1–5 in 0.5 steps, or `null` when not rated; `favourite` is a
  boolean.
- `description` is free text (trimmed, max 2000 characters, `""` when empty);
  `null` clears it.
- `POST /skills` is protected and accepts the same map shape. `score`,
  `favourite`, `description` and `name` are read: an unknown slug with a `name`
  creates a custom skill (e.g. Git, Prolog), and `name` can rename an existing
  one. Every entry is validated before anything is written; invalid scores,
  wrong types, too-long descriptions/names and unknown slugs without a name
  answer `400`. The response is the full updated catalog (unrated skills
  included).
- Ratings live in the `skills` table of `projects.db`. The skills themselves
  come from the normalized `stacks`/`languages` tables, so a new project adds
  new skills automatically; if a skill disappears and later returns, its rating
  is still there.
- `GET /skills` is cacheable (`public, max-age=60`) with
  `Access-Control-Allow-Origin: *`. CORS preflight is enabled for `/skills`,
  `/projects/sync` and the auth routes so the portfolio (on another origin) can
  log in, force a projects sync and save ratings with a Bearer token.

## Docker

```sh
cp .env.example .env
mkdir -p data
sudo chown -R 1000:1000 data   # the container runs as uid 1000 (node)
docker compose up -d --build
```

The compose file uses host networking so the API can bind loopback only
(`127.0.0.1:5000`, with Caddy in front) and reach the Foundry helper on
`127.0.0.1:5050`. Host networking also lets the container reach other host
loopback services, which is intentional here. SQLite lives in `server/data` and
must be writable by uid 1000; the container drops all Linux capabilities.

## Foundry control

The dashboard can show whether Foundry is online and start/restart it. The
container cannot manage host processes, so `server/host/foundry-control.mjs`
runs as a small systemd unit on the host (`server/host/foundry-control.service`).
It listens on `127.0.0.1:5050`, checks TCP port 30000 and restarts
`foundry-script.service` on request. Requests need
`Authorization: Bearer $FOUNDRY_CONTROL_TOKEN`; both processes read the token
from `server/.env`.

Install it once on the Raspberry:

```sh
sudo cp server/host/foundry-control.service /etc/systemd/system/
sudo cp server/host/foundry-control.sudoers /etc/sudoers.d/foundry-control
sudo chmod 440 /etc/sudoers.d/foundry-control
sudo visudo -cf /etc/sudoers.d/foundry-control
sudo systemctl daemon-reload
sudo systemctl enable --now foundry-control
```

The helper never opens, closes or reconfigures Foundry's port: it only checks
the port and restarts the systemd unit that owns the process. `/start` is a
no-op when Foundry is already listening, so it cannot drop live sessions; only
`/restart` restarts an online server.

The unit, sudoers file and paths assume the `alessandro` user with the repo at
`~/Desktop/home-server`; adjust them when deploying elsewhere.

## Behaviour notes

- Ports, routes and JSON shapes are the same as the Flask app, including the
  `-591` sentinel for metrics the host cannot provide.
- System metrics are real on both Linux and macOS: CPU usage, RAM and disk come
  from Node/`statfs`. On Linux the CPU temperature is read from
  `/sys/class/thermal/thermal_zone0/temp` (so it also works inside Docker),
  with `vcgencmd` as fallback. On macOS RAM is read from `vm_stat`, because
  `os.freemem()` counts only free pages and would report ~99% used; the CPU
  temperature keeps the `-591` sentinel because it needs privileged tools
  (`powermetrics`).
- `ram.*_mib` values are **GiB**, as in the Python code (the suffix is a legacy
  of the original implementation). Fixing the units would change the API, so it
  is left as-is on purpose.
- `AnilistManager` no longer throws at startup when the token is missing: the
  constructor stays alive and `GET /get_anime` answers `503` with a clear
  message. In Flask, a missing token prevented the whole server from booting.
- Scheduled tasks use `setInterval` with `unref()`, so a pending task never
  blocks shutdown; `registry.stop()` clears them on `SIGINT`/`SIGTERM`.
- CPU usage is sampled over 100 ms, since Node has no `psutil.cpu_percent()`.
- `/auth/login` and `/auth/register` are rate-limited per IP (10 requests per
  15 minutes, override with `AUTH_RATE_LIMIT_MAX`). Behind a reverse proxy set
  `TRUST_PROXY=1` so `req.ip` comes from `X-Forwarded-For`; leave it unset when
  the server is reachable directly, otherwise clients could spoof the header.
- `/projects` is rate-limited per IP (120 requests per 15 minutes, override
  with `PROJECTS_RATE_LIMIT_MAX`); the response is also cached for 5 minutes.
- The server listens on `0.0.0.0` by default. On a host with Caddy/nginx in
  front, run it with `HOST=127.0.0.1` so only the proxy can reach it.
- `REGISTRATION_KEY` must be a long random string when the server is public:
  empty disables registration, short values can be guessed.

## Endpoints

| Method | Path | Source |
| --- | --- | --- |
| GET | `/` | `templates/index.html` |
| GET | `/unsubscribe` | `templates/unsubscribe.html` |
| GET | `/admin` | `templates/admin.html` |
| GET | `/info` | plain text `Hello!.` |
| POST | `/auth/register` | AuthManager (public) |
| POST | `/auth/login` | AuthManager (public) |
| POST | `/auth/logout` | AuthManager |
| GET | `/auth/me` | AuthManager |
| GET | `/get_computer_info` | ComputerManager |
| GET | `/get_cpu_temperature` | ComputerManager |
| GET | `/get_memory_usage` | ComputerManager |
| GET | `/get_system_resource_info` | ComputerManager |
| GET | `/get_anime` | AnilistManager |
| POST | `/anime/media` | AnimeManager |
| POST | `/anime/embed` | AnimeManager |
| GET | `/anime/source` | AnimeManager |
| GET | `/anime/skip-times` | AnimeManager |
| POST | `/anime/rewatch` | AnilistManager |
| GET | `/foundry/status` | FoundryManager |
| POST | `/foundry/start` | FoundryManager |
| POST | `/foundry/restart` | FoundryManager |
| GET | `/projects` | ProjectsManager (public) |
| POST | `/projects/sync` | ProjectsManager |
| GET | `/skills` | SkillsManager (public, rated only) |
| GET | `/skills/all` | SkillsManager |
| POST | `/skills` | SkillsManager |

Every row below `/admin` except the public routes (`/auth/login`,
`/auth/register`, `/anilist/oauth/callback`, `GET /projects` and `GET /skills`)
requires `Authorization: Bearer <token>`; the three HTML pages (`/`,
`/unsubscribe`, `/admin`) stay public.

## TypeScript

Everything under `src/` is TypeScript with `strict` enabled; there is no
JavaScript source left. `tsx` runs the sources in development, `npm run build`
emits `dist/*.js`, and the loader accepts both extensions so the same code boots
from either place.

`npm run typecheck` checks `src/` only; tests run through `tsx`, which strips
types without type-checking them.
