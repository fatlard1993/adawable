# Making a song

This page covers building a song in the studio: tracks and the clips on them, writing notes, letting the dice write some, sections, fades, lines drawn across the song, and the keyboard. Singing and playing into it is in [Recording](recording.md).

## The studio

![The studio: Dino Stomp's drums, bass, chords, melody and Maya's voice laid out bar by bar under named Intro, Verse and Chorus sections, with track controls on the left, the transport across the top, and the melody's piano roll open below](studio.png)

- **The top bar** plays, records and loops, and sets the song's speed (40 to 220 beats a minute), key and scale. The rest of its buttons open the tools these pages describe; point at one and it says what it is.
- **The timeline** has a track to a row and the bars across. The song's sections are named above the bar numbers.
- **The editor** opens below when you pick a clip: a grid for drums, a piano roll for synths, a waveform for recordings.

**New song**, on the song list, starts you with a two-bar beat and a bass and keys track to fill. Tick **Start with a rolled-up song** and the dice write a whole one ([below](#beat-dice)).

## Tracks

**Add track** makes one of three kinds:

| Track      | Plays                                                                       |
| ---------- | --------------------------------------------------------------------------- |
| Drums      | a kit of eight drums: Punchy, Tiny toy or Big boom                          |
| Synth      | Keys, Bass, Lead, Dreamy pad, Pluck, Bell, Video game, Organ or Wobble bass |
| Microphone | what you [record](recording.md)                                             |

The drums and synths are made as they play, so there are no samples to download. A synth track can also play [a sound you recorded or made](sounds.md#using-a-sound), a drum track can have one on any of its drums, and either can play [hardware over MIDI](gear.md#midi-out).

Beside each track are its instrument, volume, mute (**M**) and solo (**S**). Its name opens its settings: color, left and right, reverb, echo and [effects](effects.md). Right-click a track, or hold it on a tablet, to duplicate or delete it. Deleting offers Undo.

## Clips

A clip is a block of music on a track, in whole bars.

| To                                  | Do this                                                                |
| ----------------------------------- | ---------------------------------------------------------------------- |
| Make one                            | tap an empty spot on a drum or synth track, and drag to make it longer |
| Move it                             | drag it, along the track or to another of the same kind                |
| Copy it                             | Alt-drag it, or Ctrl+D for a copy right after                          |
| Make it longer or shorter           | drag its right edge                                                    |
| Trim its start                      | drag its left edge; the music stays where it was                       |
| Split, duplicate, fade or delete it | right-click it, or hold it                                             |

## Notes

The piano roll only shows the notes in the song's key and scale, so everything sounds good together. Tap to add a note, drag to stretch it or move it, and tap it again to take it away.

| Scale      | Is                       |
| ---------- | ------------------------ |
| Happy      | major                    |
| Moody      | minor                    |
| Can't miss | pentatonic               |
| Bluesy     | blues                    |
| Every note | all twelve, a full piano |

Drums are a grid of squares, sixteen to a bar. Tap one, or drag across to paint a run.

![The drum grid: a row for each of the eight drums, squares lit where they hit, and below it a bar for how hard each hit lands](beat.png)

- **Loudness.** The strip under the notes shows how hard each one hits. Drag a bar up for louder and down for softer, or sweep across to paint accents and crescendos. Softer notes look fainter in the grid.
- **Tighten.** Notes you play in live already land on the nearest sixteenth. **Tighten** snaps a clip's notes further, to eighths or to beats. Two hits of the same note that land together become one.

## Beat dice

**Roll**, in the note editor, makes up a new part for the clip, always in the song's key:

- a groove on drums,
- roots and fifths on a bass,
- chords on a pad or organ,
- a melody on anything else.

Undo brings the old notes back.

**Roll a whole song**, in the Add track menu, writes an intro, verses, choruses and an outro with drums, bass, chords and a melody, and picks a speed. A section that comes back repeats its parts, so a chorus sounds like the chorus. It takes the place of the song's drum and synth tracks; microphone tracks are kept. Undo works here too.

## Sections

The strip above the bar numbers names the parts of the song: Intro, Verse, Chorus. Click a section to jump there, and double-click to loop it. Right-click the strip, or hold it, for the rest:

![The menu on the Chorus section: start a section here, loop, duplicate, move earlier or later, rename, remove the marker, or delete it with its music](sections.png)

Duplicating, moving or deleting a section takes everything in it along: every track's clips, lines and lyrics. So a third chorus is one press. **Remove the marker** takes away only the name. Rolled songs come with their sections named.

## Looping

- Drag across the bar numbers to set the yellow loop. The loop button turns it on and off.
- Tap the bar numbers to move the playhead.
- Recording over a loop is in [Recording](recording.md#round-a-loop).

## Fades

- **A clip.** Right-click it to fade it in or out over a bar, drums and synths too.
- **Between two clips.** **Crossfade into the next clip** blends a clip with the one right after it. A recording keeps sounding past its end as the next fades in, so there's no dip.
- **The whole song.** The waves button fades the song in at the start, out at the end, or both, over the bars you pick. It shows as ramps on the bar numbers.

Fades play live and are in the exported WAV.

## Lines

The chart button on a track draws a line across the whole song, right on its lane. There are four, each its own color: volume, left and right, reverb, and echo. A guitar can swell into the chorus, the drums drop out for a bridge, or a voice drift across the room.

![The melody's volume line: low through the verse, rising into the chorus, and down again after it](lines.png)

- Click to add a point, drag to move it, double-click to remove it.
- While a line shows, its lane is for the line. **Hide the line**, in the same menu, gets you back to the clips. The line keeps working.
- A drawn volume line takes over from the track's volume slider, and the others from theirs.
- Lines can be recorded as well: while the studio records, moving a track's volume slider, or left and right, reverb and echo in its settings, writes the moves into its lines. A later pass replaces only what it touches.

Lines play live and are in the exported WAV.

## Zoom

The magnifying glasses by Add track, or Ctrl+scroll, take the timeline from the whole song at a glance to wide bars for close work.

## The keyboard

The computer's keys play the selected track:

- On drums, **A S D F G H J K** are the eight drums.
- On a synth, the same row climbs the song's scale, so no key is wrong, and the row above carries on an octave up. **Z** and **X** change the octave.
- With **Every note**, the row is a piano's white keys, with the sharps on the row above.

| Key                  | Does                                     |
| -------------------- | ---------------------------------------- |
| Space                | play or stop                             |
| Enter or Home        | back to the start                        |
| Ctrl+R               | record                                   |
| R                    | record, with a microphone track selected |
| Ctrl+Z, Ctrl+Shift+Z | undo, redo                               |
| Ctrl+D               | duplicate the clip                       |
| Delete               | delete the clip                          |
| Up, Down             | pick the track above or below            |
| Escape               | close the editor                         |

On a Mac, Cmd does what Ctrl does here. Everything you change in a song can be undone, for as long as it's open.
