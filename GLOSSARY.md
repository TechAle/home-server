# Home Server

Monorepo for a home server and its React Native client. The domain language below
is the one the client uses for the anime player and local downloads.

## Language

**Player session**:
The module that owns playback progress, resume/save policy, **Skip segment**
selection, **Auto-skip** and **Auto-next** for one playback. It is not the player
view and not the WebView.
_Avoid_: player, video player, playback engine

**Playback position**:
The last saved point, in seconds, for a **Playback key**.
_Avoid_: timestamp, offset, currentTime

**Playback key**:
The local download id used as the key for a **Playback position** and for the
**Download job** lookup.
_Avoid_: resume key, video id, episode id

**Skip segment**:
An intro, outro or recap interval attached to a completed **Download job**.
_Avoid_: skip times, markers, chapters

**Auto-skip**:
The automatic seek past a **Skip segment**, at most once per segment kind per
**Player session**.
_Avoid_: auto seek, auto jump

**Auto-next**:
The transition to the next episode when the current one ends or its outro
**Skip segment** is skipped.
_Avoid_: autoplay, next up

**Download job**:
The persisted local episode download: status, bytes, file path, **Skip segment**
data and AniList context.
_Avoid_: download, task, transfer

**Episode plan**:
The resolved decision of what to play for an episode: a local file or a stream,
with the AniList context needed to render it and to advance.
_Avoid_: episode selection, stream, target
