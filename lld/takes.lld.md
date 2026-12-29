# Takes

> client/engine/takes.js

A recording is never changed once it's saved. What a clip holds is which recording it plays and how far into it to start, its trim, so trimming, splitting and picking another take are all moves of that number, and any of them can be undone or taken further back later. The nightly backup leans on the same rule: it keeps [one copy of a recording](backups.lld.md) for every night.

## A loop is one recording, not one for each pass

The recorder runs straight through while the loop goes round, so what comes back is one recording holding every pass.

- each pass is a take that shares the recording and starts a loop's length further into it
  - new Array() captures start then Subject.loopTakes({ id: "a", trim: 0.5, duration: 8.5, loopSeconds: 4 }) captures takes -> takes.map(take => take.id + take.trim).join() === "a0.5,a4.5"
- a last pass shorter than half the loop is a stop, not a take
  - new Array() captures start then Subject.loopTakes({ id: "a", trim: 0, duration: 5.9, loopSeconds: 4 }) captures short then Subject.loopTakes({ id: "a", trim: 0, duration: 6, loopSeconds: 4 }) captures long -> short.length === 1 && long.length === 2
- the only pass is kept however short it is
  - new Array() captures start then Subject.loopTakes({ id: "a", trim: 0, duration: 1, loopSeconds: 4 }) captures takes -> takes.length === 1 && takes[0].full === false
- the take heard first is the last one that went all the way round, not the last one started
  - new Array() captures start then Subject.lastFullTake([{ full: true }, { full: true }, { full: false }]) captures whole then Subject.lastFullTake([{ full: false }]) captures only -> whole === 1 && only === 0
- the take a clip plays is told by where it starts, since every take of a loop is the same recording
  - new Array() captures start then [{ id: "a", trim: 0 }, { id: "a", trim: 4 }] captures takes -> Subject.takeIndex({ takes, audio: { id: "a", trim: 4 } }) === 1 && Subject.takeIndex({ audio: { id: "a", trim: 4 } }) === -1

## What a loop leaves behind

**module:** `client/Studio/studioRecording.js`

- stacking keeps every pass to pick from; re-recording keeps only the one you hear
  - new Array() captures start then ({ songAt: 0, latency: 0, loop: { on: true, start: 0, end: 2 } }) captures where then ({ buffer: { duration: 12 }, startTime: 0 }) captures recording then Subject.default.placeRecording.call({ barSeconds: 2 }, "a", recording, { ...where, mode: "stack" }) captures stacked then Subject.default.placeRecording.call({ barSeconds: 2 }, "a", recording, { ...where, mode: "replace" }) captures replaced -> stacked.passes.length === 3 && stacked.audio.trim === 8 && replaced.passes === undefined && replaced.audio.trim === 8

## A new take never lands on an old one

**module:** `client/Studio/studioRecording.js`

- where the track already has a clip, the take goes on a track of its own just below, listening to the same input
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then on.mic({ start: 0, length: 2, audio: { id: "old", trim: 0 } }) captures voice then on.song([Object.assign(voice, { input: { channel: 1 } }), on.notes([0])]) captures song then Object.assign(Object.create(Subject.default), { song, barSeconds: 2, engine: { buffers: new Map() }, change: edit => edit(song) }) captures studio then await studio.saveTakes([{ id: "new", trackId: voice.id, buffer: { duration: 4 }, startTime: 0 }], { start: 0, songAt: 0, latency: 0 }) -> song.tracks.length === 3 && voice.clips[0].audio.id === "old" && song.tracks[1].clips[0].audio.id === "new" && song.tracks[1].input.channel === 1
- a take that can't be saved to the computer is kept on the page and offered again, and the ones that could be are in the song
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then on.mic() captures lead then on.mic() captures harmony then on.song([lead, harmony]) captures song then (globalThis.fetch = async () => new Response("", { status: 500 })) captures down then Object.assign(Object.create(Subject.default), { song, barSeconds: 2, engine: { buffers: new Map() }, change: edit => edit(song) }) captures studio then ({ duration: 2, numberOfChannels: 1, length: 8, sampleRate: 4, getChannelData: () => new Float32Array(8) }) captures buffer then await studio.saveTakes([{ trackId: lead.id, buffer, startTime: 0 }, { id: "ok", trackId: harmony.id, buffer, startTime: 0 }], { start: 0, songAt: 0, latency: 0 }) then harmony.clips.length captures landed then (globalThis.fetch = async () => Response.json({ id: "late" })) captures up then await on.press("Try again") then await on.waitFor(() => lead.clips.length) -> landed === 1 && lead.clips.length === 1 && lead.clips[0].audio.id === "late"

## Trimming keeps the sound where it was in the song

**module:** `client/engine/song.js`

Moving a clip's start uncovers or hides what it holds; it never slides it against the beat.

- a recording starts as much further in as its clip starts later, and every take moves with it // so picking another take after a trim still lines up
  - new Array() captures start then Subject.createClip({ start: 2, length: 2, audio: { id: "a", trim: 2.5 }, takes: [{ id: "a", trim: 2.5 }, { id: "a", trim: 10.5 }] }) captures clip then Subject.trimStart(clip, 3, 2) -> clip.audio.trim === 4.5 && clip.takes.map(take => take.trim).join() === "4.5,12.5" && clip.start + clip.length === 4
- it can be pulled back again, only as far as every take has sound
  - new Array() captures start then Subject.createClip({ start: 3, length: 1, audio: { id: "a", trim: 6.5 }, takes: [{ id: "a", trim: 2.5 }, { id: "a", trim: 6.5 }] }) captures clip then Subject.trimStart(clip, 1, 2) captures past then Subject.trimStart(clip, 2, 2) captures back -> past === false && back === true && clip.audio.trim === 4.5
- a note stays on its beat, and one cut through keeps the part that's left
  - new Array() captures start then Subject.createClip({ start: 0, length: 2, notes: [{ step: 4, pitch: 60, length: 2 }, { step: 14, pitch: 64, length: 4 }, { step: 20, pitch: 62, length: 1 }] }) captures clip then Subject.trimStart(clip, 1, 2) -> clip.notes.map(note => [note.pitch, note.step, note.length].join(":")).join() === "64:0:2,62:4:1"

## Two halves of a split play what the whole did

**module:** `client/engine/song.js`

- the second half carries on in the recording where the first leaves off, and the notes go to the half they start in
  - new Array() captures start then Subject.createClip({ start: 1, length: 3, audio: { id: "a", trim: 1 }, notes: [{ step: 2, pitch: 60, length: 1 }, { step: 30, pitch: 62, length: 4 }] }) captures clip then Subject.createTrack({ clips: [clip] }) captures track then Subject.splitClip(track, clip, 2, 2) captures second -> track.clips.length === 2 && clip.length === 1 && second.start === 2 && second.length === 2 && second.audio.trim === 3 && clip.notes.length === 1 && second.notes[0].step === 14
- the fades stay at the ends they were on, so none is heard at the cut
  - new Array() captures start then Subject.createClip({ start: 0, length: 4, fadeIn: 0.5, fadeOut: 1 }) captures clip then Subject.createTrack({ clips: [clip] }) captures track then Subject.splitClip(track, clip, 2, 2) captures second -> clip.fadeIn === 0.5 && clip.fadeOut === 0 && second.fadeIn === 0 && second.fadeOut === 1
- a crossfade goes with the end it was on // the first half would otherwise sound on past the cut, over the second
  - new Array() captures start then Subject.createClip({ start: 0, length: 4, audio: { id: "a", trim: 0 }, crossOut: 1 }) captures clip then Subject.createTrack({ clips: [clip] }) captures track then Subject.splitClip(track, clip, 2, 2) captures second -> clip.crossOut === undefined && second.crossOut === 1

## A take sung into a phone

The phone has its own clock and hears where the song is over the Wi-Fi, so it can only say how far into its recording the song's first step fell.

- the take starts on the bar the singer came in at, trimmed so the recording and the song line up
  - new Array() captures start then Subject.placeTake({ zeroOffset: -3, duration: 12, firstStep: 33, barSeconds: 2 }) captures placed -> placed.start === 2 && placed.trim === 1 && placed.length === 6
- a recording that began partway through that bar starts on the next one it covers // a clip starts on a bar, and there is no sound to fill the front of this one
  - new Array() captures start then Subject.placeTake({ zeroOffset: -5, duration: 10, firstStep: 32, barSeconds: 2 }) captures placed -> placed.start === 3 && placed.trim === 1
- a take that can't be lined up is refused, not placed at a guess
  - new Array() captures start then Subject.placeTake({ zeroOffset: -1e15, duration: 5, firstStep: 0, barSeconds: 2 }) captures far then Subject.placeTake({ zeroOffset: 0, duration: 5, barSeconds: 2 }) captures unsaid then Subject.placeTake({ zeroOffset: 9, duration: 5, firstStep: 0, barSeconds: 2 }) captures over -> far === null && unsaid === null && over === null
- the phone goes by the middle of what it heard, not the average // a few messages held up by the Wi-Fi would drag an average late
  - new Array() captures start then Subject.median([1.01, 1.03, 1, 9]) captures even then Subject.median([5, 1, 2]) captures odd -> Math.abs(even - 1.02) < 0.0001 && odd === 2 && Subject.median([]) === null
