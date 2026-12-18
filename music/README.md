# Music

Songs for the classes, generated with Suno (Pro plan: commercial use allowed for songs generated while
subscribed). Each song is based on a chapter of a public-domain book and belongs to one of the class music styles.

Lyrics and metadata live in git. The audio lives in a Cloudflare R2 bucket, because a class is hundreds of MB and
the library will grow past what a git repository should hold.

## Workflow: making a song

```
 song.json (category) ─► /cycling-suno ─► brief, lyrics, style, excluded styles ─► Suno ─► WAV
                            ▲                                                              │
                            │ not what the track needs                    Analyze song ─► audio.flac, analysis.json
                            │                                                              │
                            └──────────────────────────────────────────────────────────────┤
                                                                                           │ good
                                                              Adapt script ─► the track in the class ─► sync.py ─► R2
```

1. **Look at the track** in the class: its type, BPM, energy and length say what the song has to do. The category is the
   class's music style (see [README.md](../README.md#classes)): `electronic`, `rock_metal`, `latin` or `funk_disco`.
2. **Pick a book**, from [Project Gutenberg](https://www.gutenberg.org/), if it is a new collection. The author must have
   died more than 70 years ago, so the book is public domain in the EU too, not only in the US.
3. **Create the song**: `songs/<collection>/<song>/song.json`, where the collection is the book (e.g. `gatsby`) and the song
   a snake_case title (e.g. `green_light`). The category is enough; any other field you write is kept:

   ```json
   {"category": "electronic"}
   ```
4. **Make the song**: in Claude Code, pass its path to the [`cycling-suno`](../.claude/skills/cycling-suno/SKILL.md) skill:

   ```
   /cycling-suno music/songs/gatsby/green_light
   ```

   It completes the brief (the scene of the book, the track it is for, the sound, from the [library](#the-library-of-sounds)),
   gets the lyrics through the `cycling-lyrics` skill, and writes the style and the excluded styles. Everything is then in
   the [studio](../studio/README.md), ready to paste.
5. **Change the words**, if you want to, with the [`cycling-lyrics`](../.claude/skills/cycling-lyrics/SKILL.md) skill. Alone it
   writes new lyrics about the same scene; after the path, say what you want:

   ```
   /cycling-lyrics music/songs/gatsby/green_light the second verse is too sad
   ```

   It only touches `lyrics.txt` (English) and `lyrics.es.txt` (its Spanish translation). If the song has data missing, it
   stops and asks for `/cycling-suno` first.
6. **Generate in Suno** (custom mode): paste the title, the lyrics, *Style of Music*, and *Exclude Styles* (in *Advanced
   Options*), and set *Vocal Gender* to `sound.vocal_gender` and the duration to `target_duration_s`. The
   [studio](../studio/README.md) shows both and has copy buttons for the texts. If you change a text there, change the file too: the files must describe the song you keep.
7. **Download the WAV** and copy it into the song directory, under any name. Keep only the one to use: each song has a
   single audio.
8. **Measure it**: *Analyze song* in the [studio](../studio/README.md), which also converts the WAV to `audio.flac` (or
   `python3 music/sync.py push <song> --no-upload` and `python3 music/analyze.py <song>`). If the song does not do what the
   track needs, run `/cycling-suno` again: with an analysis it corrects what Suno ignored. It updates the files for the next
   audio.
9. **Use it in a class**: set the track's `song` and adapt the script to it (see
   [workout/README.md](../workout/README.md#adapting-a-track-to-its-song)).
10. **Upload it**: the cloud button of the track in the studio, or `python3 music/sync.py`, keeps the audio in R2.
11. **Commit** `song.json`, `lyrics.txt`, `lyrics.es.txt` and `analysis.json`.

The WAV can be deleted after the sync: `audio.flac` holds the same audio, without loss, and is in the bucket.

**To change a song's audio**, replace the WAV with the new one, press *Analyze song* in the [studio](../studio/README.md) (it
converts and measures it, without uploading it) and, when you are sure, upload it from the studio, which asks before
replacing, or sync with `--replace`: it overwrites the audio in the bucket for good.

## How a song is stored

One directory per song. Text goes in git; audio goes in the R2 bucket and is git-ignored.

```
songs/gatsby/green_light/
  song.json        everything known about the song: brief, Suno prompt and audio file
  lyrics.txt       lyrics in English with Suno section tags: what is sung
  lyrics.es.txt    Spanish translation, line by line, only to read
  analysis.json    what the audio really does, written by analyze.py
  *.wav            download from Suno (only on this computer)
  audio.flac       the song (here and in R2, at music/gatsby/green_light/audio.flac)
```

The directory is the song's id: `gatsby/green_light` is what the scripts take and what a class track has in `song`.

`song.json` ([example](songs/gatsby/green_light/song.json)) has three parts.

**1. The brief**: what the song must be. You write the `category`, and whatever else you want to decide; the `cycling-suno`
skill completes the rest.

| Field | Content |
|---|---|
| `title` | Song title |
| `category` | `electronic`, `rock_metal`, `latin` or `funk_disco` |
| `reference` | `book`, `author`, `chapter`, `focus` (the moment of the chapter the song is about); `url` (optional) |
| `track_type` | Kind of track it is written for, as in the [class format](../workout/README.md): `warmup`, `flat`, `climb`, `intervals`, `sprint`, `recovery`, `cooldown` |
| `bpm`, `energy` | Intended tempo (60-180; 120-150 in a climb, which is [ridden on the beat](../workout/README.md#riding-on-the-beat)) and energy (1-5), on the workout scale |
| `target_duration_s` | Length wanted, in seconds. Suno only follows it roughly |
| `lyrics` | `language`, `point_of_view`, `feeling`, `hook` (an instrumental song only needs `language`) |
| `sound` | `genre`, `drums`, `vocals` (or `instrumental`), `vocal_gender` (`male` or `female`, not in an instrumental song; Suno's *Vocal Gender* option); `preset` (its name in the [library](#the-library-of-sounds)), `mood`, `bass`, `instruments`, `production`, `avoid` (optional) |
| `structure` | The sections in order, each with `section`, `direction` (what the music does there) and, if it matters, `bars` |

### The library of sounds

[`sounds.json`](sounds.json) has the sounds that `/cycling-suno` chooses from, so they are not invented for every song. It
takes one that suits the type of track and is not in the same class yet, starting with the least used.

| In the file | Content |
|---|---|
| `avoid` | What every song avoids: `workout` (flat, climb, intervals, sprint) and `chill` (warm-up, recovery, cool down) |
| `sounds.<category>.<name>` | `track_types` it suits, its `bpm` range, and the fields of `sound`. `{gender}` in `vocals` becomes the singer's. `avoid` (optional) is added to the common one |

- **Categories**: `electronic` (12 sounds). The others are still to be made; meanwhile the skill writes their sounds itself.
- **Where they come from**: the styles that sold and grew the most in 2026 (Beatport, Billboard and Splice reports: house, tech
  house, melodic house, afro house, French house, speed garage, eurodance), plus trance, drum and bass and hard dance for the
  fast tracks, and three calm ones. They describe genres: never an artist or a song, nor a copy of one.
- **Tried in Suno so far**: only `melodic_house` (Green Light). When a sound does not work, correct it here.
- `sync.py check` also checks this file: complete sounds, and at least one for every type of track.

**2. The Suno prompt**: written from the brief by the `cycling-suno` skill. The lyrics that go with it are in `lyrics.txt`.

| Field | Content |
|---|---|
| `style` | Suno *Style of Music*, at most 1000 characters |
| `exclude_styles` | Suno *Exclude Styles*, at most 1000 characters |

**3. The audio**: written by `sync.py`.

| Field | Content |
|---|---|
| `audio` | `source_sha256` (the WAV), `sha256`, `bytes` and `duration_s` (`audio.flac`); `uploaded`: `true` once this audio is in R2 |

`sync.py check` validates all of it, including that the section tags of `lyrics.txt` (at most 5000 characters) are those
of `structure`, and that `lyrics.es.txt` has the same sections with the same number of lines. A song with only the brief, or the brief and the lyrics, is valid: the rest is still to be written. The character limits are those
[measured by HookGenius](https://hookgenius.app/learn/suno-character-limits/); Suno does not publish them.

What the song *should* do is in `song.json` and what it *does* is in `analysis.json`. The class script follows the second.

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
- **No dependencies:** the client is standard-library Python (S3 API with Signature V4).

## analyze.py

Suno does not follow the prompt to the letter, so the workout is adapted to the real audio. `analyze.py` listens to
`audio.flac` and writes down what happens in it and when:

```bash
python3 music/analyze.py gatsby/green_light   # one song
python3 music/analyze.py                      # every song without an up-to-date analysis
```

It needs the audio on this computer, takes about 10 s per song, and only writes `analysis.json`: the song and the classes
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
phases. The studio draws the phases over the script. The `cycling-suno` skill uses them to correct the prompt.

**What it cannot do**: it measures energy and does not understand the lyrics, so it cannot tell a verse from a chorus.
Intensities are relative to each song, so a 5 in a calm song is softer than a 5 in a hard one.

Green Light as an example: 4:11.84, 130 BPM instead of 126, and a strong beat only in 1:33-2:28 and 3:16-3:42, even
though the prompt asked for a constant kick and no breakdowns.

## R2 setup (once)

1. In the Cloudflare dashboard, **R2 → Create bucket** (e.g. `cycling-music`, location automatic).
2. **R2 → Manage API tokens → Create API token**, permission *Object Read & Write*, limited to that bucket.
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
- For workout tracks, keep the beat constant: state the kick in the style ("four-on-the-floor kick from the first bar to
  the last"), add instructions to the section tags (`[Verse 1: full beat]`), and fill the excluded styles (`ambient,
  downtempo, slow, ballad, breakdown, half-time, chill`).
- Make the drums explicit in the intense sections: the tag of every chorus and drop of a workout track starts with them
  (`[Chorus: loud punchy drums up front, hard kick, big claps, driving hi-hats, full energy]`), and the style repeats it.
  `[Chorus: full energy]` alone does not mention the drums.
- Songs for climbs are ridden on the beat, so the pulse must be clear and steady in every section, also the quiet ones: the
  beat never stops and the tempo never changes. Ask for at least 124 BPM.
- In the style, say what must be there, not what must not. "No breakdowns, no ambient intro" did not work in Green Light;
  what to avoid goes in the excluded styles.
- Fix a single slow section with Suno's *Replace Section* instead of regenerating the song.

## Tried and dropped

- **Audio in the git repo (or Git LFS):** 100 MB file limit, ~1–5 GB repo guidance and LFS quotas; deleted audio
  stays in the history forever.
- **Ambient-style prompts for main tracks** (first version of Green Light, 4:34): words like *deep*, *nocturnal*,
  *emotional breakdown* and an atmospheric intro gave long slow parts. Fine for warm-up and cool down only.
- **Several takes per song** (`v1`, `v2`… with a selected one): more to track than it was worth. One song, one audio.
- **The Jungle Book** as a theme: too childish for the channel.
