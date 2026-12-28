# Sounds

This page covers the sound library: recording sounds with a phone out in the yard, making them from words with ElevenLabs, and using either in a song.

The paw button in the studio opens the library.

![The Sounds library: a box asking what it should sound like, with buttons to make a sound, an instrument, a drum kit or a loop; a QR code to record on a phone; and the sounds so far, each with Add to song and Play on keys](sounds.png)

## Using a sound

Every sound in the library can be heard, and used in three ways:

- **Add to song** drops it in at the playhead.
- **Play on keys** makes a track that plays it up and down the scale. It's tuned to the note it rings at, so it plays in key. A sound with no steady pitch, like a bark, plays as C. Any synth track can pick it from the instrument list too.
- **On a drum.** A drum track's settings can swap any drum for a sound: the bark on the snare.

Quiet at the start of a recording is skipped when it's played on keys or pads, so it lands on the beat.

Taking a sound out of the library leaves it in the songs that use it.

## The field recorder

For sounds from anywhere: a dog's bark, a goat, a bucket drum.

1. Scan the QR code in the Sounds library with a phone.
2. Say who's recording and what it is.
3. Press **Record**, and again to stop. A recording can be up to five minutes.

Each recording is saved on the phone first, then sends itself to the studio whenever the Wi-Fi can carry it, trying again as the phone wanders back into range. One that already arrived is never sent twice.

**Keep the page open while you're out of range.** It can't open again without the network. Anything recorded stays on the phone either way, and sends the next time the page is open on the Wi-Fi.

## Making sounds from words

Optional, and it costs money: with an [ElevenLabs](https://elevenlabs.io) key, the library makes sounds from a description. With no key, or with `--generateSeconds 0`, none of this shows.

The key stays on the studio computer. Put it in `ELEVENLABS_API_KEY`, or in a file at `~/.config/elevenlabs/key` (under `$XDG_CONFIG_HOME` when that's set).

Type what it should sound like, then pick what to make:

| Make | You get | Seconds of sound |
| --- | --- | --- |
| **Sound** | a sound effect for the library: a goat sneezing, a door slam | 1.5 |
| **Instrument** | one held note of what you describe (a warm cello, a kazoo) on a new track, to play on keys | 2 |
| **Drum kit** | eight hits in one style (a robot junkyard, pots and pans) on a new drum track, kick to cowbell | 6.4 |
| **Loop** | a few bars at the song's speed and in its key, dropped in at the playhead | as long as its bars |

A loop is 3 to 60 seconds, so you're offered the bar counts that fit the song's speed. The music model only roughly follows that speed; if a loop drifts, [slide it against the beat](recording.md#a-take-up-close).

Everything made lands in the library and keeps working with no key and no network. It backs up, travels in song files, and exports.

### What it spends

- Making is paid by the second. Words made before come back from the library free. Asking for the very same thing again, right away, makes a new take.
- New sound is capped at 300 seconds a day; `--generateSeconds` changes that. The count survives restarts and starts over at the studio computer's midnight. The library shows what's left.
- Asks that arrive at once can't spend past the cap between them.
- Making is open in [arcade mode](arcade.md) too, so a guest can spend the day's seconds. Lower the cap if that matters.
- A made sound restored from a backup is kept, but asking for its words again makes a fresh one.
