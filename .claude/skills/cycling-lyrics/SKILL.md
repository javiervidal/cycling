---
name: cycling-lyrics
description: Write or rewrite only the words of a workout song whose song.json is already complete - the lyrics in English (lyrics.txt, with Suno section tags) and their Spanish translation (lyrics.es.txt), from its book reference. Use when the user asks to write, redo, improve, change or translate a line, a section or all of the lyrics of a song in music/songs/. For a new song, or one with data missing, use the cycling-suno skill, which makes everything and calls this one.
argument-hint: <path to the song, e.g. music/songs/gatsby/green_light> [what to change]
---

# Lyrics from a song's JSON

Arguments: `$ARGUMENTS`. First the song (its directory, its `song.json`, or `<book>/<song>`); anything after it is
what the user wants from the lyrics.

This skill writes two files: `lyrics.txt`, always in English, which is what Suno sings, and `lyrics.es.txt`, its Spanish
translation, to read next to it in the studio. It changes nothing in `song.json`: the brief, the style and the excluded styles
are the work of the `cycling-suno` skill, which calls this one when a song has no lyrics. The fields of `song.json` are described in `music/README.md`, "How a song is stored".

## 1. Read the brief

Read `song.json`, and `lyrics.txt` if it exists. Then run `python3 music/sync.py check <book>/<song>`.

**If the brief is not complete, stop**: there is no `song.json`, or the check reports anything about its fields ("missing
'reference.chapter'"…). Do not write or fill in anything. Tell the user what is missing and to run
`/cycling-suno <path>` first, which completes the song and writes its lyrics. What the check says about `lyrics.txt`,
`lyrics.es.txt`, `style` or `exclude_styles` is not the brief: go on.

| Field | What it decides |
|---|---|
| `reference` | `book` is the directory in `music/books/`, whose `book.json` has the title, author and `url` of the book. The moment the song is about. `focus` is the scene; the rest of the chapter is context |
| `lyrics` | `point_of_view` (who sings), `feeling`, `hook` (opens the chorus), `language` |
| `signature` | What makes the song different from any other. If it can be sung, the words carry it: see "The sound" |
| `structure` | The sections, in order. Only the sung ones get words |
| `bpm`, `target_duration_s` | How many lines fit |
| `track_type`, `energy`, and the `mood` of its `genre` in `music/sounds.json` | How much push the words need |

If `vocals` is `instrumental`, write only the tags.

## 2. Read the scene

Lyrics written from a summary of the book come out generic. Read the passage itself:

- With the `gutenberg_id` of `music/books/<book>/book.json`, the plain text is at
  `https://www.gutenberg.org/cache/epub/<id>/pg<id>.txt`. Fetch it once, find the chapter headings, then read that
  chapter: the scene closely, the rest for facts. Do not save the book in the repo.
- If it cannot be read, work from what you know of the chapter and say so in the answer.

Note for yourself, before writing (none of it is saved):

- a summary of the chapter in a few lines: what happens, where, to whom, and what they feel
- what is physically there: objects, weather, sounds, what the hands are doing
- what the singer wants right now, and what is in the way
- one detail that only this scene has

Every fact in the lyrics must be true in the book and **already told by the end of `reference.chapter`**: in that chapter or
in an earlier one. Nothing from later chapters:

- It does not matter that the singer would know it, or that it happened before the scene. If the book tells it later (a
  past, a motive, what an object means), the song does not know it yet. The user rejected a Green Light (chapter 1) with a
  train journey and a never-used pool that are only told in chapter 8.
- What you remember of the book mixes all its chapters. Trust the text of the chapter, not your memory.
- If the brief itself gives away something told later, keep it out of the lyrics and say so in the answer.
- If `lyrics.hook` mentions a character that gives the book away (see section 3), use it all the same, because it opens the
  chorus, and say so in the answer: `/cycling-suno <path>` changes it.

## 3. Write

**The words**

- **Start from things, not feelings.** Say what the singer sees and does, and let the feeling come from it. Do not name
  `lyrics.feeling`.
- **Plain speech.** Each line is something this person could say out loud. No inverted word order and no filler to reach
  a rhyme.
- **Nothing corny.** No stock images: silver moon, stars, sparks, flames, wings, broken hearts, dancing in the dark, the
  fire inside. If the scene really has a moon, find another thing to look at. The user rejected "The moon is silver on the
  lawn" for this.
- **Nothing twee.** No sweet little wonders (a rose by the road, a wistful girl who sighs) sung in a sugary voice. A tender scene is told with humour, nerve
  or plain facts. The user rejected the first Shore Road for this.
- **No line that fits any song.** If it could be moved to another song unnoticed, replace it.
- **Very specific, but without the characters.** Use the concrete things and actions of the scene, as odd and precise as they
  are, but do not mention the characters, so that someone without a deep knowledge of the book does not guess which one it is:
  - Neither by name nor by what everybody knows them for: in *Alice's Adventures in Wonderland*, no Alice and no white rabbit,
    and no cat that is only a grin either. Say "I", "you", "she", "a man at the door", or what that person does.
  - The things, places and actions of the scene are fine, also the famous ones: the user kept "green light" for *The Great
    Gatsby*. Not the title of the book.
  - The details that only a reader remembers are the best ones. In *Alice*: falling so slowly that there is time to take a jar
    off a shelf, find it empty and put it back on another one.
- **It works without the book.** The listener is on a bike and may not have read it: no plot that needs explaining.
- **Not a workout song.** No pedals, sweat or "push harder": the instructor says that.
- **Original.** No sentences or recognisable phrases from the book, and nothing from its films or other adaptations.

**The sections**

- **Verse 1** puts the listener in the scene. **Verse 2** moves it on: something changes, or is seen from another side.
- **Pre-chorus**: short lines that lean into the chorus. When it repeats, change a line so that it means more.
- **Chorus**: opens with `lyrics.hook`, simple enough to sing on the second listen, with the same words every time. The
  final chorus may be shorter, with lines from the chorus.
- **Bridge**, if there is one: the one thing the singer has not admitted.

**Few words**

- In `flat`, `climb`, `intervals` and `sprint` tracks, verses of four lines, two of them at most, and a chorus of four short lines in which
  the hook comes back at least twice. Between them, long instrumental sections with only a piece of the hook in parentheses. The user
  liked the music of the first Move It Back and found its lyrics (three verses, twenty lines, and a chorus of six) too much.
- Keep the oddest and clearest lines of the scene, and leave the rest out: the hook does the work.

**The sound**

- Lines that rhyme have the same number of beats (usually four in a verse, two to four in a chorus). Count the stresses,
  not only the syllables.
- Near rhymes are fine. Vary the rhymes: not the same sound in two sections in a row.
- In a `climb`, the rider pedals on the beat and the instructor says so: keep the rhythm of the lines very regular, with the
  stressed syllables on the beats and the same number of beats in every line of a section. The lyrics do not mention it.
- **No pause inside a line of a loud chorus.** "There goes the fence, there goes the gate" made the singer stop at the comma, and Suno took the
  kick away with her: the song seemed to stop. Use one phrase that runs to the end, like "Pick it up and move it back".
- **The `signature` of the song, if it can be sung, is in the words**: a riff in syllables ("da da da da"), a word shouted back in
  parentheses, a line that breaks off. Put it in the chorus and leave it the same every time. Nonsense syllables are fine for this,
  and only for this. If it is only an instrument or a noise, leave room for it: short lines where it plays.
- Open vowels on the long notes of the chorus; no clusters of consonants that trip at the song's BPM.

**The format** (at most 5000 characters)

- One tag per entry of `structure`, in the same order and alone on its line: `[<section>: <direction>]`, or
  `[<section>: <direction>, <bars> bars]` when it has `bars`. A blank line between sections.
- The tags are also instructions for Suno. On an intense track, the tag of every chorus, drop and other intense section
  starts with the drums ("loud punchy drums up front, hard kick…"). If the `direction` in `structure` does not say it,
  say so in the answer: `/cycling-suno <path>` corrects it.
- Suno can read a tag aloud: only sounds in it, no sentence that somebody could say.
- Everything outside the tags gets sung: no notes. Text in parentheses is sung as backing vocals. Write numbers as words.
- Length: in 4/4, one bar lasts `240 / bpm` seconds; a sung line takes about 2 bars, and an instrumental section without
  `bars` about 8. Add it up and stay at about three quarters of `target_duration_s`, because Suno adds time: the first
  Green Light added up to about 3:10 and came out at 4:12.

**The Spanish translation** (`lyrics.es.txt`)

- Written after the English is final. It is for reading, not for singing: say what the line says, without forcing rhymes
  or syllables.
- Natural Spanish from Spain, as plain as the original. Translate the meaning of idioms, not their words.
- **Line by line**: the same sections in the same order and the same number of lines in each, so that each line sits next
  to its translation. The tags keep the English name without the direction: `[Verse 1]`. Sections that are not sung keep
  their tag.
- A line that repeats in English repeats in Spanish with the same words.

## 4. Review before showing it

Read it as a stranger would, and rewrite until all of these are true:

1. Every line passes the rules of section 3. Find the weakest line of each section and write a better one.
2. Someone who has not read the book can say who is singing, where they are and what they want.
3. No character can be recognised, in the English or in the Spanish. Replace the words that give one away with other details of
   the scene, not with vaguer ones.
4. Read in time with the beat, no line needs to be rushed or stretched.
5. No important word is repeated by accident between sections.
6. For every fact, you can point to the passage that tells it, in `reference.chapter` or earlier. If you cannot, replace it.
7. Each Spanish line says the same as the English line next to it, and sounds like something a Spanish speaker would say.

## 5. Changing existing lyrics

- **The user names a line or a section**: change that and whatever has to change with it (its rhyme), and nothing else.
  What they disliked applies to the rest too: if another line has the same problem, point it out without changing it.
- **The user asks for new lyrics, or passes only the path**: write a new set from the same `reference`, with whatever else the
  user says. Do not reuse lines from the old one.
- **The user rejects an attempt**: change the idea or the image, not only the words.

Any change to the English also goes into the same lines of `lyrics.es.txt`. If only the translation is missing or wrong, fix
it and leave the English as it is.

## 6. Save and answer

Write `lyrics.txt` and `lyrics.es.txt`, also when the song already has `audio`: the next audio is generated from the new files. If the old
English lyrics are not committed in git, put them at the end of the answer, because the file was their only copy. Then run
`python3 music/sync.py check <book>/<song>` and fix what it reports. Do not commit.

If the `cycling-suno` skill called this one, do not answer yet: go back to it. Otherwise, answer with:

1. The English lyrics in a code block, ready to paste in Suno, and the Spanish translation in another one, marked as not for
   Suno.
2. In two or three lines: the scene and the idea of the song, the chapters its facts come from, and anything in the
   brief that gets in the way.
3. The next step: generate in Suno with the new lyrics. The style and the excluded styles are still good. If the song does not
   have them yet, `/cycling-suno <path>`.
