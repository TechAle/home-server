---
name: Home Server
tagline: Backend TypeScript e due app, su un Raspberry in casa
description: Ecosistema personale su un Raspberry Pi, con backend Node.js in TypeScript, servizi che si caricano da soli, API REST e due app, macOS e Android. Include download e player degli anime, metriche, notifiche e controllo di Foundry.
highlight: Servizi dinamici · 2 app · Docker
stack:
  linguaggi: [TypeScript, JavaScript, Python]
  frontend: [React, React Native]
  desktop: [React Native (macOS)]
  backend: [Node.js, Flask]
  database: [SQLite]
  devops: [Docker, GitHub Actions, Linux]
types: [fullstack, mobile, backend, devops, api]
priority: 1
status: active
start_date: 2025-05
end_date:
featured: true
---

Un backend che si amministra da solo e due app, su un Raspberry Pi in casa, con API, database, download, player e notifiche in un unico posto.

## Contesto

Nel server di casa, un Raspberry Pi, convivevano già diversi servizi: metriche di sistema, la lista anime, i download, le notifiche, Foundry. Ognuno aveva la sua porta, il suo terminale o il suo browser. Volevo un'unica app, sullo stesso dispositivo, che mostrasse lo stato delle cose e permettesse di guardare un episodio senza accendere il computer.

I vincoli erano quelli di un home server: poca RAM, niente cloud, dati che restano in casa e due app molto diverse, macOS e Android. Il progetto è cresciuto per strati: prima il backend Python, poi la riscrittura in TypeScript, poi l'app React Native e, da ultimo, il catalogo progetti che stai leggendo.

## Il mio ruolo

Progetto personale, progettato e scritto interamente da me: architettura, codice del client e del server, e i test che vengono eseguiti automaticamente dopo ogni push.

## Screenshot

<table>
  <tr>
    <td><img src="https://raw.githubusercontent.com/TechAle/home-server/main/docs/screenshots/dashboard.jpg" alt="Dashboard con stato dei servizi" width="430"></td>
    <td><img src="https://raw.githubusercontent.com/TechAle/home-server/main/docs/screenshots/anilist.jpg" alt="Lista anime con prossimo episodio" width="430"></td>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/TechAle/home-server/main/docs/screenshots/raspberry.jpg" alt="Metriche del server" width="430"></td>
    <td><img src="https://raw.githubusercontent.com/TechAle/home-server/main/docs/screenshots/login-dark.jpg" alt="Accesso, tema scuro" width="430"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="https://raw.githubusercontent.com/TechAle/home-server/main/docs/screenshots/login-light.jpg" alt="Accesso, tema chiaro" width="430"></td>
  </tr>
</table>

## Cosa fa

- **Dashboard**: stato dei servizi e metriche live del server (CPU, RAM, disco, temperatura), con refresh manuale.
- **Servizi dinamici**: il server trova e carica i servizi da solo, leggendo la cartella e i metadati dei metodi; aggiungere un servizio significa aggiungere un file, senza un registro centrale né import manuali da aggiornare.
- **Lista anime**: current, planning e rewatching; da qui apri e guardi un episodio, segni il visto, e i progressi si sincronizzano con l'API esterna di AniList.
- **Download**: risolve la pagina dell'episodio in un link temporaneo per scaricare il video, accoda il download sul dispositivo, mostra il progresso e riprende i job interrotti.
- **Player**: embed web per gli stream, file locale per i download; resume della posizione, skip intro/outro/recap, auto-next, libreria offline.
- **Notifiche**: controllo orario dei nuovi episodi e pubblicazione tramite un servizio di notifiche push, con test e configurazione dalla schermata Debug.
- **Foundry**: status, start e restart tramite un piccolo servizio sul Raspberry, senza dare privilegi al container.
- **Sicurezza**: password con scrypt, token di sessione salvati solo come hash, rate limit sul login e URL di download firmati.
- **API `/projects`**: legge tutti i miei repository GitHub, trova quelli che contengono un file di catalogo e ne estrae le informazioni principali, che il portfolio mostra da solo. La sincronizzazione gira una volta al giorno e salva tutto in SQLite.

File Server, Media e Backup sono schermate segnaposto: esistono nell'interfaccia, non hanno ancora endpoint.

## Architettura

È un monorepo con due progetti. `client/` è React Native bare, non Expo, perché servono macOS nativo e i download in background su Android. `server/` è Node.js + Express in TypeScript.

La parte che mi interessa di più è il loader. Il server scandisce `src/services/executables`, importa ogni modulo, istanzia la classe e legge i metadati che i decorator `route`, `scheduledTask` e `serverFunction` hanno attaccato ai metodi. La logica pura sta fuori da `executables/`, così il loader non la istanzia per sbaglio.

I dati stanno in SQLite in modalità WAL, che permette letture mentre si scrive: un database per utenti e sessioni, uno per il catalogo progetti. Le password usano scrypt con salt casuale; i token di sessione sono hash SHA-256, quindi un dump del database non espone chiavi utilizzabili. I file scaricati dal server usano URL firmati HMAC, perché un tag video non può mandare l'header `Authorization`.

Sul server gira Docker Compose con host networking: l'API ascolta solo su loopback, Caddy fa da reverse proxy con DuckDNS e un piccolo servizio systemd gestisce Foundry sul Raspberry. Il client persiste sessione, impostazioni, download e posizioni di riproduzione, così la libreria e il resume funzionano anche offline.

## Dal Flask a TypeScript

Il primo backend era Python + Flask: `flaskMain.py`, `services/Routes.py`, `Scheduled_Task.py`, `Server_Function.py` e `utils/ClassUtils.py`, che scandiva l'AST per trovare i metodi decorati prima di importare i moduli. Le rotte e le forme JSON erano già quelle attuali: `/get_anime`, `/get_computer_info`, `/get_cpu_temperature`, `/get_memory_usage`, `/get_system_resource_info`.

La riscrittura in TypeScript ha tenuto le stesse rotte e gli stessi payload, ma ha cambiato il modello: JavaScript non può ispezionare gli export senza importare il modulo, quindi il loader importa, istanzia e legge i metadati. Il vantaggio è un solo linguaggio tra client e server, tipi condivisi e un `await` unico al posto dei thread e dello scheduler Python.

La vecchia versione usava Flask, `requests`, `psutil` e `python-dotenv`. La migrazione non è stata un rewrite cieco: ho tenuto i contratti e riscritto l'interno, test alla mano.

## Scelte tecniche

- **React Native bare invece di Expo**: macOS nativo e downloader in background sono requisiti, non preferenze.
- **Embed web per gli stream, file locale per i download**: l'embed copre i player che non espongono un MP4 diretto; il file locale dà resume, skip e offline. Il player parla con React Native tramite un unico contratto di messaggi.
- **Animazioni sul native driver**: transform e opacity, niente width o layout sul thread JS; `useReducedMotion` rispetta le preferenze di sistema.
- **SQLite invece di un database esterno**: zero servizi da gestire sul Pi, WAL per le letture concorrenti, prepared statement.
- **Servizio separato per Foundry**: il container non deve avere privilegi sul Raspberry; un servizio systemd espone solo status, start e restart.
- **API `/projects` pubblica**: il portfolio consuma la mia stessa API, quindi lo schema è vincolato a essere utile davvero e non solo plausibile.

## Stato e limiti

Funzionano login, dashboard, metriche, lista anime, download, player, offline, notifiche, Foundry, Debug e l'API `/projects`. File Server, Media e Backup sono segnaposto: le schermate esistono, gli endpoint no, e preferisco dirlo invece di far finta.

Il progetto è attivo: la parte più recente è il catalogo progetti, nato per raccontare il resto.
