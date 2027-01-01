# Music

Songs for the workouts, generated with Suno (Pro plan: commercial use allowed for songs generated while
subscribed). Each song is based on a chapter of a public-domain book and belongs to one of the workout music styles.

Lyrics and metadata live in git. The audio lives in a Cloudflare R2 bucket, because a workout is hundreds of MB and
the library will grow past what a git repository should hold.

## Workflow: making a song

```
 Initialize a track ─────► /cycling-suno ─► brief, lyrics, style, excluded styles ─► Suno ─► WAV
                            ▲                                                              │
                            │ not what the track needs                    Analyze song ─► audio.flac, analysis.json
                            │                                                              │
                            └──────────────────────────────────────────────────────────────┤
                                                                                           │ good
                                                              Adapt script ─► the track in the workout ─► sync.py ─► R2
```

1. **Choose the track** that needs a song. Its type, BPM, energy and length say what the song has to do, and the category is
   the music style of its workout (see [README.md](../README.md#workouts)).
   **Start it** on the page of the track in the [studio](../studio/README.md#starting-a-song): choose one of the
   [books](#the-books) and a chapter, and press *Initialize*. It creates the song with what the track asks for.
2. **Write the rest** with the [`cycling-suno`](../.claude/skills/cycling-suno/SKILL.md) skill, in Claude Code. The studio shows the
   command, ready to copy, once the song is initialized:

   ```
   /cycling-suno beginner_norway_fjords_electronic_zoe "Track 2"
   ```

   It chooses a scene of the chapter and the title, names the directory of the song after it, completes the brief (with a genre
   from the [library](#the-library-of-genres) and a [signature](#the-signature) of its own), gets the lyrics through the `cycling-lyrics` skill, and writes the style and
   the excluded styles. You do not edit any JSON. Everything is then in the studio, ready to
   paste. If you have something in mind, write it after the command:

   ```
   /cycling-suno beginner_norway_fjords_electronic_zoe "Track 2" the party scene, sung by a woman
   ```

   On a track that was not initialized, it also picks the chapter, from a book that no other song of the workout uses.

3. **Make it again** or change something of it with the path of the song. What is already there is kept, unless you ask:

   ```
   /cycling-suno music/songs/gatsby/green_light
   ```
4. **Change the words**, if you want to, with the [`cycling-lyrics`](../.claude/skills/cycling-lyrics/SKILL.md) skill. Alone it
   writes new lyrics about the same scene; after the path, say what you want:

   ```
   /cycling-lyrics music/songs/gatsby/green_light the second verse is too sad
   ```

   It only touches `lyrics.txt` (English) and `lyrics.es.txt` (its Spanish translation). If the song has data missing, it
   stops and asks for `/cycling-suno` first.
5. **Generate in Suno**. With the Suno connector in Claude (*Customize → Connectors → Add custom connector*, `https://api.suno.com/mcp`),
   `/cycling-suno` does it itself: it sends the texts, creates 2 songs (about 10 credits), gives you their links
   and says how many songs, downloads and days are left until the plan renews. The songs go to the workspace of the workout in Suno (its
   folders), named like the `title` of the workout; the first song of a workout creates it. By hand, in
   custom mode: paste the title, the lyrics, *Style of Music*, and *Exclude Styles* (in *Advanced
   Options*), and set *Vocal Gender* to `vocals` and the duration to `target_duration_s`. The
   [studio](../studio/README.md) shows both and has copy buttons for the texts. If you change a text there, change the file too: the files must describe the song you keep.
6. **Choose one**. Say which one in Claude Code and it downloads the WAV into the song directory and gives that version a thumbs up in Suno; it asks first, because each
   song spends one of the plan's downloads of the month. Or download it in Suno and copy it there, under any name. Keep only the one to use: each song has a
   single audio.
7. **Measure it**: *Analyze song* in the [studio](../studio/README.md), which also converts the WAV to `audio.flac` (or
   `python3 music/sync.py push <song> --no-upload` and `python3 music/analyze.py <song>`). If the song does not do what the
   track needs, run `/cycling-suno` again: with an analysis it corrects what Suno ignored. It updates the files for the next
   audio.
8. **Adapt the script** of the track to the song, with *Adapt script* in the studio (see
   [workout/README.md](../workout/README.md#adapting-a-track-to-its-song)).
9. **Upload it**: the cloud button of the track in the studio, or `python3 music/sync.py`, keeps the audio in R2.
10. **Commit** the workout file, `song.json`, `lyrics.txt`, `lyrics.es.txt` and `analysis.json`.

The WAV can be deleted after the sync: `audio.flac` holds the same audio, without loss, and is in the bucket.

**To throw a song away** and start its track again with another chapter, press *Reset song* in the
[studio](../studio/README.md#starting-a-song): it deletes the song here and in R2.

**To change a song's audio**, replace the WAV with the new one, press *Analyze song* in the [studio](../studio/README.md) (it
converts and measures it, without uploading it) and, when you are sure, upload it from the studio, which asks before
replacing, or sync with `--replace`: it overwrites the audio in the bucket for good.

## The books

Every song is about a chapter of one of the books in `books/`, and every song of a workout about a different book: a workout of
8 tracks needs 8 books. They are added and deleted on the *Books* page of the
[studio](../studio/README.md#books), or with `books.py`:

```bash
python3 music/books.py add https://www.gutenberg.org/ebooks/345   # store a book and its chapters
python3 music/books.py words                                      # count again the words of every chapter (or of one book)
python3 music/books.py list                                       # books, and the chapters with songs
python3 music/books.py remove dracula                             # only if no song uses it
```

Adding one only takes its [Project Gutenberg](https://www.gutenberg.org/) link. The rest comes from there:

| In `books/<book>/` | What it is |
|---|---|
| `book.json` | `title`, `author`, `author_died`, `translator`, `language`, `url`, `gutenberg_id`, `summary` (of the book, from Project Gutenberg) and `chapters`: `number`, `title` if it has one, and `words`, its length |
| `cover.jpg` | The cover. Not in git, downloaded again when it is missing. It is only for the studio: the art of a cover can have its own copyright, so do not use it in a video |

- **Public domain in the EU**, not only in the US: the author, and the translator if there is one, must have died more than
  70 years ago. `books.py` refuses the book if not. When Project Gutenberg does not know the year, it adds the book with a note
  (`check_rights`) to check it by hand.
- **Short chapters**: one of less than 200 words (`MIN_WORDS` in `books.py`) is listed, but no song can be about it.
- **No summaries** of the chapters are stored: `/cycling-suno` and `/cycling-lyrics` read the chapter when they write the song.
- The text of the book is not stored.

## How a song is stored

One directory per song. Text goes in git; audio goes in the R2 bucket and is git-ignored.

```
songs/gatsby/green_light/
  song.json        everything known about the song: brief, Suno prompt and audio file
  lyrics.txt       lyrics in English with Suno section tags: what is sung
  lyrics.es.txt    Spanish translation, line by line, only to read
  analysis.json    what the audio really does, written by analyze.py
  *.wav            download from Suno (only on this computer)
  audio.flac       the song (here, and in R2 in the folder of each workout that uses it)
```

The directory is the song's id: `gatsby/green_light` is what the scripts take and what a workout track has in `song`.

`song.json` ([example](songs/gatsby/green_light/song.json)) has three parts.

**1. The brief**: what the song must be. *Initialize* in the studio writes what is known from the start (`category`, the book and
chapter, and `track_type`, `bpm`, `energy` and `target_duration_s` from the track), in `songs/<book>/chapter_<n>/`. The
`cycling-suno` skill writes the rest, with what you asked for, and renames the directory to the title. Until then `sync.py`
leaves the song out of `check` and `push`, unless you name it.

| Field | Content |
|---|---|
| `title` | Song title |
| `category` | `electronic`, `rock_metal`, `latin` or `funk_disco` |
| `genre` | Its key in the [library](#the-library-of-genres), like `tech_house`. How it sounds and what to avoid are there, not in the song |
| `reference` | `book` (its directory in [`books/`](#the-books), the same as the one of the song in `songs/`), `chapter` (its number in `book.json`), `focus` (the moment of the chapter the song is about). Two songs of a workout are never about the same book |
| `track_type` | Kind of track it is written for, as in the [workout format](../workout/README.md): `warmup`, `flat`, `climb`, `intervals`, `sprint`, `recovery`, `cooldown` |
| `bpm`, `energy` | Intended tempo (60-180; 120-150 in a climb, which is [ridden on the beat](../workout/README.md#riding-on-the-beat)) and energy (1-5), on the workout scale |
| `target_duration_s` | Length wanted, in seconds. Suno only follows it roughly |
| `signature` | The one sound or musical idea that belongs only to this song: see [The signature](#the-signature) |
| `lyrics` | `language`, `point_of_view`, `feeling`, `hook` (only `language` if `vocals` is `instrumental`) |
| `vocals` | Who sings: `male` or `female` (Suno's *Vocal Gender* option), or `instrumental` |
| `structure` | The sections in order, each with `section`, `direction` (what the music does there) and, if it matters, `bars` |

### The signature

The recipe of a genre gives a correct song, but also the average one, and songs made only from it sound alike. So each song has a
signature: one sound or idea, taken from the scene of the book, that people can remember and describe. It can be a riff that
stops one note short, percussion made of an object, an odd use of the voice, or something that happens in the
song, like a beat of silence before every drop. An instrument foreign to the genre only adds a few notes: the song is still a good
song of its genre. `/cycling-suno` chooses it, uses it from the first seconds and brings it back in the
loud sections, in the lyrics if it can be sung, and in the style right after the groove.

You can ask for one: `/cycling-suno <song> make the percussion out of coins`.

`sync.py check` asks for it in every song that has no audio yet. Suno may ignore it: generate several and only keep one
where it can be heard. Green Light was made before and has none.

### The library of genres

[`sounds.json`](sounds.json) has the genres of each category, each with its recipe. `/cycling-suno` writes the
Suno prompt from the recipe of the genre and the brief of the song. It takes a genre that suits the type of track and is not in the same workout yet,
starting with the least used.

| In the file | Content |
|---|---|
| `avoid` | What every song avoids: `intense` (flat, climb, intervals, sprint) and `chill` (warm-up, recovery, cool down) |
| `sounds.<category>.<genre>` | `name` (what the studio shows), `track_types` it suits, its `bpm` range, and the recipe: `character` (optional, words that narrow the genre down, like "melodic"), `mood`, `drums`, `bass`, `instruments`, `vocals` and `production`. `{gender}` in `vocals` becomes the singer's. `avoid` (optional) is added to the common one |

- **Categories**: `electronic` (18 genres). The others are still to be made: they grow with their songs.
- **A genre that is missing**: the skill adds it here before using it. `sync.py check` rejects a song whose genre is not here.
- **Correcting a recipe** does not change the songs already made: they keep the styles in their `song.json`. Run
  `/cycling-suno` on a song to write them again.
- **Where they come from**: the styles that sold and grew the most in 2026 (Beatport, Billboard and Splice reports: house, tech
  house, melodic house, afro house, French house, speed garage, eurodance), plus trance, drum and bass and hard dance for the
  fast tracks, three calm ones, deep house for a quiet flat track, upbeat synthwave for a lively one that is not a peak, like the one before the cool down, and cosmic electronic (1970s
  space music on analog synths) for calm tracks. They describe the music: never an artist or a song, nor a copy of one.
- **Tried in Suno so far**: only `melodic_house` (Green Light). When a genre does not work, correct it here.
- `sync.py check` also checks that every genre here is complete, and says which types of track have none yet.

**2. The Suno prompt**: written from the brief and the recipe of its genre by the `cycling-suno` skill. The lyrics that go with it are in `lyrics.txt`.

| Field | Content |
|---|---|
| `style` | Suno *Style of Music*, at most 1000 characters |
| `exclude_styles` | Suno *Exclude Styles*, at most 1000 characters |

**3. The audio**: written by `sync.py`.

| Field | Content |
|---|---|
| `audio` | `source_sha256` (the WAV), `sha256`, `bytes` and `duration_s` (`audio.flac`); `keys`: where this audio is in R2, one per track that uses it; `old_keys`: where R2 still has the previous audio, until this one is uploaded |

`sync.py check` validates all of it, including that the section tags of `lyrics.txt` (at most 5000 characters) are those
of `structure`, and that `lyrics.es.txt` has the same sections with the same number of lines. A song with only the brief, or the brief and the lyrics, is valid: the rest is still to be written. The character limits are those
[measured by HookGenius](https://hookgenius.app/learn/suno-character-limits/); Suno does not publish them.

What the song *should* do is in `song.json` and what it *does* is in `analysis.json`. The workout script follows the second.

## sync.py

```bash
python3 music/sync.py                                   # validate, convert new audio, upload (= push)
python3 music/sync.py push gatsby/green_light           # the same, for one song
python3 music/sync.py push gatsby/green_light --replace # overwrite the audio in the bucket with a new one
python3 music/sync.py push --no-upload                  # convert without uploading; upload on the next push
python3 music/sync.py status --remote                   # songs, local copies and the bucket
python3 music/sync.py pull                              # on a new machine: download the audio
python3 music/sync.py check                             # validate song.json, lyrics.txt and lyrics.es.txt
python3 music/sync.py selftest                          # check request signing (AWS SigV4 test vector)
```

- **Format:** download the **WAV** from Suno (lossless). Songs are stored as **FLAC**: lossless, about half the
  size, and read directly by ffmpeg for assembly. MP3 and M4A are accepted with a warning (lossy).
- **Safety:** files are tracked by sha256. A source file already converted is skipped, a download that does not
  match fails, and the audio in the bucket is only overwritten with `--replace`.
- **In the bucket, by workout:** `<workout>/<NN>_<track type>_<title>_<bpm>bpm.flac`, with `NN` the position of the track
  in the workout (01 = the warm-up) and the bpm of the track. Green Light, Track 1 of the first workout:
  `beginner_norway_fjords_electronic_zoe/02_flat_green-light_129bpm.flac`. A song used by two workouts is in both folders; a
  song that no track uses is not uploaded. When a track moves, changes its bpm or takes another song, the next push puts
  the audio at its new key (copied inside the bucket if it is not on this computer) and removes it from the old one.
- **No dependencies:** the client is standard-library Python (S3 API with Signature V4). It reads the bucket's XML
  answers with regular expressions, because some Python builds have a broken XML parser (`pyexpat`).

## analyze.py

Suno does not follow the prompt to the letter, so the workout is adapted to the real audio. `analyze.py` listens to
`audio.flac` and writes down what happens in it and when:

```bash
python3 music/analyze.py gatsby/green_light   # one song
python3 music/analyze.py                      # every song without an up-to-date analysis
```

It needs the audio on this computer, takes about 10 s per song, and only writes `analysis.json`: the song and the workouts
stay as they are. The same audio always gives the same result.

**What it does**

1. Splits the sound into six frequency bands, from the sub-bass (kick and bass) to the highest, and measures how loud each
   one is every 10 ms.
2. **Tempo**: finds the pulse that best matches the hits, over the whole song and then in 16 s windows, one every 8 s or
   so. Suno songs can drift by a few BPM.
3. **Phases**: finds the moments where the loudness of the bands really changes and cuts the song there. A phase lasts at
   least about 8 s, so a short fill does not count.
4. Gives each phase an **intensity** and a **label**, from its loudness and from whether it has the kick.

**What it writes** (`analysis.json`)

| Field | Content |
|---|---|
| `sha256` | The audio it was measured on. If the audio changes, the analysis is out of date and is ignored |
| `version` | Version of the method; analyses from an older one are redone |
| `duration_s` | Exact length, to the hundredth of a second |
| `bpm`, `bpm_range` | Tempo of the song, and its lowest and highest |
| `phases` | `start_s`, `end_s`, `bpm`, `level_db` (loudness), `sub_db` (loudness of the kick and bass), `kick` (strong beat or not), `intensity`, `label` |
| `tempo` | The tempo along the song |
| `level`, `sub` | Loudness curves, one value every `curve_step_s`, for the waveform in the studio |

| `intensity` | Meaning, relative to the loudest phase of this song |
|---|---|
| 5 | with the kick, as loud as the loudest |
| 4 | with the kick, a bit less loud |
| 3 | no kick, nearly as loud |
| 2 | no kick, quieter |
| 1 | no kick, much quieter |

| `label` | Meaning |
|---|---|
| `drop` | has the kick |
| `steady` | has the kick, like every other phase of the song |
| `intro`, `quiet` | before the first drop: the first phase, and the others |
| `build` | gets louder right before a drop |
| `breakdown` | no kick, between drops |
| `outro` | after the last drop |

**What it is for**: `workout/fit.py` turns each phase into a segment of the track, with the hard efforts on the loud
phases (except in the cool down, which only goes down). The studio draws the phases over the script. The `cycling-suno` skill uses them to correct the prompt.

**What it cannot do**: it measures energy and does not understand the lyrics, so it cannot tell a verse from a chorus.
Intensities are relative to each song, so a 5 in a calm song is softer than a 5 in a hard one.

Green Light as an example: 4:11.84, 130 BPM instead of 126, and a strong beat only in 1:33-2:28 and 3:16-3:42, even
though the prompt asked for a constant kick and no breakdowns.

## R2 setup (once)

1. In the Cloudflare dashboard, **R2 → Create bucket** (e.g. `cycling-music`, location automatic).
2. **R2 → Manage API tokens → Create API token**, permission *Object Read & Write*, limited to that bucket
   and the other two of the project: `cycling-avatar` (avatars) and `cycling-backgrounds` (backgrounds).
3. Put the values in `music/r2.env` (git-ignored) or export them:

```
R2_ACCOUNT_ID=...          # from the R2 overview page
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=cycling-music
```

`R2_ENDPOINT` overrides the endpoint (default `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`).

## Writing prompts

The `cycling-lyrics` and `cycling-suno` skills follow these rules.

- Lyrics are original and based on the chapter: no copied text, no references to film adaptations. A song can
  focus on one concrete moment instead of summarising the chapter.
- Lyrics only use what the book has told by the end of that chapter, never facts from later ones.
- Lyrics are in English (languages are published as separate audio tracks for the voice, not the music), with a Spanish
  translation to read next to them. The translation is never sung.
- For intense tracks, keep the beat constant: state the kick in the style ("four-on-the-floor kick from the first bar to
  the last"), add instructions to the section tags (`[Verse 1: full beat]`), and fill the excluded styles (`ambient,
  downtempo, slow, ballad, breakdown, half-time, chill`).
- Make the drums explicit in the intense sections: the tag of every chorus and drop of an intense track starts with them
  (`[Chorus: loud punchy drums up front, hard kick, big claps, driving hi-hats, full energy]`), and the style repeats it.
  `[Chorus: full energy]` alone does not mention the drums.
- Songs for climbs are ridden on the beat, so the pulse must be clear and steady in every section, also the quiet ones: the
  beat never stops and the tempo never changes. Ask for at least 124 BPM.
- In the style, say what must be there, not what must not. "No breakdowns, no ambient intro" did not work in Green Light;
  what to avoid goes in the excluded styles.
- Every song has a [signature](#the-signature), and the style names it right after the drums and the bass. Around ten phrases are
  enough: the more generic words ("energetic", "festival mix", "clear vocal"), the more average the song.
- Fix a single slow section with Suno's *Replace Section* instead of regenerating the song.

## Tried and dropped

- **Audio in the git repo (or Git LFS):** 100 MB file limit, ~1–5 GB repo guidance and LFS quotas; deleted audio
  stays in the history forever.
- **Ambient-style prompts for main tracks** (first version of Green Light, 4:34): words like *deep*, *nocturnal*,
  *emotional breakdown* and an atmospheric intro gave long slow parts. Fine for warm-up and cool down only.
- **Several takes per song** (`v1`, `v2`… with a selected one): more to track than it was worth. One song, one audio.
- **A style made only of the recipe of the genre** (Green Light): every song of the genre gets nearly the same words and they all sound
  like the same AI song. Now each one has a signature.
- **A foreign instrument as the lead** (the first Twenty Times: tech house led by a harpsichord run): it did not sound like AI, but too
  strange, as if the harpsichord came from another song.
- **A foreign instrument named in the style**, even as "a few short notes" (the second Twenty Times): Suno played solos. Now only the
  tags of one or two sections name it, with the number of notes.
- **Many kinds of sections** (the second Twenty Times: verse, pre-chorus, chorus, drop and bridge, with silences between them): it sounded
  like several songs. Now there are few kinds, over the same groove.
- **The Jungle Book** as a theme: too childish for the channel.
- **Sentences in the tags of the lyrics** ("a voice says how many miles are left", the first Shore Road): Suno read it aloud as a
  question. Tags are now lists of sounds.
- **Stomp house** (the third Move It Back: foot stomps, hummed voices, muted guitar, organ and a gritty voice): too bluesy next to the other
  electronic songs, above all in its intro. The genre was taken out of the library.
- **Progressive house** (the fourth Move It Back): the beat only arrived in full after a minute, too weak for the hardest climb. It was taken out
  of the library too; `electro_house` took its place.
- **The word "Eurodance" for a climb** (the sixth Move It Back): Suno took 130 BPM as 138-140, too fast. For that sound at a lower tempo, use
  `italo_house`. **A stuttered hook** ("ba-ba-back") did not work either: a crowd hook needs long open vowels.
- **Italo house without piano** (Move It Back): Suno puts a bright keyboard that sounds like a piano in front, also with "piano" in the excluded
  styles, with the riff given to a synth or to the bass, in new songs and in covers. Another genre instead (`analog_house`, one buzzing synth)
  lost what the user liked. If a song needs this genre, expect the keyboard; the prompt does not take it out.
