# Backups

> server/backup.js

Backups are taken without anyone asking, and restored by someone who has just lost something. So a night costs next to nothing, and a restore can't make things worse: it only ever adds.

## A restore only adds

- what is already here stays as it is, whatever the backup says, so restoring twice, or onto a studio with songs of its own, is safe
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ songs: { s1: { id: "s1", name: "Then", song: {} }, s2: { id: "s2", name: "Lost", song: {} } }, recordings: { goat: [1, 2, 3], take: [9] } }) captures then_ then await on.bytesOf(Subject.backupStream(then_)) captures buffer then await on.studio({ songs: { s1: { id: "s1", name: "Now", song: {} } }, recordings: { goat: [7] } }) captures now then await Subject.restoreBackup({ ...now, buffer }) captures first then await Subject.restoreBackup({ ...now, buffer }) captures again then await Bun.file(now.audioFolder + "/goat").bytes() captures goat then await Bun.file(now.audioFolder + "/take").bytes() captures take -> now.db.data.songs.s1.name === "Now" && now.db.data.songs.s2.name === "Lost" && goat.join() === "7" && take.join() === "9" && first.songs === 1 && again.songs === 0 && again.recordings === 0
- one record that can't be restored refuses the whole backup, before anything is written
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ songs: { s1: { id: "s1", name: "Fine", song: {} }, s2: { id: "s2", song: {} } }, recordings: { take: [1] } }) captures broken then await on.bytesOf(Subject.backupStream(broken)) captures buffer then await on.studio() captures now then await Subject.restoreBackup({ ...now, buffer }).catch(error => error.status) captures refusal -> refusal === 400 && Object.keys(now.db.data.songs).length === 0 && now.files().length === 0
- a backup cut short is refused, not restored as far as it goes
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ songs: { s1: { id: "s1", name: "Fine", song: {} } }, recordings: { take: [1, 2, 3, 4] } }) captures whole then await on.bytesOf(Subject.backupStream(whole)) captures bytes then await on.studio() captures now then await Subject.restoreBackup({ ...now, buffer: bytes.slice(0, -2).buffer }).catch(error => error.message) captures refusal -> refusal.includes("cut short") && Object.keys(now.db.data.songs).length === 0 && now.files().length === 0
- a made sound comes back without its claim to be what some words made // the same words asked for again are answered from the library, and a file from elsewhere can't vouch for what made it
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ sounds: { x1: { id: "x1", name: "Kick", audioId: "k1", key: "eleven:abc" }, x2: { id: "x2", name: "Goat", audioId: "g1", key: "phone-7" } } }) captures there then await on.bytesOf(Subject.backupStream(there)) captures buffer then await on.studio() captures now then await Subject.restoreBackup({ ...now, buffer }) -> now.db.data.sounds.x1.name === "Kick" && now.db.data.sounds.x1.key === undefined && now.db.data.sounds.x2.key === "phone-7"

## A backup each night

- it runs at its hour, or at the first chance after, once a day // a computer asleep at three still gets its backup when it wakes
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio() captures home then await on.night(Subject.nightlyBackups, home, 14, 2) captures early then await on.night(Subject.nightlyBackups, home, 14, 19) captures woke then (home.db.data.songs.s1 = { id: "s1", name: "New", song: {} }) then await home.db.write() then await on.night(Subject.nightlyBackups, home, 14, 20) captures again -> early === null && woke === "adawable-2026-11-14.adawable-backup" && again === null
- a night with nothing new is skipped, so the nights kept are ones that differ
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio() captures home then await on.night(Subject.nightlyBackups, home, 14) then await on.night(Subject.nightlyBackups, home, 15) captures quiet then (home.db.data.songs.s1 = { id: "s1", name: "New", song: {} }) then await home.db.write() then await on.night(Subject.nightlyBackups, home, 16) captures song then await Bun.write(home.audioFolder + "/take", "sound") then await on.night(Subject.nightlyBackups, home, 17) captures recording -> quiet === null && song !== null && recording !== null

## A recording is kept once, however many nights have it

A recording never changes once it's saved, so the nights can share one copy of it and hold only the songs, albums and sounds themselves.

- the copy is a link to the original, which costs no space, and is still there when the original is deleted
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ recordings: { take: [3, 1, 4] } }) captures home then await on.night(Subject.nightlyBackups, home, 14) captures name then home.linked("audio/take", "backups/recordings/take") captures linked then await Bun.file(home.audioFolder + "/take").delete() then await on.bytesOf(Subject.nightlyStream(home.backups, name)) captures buffer then await on.studio() captures now then await Subject.restoreBackup({ ...now, buffer }) then await Bun.file(now.audioFolder + "/take").bytes() captures take -> linked === true && take.join() === "3,1,4"
- past the number of nights kept the oldest goes, and with it only the recordings no other night has
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio({ recordings: { old: [1], both: [2] } }) captures home then await on.night(Subject.nightlyBackups, home, 14, 3, 1) captures first then await Bun.file(home.audioFolder + "/old").delete() then await on.night(Subject.nightlyBackups, home, 15, 3, 1) -> home.files("backups/recordings").join() === "both" && Subject.nightlyStream(home.backups, first) === null
