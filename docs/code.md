# Working on adawable

This page covers the code: where things are, running it while you change it, the tests, and how these docs and their pictures are made.

It's built with [Bun](https://bun.sh), Web Audio and Web MIDI, on [@vanilla-bean/components](https://github.com/fatlard1993/vanilla-bean-components).

## Running it

```sh
bun install
bun run dev      # http://localhost:8036, rebuilds as you edit
bun test         # the logic, against stand-ins for Web Audio and the page
bun run lld      # the design documents, and what they don't notice
bun run lint
bun run format
```

The dev server uses the same `~/.adawable` as the real one. Add `--data <folder>` to keep your songs out of it.

The pre-push hook, set up by `bun install`, runs lint and the tests. CI runs them too, and the build.

## The rules, and why

`lld/` holds design documents: what a part of the studio does, why it's that way, and a check under each claim that runs against the code. They are written for [lldtdd](https://fatlard1993.github.io/lldtdd/), and `bun test` runs every one.

| Document           | What it settles                                                                       |
| ------------------ | ------------------------------------------------------------------------------------- |
| `transport.lld.md` | the clock, the loop, stopping, the count-in, and how much sound is queued             |
| `takes.lld.md`     | what a take is, and why trimming, splitting and re-recording never change a recording |
| `undo.lld.md`      | what undo keeps, and when redo ends                                                   |
| `saving.lld.md`    | saving as you go, and two screens changing one song                                   |
| `backups.lld.md`   | the nightly backup, and a restore that only adds                                      |
| `passcode.lld.md`  | who is asked for it, and how guessing is slowed                                       |

Change the rule and its document in the same commit, and say there why. `bun run lld lld/takes.lld.md` runs one, and it takes one at a time: a second path is ignored. It also breaks the code in small ways and lists what no claim noticed, which is a question, not a failure. `lld/standIns.js` is what the claims run against in place of a browser, a disk of songs and a phone.

## Where things are

### The sound and the song

`client/engine/` is plain functions and data, tested without a browser.

| File | What it does |
| --- | --- |
| `music.js` | scales and pitches |
| `song.js` | the song model: clips, sections, splits, trims, crossfades, rolled songs |
| `arrange.js` | moving sections with everything in them |
| `schedule.js` | what plays at each step |
| `instruments.js` | synthesized drums and synths, and recordings played as instruments |
| `Graph.js` | the mixer, wired through only the effects a track uses |
| `Engine.js` | live playback, MIDI out and clock, interface inputs, count-in |
| `automation.js`, `fades.js`, `songFade.js` | lines and fades |
| `takes.js` | the passes of a loop recording |
| `effects.js` | the amp and the tuner |
| `voice.js` | auto-tune and the other voices, as an AudioWorklet |
| `capture.js` | lossless recording |
| `midi.js`, `keyboard.js` | playing from gear and from the computer's keys |
| `dice.js`, `guide.js` | rolled parts, and the steps of arcade mode's song builder |
| `lyrics.js`, `quantize.js` | words in time, and Tighten |
| `songFile.js`, `render.js`, `wav.js` | song files and WAV export |
| `history.js` | undo |

### The studio

`client/Studio/` is the editor. `Studio` is the view: the song's state, undo and redraws. Its jobs are in modules it takes on: `studioRecording`, `studioScreens` (phones and tablets), `studioSounds`, `studioGear`, `studioKeyboard`, `studioSaving` and `studioEdits`. Around it:

- `Arrangement`: the track headers and the timeline, with `TrackHeader` and `TrackSettings`.
- `NoteEditor`: the drum grid and piano roll. `AudioEditor`: a recording up close.
- `Transport`: the top bar.
- `Guide`: arcade mode's song builder, over `engine/guide.js`.
- `Karaoke`, `SoundLibrary`, `TunerDialog`, `GearDialog` and `Gear`.
- `sections.js`, `exporting.js`, and `choices.js` for the instrument and input lists.

### Phones and tablets

- `client/live/`: what the studio and album pages share with them. `ScreenLink` is the room a phone joins, `phone.js` the QR codes and addresses, `KaraokeScreen` the words.
- `KaraokeView`: the words, the remote and the phone's microphone. `PadsView`: the pads. `Field`: the field recorder, with its storage on the phone.

### The rest of the client

`SongList`, `Album` and `Cover`, `arcadeMode.js`, and `unlock.js`, the passcode screen. `client/testing/` has the stand-ins the tests use for Web Audio and the page.

### The server

`server/` keeps songs, albums and sounds with the app kit's `createStore` and `crudRoutes`. Songs are versioned, so two screens can't silently overwrite each other.

| File | What it does |
| --- | --- |
| `audio.js` | recordings, as files |
| `generate.js` | sounds, kits and loops made with ElevenLabs, kept and held to a daily budget |
| `backup.js` | backups, restores that only add, and the nightly schedule |
| `live.js` | a room per song or album, passing each screen's messages to the others, and the addresses phones open |
| `certificate.js` | the secure port's own certificate |
| `hosts.js` | answering only to this computer's names |
| `passcode.js` | the family passcode, and sending devices to one address |

## The docs

The README is the front page and `docs/` the reference, a file to an area. Both are also the site at [fatlard1993.github.io/adawable](https://fatlard1993.github.io/adawable/).

`bun run build:site` builds it into `site/build`, plain files that any web server can serve. `.github/workflows/site.yml` builds and publishes it on each push that changes the docs. The pages follow the order of the README's Learn more list.

Link between docs by their `.md` paths. Those work on GitHub, and the build points them at the site's pages. A link to a page, section or picture that is not there fails the build, and the tests run one.

### The pictures

`bun run screenshots` retakes every picture in `docs/`; `bun run screenshots studio gear` only those named. It needs Chrome, or `CHROME` set to where one is.

The pictures come from a throwaway studio of made-up songs, in a temporary folder. It never opens `~/.adawable`. The address, passcode and QR codes in them are made up, the sound and MIDI gear is pretend, and ElevenLabs is never asked. A shot that would show this computer's real address, name, user or passcode fails instead of being saved.
