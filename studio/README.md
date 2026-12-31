# Cycling Studio

The app for making the workouts, from the script to the finished video. It is a local page over the files of the other
subprojects, and each of them gets its place here as it is built.

| Part | Status |
|---|---|
| Workouts and their scripts | Done |
| Music: songs, lyrics, Suno prompts, analysis, adapting the script | Done |
| What the instructor says in each track | Done |
| Backgrounds: the looks of each landscape, with their assets and rules | Done |
| Avatars: their facts and 3D view | Done |
| Videos: backgrounds, avatar timeline, voice, HUD, assembly, publishing | Not started |

## Start it

From the root of the repo:

```bash
python3 studio/serve.py
```

Then open http://localhost:8766. Stop it with Ctrl+C. It needs Python 3, and ffmpeg to analyze songs; there is nothing to
install or build.

If the port is taken, the studio is probably running already (Claude Code starts it with the `studio` preview of
`.claude/launch.json`): open the same address, or use another port with `--port 9000`.

## How it works

It reads the JSON files in `workout/workouts/`, `music/songs/`, `music/books/`, `music/sounds.json`, `script/scripts/`, `backgrounds/landscapes/` and `avatar/characters/` and keeps no data of its own. Edit the files or run
the scripts as usual: the page notices within 2 seconds. Standard-library Python and plain JavaScript, no build step.

## What it shows

The studio shows names, never the ids of the files. In the workouts, music categories (*Electronic*) and
genres (*Hard Dance*) are plain links to **Music**. Their names come from `workout/validate.py` and `music/sounds.json`. File paths only show up in the notes
that tell you what to run or edit.

The sidebar on the left has the main sections. **Workouts** has the workouts of `workout/workouts/`, one
workout per file, **Books** the books the songs are about, **Music** the library of genres, **Backgrounds** the landscapes, and **Avatars** the instructors. A new section is one more entry in `SECTIONS` of `web/app.js`, plus
its page.

### The list of workouts

A table with the level, landscape, music, instructor and length of each workout (its title, in columns), how many of its tracks have a song and are adapted to it, and its status. It
shows 50 workouts per page, sorted by title. Click a row to open the workout.

- **Search**: finds the workouts with all the words in the title.
- **Filters**: level, music, landscape, instructor and status. They add up with the search. The search, the filters and the page are
  in the URL, so *Back* and bookmarks keep them. The status filter also has *In progress*: every workout from *Music* to *Assembly*. It is
  the one chosen when you open the list; *Any status* or *Clear filters* shows them all. The filters in use have a thick border.
- **Status**: the step the workout is in, in the order of the [pipeline](../README.md#the-order-of-the-steps), worked out from the files:

  | Status | Meaning |
  |---|---|
  | Not started | no track has a song, or the workout is a skeleton without tracks |
  | Music | some track has a song, at least initialized, but not all of them have their final length |
  | Backgrounds | the music is finished: every track has a song, the script is adapted to all of them and the workout passes `validate.py`. Next, the background of each track |
  | Voices | every track has its background on this computer, rendered from the script as it is now, and the workout has no `backgrounds_open`. Next, what the instructor says and its audio |
  | Avatars | the voices are finished. Next, the instructor on the bike, synced with them |
  | Assembly | the avatars are finished. Next, the final video |
  | Done | the final video is finished |

  Two red pills are errors, not statuses: *Cannot be read*, instead of the status, when the JSON is broken (open the workout to see the
  error), and *Breaks its rules* when the workout does not pass `validate.py`. Today no workout goes past
  *Voices*: nothing makes the voices, the avatars of a workout or the final video yet. Each of those subprojects adds its check to
  `stage_of()` of `serve.py` when it starts. A workout goes back to *Backgrounds* when the script of a track changes after
  its render. It also stays there, with all its videos, while it has
  [`backgrounds_open`](../workout/README.md#format). How many tracks have a background is in the header of the workout, with that reason.

### A workout

- **The header**: level, landscape, look, music category, avatar, languages, the length against the allowed range, and the
  distance: what the background really rides, from the cadence and the grade (`meters` in `backgrounds/track.py`). Each track shows its own too.
- **The whole workout**: zones over time, with their colors above, one column per track. Click a track to open it. A blue icon
  next to its name means that its script was [approved by hand](../workout/README.md). Under the tracks there is a row for each part of the video, which
  all have to end up in R2: music, background, voices, avatar and the video of the track. Below them, the two of the whole workout: credits and final video.
  Point at an icon to see the detail:

  | Icon | Meaning |
  |---|---|
  | A dot | not made yet. For the music, something is missing before the script follows a real song: the song, its lyrics and prompt, its audio, the analysis or the adaptation |
  | A grey check | finished, but only on this computer. The cloud button next to it uploads the song or the background |
  | A percentage | the background is on its way to R2, one at a time. Keep the studio running until it ends |
  | A red ! | the background was not uploaded: the tooltip says why, and the cloud button tries again |
  | A green cloud | in R2. For the music, in the folder of every workout that uses the song (`audio.keys` in its `song.json`) |

  The backgrounds have no upload button while the workout has `backgrounds_open`, since they are going to change ([how they are
  uploaded](../backgrounds/README.md#in-r2)). Nothing makes the other parts yet: each
  subproject adds its state to `track_parts()` of `serve.py` when it starts.

- **A track**: the song's phases, level and tempo above the script, on the same time axis, so it is easy to see
  whether an effort lands on a change in the music. Press *Play song* (or the space bar) to hear it with a playhead;
  click the song to jump. Tracks [ridden on the beat](../workout/README.md#riding-on-the-beat) have an *On the beat* pill.
- **A track without a song** shows what it needs and lets you [start the song](#starting-a-song).
- **Song and Script**: in the chart and in the tables, *Song* is the script the song asks for and *Script* is the one in
  the workout file. When they are the same, *Script* is not repeated: it shows a green check.
  A track [approved by hand](../workout/README.md) has a blue *Approved by hand* pill, what was adjusted, and a blue icon
  next to its name in the chart of the whole workout. If its script is not the one the song asks for, both are shown.
- **Buttons**: only the ones with something to do. *Analyze song* shows up when the audio is new or was never analyzed (the analysis
  keeps the checksum of its audio), and *Adapt script* when the script is not the one the song asks for and is not approved by hand.

Under them, three tabs. The tab is in the URL, and stays when you open another track:

- **Song**, in two blocks:
  - *Brief*: what the song must be (category, genre, [signature](../music/README.md#the-signature), book and chapter, with a link to the
    page of the book and another to Project Gutenberg, the track it is written for, structure). Suno never sees it.
  - *For Suno*: what `/cycling-suno` wrote from the brief and the recipe of the genre, which is on the *Music* page. The
    options to set are blue pills (vocal gender, from `vocals`, and duration, from `target_duration_s`); the styles and
    the exclude styles have a copy button.
- **Lyrics**, in English and Spanish side by side: one block per section, each line next to its translation. The copy
  icon copies the English ones with their section tags.
- **Script**: what the instructor says, from [`script/`](../script/README.md). The first column has the segments of the script and, next to each one, the
  lines that start in it (its triangle is the grade: up, flat or down; stripes on the zone mean standing; the resistance is
  in the [words the instructor uses](../workout/README.md#zone-and-resistance), also in the tables above), in all the languages of the workout, and when it is
  said (estimated until there is a voice). The audio tags for the voice are in grey. The copy icon next to each language copies its text for ElevenLabs. If the script breaks a rule of `script/check.py`, the
  problems are listed above it. Without a script, the tab has the `/cycling-script` command that writes it.

### Starting a song

1. On a track without a song, choose a **book** and a **chapter**. Every song of a workout is about a different
   book, so the ones that another track uses cannot be chosen; when none is left, add another on the *Books* page. Chapters of
   less than 200 words cannot be chosen either.
2. **Initialize** creates the directory of the song and its `song.json`, with the chapter and what the track already says:
   category, type of track, BPM, energy and length. It also links the song to the track.
3. The page then shows the `/cycling-suno` command that writes the rest (scene, title, genre, lyrics and Suno prompt) and
   creates it in Suno, with a button to copy it. Paste it in Claude Code, and the page shows the song as it is written.

Until the skill starts writing, *Change*, next to the chapter, lets you choose another one.

**To start again** at any later point (you do not like the chapter, or the song), press *Reset song*, next to the name of the song.
After asking, it deletes the song everywhere but in Suno: its audio in R2, for good, and its directory (WAV, `audio.flac`, lyrics,
`song.json`, analysis), which goes to the Trash of macOS. The track is left without a song, to choose a book and a chapter. Its
segments stay as they are; if they were adapted to the old song, they are adapted again to the new one. If another
track plays the same song, only this track loses it and nothing is deleted. If R2 cannot be reached, nothing changes here.

### Books

The books of `music/books/`, with their cover, how many chapters they have, how many already have a song, and a bar
with the percentage used, of the chapters long enough for a song.

- **Add a book** with its Project Gutenberg link, nothing else. The studio stores its information, cover and chapters. This
  needs internet.
- **The page of a book** has its information and a table of its chapters: number, name, words, and *Not used* or the songs
  that use it, with a link to their track. Chapters of [less than 200 words](../music/README.md#the-books) are in grey, with a dash.
- **Delete book** only works if no song uses the book.

### Music

For information only: how `/cycling-suno` goes from a category to a Suno prompt, in five steps, and then a tab for each music
category with the genres it can choose from (the tab is in the URL), read from [`music/sounds.json`](../music/README.md#the-library-of-genres). Genres for
intense tracks and for chill tracks are apart, each with what their songs always avoid. A row shows the types of track a
genre suits, its BPM range and the songs that use it; click it to see its recipe, in the order it goes in the prompt.
Categories without genres say so. The steps are a summary of the
[`cycling-suno`](../.claude/skills/cycling-suno/SKILL.md) skill, written in `STEPS` of `web/app.js`: if the skill changes, change them too.

### Backgrounds

The landscapes of the workouts, from [`backgrounds/landscapes/`](../backgrounds/README.md#looks): a card for each one, with a picture when there is one.
The page of a landscape, which the header of a workout links to, has a *Common* tab, with the assets that all its looks share and what is
still to find, and a tab for each look, with only what is specific to it, like its sky. They have:

- **What it is like** (only the looks): its picture (or its colours, until it is made), sky, light, air, ground, map and seed, and the workout that has it.
- **In use**: the assets agreed, including the ones that the generator draws, like the fence. When the look is made, the copy icon next to
  *Credits* copies a line for each one that somebody else made, common ones included.
- **Proposed**: the ideas, not agreed yet.

Each asset has its id, like a short commit of GitHub, with an icon to copy it: use it to name the asset in the chat with Claude, which is where
assets are added, removed and given rules ([how](../backgrounds/README.md#ids-of-the-assets)). It also has what it is for, its [rules](../backgrounds/README.md#rules-of-the-assets), and where it comes from.
Moving an asset only changes the list, not the video.

The pictures of the assets come from `python3 backgrounds/thumbs.py`, which has to be run again when there are new ones.

If a file breaks the rules of `backgrounds/looks.py`, its page lists the problems.

### Avatars

The cast, from `avatar/characters/`: a card for each avatar with its status, worked out from its files:

| Status | Meaning |
|---|---|
| To generate | it has its look and prompt, but no model |
| To rig | `avatar/assets/meshy/<avatar>.glb` is there |
| Eyes to set | the rigged model (`<avatar>_rigged.glb`) is there and in the 3D view, but its eyes and mouth do not move yet |
| Ready | it also has its `irises` |
| Not on this computer | it was finished, but its rigged model is missing here |

The page of an avatar without a rigged model has everything needed to make it in Meshy, step by step: the style picture,
the prompt (800 characters at most, Meshy's limit), the value of each setting, what to check before paying for the next step, and the
name to save each file with. The steps that are done fold up by themselves when the files arrive. They are written in `making()` of
`web/app.js`, with the names Meshy used in December 2026: if Meshy changes, change them too. The page of the others, which the header of a workout links to, has:

- **3D view**: the [viewer of `avatar/web/`](../avatar/web/README.md), embedded. Drag to rotate. Click it to zoom with the wheel
  and to use its keys. The controls under it put the avatar on or off the bike, seated or standing, at any cadence, and off
  the bike play any animation clip. *Talking* makes the avatar say a sample sentence, without sound. *Open the full viewer* has every setting (shading, lean, saving a PNG…). It needs internet
  for three.js.
- **Facts**: look, height, how the model was made, rig, and the workouts that use the avatar.
- **Picture** the model was made from (`avatar/assets/reference/<avatar>.*`), and the prompt that describes
  the final character, with a copy button. Then the **files**, with their size.

The facts are in `avatar/characters/<avatar>.json` and the prompt in `<avatar>_prompt.txt`:
[how to add an avatar](../avatar/README.md#adding-an-avatar).

## Controls

| Control | Does | Same as |
|---|---|---|
| Add book | stores the book, its cover and its chapters | `python3 music/books.py add <link>` |
| Delete book | deletes the book, after asking, if no song uses it | `python3 music/books.py remove <book>` |
| Initialize | creates the song of the track, from the book and chapter chosen, and links it to the track | |
| Reset song | deletes the song, after asking: its audio from R2 and its directory (to the Trash). The track goes back to choosing a book and a chapter | |
| Analyze song | if there is a new WAV in the song's directory, converts it and records it in `song.json` as the song's audio; then measures the song (about 10 s) and writes `analysis.json` ([what it does](../music/README.md#analyzepy)) | `python3 music/sync.py push <song> --no-upload` and `python3 music/analyze.py <song>` |
| Adapt script | writes the previewed script to the workout file | `python3 workout/fit.py … --apply` |
| Cloud button of an adapted track | uploads the song to R2, in the folder of its workout, and records it in `song.json`. If R2 has another audio for the song, it asks before replacing it for good | `python3 music/sync.py push <song>`, with `--replace` if you accept |

**To change the audio of a song**, replace the WAV in its directory: the page says there is new audio and offers to analyze
it. Analyzing does not upload anything: for that, use the cloud button. Uploading needs internet and the [R2 credentials](../music/README.md#r2-setup-once). Errors are shown as red pills.

While an action runs, its button shows a spinner and what it is doing. A new action gets it by passing its name to `act()` and using `label()`
for the text of its button, in `web/app.js`.

*Adapt script* is refused when the result breaks a workout rule, or when the file changed after the preview. To undo
it, use git.

The server only listens on this computer and only answers its own page, because its calls write files.
