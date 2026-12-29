# Saving

> client/Studio/studioSaving.js

There is no save button. A song saves as it changes, whole, over the version this screen last saw, and the server numbers the versions. That number is how two screens with the same song open find out about each other. Nothing tries to merge two people's edits: when both have changed the song, someone picks whose stays, and the other isn't gone, since undo still has it.

Phones never meet this. They send presses, pads and takes to the studio, and the studio makes the change, so there is one song being edited however many are playing.

## One save at a time

- a change made while a save is on its way waits for it, and goes over the version it brings back // sent at once, it would carry the old number, and the screen would be told it conflicts with itself
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then (shelf.answering = Bun.sleep(30)) then screen.flush() captures first then (screen.song.bpm = 123) then await screen.flush() then shelf.sent.length captures during then await first then await on.waitFor(() => screen.record._v === 3) -> during === 1 && shelf.sent.map(save => save._v).join() === "1,2" && shelf.song.bpm === 123 && !screen.conflict

## Two screens changed the same song

- the second to save overwrites nothing, and is asked which to keep
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures desk then shelf.open(Subject.default) captures laptop then (desk.song.bpm = 90) then (laptop.song.bpm = 140) then await desk.flush() then await laptop.flush() then on.toasts("changed on another screen").length captures asked then await on.press("Use the other one") -> shelf.song.bpm === 90 && asked === 1 && !desk.conflict
- while the question is open, nothing more is sent, whatever else changes
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures desk then shelf.open(Subject.default) captures laptop then (desk.song.bpm = 90) then await desk.flush() then await laptop.flush() then (laptop.song.bpm = 150) then await laptop.flush() then shelf.sent.length captures sent then await on.press("Use the other one") -> sent === 2
- a question sent away without an answer is asked again at the next save // left unanswered for good, nothing after it would be saved, and nothing would say so
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures desk then shelf.open(Subject.default) captures laptop then (desk.song.bpm = 90) then await desk.flush() then await laptop.flush() then await on.tapAway("changed on another screen") then (laptop.song.bpm = 150) then await laptop.flush() then on.toasts("changed on another screen").length captures asked then await on.press("Keep mine") -> asked === 1 && shelf.song.bpm === 150
- keeping this screen's saves it over the other
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures desk then shelf.open(Subject.default) captures laptop then (laptop.song.bpm = 140) then (desk.song.bpm = 90) then await desk.flush() then await laptop.flush() then await on.press("Keep mine") then (laptop.song.bpm = 141) then await laptop.flush() -> shelf.song.bpm === 141 && !laptop.conflict
- taking the other's puts it on this screen, over its version, and undo brings this screen's back
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures desk then shelf.open(Subject.default) captures laptop then (desk.song.bpm = 90) then (laptop.song.bpm = 140) then await desk.flush() then await laptop.flush() then await on.press("Use the other one") -> laptop.song.bpm === 90 && laptop.record._v === 2 && laptop.history.undo(laptop.song).bpm === 140

## A save that fails

- it is said once, tried again without being asked, and the word taken back when one gets through
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then (screen.song.bpm = 90) then (shelf.broken = true) then await screen.flush() then Boolean(screen.saveTimer) captures again then await on.waitFor(() => screen.saveFailed.isOpen) then await screen.flush() then on.toasts("Couldn't save").map(toast => toast.textContent.includes("×")).join() captures said then (shelf.broken = false) then Boolean(screen.saveFailed) captures warned then await screen.flush() -> again === true && said === "false" && warned === true && shelf.song.bpm === 90 && !screen.saveTimer && !screen.saveFailed

## Leaving the page

- a page that's hidden saves at once // so the last edits aren't lost if it never comes back
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then screen.wireSaving() then (screen.song.bpm = 90) then screen.save() then Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }) then document.dispatchEvent(new Event("visibilitychange")) then await Bun.sleep(20) then delete document.visibilityState -> shelf.song.bpm === 90 && shelf.sent.length === 1
- a page that closes sends what isn't saved yet in a request that outlives it, still numbered, so it can't overwrite another screen
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then screen.wireSaving() then (screen.song.bpm = 90) then screen.save() then window.dispatchEvent(new Event("pagehide")) then await Bun.sleep(20) -> shelf.sent.length === 1 && shelf.sent[0].keepalive === true && shelf.sent[0]._v === 1 && shelf.song.bpm === 90
- closing with nothing unsaved sends nothing
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then screen.wireSaving() then window.dispatchEvent(new Event("pagehide")) then await Bun.sleep(20) -> shelf.sent.length === 0
- a song too long for such a request isn't tried // browsers refuse one over 64 kilobytes, so the last moment's changes to a long song can be lost when its page is closed outright
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.library() captures shelf then shelf.open(Subject.default) captures screen then screen.wireSaving() then (screen.song.lyrics = "la".repeat(32000)) then screen.save() then window.dispatchEvent(new Event("pagehide")) then await Bun.sleep(20) -> shelf.sent.length === 0
