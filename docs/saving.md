# Saving and backups

This page covers how songs are saved, getting one out as a WAV or a file to share, and backing everything up.

## Saving

There's no save button. Changes save as you go, and again whenever the page is hidden. A save that fails says so and tries again. If the page closes before the last changes could be saved, the browser keeps them, and they're saved the next time you open the song there.

If the same song is open on two screens and both change it, the studio asks which version to keep rather than overwriting either. Tap the question away and it's asked again at the next change.

## Getting a song out

The download button in the studio saves the song as:

- **A WAV**, to listen to anywhere: the whole song mixed, with its effects, lines and fades. Tracks played by [hardware over MIDI](gear.md#midi-out) are silent in it unless you recorded them back.
- **A song file** (`.adawable`), to open on another computer: the music, the words, and every recording and take, in one file. **Open a song file** on the song list brings one in.

## Backups

**Backup**, on the song list, keeps everything: every song, album, sound and recording.

![The Backup menu: download a backup now, restore from one, and the last two nights' backups with their sizes](backups.png)

- **Download a backup now** gives you one `.adawable-backup` file.
- **Restore from a backup** adds what's missing. Nothing already in the studio is changed or removed, so restoring twice, or onto a studio with songs of its own, is safe.

### Every night

The studio also saves a backup by itself each night, and lists it in the same menu to download as the same single file.

- It runs at 3 in the morning unless [you set another hour](getting-started.md#options). If the computer was asleep, it runs within the hour after it wakes.
- A night with nothing new since the last backup is skipped, even across restarts.
- The last seven are kept.

Each night is only a small snapshot of the songs, albums and sounds. Recordings never change once saved, so each is kept once beside the snapshots, as a hard link to the original. That costs no extra space, and still holds the sound if the original is deleted.

**The nightly backups are on the same drive as the songs.** Download one to somewhere else now and then, for the day the drive dies.
