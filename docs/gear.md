# Your gear

This page covers plugging things in: an audio interface for microphones and guitars, a MIDI keyboard or pads to play from, and hardware synths to play to.

The plug button in the top bar opens it all. The settings are kept in that browser, not in the song.

![The gear settings: the audio input with a meter for each of its two channels, the output, the recording offset, then which MIDI gear plays the selected track and which gets notes and the clock](gear.png)

Use Chrome or Edge, opened at `localhost` or at the secure address: browsers only lend microphones and MIDI to a secure page.

> None of this has been checked against real gear yet, so expect some rough edges.

## Audio interface

Anything over USB. Pick it as the input, and the meters show every channel it sends. A browser may report fewer channels than the interface has; the meters show what actually arrives.

- Each microphone track picks its own channel, or a pair for stereo. [Recording](recording.md) goes on from there, several tracks at once if you like.
- If takes land late, raise the **recording offset**. It's in milliseconds.
- Pick the interface as the output too, if the browser offers it.

## MIDI in

A keyboard or pads play the selected track, and record onto it while the studio records. The light in the top bar flashes when notes arrive. Any gear plugged in works until you pick one.

Drum tracks understand a Novation Circuit's drum pads and General MIDI kits.

## MIDI out

A track can play your gear in place of a built-in sound:

1. Pick where to send MIDI in the gear settings.
2. Set the track's instrument to **MIDI out (Circuit)**.
3. Set its channel in the track's settings. The Circuit listens on 1 and 2 for its synths and 10 for its drums. A synth track starts on 1 and a drum track on 10.

Turn on **Send tempo and start/stop** and the Circuit follows the song's speed, and starts and stops with it.

The gear's sound isn't in the studio unless you bring it back in: record it on a microphone track to have it in the exported WAV.
