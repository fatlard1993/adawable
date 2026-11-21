# adawable

[![CI](https://github.com/fatlard1993/adawable/actions/workflows/ci.yml/badge.svg)](https://github.com/fatlard1993/adawable/actions/workflows/ci.yml)

A little music studio that runs in the browser, for making songs with whoever is around: family, friends, kids. Tracks of drums, synths and recordings laid out bar by bar, with karaoke, phones as microphones and drum pads, and room for real gear. It runs on one computer at home and everyone joins from the same Wi-Fi.

Built with [Bun](https://bun.sh), Web Audio and Web MIDI, on [@vanilla-bean/components](https://github.com/fatlard1993/vanilla-bean-components).

![The studio: Dino Stomp's drums, bass, chords and melody laid out bar by bar under named Intro, Verse and Chorus sections, with track controls on the left and the transport across the top](docs/studio.png)

## What's in it

- **Make music**: drum grids, a piano roll that only shows notes in the song's key, synthesized drums and synths (no samples to download), anything recorded (a voice, a guitar, the dog) playable as an instrument, and, with an ElevenLabs key, sounds, instruments, drum kits and loops made from a few words.
- **Build songs**: clips you drag, split, trim and fade; named sections you can loop, duplicate and move; volume, pan, reverb and echo lines drawn across the song; loop recording with stacked takes; beat dice and rolled-up song sketches; undo for everything.
- **Record**: from an audio interface, several mics at once, lossless and lined up to the beat, with a count-in, auto-tune and other voices, amp effects, and a tuner.
- **Sing and play together**: karaoke with lyrics that sweep in time; phones and tablets join by QR code to show the words, sing into their own mic, play drum pads, or record sounds out in the yard (kept on the phone until the Wi-Fi comes back).
- **Share and keep**: export a WAV, save a song with its recordings as one file, draw covers, collect songs into albums and play them through; back everything up in one file, with a backup saved by itself every night.
- **Arcade mode**: big buttons, the full studio's menus out of the way, nothing deleted for good, and a song builder that walks anyone through making a whole song one part at a time.
- **Gear**: MIDI keyboards and pads (a Novation Circuit plays, records and follows the tempo), MIDI out to hardware synths.

<p>
	<img src="docs/song-list.png" alt="The song list: an album shelf with a unicorn-covered record, and three song cards with drawn covers of a dinosaur, a cat and a pizza" width="49%" />
	<img src="docs/album.png" alt="An album page: its cover beside a track list of three songs with play, reorder and remove buttons" width="49%" />
</p>

![Three phone screens: the karaoke view with the song's cover, words and a remote; eight big drum pads from the song's kit; and the field recorder with its big round record button](docs/phones.png)

## Getting started

You need [Bun](https://bun.sh) 1.3 or newer, and Chrome or Edge on the studio computer (MIDI and the audio input need them).

```sh
git clone https://github.com/fatlard1993/adawable.git
cd adawable
bun install
bun run dev      # http://localhost:8036, rebuilds as you edit
bun run start    # production
```

Open the studio at `http://localhost:8036` on the computer with the speakers. Phones and tablets join from the QR codes inside the app. A tablet can also run the studio itself: open the address shown under any QR code and give the passcode once (the sound then plays from the tablet; Safari and every iPad browser have no MIDI, and this hasn't been tried on a real iPad yet).

With the studio running, `bun run demo` adds a finished demo song ("Dino Stomp", with sections, timed lyrics and a cover) to try everything on.

Songs, albums and the sound library live in `~/.adawable/songs.json`, recordings in `~/.adawable/audio/`, nightly backups in `~/.adawable/backups/`, the phones' certificate in `~/.adawable/certificate/`, the family passcode in `~/.adawable/passcode` (and the secret device cookies are signed with, in `~/.adawable/cookie-secret`), and today's count of made sounds in `~/.adawable/generated.json`.

- `--generateSeconds 300` caps how many seconds of new sound ElevenLabs may make a day (see [Made sounds](#made-sounds)).
- `--backupHour 3` sets the hour of the nightly backup and `--keepBackups 7` how many to keep; `--backupHour=-1` turns them off.
- `--data <folder>` moves all of that, `--port` changes the port (8036), and `--securePort` the secure one phones open (8037; 0 turns it off).
- The server only answers to its own names: `localhost`, the machine's hostname (and `.local`), and its home-network addresses. Reaching it by another name (say a `studio.home` your router hands out) needs `--allowHost studio.home`. This stops a web page from pointing a name of its own at the studio.
- Other devices on the Wi-Fi need the family passcode once: a six-digit number made on the first run, printed when the server starts and shown under every QR code in the app (`--passcode <yours>` picks your own). QR codes carry it, so a scanned phone just opens. The computer running the studio never needs it. Anyone with the passcode can make, change and delete songs, so keep it in the family, and don't expose the studio to the internet. Wrong guesses are slowed to a few a minute. It listens on IPv4 only. The computer itself is trusted without the passcode, so don't put the studio behind a reverse proxy or tunnel on the same machine (Caddy, nginx, `tailscale serve`): everything would arrive from the computer itself and walk straight in.
- Phones and tablets are sent to one address, the secure one on the machine's home-network address, whichever link or name they used. What a browser remembers for a site (arcade mode, the field recorder's waiting sounds) is kept per address, so this keeps it in one place. If the router hands the computer a new address, those devices start fresh.
- `bun run service:enable` runs it in the background at login (a systemd user unit or a launchd agent).

> **Heads up:** the tests run the logic against stand-ins for audio, sockets and the page. Nothing has been checked yet against a real browser's audio, a real phone, or real MIDI gear, so expect some rough edges on first contact with hardware. Made sounds, loops included, have been tried against ElevenLabs itself. Issues welcome.

## Making a song

- **Tracks**: "Add track" for drums, a synth, or a microphone. Each track has its instrument, volume, mute (M) and solo (S); the track name opens its settings: color, pan, reverb and echo. Right-click a track (or hold it on a tablet) to duplicate or delete it.
- **Clips**: tap an empty spot on a drum or synth lane to make a clip, drag it to move it, drag its right edge to make it longer, Alt-drag to copy. Drag a clip's left edge to trim its start. Right-click (or hold) to split it at a bar, duplicate, fade or delete it; deleting offers Undo.
- **Recordings up close**: select a recording and its whole take opens below, zoomable (buttons, or Ctrl+scroll) down to single milliseconds. Drag the white edges to cut where it starts and stops, the corner squares to fade in and out, and the sound itself to slide it against the beat; Shift snaps to beats. Takes from a stacked loop are picked here too.
- **Notes**: a selected clip opens below. Drums are a grid of squares to tap; synths are a piano roll that only shows the notes in the song's scale, so everything sounds good together. Pick "Every note" for a full piano.
- **Fades**: right-click any clip, drums and synths too, to fade it in or out over a bar, or crossfade it into the clip right after: a recording keeps sounding past its end while it fades as the next fades in, so the two blend with no dip. The 🌊 button fades the whole song in at the start and out at the end, shown as ramps on the ruler, and the WAV export includes it.
- **Lines**: the 📈 button on a track picks a line to draw across the whole song right on its lane (volume, left/right, reverb or echo, each its own color): click to add a point, drag to move it, double-click to remove it. A guitar can swell into the chorus, the drums drop out for a bridge, a voice drift across the room or an echo bloom at the end of a line; they play live and in the WAV. Lines can be recorded too: while the studio records, moving a track's volume slider (or pan, reverb and echo in its settings) writes the moves into its lines, shown as they're drawn; a later pass replaces only what it touches. The volume line is the fader itself.
- **Loudness**: the strip under the note grid shows how hard each note hits. Drag a bar up for louder, down for softer, or sweep across to paint accents and crescendos; softer notes look fainter in the grid.
- **Tighten**: notes played live already land on the nearest sixteenth; the Tighten button in the note editor snaps a clip's notes further, to eighths or to beats, merging hits that land together.
- **Beat dice**: the Roll button in the note editor makes up a new part for the clip: a groove on drums, roots and fifths on a bass, chords on a pad or organ, a melody on anything else, always in the song's key. Undo brings the old notes back. "Roll a whole song" (in the Add track menu, or ticked when starting a new song) builds intro, verses, choruses and an outro with drums, bass, chords and a melody; sections that come back repeat their parts, and microphone tracks are kept.
- **Playing live**: the home row (A S D F G H J K) plays the selected track, Z and X change octave. With a scale picked, every key is in tune.
- **Recording**: select a track and press record (Ctrl+R). On a drum or synth track, the keys you play are written into clips; on a microphone track it records your voice from the start of the bar. Turn on the count-in (the hourglass) for four clicks and a big 4-3-2-1 before it starts, so everyone comes in together.
- **Loop recording**: with the loop on, a recording starts at the loop and keeps going round. "Loop: stack takes" makes each pass of a mic recording its own take, picked afterward in the takes panel (it switches while playing). "Loop: re-record" keeps only the latest pass, and on drum and synth tracks the first note of each pass clears what the loop held.
- **Loop**: drag across the bar numbers to set the yellow loop, and the loop button turns it on and off. Tap the bar numbers to move the playhead.
- **Sections**: the strip above the bar numbers names the parts of the song. Right-click it (or hold) to start a section (Verse, Chorus, Bridge), rename, loop or remove one, or rearrange the song by it: duplicate a section (a third chorus), move it earlier or later, or delete it with its music, and every track's clips, lines and lyrics come along; click a section to jump there, double-click to loop it. Rolled songs come labeled.
- **Zoom**: the magnifying glasses by Add track (or Ctrl+scroll) zoom the timeline from a whole song at a glance to wide bars for close work.
- **Karaoke**: the microphone button opens a sing-along screen. Write the lyrics, press Tap timing and tap (or press Enter) as each line starts while the song plays; after that the words sweep along in time, with the beat bouncing below. Record straight from it: with no microphone track armed, it makes a Singing track to record onto. "Phone or tablet" shows a QR code to scan (and the address, for a TV browser) on the same Wi-Fi: that screen shows the words full size and follows along whenever the studio plays the song, count-in and all. "Sing on this phone" turns the phone into a microphone: it asks who's singing, then Record my voice plays the song from the computer (count-in and all) while the phone records, and the take lands on that singer's own track, lined up with the song (nudge it in the waveform editor if it's a hair off). The phone only says the take is in once the studio confirms it; if the studio doesn't answer, it keeps the take and offers to send it again, and if the song never starts it stops recording and says why. Phones only lend their microphone to a secure page, so the server also runs one on port 8037 with a certificate of its own, made with openssl; the first visit shows a privacy warning to tap past. The Pads button there opens eight big pads that play any of the song's drum or synth tracks live through the studio (the kit and its sound pads on drums, eight notes up the song's scale on synths), recorded into the song when the studio is recording; several phones can jam at once. It has Play, Stop, Back to start and Record buttons too, so a singer can start their own take; the studio computer does the playing and recording, and needs to have been tapped once since it opened the song (browsers wait for a tap before making sound).
- **Undo**: Ctrl+Z and Ctrl+Shift+Z, for everything.
- **Saving**: changes save as you go, and again whenever the page is hidden; a save that fails tries again. If the same song is open on two screens and both change it, the studio asks which version to keep instead of overwriting either. The download button saves a WAV to listen to anywhere, or a song file (`.adawable`: the music, every recording and take, and the lyrics in one file) to open on another computer with "Open a song file" on the song list.

## Backups

The Backup button on the song list downloads everything (every song, album, sound and recording) as one `.adawable-backup` file, and restores one. Restoring only adds what's missing: nothing already in the studio is changed or removed, so restoring twice, or onto a studio with songs of its own, is safe.

The server also saves a backup by itself each night (3 AM unless set otherwise, or within the hour after the computer wakes if it was asleep), skips nights with nothing new since the last one (even across restarts), and keeps the last seven, listed in the same menu to download as the same single file. Each night is only a small snapshot of the songs, albums and sounds. Recordings never change once saved, so each one is kept just once beside the snapshots, as a hard link to the original: it costs no extra space and still holds the sound if the original is deleted. The backups live on the same drive, though, so download one to somewhere else now and then for a dead-disk day.

## Covers

Every song can have a cover: the palette button in the studio, or right-click a song card, opens a drawing board with crayons, brush sizes, backgrounds and stickers to stamp, with undo. The cover shows on the song list and in the corner of the karaoke screen, the TV one too. It's saved as strokes, so it stays small and sharp at any size. Arcade mode keeps covers on.

## Albums

"New album" on the song list starts one; albums sit on a shelf above the songs. An album has its own drawn cover and a track list: add songs, move them up and down, take them off. Play album plays every song start to finish, one after another, like a record. Deleting a song takes it off any album; deleting an album leaves its songs alone. The phone button on the album gives a QR code for a phone or tablet (or a TV): it shows each song's cover and lyrics karaoke-style under "Album · Song" as the album plays, with Previous, Play/Stop and Next buttons to run the concert from the couch.

## Field recorder

For sounds from anywhere: a dog's bark, a goat, a bucket drum out in the yard. The paw button in the studio opens the Sounds library with a QR code; scan it with a phone, say who's recording and what it is, and press Record. Each recording is saved on the phone first (in its browser storage) and sends itself to the studio whenever the Wi-Fi can carry it, retrying as the phone wanders back into range; one that already arrived is never sent twice. Keep the page open while out of range (a self-signed secure page can't reopen without the network); anything recorded stays on the phone either way and sends the next time it's open on Wi-Fi. In the studio, every sound in the library can be heard and dropped into the song at the playhead, or played as an instrument: "Play on keys" makes a track that plays it up and down the scale (tuned to the note it rings at, so it plays in key; a sound with no steady pitch, like a bark, plays as C), any synth track can pick it from the instrument list, and a drum track's settings can swap any drum for it (the bark on the snare). Quiet at the start of a recording is skipped, so pads land on the beat.

## Arcade mode

For picking up and playing: a party, a guest, a kid, anyone who wants a song without learning a studio. The gamepad button (top of the song list or the studio) turns on arcade mode in that browser: bigger buttons, drums and synths only (the song builder's singing step is the one way to add a microphone track), no settings, gear or file menus, and nothing that can be deleted for good (no deleting songs or tracks; everything else has undo, though leaving arcade mode reloads the page and starts the undo history fresh). Leaving it takes holding the lock button for two seconds, so a passing tap never does. Arcade mode guards against slips, not against someone who means harm: it lives in that browser, and anyone with the passcode can do anything from another one.

![Arcade mode building a synthwave song: the steps from the beat to singing across the top, the beat's Roll another, Play along and Listen buttons, a box to make the drums sound like "an 80s arcade", eight big drum pads, and the beat's drum grid below](docs/arcade.png)

In arcade mode, New song asks what kind of song to make: a dance party, a rock band, hip-hop, synthwave, something chill, spooky or silly, or a lullaby. Each sets the speed, the mood and the instruments, and marks out an intro, two verses, two choruses and an outro. A panel above the timeline then walks through the big parts in order: the beat, the bass, the chords, the verse tune, the chorus tune, and singing. Each part is made over a looping verse (or chorus): roll one with Surprise me, tap the squares, or press Play along and play it in on the big pads under the panel (or the computer keyboard, or MIDI gear). Beside Play along, "Add to it" layers what's played onto what's there and "Start over" replaces it each time round. On a studio with an ElevenLabs key, each part can also be made to sound like a few words: the beat gets a whole drum kit ("pots and pans"), and the bass, chords and tunes an instrument played in key ("a tuba"). Each kind of song suggests some to start from. Moving on copies the part into every section it belongs in, at the same place in each; a part that wasn't changed since isn't copied again, so changes to the copies stay. Skipping a part leaves nothing behind. Singing again replaces the last take; with no microphone, the step says so and can be skipped. Back goes to the step before, and each step, roll or change is one undo. At the end there's the whole song to play through and a cover to draw. The walk is saved with the song, so it picks up where you left off.

## Effects

Every track's settings have an amp: presets (Clean, Crunch, Rock, Fuzz, Dreamy, Megaphone) and knobs for drive, bass, middle, treble and chorus. Microphone tracks also get a voice (Auto-tune to the song's key and scale, Chipmunk, Monster, Robot). The tuner (guitar button in the top bar, or Tune up in a mic track's settings) listens to any channel of the interface: a big note and needle, guitar, bass, ukulele or violin strings with the one being tuned lit up, plain advice (loosen a little, tighten a little), and each string's note to play and tune by ear. Effects play live through the headphones button and in playback, never baked into the recording, so they can change any time; the WAV export includes them.

## Made sounds

Optional: with an [ElevenLabs](https://elevenlabs.io) key, the Sounds library (the paw button in the studio) makes sounds from words. The key stays on the studio computer: put it in `ELEVENLABS_API_KEY`, or in a file at `~/.config/elevenlabs/key` (under `$XDG_CONFIG_HOME` when that's set). With no key, or with `--generateSeconds 0`, none of this shows.

![The Sounds dialog: a box asking what it should sound like, with "a choir going ooh" typed in, buttons to make a sound, an instrument, a drum kit or a 4-bar loop, the seconds left today, and the library below it: a goat sneezing, a warm cello, a funky 4-bar loop, and a robot junkyard kit's hits, each with Add to song and Play on keys](docs/sounds.png)

Type what it should sound like, then pick what to make:

- **Sound**: a sound effect for the library, like a goat sneezing or a door slam, to drop in or put on a pad like any field recording.
- **Instrument**: one held note of whatever you describe (a warm cello, a kazoo, a choir going "ooh"), on a new track to play on keys, in tune with the song.
- **Drum kit**: eight hits in one style (a robot junkyard, pots and pans) on a new drum track's pads, kick to cowbell.
- **Loop**: a few bars composed at the song's tempo and in its key, dropped in at the playhead. A loop is 3 to 60 seconds, so the bar counts offered are the ones that fit the song's tempo (1 bar only on slow songs). The music model only roughly follows the tempo, so slide it against the beat in the waveform editor if it drifts.

Everything made lands in the library and keeps working with no key and no network: it backs up, travels in song files, and exports. Making is paid by the second, so words made before come back from the library free; asking for the very thing just made, again, right away, makes a new take instead. New sound is capped at 300 seconds a day (`--generateSeconds`), counted across restarts and starting over at the studio computer's midnight; asks that arrive at once can't spend past it between them. The Sounds library shows what's left. Making is open in arcade mode too, so a guest can spend the day's seconds; lower the cap if that matters. A sound restored from someone else's backup is kept, but asking for its words again makes a fresh one.

## Your gear

The plug button opens the gear settings, kept per computer. MIDI and the audio input need Chrome or Edge, opened at `localhost` or the secure address (browsers only allow them on a secure page). Browsers may report fewer channels than an interface has; the meters show what actually arrives.

- **Audio interface** (anything over USB): pick it as the input, and the meters show every channel it sends. Each microphone track picks its input (`In 1`, `In 1+2` for stereo), has a record dot to arm it, and headphones to hear it live through its effects. Arm several tracks and one press of record captures them all at once, lossless, lined up to the beat. If takes land late, raise the recording offset. Pick the interface as the output too, if the browser offers it.
- **MIDI in** (a Novation Circuit's pads, any keyboard): plays and records the selected track. Drum tracks understand the Circuit's drum notes and General MIDI kits.
- **MIDI out**: set a track's instrument to "MIDI out (Circuit)" and its notes play on the gear instead (channel in its settings: the Circuit listens on 1 and 2 for its synths and 10 for drums). Turn on the clock and the Circuit follows the tempo and starts and stops with the song. Its sound comes back through a microphone track, so record it to put it in the exported WAV.

## Code

- `client/engine/`: the sound and the song, plain functions and data, tested without a browser. `music.js` (scales, pitches), `song.js` (the song model: clips, sections, splits, trims, crossfades, rolled songs), `arrange.js` (moving sections with everything in them), `schedule.js` (what plays at each step), `instruments.js` (synthesized drums and synths, and recordings played as instruments), `Graph.js` (the mixer, wired through only the effects a track uses), `Engine.js` (live playback, MIDI out and clock, interface inputs, count-in), `automation.js`, `fades.js`, `songFade.js`, `takes.js`, `effects.js` (amp, tuner), `voice.js` (auto-tune and the other voices, as an AudioWorklet), `capture.js` (lossless recording), `midi.js`, `keyboard.js`, `dice.js`, `lyrics.js`, `quantize.js`, `songFile.js`, `render.js` and `wav.js` (export), `history.js` (undo).
- `client/Studio/`: the editor. `Studio` (the view: song state, undo, redraws), with its jobs in modules it takes on: `studioRecording`, `studioScreens` (phones and tablets), `studioSounds`, `studioGear`, `studioKeyboard`, `studioSaving`, `studioEdits`. Then `Guide` (arcade mode's song builder, over `engine/guide.js`), `Arrangement` (track headers and the timeline), `NoteEditor` (drum grid and piano roll), `AudioEditor` (a recording up close), `Transport` (the top bar), `sections.js`, `exporting.js`, `choices.js` (instrument and input lists), `Karaoke`, `TrackHeader`, `TrackSettings`, `GearDialog` and `Gear`, `SoundLibrary`, `TunerDialog`.
- `client/live/`: what the studio and album pages share with phones and tablets: `ScreenLink` (the room a phone joins), `phone.js` (QR codes and addresses), `KaraokeScreen`.
- Phone and tablet pages: `KaraokeView` (words, remote, phone mic), `PadsView`, `Field` (field recorder with on-phone storage). Also `SongList`, `Album`, `Cover`, `arcadeMode.js`, `unlock.js` (the passcode screen).
- `client/testing/`: the stand-ins tests use for Web Audio and the page.
- `scripts/`: `bun run demo` and the demo song it adds.
- `server/`: songs, albums and sounds through the app kit's `createStore`/`crudRoutes` (songs are versioned, so two screens can't silently overwrite each other), `audio.js` (recordings as files), `generate.js` (sounds, kits and loops made with ElevenLabs, cached and held to a daily budget), `backup.js` (backups, restores that only add, and the nightly schedule), `live.js` (a room per song or album that passes each screen's messages to the others, and the addresses phones open), `certificate.js` (the secure port's own certificate), `hosts.js` (answering only to this machine's names), `passcode.js` (the family passcode, and sending devices to one address).

## Developing

```sh
bun test         # the logic, against stand-ins for Web Audio and the page
bun run lint
bun run format
```

The pre-push hook (set up by `bun install`) and CI run the same lint, tests and build.

## License

[MIT](LICENSE)
