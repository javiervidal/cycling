#!/usr/bin/env python3
"""The books the songs are based on: books/<book>/book.json, from a Project Gutenberg link.

  python3 books.py add https://www.gutenberg.org/ebooks/345    # info, cover and chapters
  python3 books.py words                                       # count again the words of every chapter (or of one book)
  python3 books.py list                                        # the books, and the chapters that songs already use
  python3 books.py remove dracula                              # only a book that no song uses

The author (and the translator) must have died more than 70 years ago, so that the book is in the public domain in the
EU too. The text of the book is read to find its chapters and to count their words; it is not stored.
Chapters of less than MIN_WORDS words are listed, but no song can be about them.
"""
import argparse
import concurrent.futures
import datetime
import html
import json
import pathlib
import re
import string
import sys
import unicodedata
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
BOOKS = ROOT / "books"
SONGS = ROOT / "songs"
COVER = "cover.jpg"         # git-ignored: downloaded again when it is missing
GUTENBERG = "https://www.gutenberg.org"
MAX_BYTES = 30_000_000
PUBLIC_DOMAIN_YEARS = 70    # after the death of the author
MIN_CHAPTER = 300           # characters; shorter sections are titles and notes
MIN_WORDS = 200             # a shorter chapter does not give enough for a song
AT_ONCE = 4                 # books downloaded at the same time to count their words


class BookError(Exception):
    pass


def book_ids() -> list[str]:
    return sorted(p.parent.name for p in BOOKS.glob("*/book.json"))


def book_dir(book) -> pathlib.Path:
    if not re.fullmatch(r"[\w-]+", str(book)) or not (BOOKS / book / "book.json").exists():
        raise BookError(f"no book '{book}'")
    return BOOKS / book


def load(book: str) -> dict:
    return json.loads((book_dir(book) / "book.json").read_text())


def save(book: str, data: dict):
    (BOOKS / book / "book.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def uses() -> dict:
    """{book: {chapter: [song id]}}, from the references of the songs."""
    out = {}
    for path in sorted(SONGS.glob("*/*/song.json")):
        ref = json.loads(path.read_text()).get("reference") or {}
        out.setdefault(ref.get("book"), {}).setdefault(ref.get("chapter"), []).append(f"{path.parts[-3]}/{path.parts[-2]}")
    return out


def usable(chapter: dict) -> bool:
    """Whether a song can be about this chapter."""
    return chapter["words"] >= MIN_WORDS


# ---------------------------------------------------------------------------------------------------------------
# Project Gutenberg

def gutenberg_id(link: str) -> int:
    m = re.fullmatch(r"(?:https?://)?(?:www\.|m\.)?gutenberg\.org/(?:ebooks|files|cache/epub)/(\d{1,7})(?:[./?#-].*)?", str(link).strip())
    if not m:
        raise BookError(f"that is not the link of a book in Project Gutenberg, like {GUTENBERG}/ebooks/64317")
    return int(m.group(1))


def download(path: str) -> bytes:
    req = urllib.request.Request(f"{GUTENBERG}/{path}", headers={"User-Agent": "cycling-studio"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read(MAX_BYTES)
    except urllib.error.HTTPError as e:
        raise BookError(f"Project Gutenberg answered {e.code} for {path}") from e
    except OSError as e:
        raise BookError(f"cannot reach Project Gutenberg: {e}") from e


def field(rdf: str, *path: str) -> list[str]:
    """The contents of a tag of the catalogue file, inside the tags that come before it in `path`."""
    found = [rdf]
    for tag in path:
        found = [m for text in found for m in re.findall(rf"<{tag}\b[^>]*(?<!/)>(.*?)</{tag}>", text, re.S)]
    return found


def text_of(rdf: str, *path: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(next(iter(field(rdf, *path)), ""))).strip()


def person(agent: str) -> dict:
    last, _, first = re.sub(r"\s*\(.*?\)", "", text_of(agent, "pgterms:name")).partition(", ")
    died = text_of(agent, "pgterms:deathdate")
    return {"name": f"{first} {last}".strip(), "died": int(died) if died.lstrip("-").isdigit() else None}


def info(gid: int) -> dict:
    """Title, author and the rest of what the catalogue says. Refuses a book that is not in the public domain."""
    rdf = download(f"cache/epub/{gid}/pg{gid}.rdf").decode()     # plain tags, always the same: no XML parser needed
    people = {role: [person(a) for tag in tags for a in field(rdf, tag, "pgterms:agent")]
              for role, tags in {"author": ("dcterms:creator", "marcrel:aut"), "translator": ("marcrel:trl",)}.items()}
    title = text_of(rdf, "dcterms:title")
    if not title or text_of(rdf, "dcterms:type", "rdf:value") not in ("Text", ""):
        raise BookError(f"book {gid} of Project Gutenberg is not a text")
    if "public domain" not in text_of(rdf, "dcterms:rights").lower():
        raise BookError(f"“{title}” is not in the public domain")
    year = datetime.date.today().year
    for role, found in people.items():
        for p in found:
            if p["died"] and year - p["died"] <= PUBLIC_DOMAIN_YEARS:
                raise BookError(f"“{title}” cannot be used: its {role}, {p['name']}, died in {p['died']}, less than "
                                f"{PUBLIC_DOMAIN_YEARS} years ago, so it is not in the public domain in the EU")
    unknown = [p["name"] for found in people.values() for p in found if not p["died"]]
    summary = text_of(rdf, "pgterms:marc520").replace("(This is an automatically generated summary.)", "").strip()
    out = {
        "title": title,
        "author": " and ".join(p["name"] for p in people["author"]) or "Unknown",
        "author_died": max((p["died"] for p in people["author"] if p["died"]), default=None),
        "translator": " and ".join(p["name"] for p in people["translator"]) or None,
        "check_rights": f"Project Gutenberg does not say when {' and '.join(unknown)} died" if unknown else None,
        "language": text_of(rdf, "dcterms:language", "rdf:value") or "en",
        "url": f"{GUTENBERG}/ebooks/{gid}",
        "gutenberg_id": gid,
        "summary": summary or None,
    }
    return {k: v for k, v in out.items() if v is not None}


def cover(book: str) -> pathlib.Path:
    """The picture of the cover, downloaded if it is not on this computer."""
    path = book_dir(book) / COVER
    if not path.exists():
        gid = load(book)["gutenberg_id"]
        body = download(f"cache/epub/{gid}/pg{gid}.cover.medium.jpg")
        if not body.startswith(b"\xff\xd8"):
            raise BookError("Project Gutenberg has no cover for this book")
        path.write_bytes(body)
    return path


# ---------------------------------------------------------------------------------------------------------------
# Chapters, from the headings of the HTML edition

WORDS = ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen "
         "nineteen twenty").split()
ORDINALS = ("first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split()
            + "primero segundo tercero cuarto quinto sexto séptimo octavo noveno décimo".split())
NUMERAL = rf"(?:[IVXLC]+|\d+|{'|'.join(WORDS + ORDINALS)})"
CHAPTER_RE = re.compile(rf"\b(chapter|cap[íi]tulo|chapitre|kapitel|capitolo|letter|stave|canto)\s*(?:the\s+)?({NUMERAL})\b[\s.:,—–-]*(.*)$", re.I)
NUMBER_RE = re.compile(r"()([IVXLC]+|\d+)(?![\w’'])[\s.:—–-]*(.*)$")
ENDS_RE = re.compile(r"(prologue|epilogue|conclusion|pr[óo]logo|ep[íi]logo)\b()[\s.:—–-]*(.*)$", re.I)
PART_RE = re.compile(rf"(part|book|volume|parte|libro|livre|partie|teil)\s+(?:the\s+)?({NUMERAL})\b[\s.:,—–-]*(.*)$", re.I)


def numeral(text: str) -> int | None:
    if text.isdigit():
        return int(text)
    for names in (WORDS, ORDINALS[:12], ORDINALS[12:]):
        if text.lower() in names:
            return names.index(text.lower()) + 1
    if not re.fullmatch(r"[IVXLC]+", text.upper()):
        return None
    values = [{"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}[c] for c in text.upper()]
    return sum(-a if a < b else a for a, b in zip(values, values[1:] + [0]))


def plain(markup: str) -> str:
    markup = re.sub(r"<(script|style)\b.*?</\1>", " ", markup, flags=re.S | re.I)
    markup = re.sub(r"</(p|div|h\d|li|tr|blockquote)>|<br\b[^>]*>", "\n", markup, flags=re.I)
    return html.unescape(re.sub(r"<[^>]+>", " ", markup))


def tidy(title: str) -> str:
    """A heading as a title: without its final full stop, and not in capitals."""
    title = title.strip(" .:—–-")
    letters = [c for c in title if c.isalpha()]
    if len(letters) > 3 and sum(c.isupper() for c in letters) > len(letters) / 2:
        small = {"a", "an", "and", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with"}
        words = string.capwords(title).split(" ")
        title = " ".join(w.lower() if i and w.lower() in small else w for i, w in enumerate(words))
    return title


def chapters(page: str) -> list[dict]:
    """[{title, text}] in order. `title` is None when the book only numbers its chapters, from 1 to the last one."""
    start, end = re.search(r"\*\*\* ?START OF.*?\*\*\*", page, re.S), re.search(r"\*\*\* ?END OF", page)
    page = page[start.end() if start else 0:end.start() if end else len(page)]
    found = [{"level": int(m[1]), "at": m.start(), "after": m.end(), "heading": re.sub(r"\s+", " ", plain(m[2])).strip()}
             for m in re.finditer(r"<h([1-6])\b[^>]*>(.*?)</h\1>", page, re.S | re.I)]
    for i, h in enumerate(found):
        stop = next((x["at"] for x in found[i + 1:] if x["level"] <= h["level"]), len(page))
        h["text"] = re.sub(r"[ \t]+", " ", re.sub(r"\s*\n\s*", "\n", plain(page[h["after"]:stop]))).strip()
        h["part"] = PART_RE.match(h["heading"])
        h["chapter"] = CHAPTER_RE.search(h["heading"]) or NUMBER_RE.match(h["heading"]) or ENDS_RE.match(h["heading"])
        # the name of the chapter may be in a heading of its own, right below its number
        h["name"] = h["chapter"][3] if h["chapter"] else ""
        if h["chapter"] and not h["name"] and i + 1 < len(found):
            below = found[i + 1]
            if below["level"] > h["level"] and not plain(page[h["after"]:below["at"]]).strip() and not NUMBER_RE.match(below["heading"]):
                h["name"] = below["heading"]

    def at_best_level(kind: str) -> list[dict]:
        long = [h for h in found if h[kind] and len(h["text"]) >= MIN_CHAPTER]
        levels = [h["level"] for h in long]
        best = max(sorted(set(levels)), key=levels.count, default=None)
        long = [h for h in long if h["level"] == best]
        number = {h["at"]: numeral(h[kind][2]) for h in found if h[kind] and h["level"] == best}
        # a chapter of a few lines counts when its number is the one missing between its neighbours (Moby Dick, 122)
        short = [h for a, b in zip(long, long[1:]) if number[a["at"]] and number[b["at"]] == number[a["at"]] + 2
                 for h in found if a["at"] < h["at"] < b["at"] and number.get(h["at"]) == number[a["at"]] + 1 and h["text"]]
        return sorted(long + short, key=lambda h: h["at"])

    picked, kind = at_best_level("chapter"), "chapter"
    if len(picked) < 2:
        picked, kind = at_best_level("part"), "part"
    if len(picked) < 2:     # no numbers: the stories of a collection
        levels = [h["level"] for h in found if len(h["text"]) >= 5 * MIN_CHAPTER and h["level"] > 1]
        best = max(sorted(set(levels)), key=levels.count, default=None)
        picked, kind = [h for h in found if h["level"] == best and len(h["text"]) >= 5 * MIN_CHAPTER], None
    if not picked:
        text = plain(page).strip()
        if len(text) < MIN_CHAPTER:
            raise BookError("cannot find the text of the book")
        return [{"title": None, "text": text}]

    if kind is None and len(picked) == 1:
        return [{"title": None, "text": picked[0]["text"]}]

    # "Chapter 12" is enough, unless the numbers of the book start again in each part, or it has letters and an epilogue
    counted = all(h[kind][1].lower() in ("", "chapter", "part", "book") and numeral(h[kind][2]) == n
                  for n, h in enumerate(picked, 1)) if kind else True
    out = []
    for h in picked:
        title = tidy(h["heading"] if kind is None else h["name"] if kind == "chapter" else h["part"][3])
        if not title and not counted:
            last = h["chapter"] if kind == "chapter" else h["part"]
            part = next((x["part"] for x in reversed(found[:found.index(h)]) if x["part"]), None) if kind == "chapter" and last[2] else None
            title = ", ".join(f"{(m[1] or 'Chapter').capitalize()} {m[2].capitalize() if m[2].lower() in WORDS + ORDINALS else m[2].upper()}".strip()
                              for m in (part, last) if m)
        out.append({"title": title or None, "text": h["text"]})
    return out


def read_chapters(gid: int) -> list[dict]:
    return chapters(download(f"cache/epub/{gid}/pg{gid}-images.html").decode("utf-8", "replace"))


def count_words(text: str) -> int:
    return len(re.findall(r"\w+(?:[’'-]\w+)*", text))


def recount(book: str) -> dict:
    """Counts again the words of each chapter. The rest of the book, like the titles corrected by hand, stays as it is."""
    data = load(book)
    texts = read_chapters(data["gutenberg_id"])
    if len(texts) != len(data["chapters"]):
        raise BookError(f"“{data['title']}” now has {len(texts)} chapters, not {len(data['chapters'])}")
    for c, t in zip(data["chapters"], texts):
        c["words"] = count_words(t["text"])
    save(book, data)
    return data


# ---------------------------------------------------------------------------------------------------------------
# Adding and removing

def book_id(title: str) -> str:
    name = unicodedata.normalize("NFD", re.split(r"[;:,(]", title)[0]).encode("ascii", "ignore").decode().lower()
    name = re.sub(r"^(the|an?|el|la|los|las|le|les)\s+", "", name.strip())
    return re.sub(r"[^a-z0-9]+", "_", name).strip("_")


def add(link: str) -> str:
    """Stores a book and returns its id."""
    gid = gutenberg_id(link)
    for book in book_ids():
        if load(book)["gutenberg_id"] == gid:
            raise BookError(f"“{load(book)['title']}” is already here")
    data = info(gid)
    data["chapters"] = [{"number": n, **({"title": c["title"]} if c["title"] else {}), "words": count_words(c["text"])}
                        for n, c in enumerate(read_chapters(gid), 1)]
    book = book_id(data["title"]) or f"book_{gid}"
    if (BOOKS / book).exists() or (SONGS / book).exists():
        book = f"{book}_{gid}"
    (BOOKS / book).mkdir(parents=True)
    save(book, data)
    try:
        cover(book)
    except BookError as e:
        print(f"warning: {e}", file=sys.stderr)
    return book


def remove(book: str):
    d = book_dir(book)
    if songs := sorted(s for used in uses().get(book, {}).values() for s in used):
        raise BookError(f"“{load(book)['title']}” is used by {', '.join(songs)}")
    for name in ("book.json", COVER):
        (d / name).unlink(missing_ok=True)
    d.rmdir()


# ---------------------------------------------------------------------------------------------------------------

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("add", help="add a book of Project Gutenberg").add_argument("link")
    sub.add_parser("words", help="count again the words of every chapter").add_argument("books", nargs="*", metavar="book", help="default: all")
    sub.add_parser("remove", help="remove a book that no song uses").add_argument("book")
    sub.add_parser("list", help="the books and their used chapters")
    a = ap.parse_args()
    try:
        if a.cmd == "list":
            used = uses()
            for book in book_ids():
                data = load(book)
                print(f"{book}: {data['title']}, {data['author']}. {len(data['chapters'])} chapters, "
                      f"{sum(not usable(c) for c in data['chapters'])} too short; used: "
                      + (", ".join(f"{c} ({', '.join(s)})" for c, s in sorted(used.get(book, {}).items())) or "none"))
        elif a.cmd == "remove":
            remove(a.book)
            print(f"{a.book} removed")
        elif a.cmd == "words":
            failed = False
            with concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
                jobs = {book: pool.submit(recount, book) for book in a.books or book_ids()}
            for book, job in jobs.items():
                try:
                    found = job.result()["chapters"]
                except BookError as e:
                    failed = True
                    print(f"error: {book}: {e}", file=sys.stderr)
                    continue
                short = [str(c["number"]) for c in found if not usable(c)]
                print(f"{book}: {sum(c['words'] for c in found)} words in {len(found)} chapters"
                      + (f"; too short: {', '.join(short)}" if short else ""))
            return int(failed)
        else:
            book = add(a.link)
            print(f"{book}: {load(book)['title']}, {len(load(book)['chapters'])} chapters")
    except BookError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
