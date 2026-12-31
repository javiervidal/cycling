---
name: cycling-suno
description: Make a whole workout song ready for Suno, from a track of a workout or from the path of a song - creates the song and links it to the track, completes the brief (scene of the book, genre, structure…), gets the lyrics with the cycling-lyrics skill, writes the style and the excluded styles, and creates it in Suno through its connector. Use when the user passes a workout and a track that needs a song (beginner_norway_fjords_electronic_zoe "Track 2"), or the path of a song in music/songs/, and wants the song or its Suno prompt, or asks to write, redo or improve the prompt, the genre or the style of a song. To change only the words of a finished song, use the cycling-lyrics skill.
argument-hint: <workout> "<track>" | <path to the song, e.g. music/songs/gatsby/green_light> [what you want]
---

# A song ready for Suno

Arguments: `$ARGUMENTS`. First, what to make the song for; anything after it is what the user wants from the song (the book,
the scene, the genre, who sings…). It can be:

- **A workout and a track**: `beginner_norway_fjords_electronic_zoe "Track 2"` is the track with that `name` in
  `workout/workouts/beginner_norway_fjords_electronic_zoe.json`. If the track already has a `song` in its `music`, work on that song;
  without a `title`, it is one that the user started in the studio: see "A song started in the studio". If it has none, make a new
  one: see "A new song for a track".
- **A song**: its directory, its `song.json`, or `<book>/<song>`. It may not exist yet, or only have some fields.

The user never edits a JSON file by hand: this skill writes `song.json` and links the song to its track. It works
in this order: the brief (what the song must be), the lyrics (through the `cycling-lyrics` skill) and the two texts for
Suno, `style` and `exclude_styles`. The fields are described in `music/README.md`, "How a song is stored".

Never replace what is already there unless the user asks for it: fields the user wrote, a genre, lyrics.

## 1. Read

- `song.json`, and `lyrics.txt` if it exists.
- `music/sounds.json`, the library of genres.
- The `song.json` of the other songs, to know which scenes, genres and signatures are taken:
  `grep -H '"genre"\|"signature"\|"focus"\|"category"\|"chapter"' music/songs/*/*/song.json`
- The workouts in `workout/workouts/`: which track has this song, if any.
- The books: `python3 music/books.py list` says which ones there are and which chapters are used;
  `music/books/<book>/book.json` has the number, the title and the length in `words` of every chapter. There are no summaries:
  the chapter is read when its song is written.
- If there is an `analysis.json`, what the last audio really did, without its long curves:
  `grep -v '"level": \[\|"sub": \[\|"t_s"' <song>/analysis.json`

## 2. Complete the brief

### A song started in the studio

Usually the user presses *Initialize* on the track first. That creates `music/songs/<book>/chapter_<n>/song.json`, linked to the
track, with the `category`, what the track asks for (`track_type`, `bpm`, `energy`, `target_duration_s`) and the `reference` to
the book and chapter that the user chose. Such a song has no `title`.

1. **Keep the book and the chapter.** They are the user's choice, even if another one would suit the track better. Only change
   them if the user asks for it here.
2. **What the track asks for** may have changed since: take `bpm`, `energy` and `target_duration_s` from the track again.
3. Choose **the scene** and **the title** as in the steps 2 and 3 below.
4. **Rename the directory** to the title (`chapter_5` becomes `soft_shirts`) with `mv`, and right after, change the `song` of
   the track to the new path. Only for a song that had no title: a song with one never moves.

### A new song for a track

The track has no song at all: do here what the studio would have done.


1. **The book and the chapter**. What the user names; otherwise choose, so that the workout is not boring:
   - Every song of a workout is about a different book. Never repeat one, not even if the user names it: `validate.py` refuses it.
   - The book: of those that this workout does not use, the one with the fewest songs in all. If it uses all of them, stop and
     ask the user to add another book (in the studio, or with its Project Gutenberg link here).
   - The chapter: one that no song uses yet and has 200 `words` or more, that suits what the track asks of the rider. Choose from the
     titles and what you know of the book, then read the chapter to check it: if it does not suit, try another. If all of them
     are used, another moment of one of them.
   - The user names a book that is not there: if they give its Project Gutenberg link, add it with
     `python3 music/books.py add <link>`; otherwise ask for the link. No books at all: ask for one too.
2. **The scene**: the one the user describes, or one of that chapter that no other song uses and whose feeling suits the track.
3. **The title**: two or three words of that scene, easy to sing, without characters of the book or its title. The directory is the title in snake_case
   and goes in the directory of its book (`music/songs/gatsby/green_light/`). It must not exist yet.

### The fields

Fill in what is missing, write it to `song.json` (no `song.json`: create it) and list it in the answer as your choice.
Ask only for what this table says.

| Field | Where it comes from |
|---|---|
| `category` | The `music_style` of the workout; otherwise, the user. If neither says it, ask |
| `title` | The one chosen above, or the name of the directory: `green_light` is "Green Light" |
| `reference.book` | The name of the directory of the book in `music/books/`, the same as the directory of the song in `music/songs/` |
| `reference.chapter`, `focus` | The number of the chapter in `book.json`, and one concrete moment of it that suits the title and that no other song uses. Read it in the book (the `url` of `book.json`) to be sure that it happens, in that chapter. `focus` says nothing that the book only tells later |
| `track_type` | The track of the arguments, or the one that has this song in a workout. Otherwise, the first track without a song, in a workout of this category. No such track: ask |
| `bpm`, `energy`, `target_duration_s` | That track (`music` and the length of its segments). Without a track, the table below. `bpm` must be in the range of the genre: if not, the nearest value in it |
| `genre` | The library: see "The genre" |
| `signature` | The one thing that makes this song different from any other: see "The signature" |
| `vocals` | `male` or `female`: whoever sings in `lyrics.point_of_view`, unless the user wants another voice; if the singer has no clear gender, choose one and say so. `instrumental` only if the user asks for it |
| `lyrics` | `language` is `en`. `point_of_view`, `feeling` and `hook` from the scene; the hook is short and easy to sing, usually with the title. Like the title, it does not mention characters of the book. `point_of_view` may name the character: it is not sung |
| `structure` | The table below and the two rules after it. Green Light is an example |

| `track_type` | What the music must do | BPM | Energy | Length |
|---|---|---|---|---|
| `warmup` | chill, a soft beat, energy that grows a little | 110 | 2 | 5:00 |
| `flat` | constant groove, two or three clearly louder sections | 124 | 3 | 3:30 |
| `climb` | ridden on the beat: heavy, steady beat that never stops; each section stronger than the one before, the loudest near the end | 124-140 | 3-4 | 3:30 |
| `intervals` | loud and quiet sections of similar length taking turns, one loud section per effort | 128 | 4 | 3:30 |
| `sprint` | a first peak, a rest, then a build into one longer and louder peak | 130 | 5 | 3:30 |
| `recovery` | light, soft beat, no peaks | 115 | 2 | 2:00 |
| `cooldown` | chill, energy that only goes down, from the first section to a soft ending | 100 | 1 | 4:00 |

The `flat`, `climb`, `intervals` and `sprint` songs of a workout last about the same, 3:30; only the warm-up, the recovery and the cool
down have a length of their own.

**The warm-up is catchy**: it is the first song of the video, so it has to win people over at once. The hook, or the riff that carries it, is heard in
the first 15 seconds, over the beat, and comes back in every section; short words on a few notes that can be sung on the second listen. It is
still easy to ride: a groove at 108-118 BPM with energy 2-3, not a dreamy or floating song (the user found the space music version of Only a
Dot too calm).
It never goes over 120 BPM as measured by `analyze.py`: a dance beat of 120-140 makes people follow the drum at 60-70 rpm with too much
resistance, and the warm-up is ridden at 85-90. If Suno returns a faster one, make it again.

**The last track before the cool down is calmer** than the ones before it, in every workout, **but still lively**: a `flat` with energy 3 and
122-124 BPM, with a full, punchy beat from start to end and a melody that moves. It must never be mistaken for a cool down: no whispered or
sleepy vocals, no soft kick, no "unhurried", no stretch without kick, and `avoid.intense` in its excluded styles. The user rejected both ends for
Sun on the Hill: a sprint in speed garage (too fast) and a whispered `deep_house` (almost a cool down). Suno may come out faster than asked:
up to about 130 BPM is fine, and the script makes up for it with less load (`workout/README.md`, "Adapting a track to its song"). If the workout
still has a fast track in that place, say so and change it before writing its song.

**The cool down only goes down**, in every workout. The fullest section is the first chorus at the latest, and from there each one has fewer
layers than the one before: its `direction` names only the layers that stay, because "no claps" is unreliable. The last chorus is the
softest, the drums leave before the end and do not come back, and the style says "energy that only goes down, softer in every section, drums leaving before the
end". When the takes are ready, ask `audio-listen` whether anything gets louder again after the middle, and say it when recommending one. It is
not a measurement: for Let Them Row it reported a fade without drums, and the analysis found them back at full volume in the last 16 seconds. So look at the
`level_db` of the phases once it is analyzed; if it rises, tell the user before the script is adapted. The rule for the script is in
`workout/README.md`, "Adapting a track to its song".

The workout script follows the song: loud sections become the hard efforts and quiet ones the easy efforts. So the contrast
the track needs has to be in `structure`. A song with the same energy throughout gives the rider one long block.

**Few kinds of parts.** The contrast comes from the same groove with more or fewer layers, not from new music. At most four kinds of
sung or instrumental sections (intro and outro apart), and the ones that repeat have the same `direction`; in `intervals`, two are enough:
a low verse and a loud chorus taking turns. Say "same bassline" in the loud sections and "same groove from start to end" in the
style. The second Twenty Times had a verse, a pre-chorus, a chorus, a drop and a bridge, with silences between them: it came out as 14
phases, and the user found the parts too many and too different.

### The genre

`music/sounds.json` has the genres of each category, each with its recipe: how it sounds and what to avoid. The song only
stores which one it is; the recipe is never copied to `song.json`.

1. Take the genres of the category that have the `track_type` in `track_types`. In a `climb`, also with part of their `bpm`
   range between 124 and 140.
2. Leave out those already used in the same workout, then keep those used by the fewest songs of the category. If several are
   left, prefer the ones whose `bpm` range has the BPM of the track, and then the first in the file. If the user asks for a
   genre, use that one.
3. Write its key (like `tech_house`) in `genre`.

**If there is none** (the category has no library yet, no genre suits the track, or the user asks for one that is not
there), add it to the library first, with all the fields of the others, described in `music/README.md`, "The library of
genres", and say so in the answer. It is for every song of the genre: nothing in it is about this song, nor about an artist.

If something in a recipe does not work in Suno, correct it in the library, so that every song gets the better one. Finished
songs keep the prompt they were made with.

### The signature

The recipe of a genre makes a correct song, and also the average one: the same words give the same music, and people notice that
it was made with AI. So every song has a **signature**: one sound or musical idea that belongs only to it, that someone could
describe the next day ("the one where the riff stops and they all shout "again""). Write it in `signature`, in one or two sentences
that say what is heard and what it does.

**Find it in the scene.** Read the passage again listening to it: what sounds there, what repeats, what breaks, how people move
and speak. Think of at least five ideas, of different kinds, and keep the one that nobody would expect in that genre and that still
makes sense for the scene:

| Kind | Examples |
|---|---|
| A touch of an instrument foreign to the genre: a few notes, never a solo | a harpsichord, a jaw harp, an accordion, a music box |
| Percussion made of something | typewriter, coins, oars, a slammed door, spoons, boots on wood |
| A voice used in an odd way | a hummed bass line, a choir that answers with one word, an auctioneer, a verse whispered, a hook without words |
| A melody or rhythm with character | a scale from another music, a riff of three notes that never lands, claps in groups of three over the four of the kick |
| Something that happens in the song | one beat of silence before every drop, a phrase that breaks off, a last note that never comes |

It is good when all of these are true. If one is not, think of another:

1. **It can be heard**: it names an instrument, a voice, a noise or a gesture. "Emotional", "unique", "cinematic" or "catchy" are
   not signatures.
2. **It is simple**: one idea, that can be hummed, tapped or imitated. Two ideas fight and none is remembered.
3. **It is not in the recipe of the genre**, nor what everybody would add to it (vocal chops, risers, supersaws, a piano).
4. **No other song has it**, and it is of another kind than the signatures of the other songs of the workout.
5. **It lets people ride**: it never hides the beat of an intense track, never changes the tempo, and in a `warmup`, `recovery` or
   `cooldown` it is gentle.
6. It describes the sound, without naming artists or songs.
7. **It sounds like part of the song, not pasted on it.** The song is still a good song of its genre, and the signature is the detail
   that gives it character. The strongest ones are made with the sounds of the genre itself: a riff, a rhythm, a silence, a
   voice.

**An instrument foreign to the genre is a pinch, not the lead.** The first Twenty Times was tech house led by a harpsichord run that
opened the song and answered every line: it did not sound like AI, but it was too strange, and the harpsichord seemed to come from
another song. So:

- The groove, the bass and the synths of the genre lead. The foreign instrument plays a few loose notes or short stabs in time with
  them: no solo, no long runs, and it does not open the song alone.
- **Count its notes, and do not name it in the style.** It goes only in the `direction` of one or two quiet sections: "three single
  harpsichord notes at the very end". The second Twenty Times asked for "a few loose notes" in three sections and in the style, and
  Suno still played solos. Add "harpsichord solo" to the excluded styles.
- The idea has to work without it. If the instrument is all there is, look for another signature.
- The user asks for more of it: then give it more.

**Then use it**. Written only in `signature` it does nothing, because Suno does not read that field:

- **In `structure`**: it opens the song, in the `direction` of the first section. It comes back in the loud sections and changes at
  least once: broken in the verses and whole in the drop, or alone in the bridge. The last section does something with it, instead
  of a normal ending.
- **In the lyrics**, if it can be sung: a riff in syllables, a word that a group shouts back. The words are what Suno follows best.
- **In the style**, right after the groove: see section 4.

### Directions that cannot be sung

Suno sometimes reads a `direction` aloud. Write it as a list of sounds, never as a sentence that somebody could say, and never tell what a
voice says: that goes in the lyrics, in parentheses. The first Shore Road had "a low dry spoken voice says how many miles are left"
in the intro, and a voice asked "How many miles are left?". The next one had "warm synth pad, round synth bass, soft muted kick, low dry male spoken
voice", and "(Five miles)" was in the lyrics.

### Drums in the intense sections

In `flat`, `climb`, `intervals` and `sprint` tracks, the `direction` of every chorus, drop and other loud section **starts
with the drums** and says what they do, in words of the recipe, and then what the signature does there: "loud punchy drums up front, hard kick, big claps, driving
hi-hats" in melodic house. The last peak asks for the loudest drums of the song. "Full energy" alone is not enough: it does
not mention the drums. Correct the `structure` of a brief that does not do this. `warmup`, `recovery` and `cooldown` tracks
keep their soft beat.

### Songs ridden on the beat

In a `climb` the rider puts a pedal stroke on every beat and the instructor says so, so the pulse matters more than anything
else ("Riding on the beat" in `workout/README.md`). A track of another type with `"on_beat": true` in its workout follows the
same rules, with the BPM of that track.

- `bpm` between 124 and 140. Suno misses the tempo by a few BPM and under 120 the song cannot be used.
- The `direction` of **every** section, also the intro and the quiet ones, has a clear beat: "steady kick on every beat". The
  quiet sections lose layers, not the beat.
- The style says "clear kick on every beat, same tempo from start to end". In styles without a constant
  kick (rock, latin), name what marks the beat: kick and snare, claps, cowbell.
- `exclude_styles` has half-time, double-time, breakdown, tempo changes, swing and rubato.
- **Powerful, not rave.** The strength comes from the beat, a chorus that people sing and a voice, not from hard synths and long drops. The user
  found the second Move It Back (uplifting trance, acid synth, 136 BPM) too hardcore and with too few words, even for the hardest climb of the workout. And it stays
  electronic from the first second: the third one (stomp house, with foot stomps, hummed voices, guitar and a gritty voice) was too bluesy to fit with the other songs.
- **The full beat from the first second.** In the hardest track the drums do not grow: they are at full volume in every section, also in the
  verses, and the contrast comes from the synths and the voices. The fourth Move It Back (progressive house) said "loud drums up front" only in the
  choruses, and the beat was weak for a whole minute. So: open with the chorus instead of an intro, start every `direction` with the same loud
  drums, no bridge (Suno takes the drums out of it; use a third verse), and exclude soft intros and quiet verses.

## 3. Get the lyrics

Save `song.json` first: the `cycling-lyrics` skill stops if the brief is not complete.

- **There is no `lyrics.txt`, or the user asks for other words**: use the `cycling-lyrics` skill with the path of the song
  (and what the user said about the words). It writes `lyrics.txt` and `lyrics.es.txt`. Then go on here: its answer is
  part of the one in section 6.
- **There is**: keep its words. Only bring its section tags in line with `structure`, in the format that the
  `cycling-lyrics` skill gives, if `structure` changed (the sections or their directions). If sections were added, removed
  or renamed, do the same in `lyrics.es.txt` (the Spanish translation, which is never pasted in Suno).

## 4. Write the style and the excluded styles

They are what Suno reads. Write them from the recipe of the `genre` in `music/sounds.json` and the brief of the song: `bpm`,
`track_type`, `energy`, `vocals`, `signature` and `structure`.

**Style** (`style`, at most 1000 characters), in English, comma-separated, the most important first:
`character` if there is one and the `name` of the genre in lower case ("melodic hard dance"), BPM, drums and bass,
**the signature**, vocals, production, then the energy over the song.

- **The groove first, then the signature**, with a sound that Suno knows and what it does. Prefer to give it to one of the
  `instruments` of the recipe ("short synth riff that always stops one note short") and leave the others out. A foreign instrument
  is not in the style: naming it there brings solos.
- **From the recipe, take what the rider needs** (drums, bass, tempo) and leave out what any song would say: "energetic",
  "festival club mix", "polished", "clear vocal", "constant groove". Around ten phrases in all: with many, each one weighs less and the
  song goes back to the average.
- **A voice, not a gender**: how this person sings this scene ("deadpan, close to the microphone, almost speaking"), instead of
  the `vocals` of the recipe if they are generic.
- The style always says who sings, `male` or `female`: in the `vocals` of the recipe, `{gender}` is the `vocals` of the song. An instrumental song says "instrumental" instead.
- Say what must be there, never what must not: "no …" in this field is unreliable (Green Light asked for "no
  breakdowns" and has them). Write "kick in every section" instead.
- Say here too that the drums are up front in every chorus and drop, right after the beat, when the track has intense
  sections.
- No names of artists, bands or songs.
- No words that contradict the brief. On an intense track, *deep*, *nocturnal*, *emotional* or *atmospheric* bring slow
  parts.

**Excluded styles** (`exclude_styles`, at most 1000 characters): what the library avoids, as short names separated by
commas, without "no": `avoid.intense` (`flat`, `climb`, `intervals`, `sprint`) or `avoid.chill` (`warmup`, `recovery`,
`cooldown`), and the `avoid` of the genre if it has one. Add the neighbouring styles that would break the track. For
intense tracks: ambient, downtempo, ballad, acoustic, half-time. Add also the clichés of the genre that would cover the signature
(supersaws, vocal chops, epic risers) and the music that its instrument usually brings (a harpsichord: orchestral, baroque).
Nothing here may also be in `style`, nor stop the signature: with an acoustic instrument, exclude "acoustic guitar" and
"acoustic ballad", not "acoustic".

**When there is an analysis**, compare it with the brief (tempo, length, where the `kick` is, where the `drop` phases
fall) and correct what Suno ignored. Example: the kick is missing in the verses, so the verses' direction becomes "full
kick and bass" and the style says "kick and bass playing under every verse".
In a song ridden on the beat, say clearly in the answer if the audio cannot be used: a measured `bpm` outside 120-150, a
`bpm_range` wider than about 4 BPM, or phases without `kick` longer than about 15 s.

## 5. Save

Write `style` and `exclude_styles` in `song.json`, and the tags of `lyrics.txt` and `lyrics.es.txt` if they changed. Do it
also when the song already has `audio`: the next audio is generated from the new files. Say what changed and why.

**Link the song to its track**: in the workout file, add `"song": "<book>/<song>"` at the end of the `music` of the track
the song is for, and change nothing else. Do it unless the track already has another song, or the user names no workout or
track and the song was written without one. Never replace the song of a track unless the user asks for it.

Then run `python3 music/sync.py check <book>/<song>` and `python3 workout/validate.py workout/workouts/<workout>.json`, and
fix what they report about the song. Do not commit.

## 6. Create it in Suno

With the Suno connector (tools `audio-create`, `audio-wait`, `audio-listen`, `audio-listen-wait`, `audio-download` and `audio-like`; find them with
`ToolSearch`), the user does not copy anything. One call makes 2 songs and costs about 10 credits.

**When**: at once for a song without `audio`. If it already has `audio`, or `library-search` finds the title in Suno with this same
style, ask first. Not at all if the user says so. One call per run, unless the user asks for more.

**`audio-create`**, with the texts read from the files, unchanged:

| Parameter | Value |
|---|---|
| `title`, `style` | the same fields of `song.json` |
| `lyrics` | all of `lyrics.txt`, tags included |
| `negative_style` | `exclude_styles` |
| `vocal_gender` | `vocals`; for `instrumental`, `instrumental: true` instead |
| `duration` | `target_duration_s`, with `duration_strict: false`: otherwise a longer song is cut off |
| `controls` | `variety: 0`, so that Suno does not rewrite the style |
| `model` | `v6.1`, the one of the other songs |
| `workspace_id` | the workspace of the workout: see below |
| `idempotency_key` | a new one per creation; the same one only to retry a call that did not answer |

**The workspace of the workout**: in Suno, the songs of a workout are together in a workspace (its folders) named exactly like the `title`
of the workout file ("Beginner · Norwegian Fjords · Electronic · Zoe"). Find it with `workspaces-list` and that title as `query`; if there is
none, make it with `workspaces-create`, only for the workout of this song. Pass its id in every call that makes a song for the workout: also in new versions and
covers. A song is in one workspace at most, and the connector cannot rename or delete a workspace: check the title before creating it. A
song without a workout goes without `workspace_id`.

Never use Max Mode, publish a song or delete one unless the user asks for it.

Then `audio-wait` with both ids and `until: complete`, and ask `audio-listen` about each one (it is free): where the signature is heard,
the BPM, the loud and quiet sections with their times, and anything that is not in the style. It is one more opinion, not a
measurement: `music/analyze.py` measures.

**When the user chooses one** ("the first one", a link), bring it here: `audio-download` with `format: wav`. The first call goes without
`confirm`; if it answers `requires_credit`, ask the user, because the plan has few downloads a month, and only repeat it with
`confirm: true` on their yes. Save the `url` with `curl` as `<Title>.wav` in the song directory, in place of any other WAV there, and
check with `ffprobe` that it opens. Then give it a thumbs up in Suno with `audio-like`, always and only to the downloaded one, so that the
user sees there which version is in use. Then *Analyze song*, as always.

**When the user likes one except for a part of it** (the intro, a line, an instrument), do not start from zero: correct the files as
always, and make the new versions from that one. `audio-create` with its id in `reference_audio_ids` and, in `description`, what to change
between which seconds, and "keep everything else exactly as it is". Only `model`, `workspace_id` and a new `idempotency_key` go with it: no `lyrics`,
`style`, `duration` nor `vocal_gender`. The original stays. Ask `audio-listen` first for the exact seconds, and then whether the rest
is still the same. It is good for removing or changing words; to take out an instrument it was not: in Shore Road the question of the intro
went away, but the piano stayed in both versions. For that, generate again from the corrected files, with the instrument in
`exclude_styles`.

**When the user likes the music of one but wants other words, or another length**: `audio-covers-create` with its `id`, and the new `lyrics`,
`style`, `negative_style`, `duration`, `model`, `workspace_id` and `controls` (`variety: 0`, `audio_influence: 0.7`). It sings the song again over the
same music. The second Move It Back was made like this. At 0.6-0.7 it also copies the arrangement: the instruments, the backing vocals and even the
gaps of the drums. To change those, use about 0.3: it keeps the tune, the key and the tempo, and arranges the song again.

**Without the connector**, or if it fails, say so and give the texts to paste, as section 7 says.

## 7. Answer

**The songs were created**: the link and the length of each, what was heard in each one, which one you would choose and why, and
what is left of the plan (below). Then the lyrics, and the rest of this section from "After them". The style and the excluded styles are in the studio: do
not repeat them. The next step is to listen and say which one to download.

**What is left of the plan**: always, after every pair of songs, also when they are only new versions of a song. Call `account-usage` once they
are made and give these three:

- **Songs left**: `credits_remaining` divided by 5 (a pair costs about 10 credits), with the credits next to it.
- **Downloads left**: `download_credits_remaining`.
- **Renewal**: the date of `renews_on` and the days left until it.

**They were not**: give the texts ready to paste, each in its own code block, under the name of its field in Suno:

1. **Title**
2. **Lyrics**
3. **Style of Music**
4. **Exclude Styles** (in *Advanced Options*)

Then the two options to set by hand, on one line: **Vocal Gender** (`vocals`; or *Instrumental*) and **duration**
(`target_duration_s`, as m:ss). If the lyrics are new, also their Spanish translation, marked as not for Suno.

After them, in a few lines: **the signature**, and what to listen for: it has to be clear in the first 15 seconds and again in the loud
sections. Tell the user to generate several, throw away the ones where it cannot be heard, however good they sound, and keep the
one that is still in their head an hour later. Then the scene and the idea of the song, what you filled in yourself (the track it is for and the
genre chosen from the library first), what you corrected because of the analysis, and, if the songs were not created, the next step: generate in Suno, copy
the WAV into the song directory and press *Analyze song* on the page of the track in the studio. Say which track the song is
linked to; if none, give the command that would link it (`/cycling-suno <workout> "<track>" use <book>/<song>`).
