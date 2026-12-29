# Undo

> client/engine/history.js

Undo keeps whole copies of the song rather than a list of changes to run backwards. Songs are small, and a copy can't drift from what it restores, so no edit has to know how to undo itself. Recordings aren't in the copies. The song only points at them, and [they never change](takes.lld.md).

## A copy is the song as it was

- what undo brings back is untouched by anything done to the song since // the song is edited in place, so a history holding the song itself would hold the edits too
  - new Subject() captures history then ({ tracks: [{ clips: ["verse"] }] }) captures song then history.record(song) then song.tracks[0].clips.push("chorus") then history.undo(song) captures back -> back.tracks[0].clips.join() === "verse"
- redo brings back what undo took away, untouched the same way
  - new Subject() captures history then history.record({ clips: ["verse"] }) then ({ clips: ["verse", "chorus"] }) captures song then history.undo(song) captures back then song.clips.push("outro") then history.redo(back) captures again -> again.clips.join() === "verse,chorus"
- with nothing to go back or forward to, the answer is nothing, and the song on screen stays
  - new Subject() captures history then history.undo({ bpm: 90 }) captures back then history.redo({ bpm: 90 }) captures again -> back === null && again === null && history.canUndo === false && history.canRedo === false

## A new change ends the redo

- after an undo, changing anything lets go of what was undone // redoing it would throw the new change away
  - new Subject() captures history then history.record({ bpm: 90 }) then history.undo({ bpm: 100 }) then history.record({ bpm: 90 }) then history.redo({ bpm: 120 }) captures again -> again === null

## A change that came to nothing was never made

The copy is taken before a change is tried, and some only find out then that they can't be done: a section already first asked to go earlier, a crossfade with no clip after it.

- withdrawing it takes back its undo, and gives back the redo it had cleared // otherwise the next undo would seem to do nothing, and a refused move would cost what could still be redone
  - new Subject() captures history then history.record({ bpm: 90 }) then history.undo({ bpm: 100 }) captures back then history.record(back) then history.withdraw() then history.canUndo captures undoable then history.redo(back) captures again -> undoable === false && again.bpm === 100

## The oldest go first

- the last hundred changes can be undone, and past that the oldest are let go
  - new Subject() captures history then Array.from({ length: 101 }, (_, bpm) => history.record({ bpm })) then Array.from({ length: 101 }, () => history.undo({})) captures back -> back[0].bpm === 100 && back[99].bpm === 1 && back[100] === null
