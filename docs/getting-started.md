# Getting started

This page covers running the studio on a computer at home: what it needs, starting it, its options, keeping it running, and where it keeps things.

## What you need

- [Bun](https://bun.sh) 1.3 or newer.
- Chrome or Edge on the studio computer, for MIDI and an audio interface.

## Starting it

```sh
git clone https://github.com/fatlard1993/adawable.git
cd adawable
bun install
bun run start    # http://localhost:8036
```

Open `http://localhost:8036` on the computer with the speakers. Phones and tablets join from the QR codes inside the app: see [Karaoke and phones](karaoke.md).

With the studio running, `bun run demo` adds a finished song, "Dino Stomp", with sections, timed lyrics and a cover, to try everything on. (`bun run demo --port <port>` when the studio isn't on 8036.)

![The song list: an album shelf with a unicorn on its cover, then four songs with drawn covers: a dinosaur, a cat, a slice of pizza and a space invader](song-list.png)

## The studio on a tablet

A tablet can run the studio itself, with the sound playing from the tablet. Open the address shown under any QR code, without the part after the port, and give the passcode once.

Safari and every iPad browser have no MIDI, and this hasn't been tried on a real iPad yet.

## Options

Put these after `bun run start`:

| Option | What it does | Without it |
| --- | --- | --- |
| `--port 8036` | the port the studio is on | 8036 |
| `--securePort 8037` | the secure port phones open, so they can use their microphones; `0` turns it off | 8037 |
| `--data <folder>` | where songs and everything else are kept | `~/.adawable` |
| `--passcode <yours>` | picks the family passcode | six digits, made up on the first run |
| `--allowHost studio.home` | more names the studio answers to, separated by commas | its own names only |
| `--backupHour 3` | the hour of the nightly backup, 0 to 23; `--backupHour=-1` turns it off | 3 |
| `--keepBackups 7` | how many nightly backups to keep | 7 |
| `--generateSeconds 300` | seconds of new sound ElevenLabs may make a day; `0` turns making off | 300 |

[Your network and the passcode](network.md) explains the passcode, the secure port and the names. [Saving and backups](saving.md) covers the backups, and [Sounds](sounds.md#making-sounds-from-words) the made ones.

## Keeping it running

`bun run service:enable` runs it in the background from login on: a systemd user unit on Linux, a launchd agent on a Mac.

| Command                   | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| `bun run service:status`  | says whether it's running                                     |
| `bun run service:logs`    | shows what it printed, the passcode included                  |
| `bun run service:reload`  | restarts it                                                   |
| `bun run deploy`          | rebuilds the app and restarts it, after pulling a new version |
| `bun run service:disable` | stops it and takes it out of login                            |

The service takes the same options, after `--`:

```sh
bunx vbc-service enable --port 8036 -- --backupHour 4 --allowHost studio.home
```

## Where things are kept

Everything is in `~/.adawable`, or the folder given with `--data`:

| File or folder   | What's in it                                     |
| ---------------- | ------------------------------------------------ |
| `songs.json`     | songs, albums and the sound library              |
| `audio/`         | recordings                                       |
| `backups/`       | the nightly backups                              |
| `certificate/`   | the secure port's certificate                    |
| `passcode`       | the family passcode                              |
| `cookie-secret`  | the secret that devices' cookies are signed with |
| `generated.json` | today's count of made sounds                     |

## What hasn't been tried

The tests run the logic against stand-ins for audio, sockets and the page. Nothing has been checked yet against a real browser's audio, a real phone, or real MIDI gear, so expect some rough edges on first contact with hardware. Made sounds, loops included, have been tried against ElevenLabs itself. [Issues](https://github.com/fatlard1993/adawable/issues) welcome.
