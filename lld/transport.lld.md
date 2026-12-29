# Transport

> client/engine/Engine.js

Two clocks run a song. The page's own timers are late whenever the page is busy, so they only decide when to look ahead; the audio clock, which is never late, decides when each step sounds. Everything below follows from sound being handed over before it's heard: what is queued has to be taken back at a stop, and what is heard now is not what was scheduled last.

## Steps are queued a quarter of a second before they sound

- what falls in the next quarter second is queued, and no more // enough to ride out a busy moment on the page
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() then engine.setSong(on.song([on.notes([0])])) then await engine.play(0) then engine.timeline.map(entry => entry.time) captures queued then engine.nextTime captures next then engine.stop() -> queued.length === 2 && queued.every(time => time < 0.25) && next >= 0.25
- after a stall longer than what was queued, the song goes on from the step it had reached, rather than rushing through the ones it missed
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then engine.setSong(on.song([on.notes([0])])) then await engine.play(0) then engine.nextStep captures reached then (heard.at(-1).currentTime = 5) then engine.tick() then engine.timeline.find(entry => entry.step === reached) captures resumed then engine.stop() -> resumed.time >= 5
- the playhead is the step being heard, held back by however long the speakers take
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then engine.setSong(on.song([on.notes([0])])) then await engine.play(0) then (heard.at(-1).outputLatency = 0.1) then on.listen(engine, 0.5) then (heard.at(-1).currentTime = 0.41) then engine.currentStep() captures step then engine.stop() -> Math.abs(step - 2) < 0.01
- something that can't play is reported, and the rest of the song plays on
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() then engine.setSong(on.song([on.notes([0])])) then on.said(engine, "trouble") captures troubles then (engine.context.createOscillator = () => { throw new Error("no sound"); }) then await engine.play(0) then on.listen(engine, 1) then engine.playing captures playing then engine.nextStep captures reached then engine.stop() -> troubles.length === 1 && playing === true && reached > 8

## The loop

**module:** `client/engine/schedule.js`

- the step after the loop's last is its first, and is marked as a jump
  - new Array() captures start then Subject.nextStep({ loop: { on: true, start: 1, end: 2 } }, 31, 8) captures wrapped then Subject.nextStep({ loop: { on: true, start: 1, end: 2 } }, 5, 8) captures onward then Subject.nextStep({ loop: { on: false, start: 1, end: 2 } }, 31, 8) captures off -> wrapped.step === 16 && wrapped.jumped === true && onward.step === 6 && onward.jumped === false && off.step === 32
- a recording already under way is joined partway in when playback jumps into it, by starting there or by looping
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then on.song([on.mic({ start: 1, length: 2, audio: { id: "a", trim: 0 } })]) captures song then Subject.audioAt(song, 20, true) captures joined then Subject.audioAt(song, 20) captures passing then Subject.audioAt(song, 16) captures begun -> joined.length === 1 && joined[0].offsetSteps === 4 && joined[0].steps === 28 && passing.length === 0 && begun[0].offsetSteps === 0
- a loop with no bars in it is no loop
  - new Array() captures start then Subject.nextStep({ loop: { on: true, start: 2, end: 2 } }, 31, 8) captures next -> next.step === 32 && next.jumped === false

## Where the song ends

- playing stops after the last clip, or at the end of a loop that reaches past it // so a loop drawn over empty bars still goes round
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then engine.setSong(on.song([on.notes([0])])) then engine.end captures plain then engine.setSong(on.song([on.notes([0])], { loop: { on: true, start: 0, end: 6 } })) then engine.end captures looped then engine.setSong(on.song([on.notes([0])], { loop: { on: false, start: 0, end: 6 } })) then engine.end captures off -> plain === 4 && looped === 6 && off === 4

## Which time round the loop

- the pass counted is the one being heard, not the one already queued // re-recording clears the loop at the first note of each pass, so a pass counted early would wipe the end of the one before
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then engine.setSong(on.song([on.notes([0])], { loop: { on: true, start: 0, end: 1 } })) then await engine.play(0) then on.listen(engine, 2) then engine.pass captures queued then engine.currentPass() captures before then on.listen(engine, 2.2) then engine.currentPass() captures after then engine.stop() -> queued === 1 && before === 0 && after === 1

## Stopping takes back what was queued

- everything handed over is silenced at once
  - new Subject() captures engine then new Array() captures levels then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() then on.notes([0]) captures track then engine.setSong(on.song([track])) then await engine.play(0) then (engine.buses.get(track.id).gain.setTargetAtTime = level => levels.push(level)) then engine.stop() -> levels.join() === "0" && engine.buses.size === 0
- a note held down by hand plays on, since it never went through what a stop silences
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() then on.notes([]) captures track then engine.setSong(on.song([track])) then await engine.play(0) then engine.press("a", track.id, 60) then engine.buses.has(track.id) captures shared then engine.stop() then engine.held.has("a") captures ringing then engine.release("a") -> shared === false && ringing === true
- a stop on the way to playing again says so // a stop ends a recording, and one that only moves the playhead must not
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() then engine.setSong(on.song([on.notes([0])])) then on.said(engine, "stop") captures stops then await engine.play(0) then await engine.play(16) then engine.stop() -> stops.map(stop => stop.restart).join() === "true,false"

## The count-in comes before the song

- a bar of clicks counts four down to one with the playhead waiting, and the song's first step falls on the beat after it
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then engine.setSong(on.song([on.notes([0])])) then await engine.play(16, { countIn: true }) then on.listen(engine, 0.1) then [engine.countInBeat(), engine.currentStep(), engine.timeline.length] captures first then on.listen(engine, 1.7) then engine.countInBeat() captures last then on.listen(engine, 2.2) then [engine.countInBeat(), engine.timeline[0].step, engine.timeline[0].time] captures song then engine.stop() -> first.join() === "4,16,0" && last === 1 && song[0] === null && song[1] === 16 && Math.abs(song[2] - 2.06) < 0.0001

## How much sound the computer keeps queued

A busy computer crackles when it runs out of sound to play, and a deep queue rides that out. But a deep queue also puts what you hear of your own microphone behind what you sing. No one setting is right for both, and an audio context's is fixed when it's made, so the engine makes a new one when the need changes.

- the queue is deep to listen, and shallow while recording or while a microphone track is armed or heard // it is shallow from the moment a track is armed, so a take never begins on a context swapped in a moment earlier
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then on.mic() captures voice then engine.setSong(on.song([voice])) then engine.context.latencyHint captures listening then (voice.armed = true) then engine.routeInputs() then engine.context.latencyHint captures armed then (voice.armed = false) then (voice.monitor = true) then engine.routeInputs() then engine.context.latencyHint captures monitored then (voice.monitor = false) then engine.setRecording(true) then engine.context.latencyHint captures recording then engine.setRecording(false) -> [listening, armed, monitored, recording, engine.context.latencyHint].join() === "playback,balanced,balanced,balanced,playback"
- the song plays on across the swap from where it was, and the old context is let go
  - new Subject() captures engine then await import(process.cwd() + "/lld/standIns.js") captures on then on.audio() captures heard then engine.setSong(on.song([on.notes([0])])) then on.said(engine, "stop") captures stops then await engine.play(0) then on.listen(engine, 1) then Math.floor(engine.currentStep()) captures step then await engine.setRecording(true) then [engine.playing, engine.position, heard.length, heard[0].closed].join() captures after then stops.map(stop => stop.restart).join() captures said then engine.stop() -> after === `true,${step},2,true` && said === "true"
