# adawable

[![CI](https://github.com/fatlard1993/adawable/actions/workflows/ci.yml/badge.svg)](https://github.com/fatlard1993/adawable/actions/workflows/ci.yml)

A little music studio that runs in the browser, for making songs with whoever is around: family, friends, kids. It runs on one computer at home, and everyone joins from the same Wi-Fi.

<p align="center"><a href="https://fatlard1993.github.io/adawable/"><img src="docs/read-the-docs.svg" alt="Read the docs at fatlard1993.github.io/adawable" width="360"></a></p>

![The studio: Dino Stomp's drums, bass, chords, melody and Maya's voice laid out bar by bar under named Intro, Verse and Chorus sections, with the melody's piano roll open below](docs/studio.png)

## Why

Music software is mostly built for one person who already knows how to use it. The kid with a tune in their head, or the friend who can sing but not play, ends up watching.

adawable is a real studio, with tracks, recording, effects and MIDI, that people who have never seen one can play too:

- **It's hard to sound wrong.** The notes on offer are the ones in the song's key.
- **It's hard to get stuck.** Dice roll a beat, a bass line or a whole song to start from, and what you change in a song can be undone.
- **Everyone has something to hold.** A phone becomes a microphone, a set of drum pads, or a recorder to take out in the yard.
- **It stays home.** Songs are files on your own computer, and there's no account to make.

> **Heads up:** the tests run the logic against stand-ins for audio, sockets and the page. Nothing has been checked yet against a real browser's audio, a real phone, or real MIDI gear, so expect some rough edges on first contact with hardware. Made sounds, loops included, have been tried against ElevenLabs itself. [Issues](https://github.com/fatlard1993/adawable/issues) welcome.

## What it does

### Make a song

Tap squares for a beat, draw notes for a tune, and lay them out bar by bar. The drums and synths are made as they play, so there's nothing to download. Name the parts of the song, then copy or move a whole chorus at once. Fade clips into each other, and draw a track's volume or echo across the song.

![The drum grid: a row for each of the eight drums, squares lit where they hit, and below it a bar for how hard each hit lands](docs/beat.png)

More in [Making a song](docs/making-a-song.md).

### Record

Sing or play into a microphone or an audio interface, several at once if you have them. Go round a loop and keep the pass you like. Then cut, fade and slide the take against the beat, without ever changing the recording. Every track has an amp, a voice can have auto-tune, and there's a tuner for the guitar.

![A recording up close: Maya's voice as a waveform with white edges where it starts and stops, a fade drawn at its end, and Take 1, 2 and 3 to pick from](docs/recording.png)

More in [Recording](docs/recording.md) and [Effects and the tuner](docs/effects.md).

### Sing and play together

Write the words, tap along once to time them, and they sweep past as the song plays. Phones, tablets and TVs join by scanning a code. They show the words, start and stop the song, sing into their own microphones, and play drum pads.

![Three phones: the words of the song with Stop, Record and Sing on this phone; eight big drum pads with the snare held down; and the field recorder with two sounds that reached the studio](docs/phones.png)

More in [Karaoke and phones](docs/karaoke.md).

### Use any sound

Record the dog, a goat or a bucket with a phone, and play it as an instrument or put it on a drum. With an ElevenLabs key, which costs money, describe a sound, an instrument, a drum kit or a loop, and have it made.

![The Sounds library: a box asking what it should sound like, with buttons to make a sound, an instrument, a drum kit or a loop; a QR code to record on a phone; and the sounds so far, each with Add to song and Play on keys](docs/sounds.png)

More in [Sounds](docs/sounds.md).

### Arcade mode

Bigger buttons, and most of the studio's menus out of the way. Pick a kind of song, and it walks you through the beat, the bass, the chords, the tunes and the singing, one at a time, until there's a whole song. Songs and tracks can't be deleted, and getting out takes holding a button down.

![Making a synthwave song in arcade mode: the steps from the beat to singing across the top, then Roll another, Play along and Listen, a box to make the drums sound like "An 80s arcade", eight big drum pads, and the beat's grid below](docs/arcade.png)

More in [Arcade mode](docs/arcade.md).

### Plug in your gear

Record from a USB audio interface, play from a MIDI keyboard or pads, and send notes and the tempo out to hardware synths. It knows the Novation Circuit's drum pads and channels.

More in [Your gear](docs/gear.md).

### Finish it

Draw the song a cover, put it on an album, and play the album through like a record. Save a song as a WAV, or as one file another studio can open. A backup of everything is saved each night.

![The song list: an album shelf with a unicorn on its cover, then four songs with drawn covers: a dinosaur, a cat, a slice of pizza and a space invader](docs/song-list.png)

More in [Covers and albums](docs/covers-and-albums.md) and [Saving and backups](docs/saving.md).

## Get it

Needs [Bun](https://bun.sh) 1.3 or newer. Use Chrome or Edge on the studio computer: MIDI and an audio interface need them.

```sh
git clone https://github.com/fatlard1993/adawable.git
cd adawable
bun install
bun run start    # http://localhost:8036
```

Open `http://localhost:8036` on the computer with the speakers. With the studio running, `bun run demo` adds a finished song to try everything on.

Other devices on the Wi-Fi need the family passcode once. The QR codes in the app carry it. **Keep the studio at home**: don't expose it to the internet, or put it behind a proxy or tunnel on the same computer, which would let everyone in without the passcode. [Your network and the passcode](docs/network.md) says why.

## Learn more

Every page, also as a site at [fatlard1993.github.io/adawable](https://fatlard1993.github.io/adawable/):

- [Getting started](docs/getting-started.md): running the studio, its options, keeping it running, and where it keeps things.
- [Making a song](docs/making-a-song.md): tracks, clips, notes, dice, sections, fades, lines, and the keyboard.
- [Recording](docs/recording.md): voices and instruments, loops and takes, and a take up close.
- [Effects and the tuner](docs/effects.md): the amp, the voices, and tuning up.
- [Karaoke and phones](docs/karaoke.md): words in time, and what a phone, a tablet or a TV can do.
- [Sounds](docs/sounds.md): the library, the field recorder, and sounds made from words.
- [Arcade mode](docs/arcade.md): what it changes, and the song builder.
- [Covers and albums](docs/covers-and-albums.md): the drawing board, and playing songs through like a record.
- [Your gear](docs/gear.md): audio interfaces, MIDI in and MIDI out.
- [Saving and backups](docs/saving.md): how songs are saved, WAVs and song files, and the nightly backup.
- [Your network and the passcode](docs/network.md): who can reach the studio, and what not to put in front of it.
- [Working on adawable](docs/code.md): the code, the tests, and how these docs are made.

## License

[MIT](LICENSE)
