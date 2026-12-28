---
name: cycling-script
description: Write what the instructor says in a track of a workout, in every language of the workout, timed to the track and its song and ready for ElevenLabs (audio tags, voice of the avatar). Use when the user passes a workout and a track (beginner_norway_electronic_30 "Track 2") and wants the spoken script, the instructor's lines or the ElevenLabs text, or asks to write, redo, improve or change a line of them, or the voice or personality of an instructor.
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
   Its last word is the order: "...and up!". The rider changes when the music does.
2. **The start**, before second 8: what this track is and how it will feel. In a track with `on_beat`, also that it is ridden on the
   beat, one foot on every hit of the drum.
3. **What the rider needs to know next**, with time to do it. Standing up is explained in the segment before it, not while they get up.
4. **The rest**: posture, breathing, what the effort should feel like, encouragement.

- Leave the first seconds of a drop (6 to 10) without voice: the music does that work. Quiet phases are the best place to talk.
- Between 20% and 55% of the track with voice: more in the warm-up and in new things, less in hard blocks and at the end of the cool down.
- Segments under 20 s only have room for the order that ends them and, at most, one short line.
- The first and the last 3 seconds of a track have no voice: the video joins its tracks there.
- Each track is made separately. Its last line can say what comes next, but no sentence continues in the next track.

## 3. Write

- **To one person**, by "tú" in Spanish, in Spanish from Spain, and as somebody who is pedalling too. Nothing that supposes the
  rider's gender ("sentada", "listo", "campeona").
- **Orders are short and concrete**: what to touch, how much, when. Order first, reason after.
- **The numbers of the HUD are not read out.** Say how it feels ("you could still tell me a sentence"), and a number only when it helps.
  Every fact (seconds left, seated or standing, more or less load, first time) must be true in the workout.
- **Zones by feeling**: 1 nothing hurts; 2 you can chat; 3 you can say a sentence; 4 only words; 5 you do not talk.
- **One idea per line**, 12 seconds at most. If it needs two breaths, it is two lines.
- **Humour comes from the situation**, in the voice of `personality`. One or two jokes per track.
- **Nothing any instructor would say**: "you've got this", "give it your all", "no pain no gain", "believe in yourself", "burn those
  calories". Nothing about weight or looks.
- **Never claim to see the rider** ("great form!", "I see you sweating"): it is a recording.
- **An easier option** at every moment that may be too much for the level, without making it sound like giving up. No medical advice.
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

1. Each announcement matches the segment that starts there: position, more or less load, faster or slower.
2. Someone who does not look at the screen knows what to do at every moment.
3. "Twenty seconds" is said with about twenty seconds left.
4. No two lines give the same advice, also in the other tracks. Rewrite the flattest line.
5. Each line read aloud sounds like someone talking.

## 7. Answer

1. The script in the first language of the workout, as a table: time, line. The other language only if the user asks for it.
2. How much of the track has voice, and what you decided that the user may want otherwise.
3. The next step: `python3 script/check.py <workout> --track "<track>" --prompt <language>` prints the text for ElevenLabs. If
   the avatar has no `voice_id`, its `design_prompt` too.

When the user rejects a line for a reason that will come up again, propose adding it here as a rule. Do not commit.
