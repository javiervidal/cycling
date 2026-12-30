---
name: cycling-script
description: Write what the instructor says in a track of a workout, in every language of the workout, timed to the track and its song and ready for ElevenLabs (audio tags, voice of the avatar). Use when the user passes a workout and a track (beginner_norway_fjords_electronic_zoe "Track 2") and wants the spoken script, the instructor's lines or the ElevenLabs text, or asks to write, redo, improve or change a line of them, or the voice or personality of an instructor.
argument-hint: <workout> ["<track>"] [what you want]
---

# What the instructor says in a track

Arguments: `$ARGUMENTS`. The workout, the `name` of the track, and whatever the user wants from it. Without a track, do the first
one that has no script, and only that one: the user reviews track by track.

It writes `script/scripts/<workout>/<nn>_<track>.json` and, the first time an avatar speaks, `script/voices/<avatar>.json`. The
fields are in `script/README.md`. It never changes the workout or the song. It does not call ElevenLabs.

Do not replace a script that exists unless the user asks for it. If they name a line, change that one and nothing else.

## 1. Read

- The workout, `workout/workouts/<workout>.json`: `level`, `avatar`, `languages`, the track, and the ones before and after it.
- The song of the track, in `music/songs/<song>/`: `lyrics.txt` for its mood, and the `phases` of `analysis.json`
  (`grep -v '"level": \[\|"sub": \[\|"t_s"'`). **Without a song or its analysis, stop**: the times of the track still change when
  it is adapted to the song. Say which step is missing (`/cycling-suno`, `music/analyze.py`, `workout/fit.py`). If the track's
  segments do not add up to the length of the song, it has not been adapted either: stop too.
- `script/voices/<avatar>.json`: who is speaking. If it does not exist, write it (section 5).
- The scripts of the other tracks of the workout, to not repeat jokes, images or advice.

## 2. Plan the time

Times are seconds from the start of the track. List its changes of segment and the phases of the song, and place the lines:

1. **Every change of segment is announced before it happens**, with a line anchored by its end (`end_s` = the second of the change).
   The rider changes when the music does. It says, in this order and with the words of the next section: add or take off, the
   zone, the resistance and, if it is new or different, how the pedals should feel. When the resistance keeps its name, how much:
   "a touch off, still moderate resistance". When the rider stands up, the resistance goes first and "up!" last.
2. **The start of the track** explains it, from before second 8 to about second 30: what it is, how long, how many hard stretches and
   how hard (zone), what there is between them, and the zone and resistance of now. In a track with `on_beat`, also that it is
   ridden on the beat, one foot on every hit of the drum.
   **In the first track of the workout it explains the whole workout instead**, over all its easy segments, between one change and
   the next, never in one speech: who is speaking, landscape, length and level; the tracks in order, with the recovery and the
   hardest one; what a zone is and what each one feels like, up to which one this workout goes; what resistance is and its five
   names; that there are no numbers because every bike is different; how to stop fast (on most bikes, pushing the resistance knob down:
   always "on most bikes", some have a lever), as early as it fits; if the track is not `on_beat`, that the legs do not follow the drum
   here; and that taking some off is always fine. Each zone and resistance is explained when the rider can feel it, if the track has it.
   The warm-up builds up (`workout/README.md`): its rests do not go back to the start, and its last stretch is the hardest.
   **The cool down** says not to stop suddenly, not to get off until the pedals have stopped completely, and to stretch the legs once off the
   bike, never on it.
3. **What the rider needs to know next**, with time to do it. Standing up is explained in the segment before it, not while they get up.
4. **What the track is for**, once, in one short line, when it is quiet or the effort is already settled. Explain it with what the rider is
   doing in this track ("two minutes straight in zone four would be too much; with a rest in the middle, you can"), not with general
   theory, and so that it is understood at the first hearing. No promises of calories, weight or figures.
5. **The rest**: posture, breathing, what the effort should feel like, encouragement.

- Leave the first seconds of a drop (6 to 10) without voice: the music does that work. Quiet phases are the best place to talk.
- Between 20% and 55% of the track with voice (up to 65% in the first one, which explains the workout): more in the warm-up and in new things, less in hard blocks and at the end of the cool down.
- **One silence of 20 s or more in every working track** (not in the warm-up, recoveries or cool down), once the rider knows what to do and the
  effort is settled: a hard stretch is a good place. Drop loose advice before orders, safety or the easier option. `check.py` warns if it is missing.
- Segments under 20 s only have room for the order that ends them and, at most, one short line.
- The first and the last 3 seconds of a track have no voice: the video joins its tracks there.
- Each track is made separately. Its last line can say what comes next, but no sentence continues in the next track.

## 3. Write

### Zone and resistance

The rider must always know both, also without looking at the screen. They are said at every change, always with these exact words, which
`check.py` looks for (`ZONES` and `RESISTANCE` in `workout/validate.py`; the table is in `workout/README.md`):

| `grade_pct` | Spanish | English | How the pedals feel |
|---|---|---|---|
| 0 or less | casi sin resistencia / resistencia mínima, in turns | very light resistance | they turn easily, but there is always something to feel |
| 1 | resistencia ligera | light resistance | a flat road |
| 2-3 | resistencia media | moderate resistance | they start to feel heavy |
| 4-5 | resistencia alta | heavy resistance | a climb: you have to push |
| 6-10 | resistencia muy alta | very heavy resistance | a steep climb |

- **Zone** ("zona tres", "zone three") is how hard it is: 1 nothing hurts; 2 you can chat; 3 you can say a sentence; 4 only single
  words; 5 you cannot talk. One does not give the other: a fast flat can be zone four with moderate resistance.
- **Very light is never zero**: with no resistance the flywheel drags the legs round. Never say that the pedals turn, or the legs go, on
  their own. The first time it comes up in a workout, say that there is always something to feel.
- **To change it**: "añade" and "quita" in Spanish; "add" and "take some off" in English ("a touch" for a little). Always "resistance", not
  "tension", "gear" or "load it up".
- **"Los pedales", always in the plural in Spanish**, never "el pedal". In English, "the pedals" too.
- Never a number of resistance, or turns of the knob: every bike is different.

### The lines

- **To one person**, by "tú" in Spanish, in Spanish from Spain, and as somebody who is pedalling too. Nothing that supposes the
  rider's gender ("sentada", "listo", "campeona").
- **Orders are short and concrete**: what to touch, how much, when. Order first, reason after.
- **The other numbers of the HUD are not read out** (cadence, grade): say how it feels, and a number only when it helps.
  Every fact (seconds left, seated or standing, more or less load, first time) must be true in the workout.
- **One idea per line**, 12 seconds at most. If it needs two breaths, it is two lines.
- **Humour comes from the situation**, in the voice of `personality`. One or two jokes per track.
- **Nothing any instructor would say**: "you've got this", "give it your all", "no pain no gain", "believe in yourself", "burn those
  calories". Nothing about weight or looks.
- **Never claim to see the rider** ("great form!", "I see you sweating"): it is a recording.
- **An easier option** at every moment that may be too much for the level, without making it sound like giving up. No medical advice.
- **Never ask to tighten or pull in the belly, or to "engage the core"**: it gets in the way of breathing. For posture: long back, low
  shoulders, open chest. In Spanish it is "relaja el abdomen", never "suelta la tripa" (it sounds like diarrhoea).
- **From 95 rpm**, say how to notice that it is too fast and what to do: bouncing in the saddle means a touch more resistance or slower legs.
- **The landscape is on screen, use it**: the top, the water, the snow. Name only what is really seen at that second, checked in the video of the
  track or in a short clip (`python3 backgrounds/track.py <workout> "<track>" --from <second> --duration 0.5`). Never "at this bend": the bends
  do not follow the music.
- **Do not count or chant on the beat** ("right, left, right, left", "one, two, three, four"): the voice does not land on the beat and
  throws the rider off. Point at the drum instead. A countdown of seconds into a change is fine.
- **The song can be mentioned, not the book it comes from**, and its lyrics are not quoted.
- **Spanish and English are written, not translated**: the same order at the same moment, each as somebody would say it in that
  language, jokes included. Write first in the first language of the workout.

## 4. Write it for ElevenLabs

The text of each line is the prompt: Eleven v4 reads it as it is. One request per line, placed at its second.

- **Audio tags** in brackets, in English also in the Spanish text, before what they affect: `[warmly]`, `[calm]`, `[playful]`,
  `[encouraging]`, `[determined]`, `[softly]`, `[exhales]`, `[laughs softly]`. They describe the voice. Not actions or noises
  (`[pedalling]`, `[music]`, `[applause]`): v4 would make the sound.
- In one line of every three, more or less. An order needs none.
- `...` makes a pause, `!` gives energy, and one word in CAPITALS stands out. One of each per line at most. No SSML (`<break>`) or markdown.
- Numbers, units and abbreviations as words: "ninety", "zona tres".
- No shouting: the energy comes from the rhythm of the sentence. Shouted lines tire in thirty minutes and fight the music.

## 5. The voice of an avatar

`script/voices/<avatar>.json`, one for all the workouts of that avatar. Read its `avatar/characters/<avatar>.json` and the other voices, so that no two
instructors sound or joke alike. `personality` is for writing the lines. `design_prompt` is for Voice Design in ElevenLabs: native
language and variety first, then gender, age, `Studio quality`, persona, two or three emotions, and one or two sentences about timbre
and pace. Copy the other fields from `zoe.json`, with `voice_id` as `null`: the user chooses the voice.

## 6. Review

`python3 script/check.py <workout> --track "<track>"` until it has no errors. Then read the timeline it prints, in order:

1. Each announcement matches the segment that starts there: position, zone, resistance, more or less than before, faster or slower.
2. Someone who does not look at the screen knows what to do, and in which zone and resistance they are, at every moment.
3. "Twenty seconds" is said with about twenty seconds left.
4. No two lines give the same advice, also in the other tracks. Rewrite the flattest line.
5. Each line read aloud sounds like someone talking, and is understood at the first hearing.
6. What `check.py` cannot see is there: how to stop fast (first track), what each working track is for, an easier option in the hard parts, how to
   notice a cadence that is too fast; and the landscape that is named is really on screen.

## 7. Answer

1. The script in the first language of the workout, as a table: time, line. The other language only if the user asks for it.
2. How much of the track has voice, and what you decided that the user may want otherwise.
3. The next step: `python3 script/check.py <workout> --track "<track>" --prompt <language>` prints the text for ElevenLabs. If
   the avatar has no `voice_id`, its `design_prompt` too.

When the user rejects a line for a reason that will come up again, propose adding it here as a rule. Do not commit.
