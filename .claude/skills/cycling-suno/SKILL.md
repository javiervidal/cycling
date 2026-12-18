---
name: cycling-suno
description: Make a whole class song ready for Suno from its song.json, even when it only has the category - completes the brief (scene of the book, sound, structure…), gets the lyrics with the cycling-lyrics skill and writes the style and the excluded styles. Use when the user passes the path of a song in music/songs/ and wants the song or its Suno prompt, or asks to write, redo or improve the prompt, the sound or the style of a song. To change only the words of a finished song, use the cycling-lyrics skill.
argument-hint: <path to the song, e.g. music/songs/gatsby/green_light> [what you want]
---

# A song ready for Suno from its JSON

Arguments: `$ARGUMENTS`. First the song (its directory, its `song.json`, or `<collection>/<song>`); anything after it is
what the user wants from the song.

The user only has to set `category`. This skill does the rest, in this order: the brief (what the song must be), the
lyrics (through the `cycling-lyrics` skill) and the two texts for Suno, `style` and `exclude_styles`. The fields are
described in `music/README.md`, "How a song is stored".

Never replace what is already there unless the user asks for it: fields the user wrote, a sound, lyrics.

## 1. Read

- `song.json`, and `lyrics.txt` if it exists.
- `music/sounds.json`, the library of sounds.
- The `song.json` of the other songs, to know which scenes and sounds are taken:
  `grep -H '"preset"\|"focus"\|"category"\|"chapter"' music/songs/*/*/song.json`
- The classes in `workout/classes/`: which track has this song, if any.
- If there is an `analysis.json`, what the last audio really did, without its long curves:
  `grep -v '"level": \[\|"sub": \[\|"t_s"' <song>/analysis.json`

## 2. Complete the brief

Fill in what is missing, write it to `song.json` (no `song.json`: create it) and list it in the answer as your choice.
Ask only for what this table says.

| Field | Where it comes from |
|---|---|
| `category` | The user. Missing: the music style of the class that has the song; otherwise ask |
| `title` | The name of the directory: `green_light` is "Green Light" |
| `reference.book`, `author`, `url` | Another song of the collection. If it is the first one: the book the collection is named after, if there is no doubt; otherwise ask. The author must have died more than 70 years ago; if not, stop and say so |
| `reference.chapter`, `focus` | One concrete moment that suits the title and that no other song uses. Read it in the book (`url`) to be sure that it happens, in that chapter. `focus` says nothing that the book only tells later |
| `track_type` | The track that has this song in a class, or the one the user names. Otherwise, the first track without a song, in a class of this category. No such track: ask |
| `bpm`, `energy`, `target_duration_s` | That track (`music` and the length of its segments). Without a track, the table below. `bpm` must be in the range of the sound: if not, the nearest value in it |
| `sound` | The library: see "The sound" |
| `lyrics` | `language` is `en`. `point_of_view`, `feeling` and `hook` from the scene; the hook is short and easy to sing, usually with the title |
| `structure` | The table below and the two rules after it. Green Light is an example |

| `track_type` | What the music must do | BPM | Energy | Length |
|---|---|---|---|---|
| `warmup` | chill, a soft beat, energy that grows a little | 110 | 2 | 5:00 |
| `flat` | constant groove, two or three clearly louder sections | 124 | 3 | 4:00 |
| `climb` | ridden on the beat: heavy, steady beat that never stops; each section stronger than the one before, the loudest near the end | 124-140 | 3-4 | 4:30 |
| `intervals` | loud and quiet sections of similar length taking turns, one loud section per effort | 128 | 4 | 4:00 |
| `sprint` | a build and one long peak | 130 | 5 | 2:00 |
| `recovery` | light, soft beat, no peaks | 115 | 2 | 2:00 |
| `cooldown` | chill, energy that goes down, a soft ending | 100 | 1 | 4:00 |

The class script follows the song: loud sections become the hard efforts and quiet ones the easy efforts. So the contrast
the track needs has to be in `structure`. A song with the same energy throughout gives the rider one long block.

### The sound

`music/sounds.json` has recipes per category, so that sounds are chosen, not invented.

1. Take the sounds of the category that have the `track_type` in `track_types`. In a `climb`, also with part of their `bpm`
   range between 124 and 140.
2. Leave out those already used in the same class, then keep those used by the fewest songs of the category. If several are
   left, prefer the ones whose `bpm` range has the BPM of the track, and then the first in the file. If the user asks for a
   sound, use that one.
3. Copy its fields to `sound` (all but `track_types`, `bpm` and `avoid`) and write its name in `sound.preset`. In `vocals`,
   `{gender}` is the `vocal_gender`.
4. Adjust only `mood`, if the scene needs it. If another field does not work in Suno, correct it in the library, so that
   every song gets the better recipe.
5. `sound.avoid` is the library's `avoid.workout` (`flat`, `climb`, `intervals`, `sprint`) or `avoid.chill` (`warmup`,
   `recovery`, `cooldown`), plus the `avoid` of the sound if it has one.

`sound.vocal_gender` (`male` or `female`) is the gender of whoever sings in `lyrics.point_of_view`, unless the user wants
another voice; if the singer has no clear gender, choose one and say so. An instrumental song (`sound.vocals` is
`instrumental`) does not have it.

If the library has nothing for the category or the track, write a `sound` with the same fields, without `preset`, and say so
in the answer.

### Drums in the intense sections

In `flat`, `climb`, `intervals` and `sprint` tracks, the `direction` of every chorus, drop and other loud section **starts
with the drums** and says what they do, in words of the sound: "loud punchy drums up front, hard kick, big claps, driving
hi-hats" in melodic house. The last peak asks for the loudest drums of the song. "Full energy" alone is not enough: it does
not mention the drums. Correct the `structure` of a brief that does not do this. `warmup`, `recovery` and `cooldown` tracks
keep their soft beat.

### Songs ridden on the beat

In a `climb` the rider puts a pedal stroke on every beat and the instructor says so, so the pulse matters more than anything
else ("Riding on the beat" in `workout/README.md`). A track of another type with `"on_beat": true` in its class follows the
same rules, with the BPM of that track.

- `bpm` between 124 and 140. Suno misses the tempo by a few BPM and under 120 the song cannot be used.
- The `direction` of **every** section, also the intro and the quiet ones, has a clear beat: "steady kick on every beat". The
  quiet sections lose layers, not the beat.
- `sound.drums` and the style say "clear kick on every beat, same tempo from start to end". In styles without a constant
  kick (rock, latin), name what marks the beat: kick and snare, claps, cowbell.
- `exclude_styles` has half-time, double-time, breakdown, tempo changes, swing and rubato.

## 3. Get the lyrics

Save `song.json` first: the `cycling-lyrics` skill stops if the brief is not complete.

- **There is no `lyrics.txt`, or the user asks for other words**: use the `cycling-lyrics` skill with the path of the song
  (and what the user said about the words). It writes `lyrics.txt` and `lyrics.es.txt`. Then go on here: its answer is
  part of the one in section 6.
- **There is**: keep its words. Only bring its section tags in line with `structure`, in the format that the
  `cycling-lyrics` skill gives, if `structure` changed (the sections or their directions). If sections were added, removed
  or renamed, do the same in `lyrics.es.txt` (the Spanish translation, which is never pasted in Suno).

## 4. Write the style and the excluded styles

Both come from `sound`: they are what Suno reads.

**Style** (`style`, at most 1000 characters), in English, comma-separated, the most important first:
genre with its mood, BPM, drums, bass, instruments, vocals, production, then the energy over the song.

- Say what must be there, never what must not: "no …" in this field is unreliable (Green Light asked for "no
  breakdowns" and has them). Write "kick in every section" instead.
- Say here too that the drums are up front in every chorus and drop, right after the beat, when the track has intense
  sections.
- No names of artists, bands or songs.
- No words that contradict the brief. On a workout track, *deep*, *nocturnal*, *emotional* or *atmospheric* bring slow
  parts.

**Excluded styles** (`exclude_styles`, at most 1000 characters): `sound.avoid` as short names separated by commas, without
"no", plus the neighbouring styles that would break the track. For workout tracks: ambient, downtempo, ballad, acoustic,
half-time. Nothing here may also be in `style`.

**When there is an analysis**, compare it with the brief (tempo, length, where the `kick` is, where the `drop` phases
fall) and correct what Suno ignored. Example: the kick is missing in the verses, so the verses' direction becomes "full
kick and bass" and the style says "kick and bass playing under every verse".
In a song ridden on the beat, say clearly in the answer if the audio cannot be used: a measured `bpm` outside 120-150, a
`bpm_range` wider than about 4 BPM, or phases without `kick` longer than about 15 s.

## 5. Save

Write `style` and `exclude_styles` in `song.json`, and the tags of `lyrics.txt` and `lyrics.es.txt` if they changed. Do it
also when the song already has `audio`: the next audio is generated from the new files. Say what changed and why.

Then run `python3 music/sync.py check <collection>/<song>` and fix what it reports. Do not commit.

## 6. Answer

Give the texts ready to paste, each in its own code block, under the name of its field in Suno:

1. **Title**
2. **Lyrics**
3. **Style of Music**
4. **Exclude Styles** (in *Advanced Options*)

Then the two options to set by hand, on one line: **Vocal Gender** (`sound.vocal_gender`) and **duration**
(`target_duration_s`, as m:ss). If the lyrics are new, also their Spanish translation, marked as not for Suno.

After them, in a few lines: the scene and the idea of the song, what you filled in yourself (the track it is for and the
sound chosen from the library first), what you corrected because of the analysis, and the next step: generate in Suno, copy
the WAV into the song directory and press *Analyze song* in the studio. If no class track has the song, say which one to
put it in (`"song"` in its `music`).
