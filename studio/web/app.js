// Cycling Studio: draws what the server reads from the JSON files. The page keeps no state of its own beyond where you
// are, which lives in the URL:
//   #workouts?q=fjords&level=beginner&page=2    the list of workouts, from /api/library
//   #workouts/<workout>/<track>/<tab>             one workout, from /api/workout; the tabs are in TABS
//   #books                                      the books of the songs, from /api/books
//   #books/<book>/<chapter>                     one book, from /api/book
//   #music/<category>/<genre>                   the library of genres, from /api/music; each category is a tab
//   #backgrounds                                the landscapes, from /api/backgrounds
//   #backgrounds/<landscape>/<look>             one landscape: a tab for the assets that all its looks share (common), and one for each look
//   #avatars                                    the avatars, from /api/avatars
//   #avatars/<avatar>                           one avatar

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const view = {
  lib: null, section: 'workouts', query: {}, music: null, books: null, book: null, avatar: null, avatars: null, background: null, backgrounds: null, look: null, refused: null, workout: null, track: 0, tab: 'song', proposal: null, problem: null, missing: null, pick: null, busy: false, drawn: 0,
  list: { hash: '#workouts', scroll: 0 },     // the list as it was left, to go back to it
};

const SECTIONS = [['workouts', 'Workouts'], ['books', 'Books'], ['music', 'Music'], ['backgrounds', 'Backgrounds'], ['avatars', 'Avatars']];    // the sidebar
const TABS = [['song', 'Song'], ['lyrics', 'Lyrics'], ['script', 'Script']];     // under a track
const PAGE_SIZE = 50;

// The status of a workout: the step it is in, in order. The server works it out (stage_of() in serve.py).
const STAGES = [['new', 'Not started'], ['music', 'Music'], ['backgrounds', 'Backgrounds'], ['voices', 'Voices'], ['avatars', 'Avatars'],
  ['assembly', 'Assembly'], ['done', 'Done']];
const STATES = {
  no_song: 'No song yet', missing: 'Song not found', to_write: 'Song to write', no_audio: 'Song without audio',
  new_audio: 'New audio to analyze', not_analyzed: 'Song to analyze', to_adapt: 'Script to adapt', not_local: 'Audio not on this computer',
  adapted: 'Adapted to its song, not in R2 yet', synced: 'Adapted to its song, and the song is in R2',
};
const isAdapted = (t) => t.state === 'adapted' || t.state === 'synced';
// The parts of the video, which all end up in R2 (track_parts() in serve.py): a row for each one under the tracks, and the ones of the whole workout.
const PARTS = [['music', 'Music'], ['background', 'Background'], ['voices', 'Voices'], ['avatar', 'Avatar'], ['video', 'Track video']];
const WORKOUT_PARTS = [['credits', 'Credits'], ['video', 'Final video']];
const ICONS = {
  adapted: 'M3 8.5l3.2 3.2L13 5',
  synced: 'M4.6 12.5a3.1 3.1 0 0 1-.3-6.2 4 4 0 0 1 7.7.9 2.7 2.7 0 0 1-.4 5.3zM6 9.3l1.5 1.5 2.6-2.8',
  approved: 'M6 7.4a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM1.4 13.8c0-2.6 1.9-4.3 4.6-4.3 1 0 1.9.2 2.6.7M9.6 12.2l1.7 1.7 3.3-3.6',
  upload: 'M4.8 11.5a2.9 2.9 0 0 1-.5-5.7 4 4 0 0 1 7.7.9 2.5 2.5 0 0 1-.3 4.8M8 14V8.2M5.9 10.2L8 8.1l2.1 2.1',
};

// The copy and check icons of GitHub (Octicons, MIT license)
const GITHUB = {
  copy: ['M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z',
    'M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'],
  check: ['M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z'],
};

const km = (m) => `${(m / 1000).toFixed(1)} km`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const total = (segments) => segments.reduce((sum, s) => sum + s.duration_s, 0);
const TRACK_NAMES = { warmup: 'Warm-up', cooldown: 'Cool down' };
const trackName = (type) => TRACK_NAMES[type] ?? capital(type);
const language = (code) => new Intl.DisplayNames(['en'], { type: 'language' }).of(code);
// The page shows names, never the ids of the files. In the workouts, categories and genres are links to Music.
const categoryName = (id) => view.lib.styles[id] ?? capital(id);
const genreName = (category, id) => view.lib.genres?.[category]?.[id] ?? capital(id.replaceAll('_', ' '));
const categoryLink = (id) => id && el('a', { href: `#music/${id}` }, categoryName(id));
const genreLink = (category, id) => id && el('a', { href: `#music/${category}/${id}` }, genreName(category, id));
const onBeat = (t) => Boolean(t.music?.on_beat);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** el('div.a.b', {onclick, title, style: {}}, ...children): text is always inserted as text. */
function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag);
  node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') Object.assign(node.style, v);
    else if (k.startsWith('on')) node[k] = v;
    else if (k === 'tip') hover(node, v);
    else if (k.startsWith('aria-')) node.setAttribute(k, String(v));
    else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

function svg(width, height, ...shapes) {
  const make = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const root = make('svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  root.append(...shapes.map(([tag, attrs]) => make(tag, attrs)));
  return root;
}

function hover(node, text) {
  node.onpointermove = (e) => {
    const tip = $('tip');
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.min(e.clientY + 16, innerHeight - tip.offsetHeight - 8)}px`;
  };
  node.onpointerleave = () => { $('tip').hidden = true; };
}

function toast(text, bad = false) {
  const box = $('toast');
  box.classList.toggle('bad', bad);
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.hidden = true; }, 6000);
}

async function api(path, body) {
  const r = await fetch(path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

// ---------------------------------------------------------------------------------------------------------------
// State

const workout = () => view.workout;
const track = () => workout()?.tracks[view.track];

async function load() {
  view.lib = await api('/api/library');
  for (const [z, colour] of Object.entries(view.lib.zone_colours)) document.documentElement.style.setProperty(`--z${z}`, colour);
  await open();
}

/** The section of the URL; in Workouts, also the workout and track, or the search and filters of the list. */
function route() {
  const [path, search] = location.hash.slice(1).split('?');
  const [section, id, n, tab] = path.split('/');
  if (section === 'music') return { section, id };
  if (section === 'books') return { section, id, n };
  if (section === 'avatars') return { section, id };
  if (section === 'backgrounds') return { section, id, look: n };
  return section === 'workouts' && id ? { section, id, n, tab } : { section: 'workouts', query: Object.fromEntries(new URLSearchParams(search)) };
}

/** Reads what the URL asks for and draws it. */
async function open() {
  const ticket = ++view.drawn;
  const { section, id, n, tab, query, look } = route();
  const next = { section, music: null, books: null, book: null, avatar: null, avatars: null, background: null, backgrounds: null, look: null, workout: null, track: 0, proposal: null, problem: null, missing: null,
    tab: TABS.some(([key]) => key === tab) ? tab : 'song' };
  if (section === 'music') {
    try {
      next.music = await api('/api/music');
    } catch (e) { next.problem = e.message; }
  } else if (section === 'books') {
    try {
      if (id) next.book = await api(`/api/book?${new URLSearchParams({ id })}`); else next.books = (await api('/api/books')).books;
    } catch (e) { next.missing = e.message; }
  } else if (section === 'avatars') {
    try {
      next.avatars = await api('/api/avatars');
      next.avatar = id && next.avatars.avatars.find((a) => a.id === id);
      if (id && !next.avatar) next.missing = `There is no avatar “${id}”.`;
    } catch (e) { next.missing = e.message; }
  } else if (section === 'backgrounds') {
    try {
      next.backgrounds = (await api('/api/backgrounds')).backgrounds;
      next.background = id && next.backgrounds.find((b) => b.id === id);
      next.look = look;
      if (id && !next.background) next.missing = `There is no background “${id}”.`;
    } catch (e) { next.missing = e.message; }
  } else if (id) {
    try {
      next.workout = await api(`/api/workout?${new URLSearchParams({ id })}`);
      const { tracks } = next.workout;
      // without a track in the URL, open the first one that has a song
      next.track = n ? Math.min(Math.max(0, Number(n) - 1 || 0), Math.max(0, tracks.length - 1))
        : Math.max(0, tracks.findIndex((t) => t.song));
    } catch (e) { next.missing = e.message; }
    const track = next.workout?.tracks[next.track], place = `${id}/${next.track}`;
    next.pick = view.pick?.place === place ? view.pick : null;      // what is being chosen survives a change in the files
    if (track && (!track.song || (next.pick && track.song.only_started))) {
      try {
        next.pick = await readPick(next.pick ?? { place }, next.workout);
      } catch (e) { next.problem = e.message; }
    } else {
      next.pick = null;
    }
    if (track?.song?.state === 'analyzed') {
      try {
        next.proposal = await api(`/api/fit?${new URLSearchParams({ workout: id, track: next.track })}`);
      } catch (e) { next.problem = e.message; }
    }
  } else {
    view.query = { ...DEFAULTS, ...query };
    view.list.hash = location.hash || '#workouts';
  }
  if (ticket !== view.drawn) return;    // something else was opened meanwhile
  Object.assign(view, next);
  draw();
}

const spinner = () => el('span.spinner', { 'aria-hidden': true });
/** The text of a button. While its action (`what`, see act) runs, a spinner and what it is doing. */
const label = (what, text, doing) => (view.busy === what ? [spinner(), doing] : text);

/** Runs a call that writes files. `what` is the button that shows it is working, through label(); `call` returns false if nothing was done. */
async function act(what, call, done) {
  view.busy = what;
  draw();
  try {
    if (await call() !== false) toast(done);
  } catch (e) { toast(e.message, true); }
  view.busy = false;
  await load();
}

/** Asks before something that cannot be undone. */
function ask(title, text, yes) {
  const box = $('ask');
  box.returnValue = '';
  box.replaceChildren(el('h2', { id: 'ask-title' }, title), el('p', {}, text), el('form.controls', { method: 'dialog' },
    el('button', { value: '', autofocus: true }, 'Cancel'), el('button.main', { value: 'yes' }, yes)));
  box.setAttribute('aria-labelledby', 'ask-title');
  box.showModal();
  return new Promise((resolve) => { box.onclose = () => resolve(box.returnValue === 'yes'); });
}

const upload = ({ id, song }) => act(`sync ${id}`, async () => {
  const { result } = await api('/api/sync', { song: id });
  if (result !== 'other') return true;
  if (!await ask(`Replace the audio of “${song.title}” in R2?`,
    'R2 has a different audio for this song. Replacing it with the one on this computer cannot be undone.', 'Replace audio')) return false;
  return api('/api/sync', { song: id, replace: true });
}, `${song.title} is in R2`);

/** Leaves the track open without its song, to start another one. */
async function reset({ id, song, played }) {
  const s = workout(), t = track(), index = view.track, name = song?.title ? `“${song.title}”` : 'the song';
  const uploaded = song?.audio?.keys?.length || song?.audio?.old_keys?.length;
  const text = played > 1 ? `${t.name} is left without a song. Another track plays it too, so its files are kept.`
    : [song && `Its files${song.audio ? ', with the audio,' : ''} go to the Trash.`, uploaded && 'Its audio is deleted from R2, and that cannot be undone.',
      `${t.name} is left without a song, to choose another book and chapter.`, song && 'The versions in Suno are not touched.'].filter(Boolean).join(' ');
  if (!await ask(`Reset ${name}?`, text, 'Reset song')) return;
  act('reset', () => api('/api/songs/reset', { workout: s.id, track: index, revision: s.revision, song: id }), `${t.name} has no song now`);
}

const resetButton = (song) => el('button.copy', { disabled: Boolean(view.busy), onclick: () => reset(song) }, label('reset', 'Reset song', 'Resetting…'));

// ---------------------------------------------------------------------------------------------------------------
// Drawing

function draw() {
  $('tip').hidden = true;
  drawSidebar();
  const s = workout(), onTab = document.activeElement?.closest('.tabs');
  document.title = `${(s ?? view.book)?.title ?? view.avatar?.name ?? view.background?.name ?? Object.fromEntries(SECTIONS)[view.section]} · Cycling Studio`;
  if (view.section === 'music') {
    drawMusic();
  } else if (view.section === 'books') {
    if (view.book) drawBook(view.book); else drawBooks();
  } else if (view.section === 'avatars') {
    if (view.avatar) drawAvatar(view.avatar); else drawAvatars();
  } else if (view.section === 'backgrounds') {
    if (view.background) drawBackground(view.background); else drawBackgrounds();
  } else if (s) {
    const scroll = document.querySelector('.overview')?.scrollLeft ?? 0;
    $('main').replaceChildren(...[back(view.list.hash, 'Workouts'), header(s), overview(s), s.tracks.length ? trackPanel(s, track())
      : s.stage === 'broken' ? '' : el('p.note', {}, 'This workout is planned. Its tracks are not written yet.')]);
    const strip = document.querySelector('.overview');
    if (strip) strip.scrollLeft = scroll;
  } else if (view.missing) {
    $('main').replaceChildren(back(view.list.hash, 'Workouts'), el('h1', {}, 'Cannot open this workout'), el('p.note', {}, view.missing));
  } else {
    drawList();
  }
  if (onTab) document.querySelector('.tabs [aria-current="page"]')?.focus({ preventScroll: true });
  setAudio();
  tick();
}

function drawSidebar() {
  const current = (key) => (key !== view.section ? {} : { 'aria-current': workout() || view.book || view.avatar || view.background || view.missing ? 'true' : 'page' });
  $('sidebar').replaceChildren(el('p.brand', {}, 'Cycling Studio'), el('ul', {}, SECTIONS.map(([key, name]) => el('li', {},
    el('a', { href: `#${key}`, ...current(key) }, name)))));
}

const back = (href, name) => el('a.back', { href }, svg(16, 16, ['path', { d: 'M10 3L5 8l5 5' }]), name);

// ---------------------------------------------------------------------------------------------------------------
// List of workouts

// The filters: name in the URL, label, field of the workout, and its choices as {key: name}
const FILTERS = [
  ['level', 'All levels', 'level', () => view.lib.level_names],
  ['music', 'All music', 'music_style', () => view.lib.styles],
  ['landscape', 'All landscapes', 'landscape', () => view.lib.landscapes],
  ['instructor', 'All instructors', 'avatar', () => Object.fromEntries([...new Set(view.lib.workouts.map((s) => s.avatar).filter(Boolean))].sort().map((a) => [a, capital(a)]))],
  ['status', 'Any status', 'stage', () => ({ progress: 'In progress', ...Object.fromEntries(STAGES) })],
];
const DEFAULTS = { status: 'progress' };     // the filters when the URL does not say
const ALL = { status: 'any' };                // how the URL says “no filter” where there is a default
// In progress: started and not done. It is only in the filter, over the steps in between.
const hasValue = (s, field, value) => (field === 'stage' && value === 'progress' ? !['new', 'done', 'broken'].includes(s.stage) : s[field] === value);
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const listHash = (query) => {
  const search = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString();
  return `#workouts${search ? `?${search}` : ''}`;
};

/** Changes the search or a filter. It starts again at page 1, and typing does not fill the browser's history. */
function refine(change) {
  history.replaceState(null, '', listHash({ ...view.query, page: null, ...change }));
  open();
}

/** The filters of the URL that exist: [field, value]. */
const activeFilters = () => FILTERS.filter(([key, , , choices]) => Object.hasOwn(choices(), view.query[key] ?? ''))
  .map(([key, , field]) => [field, view.query[key]]);

function matches() {
  const words = plain(view.query.q ?? '').split(/\s+/).filter(Boolean), filters = activeFilters();
  return view.lib.workouts.filter((s) => filters.every(([field, value]) => hasValue(s, field, value))
    && words.every((w) => plain(s.title).includes(w)))
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }) || a.id.localeCompare(b.id));
}

function drawList() {
  // the search box stays in place between draws, so that it keeps the focus and the cursor while typing
  if (!$('results')) {
    $('main').replaceChildren(el('h1', {}, 'Workouts'),
      el('div.filters', { role: 'search' },
        el('input', { id: 'q', type: 'search', placeholder: 'Search workouts', 'aria-label': 'Search workouts', autocomplete: 'off',
          oninput: (e) => refine({ q: e.target.value }) }),
        FILTERS.map(([key, all, , choices]) => el('select', { id: `f-${key}`, 'aria-label': capital(key),
          onchange: (e) => refine({ [key]: e.target.value }) },
        el('option', { value: ALL[key] ?? '' }, all), Object.entries(choices()).map(([value, name]) => el('option', { value }, name)))),
        el('button', { id: 'clear', onclick: () => { refine({ q: null, ...Object.fromEntries(FILTERS.map(([key]) => [key, ALL[key]])) }); $('q').focus(); } }, 'Clear filters')),
      el('div', { id: 'results', tabindex: -1 }));
  }
  const { q = '' } = view.query;
  if ($('q').value !== q) $('q').value = q;
  for (const [key, , , choices] of FILTERS) {
    const value = view.query[key] ?? '', on = Object.hasOwn(choices(), value), select = $(`f-${key}`);
    select.value = on ? value : ALL[key] ?? '';
    select.classList.toggle('on', on);
  }
  $('clear').hidden = !q && !activeFilters().length;

  const found = matches(), pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(view.query.page)) || 1), pages), first = (page - 1) * PAGE_SIZE;
  const shown = found.slice(first, first + PAGE_SIZE);
  $('results').replaceChildren(...(shown.length ? [
    el('p.meta', { role: 'status' }, pages > 1 ? `${first + 1}–${first + shown.length} of ${found.length} workouts`
      : `${found.length} workout${found.length === 1 ? '' : 's'}`),
    workoutsTable(shown), pages > 1 ? pager(page, pages) : '',
  ] : view.lib.workouts.length ? [el('p.note', { role: 'status' }, 'No workout matches the search and the filters.')]
    : [el('p.note', {}, 'No workouts yet. Add a file to ', el('code', {}, 'workout/workouts/'), ' and it shows up here.')]));
}

function workoutsTable(workouts) {
  const stages = Object.fromEntries(STAGES);
  const count = (s, n) => (s.track_count ? `${n} of ${s.track_count}` : '–');
  return el('div.scroll', {}, el('table.workouts', {},
    el('thead', {}, el('tr', {}, ['Level', 'Landscape', 'Music', 'Instructor', 'Length', 'Songs', 'Adapted', 'Status'].map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, workouts.map((s) => el('tr', {},
      // the parts of the title, one per column; a file that cannot be read only has its name
      s.stage === 'broken' ? el('td', { colspan: 3 }, el('a', { href: `#workouts/${s.id}` }, s.title)) : [
        el('td', {}, el('a', { href: `#workouts/${s.id}`, 'aria-label': s.title }, view.lib.level_names[s.level] ?? s.level)),
        el('td', {}, view.lib.landscapes[s.landscape] ?? s.landscape), el('td', {}, s.music_style ? categoryName(s.music_style) : '–')],
      [s.avatar ? capital(s.avatar) : '–', s.length_s ? mmss(s.length_s) : '–', count(s, s.songs), count(s, s.adapted)].map((v) => el('td', {}, v)),
      el('td', {}, s.stage === 'broken' ? el('span.pill.bad', {}, 'Cannot be read')
        : [stages[s.stage], s.errors.length ? el('span.pill.bad.after', {}, 'Breaks its rules') : null]))))));
}

function pager(page, pages) {
  const link = (name, to) => (to < 1 || to > pages ? el('span', { 'aria-disabled': true }, name)
    : el('a', { href: listHash({ ...view.query, page: to > 1 ? to : null }) }, name));
  return el('nav.pager', { 'aria-label': 'Pages' }, link('Previous', page - 1), `Page ${page} of ${pages}`, link('Next', page + 1));
}

// ---------------------------------------------------------------------------------------------------------------
// One workout

function header(s) {
  const lib = view.lib;
  const bits = [lib.level_names[s.level], lib.landscapes[s.landscape] && el('a', { href: `#backgrounds/${s.landscape}` }, lib.landscapes[s.landscape]),
    lib.looks[s.landscape]?.[s.look] && el('a', { href: `#backgrounds/${s.landscape}/${s.look}` }, lib.looks[s.landscape][s.look]), categoryLink(s.music_style), s.avatar && el('a', { href: `#avatars/${s.avatar}` }, capital(s.avatar)),
    s.languages?.map(language).join(', ')].filter(Boolean);
  const range = lib.levels[s.level]?.duration;
  return el('header', {},
    el('h1', {}, s.title),
    el('p.meta', {}, bits.flatMap((b, i) => (i ? [' · ', b] : [b]))),
    s.length_s ? el('p.meta', {}, `${mmss(s.length_s)} long${range ? ` (allowed ${mmss(range[0])}–${mmss(range[1])})` : ''} · ${km(s.length_m)}`) : null,
    s.backgrounds_open ? el('p.note', {}, el('b', {}, 'Backgrounds not finished. '), s.backgrounds_open) : null,
    s.errors.length ? el('div.errors', {}, el('b', {}, 'This workout breaks its rules'),
      el('ul', {}, s.errors.map((e) => el('li', {}, e)))) : null);
}

const trackHash = (s, index, tab) => `#workouts/${s.id}/${index + 1}${tab === 'song' ? '' : `/${tab}`}`;
const resistance = (s) => view.lib.resistance.find((r) => s.grade_pct <= r.up_to).name;
const describe = (s) => `Zone ${s.zone}, ${resistance(s)} resistance, ${s.position}, ${s.cadence_rpm} rpm, ${s.grade_pct}% grade`;

function overview(s) {
  if (!s.tracks.length) return '';
  const columns = s.tracks.map((t, i) => el('div.ov-column', { style: { flexGrow: t.length_s } }, el('button.ov-track', {
    'aria-pressed': i === view.track,
    onclick: () => { location.hash = trackHash(s, i, view.tab); },
    tip: `${t.name}\n${mmss(t.start_s)}–${mmss(t.start_s + t.length_s)} (${mmss(t.length_s)})\nKm ${(t.start_m / 1000).toFixed(1)}–${((t.start_m + t.length_m) / 1000).toFixed(1)} (${km(t.length_m)})\n${t.work_method}\n${onBeat(t) ? 'Ridden on the beat\n' : ''}${STATES[t.state]}${approved(t) ? `\nApproved by hand: ${t.approved_by_hand}` : ''}`,
  },
  el('span.ov-bars', {}, t.segments.map((g) => el(`span.z${g.zone}${g.position === 'standing' ? '.standing' : ''}`,
    { style: { flex: `${g.duration_s} 1 0`, height: `${g.zone * 20}%` } }))),
  el('span.ov-text', {}, el('span.ov-name', {}, el('b', {}, t.name), onBeat(t) ? el('span.pill', {}, 'On the beat') : null,
    approved(t) ? el('span.approved', { role: 'img', 'aria-label': 'Approved by hand' }, icon('approved')) : null), el('span', {}, mmss(t.length_s)), el('span', {}, km(t.length_m)),
    el(t.song ? 'span.has-song' : 'span', {}, t.song?.song?.title || STATES[t.state]))), PARTS.map(([key, name]) => partCell(s, i, t, key, name))));
  return el('section', { 'aria-label': 'Whole workout' },
    el('div.legend', {}, [1, 2, 3, 4, 5].filter((z) => z <= (view.lib.levels[s.level]?.max_zone ?? 5))
      .map((z) => el('span', {}, el(`i.z${z}`), `Zone ${z}`)), el('span', {}, el('i.standing'), 'Standing')),
    el('div.overview', {}, el('div.overview-in', {}, el('div.ov-names', { 'aria-hidden': true }, PARTS.map(([, name]) => el('span', {}, name))), columns)),
    el('div.whole', {}, WORKOUT_PARTS.map(([key, name]) => el('div', {}, el('span', { 'aria-hidden': true }, name), partIcon(s.parts[key], name)))));
}

const icon = (name) => svg(16, 16, ['path', { d: ICONS[name] }]);

/** Whether the approval of the script still holds: `fit.py` ignores it when the song has another length. */
const approved = (t) => Boolean(t.approved_by_hand) && t.song?.state === 'analyzed' && t.state !== 'to_adapt';

const PART_STATES = { synced: 'In R2', local: 'On this computer, not in R2 yet', none: 'Not made yet', failed: 'Not uploaded' };

/** The state of a part of the video: a green cloud when it is in R2, a grey check when it is only on this computer, a dot until it is made. */
const partIcon = (state, name, detail) => el(`span.part-state.${state}`, { role: 'img', 'aria-label': `${name}: ${PART_STATES[state]}`, tip: `${name}\n${detail ?? PART_STATES[state]}` },
  state === 'none' ? null : state === 'failed' ? '!' : icon(state === 'synced' ? 'synced' : 'adapted'));

/** One cell under a track of the chart, with the button that uploads what is finished: its song, or its background. */
function partCell(s, i, t, key, name) {
  const send = (what, busy, onclick) => el(`button.upload${busy ? '.working' : ''}`, { disabled: Boolean(view.busy), onclick,
    'aria-label': `${busy ? 'Uploading' : 'Upload'} the ${what} of ${t.name} to R2`, tip: busy ? `Uploading the ${what} to R2…` : `Upload the ${what} to R2` }, busy ? spinner() : icon('upload'));
  let detail = null, more = null;
  if (key === 'music') {
    detail = STATES[t.state];
    if (t.state === 'adapted') more = send('song', t.song && view.busy === `sync ${t.song.id}`, () => upload(t.song));
  } else if (key === 'background' && t.parts.background === 'local') {
    const { percent, error } = t.uploading ?? {}, what = `background ${i}`;
    if (percent !== undefined) more = el('span.sending', { tip: 'On its way to R2. Keep the studio running' }, spinner(), `${percent}%`);
    else if (!s.backgrounds_open) more = send('background', view.busy === what, () => act(what, () => api('/api/backgrounds/upload', { workout: s.id, track: i }), `The background of ${t.name} is on its way to R2`));
    detail = error ? `Not uploaded: ${error}` : s.backgrounds_open ? 'On this computer. It can be uploaded when the backgrounds of the workout are finished' : null;
    if (error) return el('div.ov-part', {}, partIcon('failed', `${name} of ${t.name}`, detail), more);
  }
  return el('div.ov-part', {}, partIcon(t.parts[key], `${name} of ${t.name}`, detail), more);
}

function trackPanel(s, t) {
  const p = view.proposal;
  const changed = p && !same(p.segments, t.segments);
  return el('section.track', {},
    el('div.track-head', {}, el('div', {}, el('h2', {}, t.name,
      onBeat(t) ? el('span.pill', { tip: 'The instructor announces it: one pedal stroke, right or left, on every beat' }, 'On the beat') : null,
      approved(t) ? el('span.pill.with-icon', { tip: t.approved_by_hand }, icon('approved'), 'Approved by hand') : null),
      el('p.meta', {}, [...new Set([trackName(t.type), t.work_method]), `starts at ${mmss(t.start_s)}`, `${km(t.length_m)}, from ${(t.start_m / 1000).toFixed(1)} to ${km(t.start_m + t.length_m)}`].join(' · ')))),
    facts(t),
    lanes(t, p?.segments),
    t.song && t.state !== 'to_write' ? controls(s, t, changed) : null,
    notes(s, t, changed),
    el('div.columns.scripts', {},
      p ? table('Song', p.segments) : null,
      p && !changed ? el('section', {}, el('h3', {}, 'Script'), check()) : table('Script', t.segments)),
    t.song?.song || t.speech ? tabs(s, t) : null);
}

/** The song, its lyrics and what the instructor says. Links, so that the tab is in the URL and stays when changing track. */
function tabs(s, t) {
  const content = {
    song: () => (t.song?.song ? songCard(t.song) : el('p.note', {}, 'No song yet.')),
    lyrics: () => (t.song?.lyrics ? lyricsCard(t.song) : el('p.note', {}, 'No lyrics yet.')),
    script: () => speechCard(s, t),
  };
  return el('div', {}, el('nav.tabs', { 'aria-label': `Details of ${t.name}` }, TABS.map(([key, name]) => el('a', {
    href: trackHash(s, view.track, key), 'aria-current': key === view.tab ? 'page' : 'false' }, name))),
  content[view.tab]());
}

// Stands in for the script where it would repeat the song's
function check() {
  return el('p.check', {}, svg(16, 16, ['path', { d: 'M3 8.5l3.2 3.2L13 5' }]), 'Same as the song');
}

function facts(t) {
  const a = t.song?.analysis;
  const fact = (name, value, extra) => el('div', {}, el('dt', {}, name), el('dd', {}, value, extra ? el('small', {}, extra) : null));
  if (!a) {
    return el('dl.facts', {}, fact('Length', mmss(t.length_s)), fact('Music wanted', `${t.music.bpm} BPM`,
      `energy ${t.music.energy} of 5${t.music.mood ? `, ${t.music.mood}` : ''}`));
  }
  const kick = a.phases.filter((p) => p.kick).reduce((sum, p) => sum + p.end_s - p.start_s, 0);
  const planned = t.song.song.bpm;
  return el('dl.facts', {},
    fact('Song length', `${Math.floor(a.duration_s / 60)}:${(a.duration_s % 60).toFixed(2).padStart(5, '0')}`,
      isAdapted(t) ? 'same as the script' : `script is ${mmss(t.length_s)}`),
    fact('Real tempo', `${a.bpm} BPM`, [a.bpm_range[0] !== a.bpm_range[1] && `drifts ${a.bpm_range.join('–')}`,
      planned && planned !== a.bpm && `prompt asked for ${planned}`].filter(Boolean).join(', ')),
    fact('With a strong beat', `${Math.round(100 * kick / a.duration_s)}%`, `${mmss(kick)} of the song`));
}

// Every lane shares one time axis, so a change in the song and a change in the script line up by eye.
// `fitted` is the script the song asks for, when the song is analyzed.
function lanes(t, fitted) {
  const a = t.song?.analysis;
  const span = Math.max(t.length_s, a ? Math.round(a.duration_s) : 0, fitted ? total(fitted) : 0);
  const pct = (s) => `${100 * s / span}%`;
  const lane = (name, strip) => el('div.lane', {}, el('span', {}, name), strip);
  const at = (start, seconds) => ({ left: pct(start), width: pct(seconds) });

  const script = (segments) => {
    let start = 0;
    return el('div.strip', {}, segments.map((g) => {
      const from = start;
      start += g.duration_s;
      return el(`div.block.zone.z${g.zone}${g.position === 'standing' ? '.standing' : ''}`, {
        style: at(from, g.duration_s),
        tip: `${mmss(from)}–${mmss(from + g.duration_s)} (${g.duration_s} s)\n${describe(g)}${g.cue ? `\n“${g.cue}”` : ''}`,
      }, el('span', {}, `Z${g.zone}`), el('small', {}, `${g.cadence_rpm} rpm`));
    }));
  };

  const ticks = [];
  for (let s = 0; s <= span; s += innerWidth < 700 ? 60 : 30) ticks.push(el('span', { style: { left: pct(s) } }, mmss(s)));
  const rows = [lane('', el('div.strip.axis', {}, ticks))];
  if (a) {
    rows.push(lane('Phases', el('div.strip.phases', {}, a.phases.map((p) => el(`div.block.phase${p.kick ? '.kick' : ''}`, {
      style: at(p.start_s, p.end_s - p.start_s),
      tip: `${capital(p.label)}, ${mmss(p.start_s)}–${mmss(p.end_s)}\nIntensity ${p.intensity} of 5${p.kick ? ', strong beat' : ''}\n${p.bpm} BPM`,
    }, el('span', {}, capital(p.label)))))));
    rows.push(lane('Audio', wave(a, span, pct)));
    rows.push(lane('Tempo', tempo(a, span, pct)));
  }
  if (fitted) rows.push(lane('Song', script(fitted)));
  rows.push(lane('Script', fitted && same(fitted, t.segments) ? el('div.strip', {}, check()) : script(t.segments)));
  return el('div.lanes', { 'data-span': span }, rows,
    a ? el('div.guides', {}, el('div.playhead', { id: 'playhead' })) : null);
}

function wave(a, span) {
  const step = a.curve_step_s, w = a.level.length * step;
  const loudest = Math.max(...a.level);
  const shape = (from, to) => {
    const i0 = Math.round(from / step), i1 = Math.min(a.level.length - 1, Math.round(to / step));
    const top = [], bottom = [];
    for (let i = i0; i <= i1; i++) {
      const h = Math.max(1, 46 * a.level[i] / loudest);
      top.push(`${i * step},${50 - h}`);
      bottom.unshift(`${i * step},${50 + h}`);
    }
    return top.length ? `M${top.join('L')}L${bottom.join('L')}Z` : '';
  };
  const strip = el('div.strip.wave', {
    onclick: (e) => {
      const box = strip.getBoundingClientRect();
      audio.currentTime = Math.min(a.duration_s, (e.clientX - box.left) / box.width * span);
      tick();
    },
  }, svg(span, 100, ...a.phases.map((p) => ['path', { d: shape(p.start_s, Math.min(p.end_s, w)), class: p.kick ? 'kick' : '' }])));
  return strip;
}

function tempo(a, span, pct) {
  const [lo, hi] = a.bpm_range, room = Math.max(1, hi - lo);
  const points = a.tempo.map((t) => `${t.t_s},${80 - 60 * (t.bpm - lo) / room}`);
  const first = a.tempo[0], last = a.tempo[a.tempo.length - 1];
  return el('div.strip.tempo', { tip: a.tempo.map((t) => `${mmss(t.t_s)}  ${t.bpm} BPM`).join('\n') },
    svg(span, 100, ['polyline', { points: points.join(' ') }]),
    el('span', { style: { left: '2px' } }, `${first.bpm}`),
    el('span', { style: { right: `calc(100% - ${pct(a.duration_s)} + 2px)` } }, `${last.bpm} BPM`));
}

// Only the buttons that have something to do. The song's state is 'analyzed' while the checksum of its audio is the one the
// analysis was made from, so there is nothing to analyze again until the audio changes.
function controls(s, t, changed) {
  const song = t.song, p = view.proposal;
  const fresh = song.state === 'new_audio';
  return el('div.controls', {},
    song.audio ? el('button', { id: 'play', onclick: toggle }, audio.paused ? 'Play song' : 'Pause') : null,
    el('span.now', { id: 'now' }),
    el('span.push'),
    fresh || song.state === 'not_analyzed' ? el('button.main', {
      disabled: Boolean(view.busy) || !(song.local || fresh) || Boolean(song.error),
      onclick: () => act('song', () => api('/api/analyze', { song: song.id }), fresh ? `${song.new_file} analyzed: it is now the song’s audio` : 'Song analyzed'),
    }, label('song', 'Analyze song', 'Analyzing…')) : null,
    changed && !p.approved ? el('button.main', {
      disabled: Boolean(view.busy) || p.errors.length > 0,
      onclick: () => act('script', () => api('/api/apply', { workout: s.id, track: view.track, revision: p.revision }),
        `${t.name} adapted to its song`),
    }, label('script', 'Adapt script', 'Adapting…')) : null);
}

function notes(s, t, changed) {
  const song = t.song, p = view.proposal, out = [];
  const command = (text) => out.push(el('div.copyable.command', {}, el('code', {}, text), copyButton('Copy command', text)));
  const say = (...text) => out.push(el('p.note', {}, ...text));
  const fail = (...text) => out.push(el('p.note.bad', {}, ...text));
  if (song?.error) fail(song.error);
  if (!song) {
    say(`No song yet. It needs about ${mmss(t.length_s)} of ${t.music.mood ? `${t.music.mood} ` : ''}`, categoryLink(s.music_style), ` music at ${t.music.bpm} BPM${onBeat(t) ? ', with a clear, steady beat to pedal on' : ''}. `,
      view.pick?.book ? 'To start it, choose the book and the chapter it will be about.' : '');
    if (view.pick) out.push(startForm(s, t));
  } else if (song.state === 'to_write') {
    if (view.pick) {
      out.push(startForm(s, t));
    } else {
      say('The song is initialized. To write the rest (title, genre, lyrics and Suno prompt) and create it in Suno, run this in Claude Code:');
      command(`/cycling-suno ${s.id} "${t.name}"`);
      say('If you have something in mind (the scene of the chapter, the genre, who sings), write it after the command.');
    }
  } else if (song.state === 'missing') {
    fail('The song of this track is not in ', el('code', {}, `music/songs/${song.id}/`), '. To make it, run this in Claude Code:');
    command(`/cycling-suno music/songs/${song.id}`);
    out.push(el('p.note', {}, 'Or start again with another chapter: ', resetButton(song)));
  } else if (song.state === 'no_audio') {
    say('The song has no audio yet. Listen to its versions in Suno and tell Claude Code which one to download. Or generate it with the texts below, copy the WAV into ', el('code', {}, `music/songs/${song.id}/`), ' and it shows up here.');
  } else if (song.state === 'new_audio') {
    say(el('b', {}, `New audio: ${song.new_file}. `), 'Analyze it to make it the song’s audio and adapt the script to it.');
  } else if (!song.local && !song.error) {
    fail('The audio is not on this computer. Run ', el('code', {}, `python3 music/sync.py pull ${song.id}`), ' to play or analyze it.');
  }
  if (view.problem) fail(view.problem);
  if (p?.approved) {
    say(el('b', {}, 'Script approved by hand. '), t.approved_by_hand);
  } else if (p && changed) {
    const other = p.balance.map((b) => `${b.track} goes from ${b.from_s} to ${b.to_s} s`).join(', ');
    say(t.type === 'cooldown' ? 'The cool down only goes down: its efforts go from the hardest to the easiest, whatever the song does. '
      : 'Loud phases get this track’s harder efforts and quiet ones the easier efforts. ',
    el('b', {}, p.from_s === p.to_s ? `The track still lasts ${mmss(p.to_s)}. ` : `The track goes from ${mmss(p.from_s)} to ${mmss(p.to_s)}. `),
    other ? `To keep the workout within its limits, ${other}. ` : '',
    `The workout is ${mmss(p.workout_to_s)} long.`);
    if (p.errors.length) fail(`It cannot be applied: ${p.errors.join('; ')}`);
  }
  return el('div', {}, out);
}

// Starting a song: its book and chapter are chosen here, and /cycling-suno writes the rest.

/** Completes what is being chosen (`place`, `book`, `chapter`) with the books, and the chapters of the chosen one. */
async function readPick(pick, s) {
  const own = s.tracks[Number(pick.place.split('/')[1])].song?.song?.reference;
  const taken = s.tracks.map((t) => t.song?.song?.reference).filter((r) => r && r !== own).map((r) => r.book);
  const { books } = await api('/api/books');
  // every song of a workout is about a different book; the first choice is the one with the fewest songs in all
  const free = books.filter((b) => !taken.includes(b.id)).sort((a, b) => a.used - b.used);
  const book = free.find((b) => b.id === (pick.book ?? own?.book)) ?? free[0];
  if (!book) return { ...pick, books, taken, book: null, chapter: null };
  const { chapters } = await api(`/api/book?${new URLSearchParams({ id: book.id })}`);
  const chapter = pick.book && pick.book !== book.id ? null : pick.chapter;     // the chosen one was taken meanwhile
  return { ...pick, books, taken, book: book.id, chapters, chapter: chapter ?? (own?.book === book.id ? own.chapter : null) };
}

function startForm(s, t) {
  const p = view.pick, busy = Boolean(view.busy), again = Boolean(t.song);
  if (!p.book) {
    return el('p.note', {}, el('b', {}, p.books.length ? 'All your books are already in this workout. ' : 'There are no books yet. '),
      p.books.length ? 'Every song of a workout is about a different book. ' : '', el('a', { href: '#books' }, p.books.length ? 'Add another book' : 'Add a book'), ' to start this song.');
  }
  const choose = async (change) => {
    try {
      const next = await readPick({ ...view.pick, ...change }, s);
      if (view.pick?.place !== next.place) return;
      view.pick = next;
    } catch (e) { toast(e.message, true); }
    const focused = document.activeElement?.id;
    draw();
    if (focused) $(focused)?.focus();
  };
  const option = (value, text, selected, disabled = false) => {
    const o = el('option', { value, disabled }, text);
    o.selected = selected;
    return o;
  };
  const name = (c) => `Chapter ${c.number}${c.title ? `: ${c.title}` : ''}`;
  const chapter = p.chapters.find((c) => c.number === p.chapter);
  const others = (c) => c.songs.filter((x) => x.id !== t.song?.id);
  return el('form.start', { onsubmit: (e) => {
    e.preventDefault();
    act('start', async () => {
      await api('/api/songs/start', { workout: s.id, track: view.track, revision: s.revision, book: p.book, chapter: p.chapter });
      view.pick = null;
    }, again ? 'Chapter changed' : `The song of ${t.name} is initialized`);
  } },
  el('div.fields', {},
    el('label', {}, 'Book', el('select', { id: 'pick-book', disabled: busy, onchange: (e) => choose({ book: e.target.value, chapter: null }) },
      p.books.map((b) => option(b.id, b.title + (p.taken.includes(b.id) ? ' (already in this workout)' : ''), b.id === p.book, p.taken.includes(b.id))))),
    el('label', {}, 'Chapter', el('select', { id: 'pick-chapter', required: true, disabled: busy, onchange: (e) => choose({ chapter: Number(e.target.value) }) },
      option('', 'Choose a chapter', !chapter, true),
      p.chapters.map((c) => option(c.number, name(c) + (!c.usable ? ' (too short)' : others(c).length ? ' (used by another song)' : ''), c === chapter, !c.usable))))),
  el('p.note', {}, chapter ? `${words(chapter.words)}. ` : '', 'See all the chapters in ', el('a', { href: `#books/${p.book}${chapter ? `/${chapter.number}` : ''}` }, 'the book'), '.'),
  el('div.controls', {}, el('button.main', { disabled: busy || !chapter },
    label('start', again ? 'Change chapter' : 'Initialize', again ? 'Changing…' : 'Initializing…')),
  again ? el('button', { type: 'button', disabled: busy, onclick: () => { view.pick = null; draw(); } }, 'Cancel') : null));
}

async function changeChapter(s) {
  try {
    view.pick = await readPick({ place: `${s.id}/${view.track}` }, s);
  } catch (e) { toast(e.message, true); }
  draw();
  $('pick-book')?.scrollIntoView({ block: 'center' });
}

function table(name, segments) {
  let start = 0;
  return el('section', {}, el('h3', {}, name), el('div.scroll', {}, el('table', { 'data-script': name },
    el('thead', {}, el('tr', {}, ['Time', 'Length', 'Zone', 'Resistance', 'Position', 'Cadence', 'Cue'].map((h) => el('th', {}, h)))),
    el('tbody', {}, segments.map((g) => {
      const from = start;
      start += g.duration_s;
      return el('tr', { 'data-from': from, 'data-to': start }, [`${mmss(from)}`, `${g.duration_s} s`].map((v) => el('td', {}, v)),
        el('td', {}, el(`i.z${g.zone}`), `Z${g.zone}`), [`${capital(resistance(g))}, ${g.grade_pct}%`, capital(g.position), `${g.cadence_rpm} rpm`, g.cue ?? ''].map((v) => el('td', {}, v)));
    })))));
}

/** The copy icon of GitHub, which copies a text to paste somewhere else. It turns into a green tick for 10 seconds when it is copied. */
function copyButton(label, text) {
  const said = el('span.hidden', { role: 'status' });
  const face = (name) => svg(16, 16, ...GITHUB[name].map((d) => ['path', { d }]));
  let timer;
  const button = el('button.copy-icon', { type: 'button', 'aria-label': label, tip: label, onclick: async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) { toast(`Cannot copy: ${e.message}`, true); return; }
    const show = (name) => { button.firstChild.replaceWith(face(name)); button.classList.toggle('copied', name === 'check'); };
    show('check');
    said.textContent = 'Copied';
    clearTimeout(timer);
    timer = setTimeout(() => { show('copy'); said.textContent = ''; }, 10000);
  } }, face('copy'), said);
  return button;
}

function songCard(item) {
  const { song, book, state, only_started: started } = item;
  const ref = song.reference ?? {};
  const row = (name, value) => (value ? [el('dt', {}, name), el('dd', {}, value)] : []);
  return el('section.song', {}, el('div.card-head', {}, el('h3', {}, song.title ? `Song: ${song.title}` : 'Song'), resetButton(item)),
    el('h4', {}, 'Brief'), el('p.meta', {}, state === 'to_write' ? 'What is known of the song so far' : 'What the song must be'),
    el('dl', {}, row('Category', categoryLink(song.category)), row('Genre', genreLink(song.category, song.genre)),
      row('Based on', book && [el('a', { href: `#books/${book.id}/${ref.chapter}` }, `${book.title}, ${book.author}, chapter ${ref.chapter}`), ' · ', gutenberg(book),
        started && !view.pick ? el('button.copy.after', { onclick: () => changeChapter(workout()) }, 'Change') : null]),
      row('Moment', ref.focus),
      row('Signature', song.signature),
      row('Written for', [[song.track_type && `${trackName(song.track_type)} track`, song.bpm && `${song.bpm} BPM`, song.energy && `energy ${song.energy} of 5`,
        state === 'to_write' && song.target_duration_s && `about ${mmss(song.target_duration_s)}`].filter(Boolean).join(', '),
        song.track_type === 'climb' ? el('span.pill.after', {}, 'On the beat') : '']),
      row('Lyrics', [song.lyrics?.point_of_view, song.lyrics?.feeling].filter(Boolean).join('; ')),
      row('Structure', song.structure?.map((p) => p.section).join(' → '))),
    state === 'to_write' ? null : [el('h4', {}, 'For Suno'), el('p.meta', {}, 'What to set and paste, with the lyrics of the next tab'),
    el('dl', {},
      row(song.vocals === 'instrumental' ? 'Vocals' : 'Vocal gender', song.vocals && el('span.pill', {}, capital(song.vocals))),
      row('Duration', song.target_duration_s && el('span.pill', {}, mmss(song.target_duration_s))),
      row('Styles', song.style && el('div.copyable', {}, el('p', {}, song.style), copyButton('Copy styles', song.style))),
      row('Exclude styles', song.exclude_styles && el('div.copyable', {}, el('p', {}, song.exclude_styles),
        copyButton('Copy exclude styles', song.exclude_styles))))]);
}

// English and Spanish side by side, section by section: each row holds a line and its translation.
function lyricsCard({ id, lyrics, sections, translation }) {
  const aligned = sections.length === translation.length
    && sections.every((s, i) => s.section === translation[i].section && s.lines.length === translation[i].lines.length);
  const line = (lang, text) => el('p', { lang }, text ?? '');
  const verse = (s, i) => {
    const es = translation[i]?.lines ?? [];
    const rows = Array.from({ length: Math.max(s.lines.length, es.length) }, (_, n) => el('div.pair', {}, line('en', s.lines[n]), line('es', es[n])));
    return el(`div.verse${rows.length ? '' : '.silent'}`, {},
      el('div.verse-name', {}, el('h4', {}, s.section), s.direction ? el('small', {}, s.direction) : null),
      rows.length ? el('div', {}, rows) : null);
  };
  return el('section.lyrics', {},
    el('div.with-copy', {}, el('h3', {}, 'Lyrics'), copyButton('Copy lyrics', lyrics)),
    aligned ? null : el('p.note.bad', {}, translation.length ? 'The translation does not match the lyrics line by line. ' : 'No Spanish translation yet. ',
      'Run ', el('code', {}, `/cycling-lyrics music/songs/${id}`), ' and ask for the translation.'),
    el('div.verse.languages', {}, el('span'), el('div.pair', {}, el('p', {}, 'English'), el('p', {}, 'Spanish'))),
    sections.map(verse));
}

// The triangle next to a grade, by its sign: up, flat or down
const SLOPES = { 1: 'M1 14h14V4z', 0: 'M1 11.5h14V14H1z', '-1': 'M1 4v10h14z' };

/** What the instructor says, in every language: each segment in the first column, next to the lines that start in it. */
function speechCard(s, t) {
  const command = `/cycling-script ${s.id} "${t.name}"`;
  const run = (...text) => [el('p.note', {}, ...text), el('div.copyable.command', {}, el('code', {}, command), copyButton('Copy command', command))];
  if (!t.speech) {
    return el('section.speech', {}, el('h3', {}, 'Script'), isAdapted(t)
      ? run(`${capital(s.avatar)} has nothing to say in this track yet. To write it, run this in Claude Code:`)
      : el('p.note', {}, 'Not written yet. First adapt the track to its song: that changes its times.'));
  }
  const { lines, errors, totals } = t.speech, langs = s.languages, first = langs[0];
  const problems = errors.length ? el('div.errors', {}, el('b', {}, 'The script breaks its rules'), el('ul', {}, errors.map((e) => el('li', {}, e)))) : null;
  if (!lines.length) return el('section.speech', {}, el('h3', {}, 'Script'), problems);

  // the audio tags for the voice, [softly], are not said: in grey
  const said = (text) => text.split(/(\[[^\]]*\])/).filter(Boolean).map((part) => (part.startsWith('[') ? el('span.tag', {}, part) : part));
  const cells = (line) => {
    const [from, to] = line.times[first];
    return [el('td', {}, mmss(from)), el('td', {}, `${Math.round(to - from)} s`), langs.map((lang) => el('td', { lang }, said(line.text[lang])))].flat();
  };
  const range = (line) => ({ 'data-from': line.times[first][0], 'data-to': line.times[first][1] });
  let start = 0;
  const rows = t.segments.flatMap((g, i) => {
    const from = start, last = i === t.segments.length - 1;
    start += g.duration_s;
    const to = start;
    const inside = lines.filter(({ times }) => times[first][0] >= from && (last || times[first][0] < to));
    const segment = el('td.segment', { rowspan: Math.max(1, inside.length), 'data-from': from, 'data-to': to },
      el('div.gauge', {}, el('small', {}, `${mmss(from)} · ${g.duration_s} s`),
        el(`b.zone.z${g.zone}${g.position === 'standing' ? '.standing' : ''}`, { tip: `Zone ${g.zone}, ${g.position}` }, `Z${g.zone}`),
        el('p.rpm', {}, el('b', {}, g.cadence_rpm), ' rpm'), el('p.slope', { tip: `Grade: ${g.grade_pct}%` }, svg(16, 16, ['path', { d: SLOPES[Math.sign(g.grade_pct)] }]), `${g.grade_pct}%`, el('span.hidden', {}, ' grade')),
        el('p.resistance', {}, el('b', {}, capital(resistance(g))), ' resistance'),
        g.cue ? el('small', {}, g.cue) : null));
    if (!inside.length) return [el('tr.first', {}, segment, el('td', { colspan: 2 + langs.length }))];
    return inside.map((line, n) => el(n ? 'tr' : 'tr.first', range(line), n ? null : segment, cells(line)));
  });
  return el('section.speech', {},
    el('h3', {}, `Script: ${capital(s.avatar)}`),
    el('p.meta', {}, `${count(lines.length, 'line')}. `, langs.map((lang) => `${language(lang)}: talks ${Math.round(100 * totals[lang].talk)}% of the track, `
      + `${totals[lang].characters.toLocaleString('en')} characters. `), 'Times are estimated until there is a voice.'),
    problems,
    el('div.scroll', {}, el('table', {}, el('thead', {}, el('tr', {}, ['Segment', 'Time', 'Length'].map((h) => el('th', {}, h)),
      langs.map((lang) => el('th', {}, el('span.with-copy', {}, language(lang), copyButton(`Copy ${language(lang)}`, lines.map((line) => line.text[lang]).join('\n\n'))))))),
    el('tbody', {}, rows))));
}

// ---------------------------------------------------------------------------------------------------------------
// Books: what the songs are about

const gutenberg = (book) => el('a', { href: book.url, target: '_blank', rel: 'noopener' }, 'Project Gutenberg');
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const words = (n) => `${n.toLocaleString('en')} words`;
const cover = (id) => el('img.cover', { src: `/cover/${id}`, alt: '', width: 200, height: 285, loading: 'lazy' });

function addBook(event) {
  event.preventDefault();
  const link = $('link').value.trim();
  view.refused = null;
  act('add book', async () => {
    try {
      const { id } = await api('/api/books/add', { link });
      $('link').value = '';
      location.hash = `books/${id}`;
    } catch (e) {     // stays next to the link, to have time to read it
      view.refused = e.message;
      return false;
    }
    return true;
  }, 'Book added');
}

function drawBooks() {
  // the form stays in place between draws, so that it keeps the link while typing
  if (!$('books')) {
    $('main').replaceChildren(el('h1', {}, 'Books'), el('p.meta', {}, 'Every song is about a chapter of one of these books.'),
      el('form.add', { onsubmit: addBook },
        el('input', { id: 'link', type: 'text', inputmode: 'url', required: true, autocomplete: 'off', 'aria-label': 'Link of the book in Project Gutenberg', placeholder: 'https://www.gutenberg.org/ebooks/…' }),
        el('button.main', { id: 'add' })),
      el('p.note', {}, 'Paste the link of a book in ', el('a', { href: 'https://www.gutenberg.org/', target: '_blank', rel: 'noopener' }, 'Project Gutenberg'), '. Its author must have died more than 70 years ago.'),
      el('div', { id: 'refused' }), el('div', { id: 'books' }));
  }
  $('add').replaceChildren(...[label('add book', 'Add book', 'Adding…')].flat());
  $('add').disabled = $('link').disabled = Boolean(view.busy);
  $('refused').replaceChildren(view.refused ? el('p.note.bad', { role: 'alert' }, `${capital(view.refused)}.`) : '');
  const books = [...view.books ?? []].sort((a, b) => a.title.localeCompare(b.title, 'en'));
  $('books').replaceChildren(view.missing ? el('p.note.bad', {}, view.missing) : books.length ? el('ul.shelf', {}, books.map((b) => el('li', {},
    cover(b.id), el('div', {}, el('h2', {}, el('a', { href: `#books/${b.id}` }, b.title)), el('p.meta', {}, b.author),
      el('p.meta', {}, `${count(b.chapters, 'chapter')}, ${b.used} used`), usedBar(b)))))
    : el('p.note', {}, 'No books yet.'));
}

/** How much of a book is used: of the chapters long enough for a song. */
function usedBar(b) {
  const share = b.usable ? Math.min(100, (100 * b.used) / b.usable) : 0;
  const text = share > 0 && share < 1 ? '<1%' : `${Math.floor(share)}%`;
  const fill = el('span');
  fill.style.width = `${share}%`;
  return el('div.used-bar', {}, el('div', { role: 'progressbar', 'aria-label': 'Chapters used', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(share), 'aria-valuetext': text }, fill), text);
}

function drawBook(b) {
  const short = b.chapters.some((c) => !c.usable), used = b.chapters.filter((c) => c.songs.length).length;
  const remove = async () => {
    if (!await ask(`Delete “${b.title}”?`, 'Its information and its list of chapters are deleted. You can add it again with its link.', 'Delete book')) return;
    act('delete book', async () => { await api('/api/books/delete', { book: b.id }); location.hash = 'books'; }, `${b.title} deleted`);
  };
  $('main').replaceChildren(back('#books', 'Books'),
    el('header.book', {}, cover(b.id), el('div', {}, el('h1', {}, b.title),
      el('p.meta', {}, [b.author, b.author_died && ` (died in ${b.author_died < 0 ? `${-b.author_died} BC` : b.author_died})`, b.translator && `, translated by ${b.translator}`, ' · ', language(b.language), ' · ', gutenberg(b)]),
      el('p.meta', {}, `${count(b.chapters.length, 'chapter')}, ${used} used`),
      b.summary ? el('p.about', {}, b.summary) : null,
      b.check_rights ? el('p.note.bad', {}, `${b.check_rights}. Check that it was more than 70 years ago before using the book.`) : null,
      el('div.controls', {}, el('button', { disabled: b.in_use || Boolean(view.busy), onclick: remove }, label('delete book', 'Delete book', 'Deleting…')),
        b.in_use ? el('span.now', {}, 'It cannot be deleted: there are songs about it.') : null))),
    el('div.scroll', {}, el('table.chapters', {},
      el('thead', {}, el('tr', {}, ['Chapter', 'Name', 'Words', 'Songs'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, b.chapters.map((c) => el(c.usable ? 'tr' : 'tr.short', { id: `chapter-${c.number}` },
        el('td', {}, `Chapter ${c.number}`), el('td', { title: c.title }, c.title ?? '–'), el('td', {}, c.words.toLocaleString('en')),
        el('td', {}, c.songs.length ? el('span.used', {}, 'Used in ', c.songs.flatMap((s, i) => [i ? ', ' : '', s.track ? el('a', { href: `#workouts/${s.track}` }, s.title) : s.title]))
          : el('span.unused', {}, c.usable ? 'Not used' : '—'))))))),
    short ? el('p.note', {}, `The chapters in grey have less than ${b.min_words} words: too short for a song.`) : '');
}

/** Shows the chapter of the URL. */
function showChapter() {
  const { section, n } = route();
  const chapter = section === 'books' && n ? $(`chapter-${n}`) : null;
  document.querySelector('.chapters .shown')?.classList.remove('shown');
  chapter?.classList.add('shown');
  chapter?.scrollIntoView({ block: 'center' });
  return Boolean(chapter);
}

// ---------------------------------------------------------------------------------------------------------------
// Music: how /cycling-suno gets from a category to a prompt. The rules are in .claude/skills/cycling-suno/SKILL.md

const CHILL = ['warmup', 'recovery', 'cooldown'];
const STEPS = () => [
  ['Category', 'It is the one of the workout. The song starts on the page of a track, where you choose its chapter; the ', el('code', {}, '/cycling-suno'), ' command writes the rest.'],
  ['Track', 'The song is for one track of a workout. Its type, BPM, energy and length say what the music has to do.'],
  ['Genre', 'One from the library below that suits the type of track and is not in the same workout yet, starting with the least used. If there is none, it is added.'],
  ['Signature', 'One sound or idea that belongs only to this song, taken from the scene of the book: a riff that stops one note short, percussion made of something, an odd voice, a few notes of an unexpected instrument. It is what makes the song different from the others of its genre.'],
  ['Lyrics', 'A chapter of one of your ', el('a', { href: '#books' }, 'books'), ', with a different book for every song of a workout, gives the theme, who sings and the words.'],
  ['Suno prompt', 'The signature and the recipe of the genre, with the BPM, voice and structure of the song, become the style. What to avoid becomes the excluded styles.'],
];
// The recipe of a genre, in the order it goes in the prompt, next to its name
const RECIPE = ['character', 'mood', 'drums', 'bass', 'instruments', 'vocals', 'production'];

function drawMusic() {
  const m = view.music;
  if (!m) {
    $('main').replaceChildren(el('h1', {}, 'Music'), el('p.note.bad', {}, `Cannot read the library of genres: ${view.problem}`));
    return;
  }
  const { id } = route(), current = Object.hasOwn(view.lib.styles, id ?? '') ? id : Object.keys(view.lib.styles)[0];
  const unfolded = new Set([...document.querySelectorAll('.genre[open]')].map((d) => d.dataset.genre));
  $('main').replaceChildren(el('h1', {}, 'Music'),
    el('p.meta', {}, 'The music categories, and the library of genres that turns a category into a Suno prompt. ', el('code', {}, m.file)),
    m.problems.length ? el('div.errors', {}, el('b', {}, 'The library has problems'), el('ul', {}, m.problems.map((p) => el('li', {}, p)))) : '',
    el('section.steps', {}, el('h2', {}, 'From a category to a prompt'),
      el('ol', {}, STEPS().map(([name, ...text]) => el('li', {}, el('h3', {}, name), el('p', {}, ...text))))),
    el('section.library', {}, el('h2', {}, 'Genres'),
      el('nav.tabs', { 'aria-label': 'Music categories' }, Object.keys(view.lib.styles).map((key) => el('a', {
        href: `#music/${key}`, 'aria-current': key === current ? 'page' : 'false' }, categoryName(key)))),
      category(m, current, unfolded)));
}

/** Goes to the category or the genre of the URL, with the genre unfolded. Changing tab does not scroll. */
function showGenre(onPage = false) {
  const [section, key, id] = location.hash.slice(1).split('/');
  const box = section === 'music' && key ? $(`music-${key}`) : null, row = box && id ? box.querySelector(`[data-genre="${CSS.escape(`${key}/${id}`)}"]`) : null;
  if (row) row.open = true;
  if (row) row.scrollIntoView({ block: 'center' }); else if (box && !onPage) box.closest('.library').scrollIntoView();
  return Boolean(box);
}

function category(m, key, unfolded) {
  const genres = Object.entries(m.sounds[key] ?? {}), songs = m.songs.filter((s) => s.category === key);
  const group = (title, avoid, list) => (list.length ? [
    el('h3', {}, title), el('p.meta', {}, `Always avoided: ${avoid}`),
    el('div.genres', {}, el('div.genre-row.genre-head', { 'aria-hidden': true }, ['Genre', 'Tracks', 'BPM', 'Used by'].map((h) => el('span', {}, h))),
      list.map(([id, s]) => genre(key, id, s, songs.filter((x) => x.genre === id), unfolded)))] : []);
  const chill = ([, s]) => s.track_types.every((t) => CHILL.includes(t));
  return el('section.category', { id: `music-${key}` },
    el('p.meta', {}, [genres.length ? count(genres.length, 'genre') : 'No library yet', count(songs.length, 'song')].join(' · ')),
    genres.length ? [group('Intense tracks', m.avoid.intense, genres.filter((g) => !chill(g))), group('Chill tracks', m.avoid.chill, genres.filter(chill))]
      .flat() : el('p.note', {}, el('code', {}, '/cycling-suno'), ' adds its genres here as it makes the first songs.'));
}

function genre(key, id, s, songs, unfolded) {
  const row = (name, value) => (value ? [el('dt', {}, name), el('dd', {}, value)] : []);
  return el('details.genre', { 'data-genre': `${key}/${id}`, open: unfolded.has(`${key}/${id}`) },
    el('summary.genre-row', {},
      el('span.genre-name', {}, svg(16, 16, ['path', { d: 'M6 3l5 5-5 5' }]), el('span', {}, el('b', {}, genreName(key, id)), el('small', {}, capital(s.mood)))),
      el('span', {}, s.track_types.map(trackName).join(', ')),
      el('span', {}, s.bpm.join('–')),
      el('span', {}, songs.map((x) => x.title).join(', ') || '–')),
    el('dl', {}, RECIPE.flatMap((f) => row(capital(f), s[f]?.replaceAll('{gender}', 'male or female'))),
      row('Also avoided', s.avoid)));
}

// ---------------------------------------------------------------------------------------------------------------
// Backgrounds: the landscapes, with their looks (backgrounds/landscapes/)

/** A frame of a look. Until it is made, its three colours: sky, horizon and ground. */
const scene = (look, text) => (look?.picture ? el('div.scene', {}, el('img', { src: look.picture, alt: '', loading: 'lazy' }))
  : el('div.scene', { style: { background: look ? `linear-gradient(${look.colours[0]}, ${look.colours[1]} 56%, ${look.colours[2]} 58%)` : 'var(--panel)' } }, text && el('span', {}, text)));
const HERE = 'Made here';       // the source of what the generator draws (backgrounds/looks.py)

function drawBackgrounds() {
  const list = view.backgrounds ?? [];
  $('main').replaceChildren(...(view.missing ? [route().id ? back('#backgrounds', 'Backgrounds') : '', el('h1', {}, 'Backgrounds'), el('p.note.bad', {}, view.missing)] : [
    el('h1', {}, 'Backgrounds'), el('p.meta', {}, 'The landscapes of the workouts, each with several looks.'),
    el('ul.places', {}, list.map((b) => el('li', {}, scene(b.looks.find((l) => l.picture) ?? b.looks[0], 'No picture yet'), el('div', {},
      el('h2', {}, el('a', { href: `#backgrounds/${b.id}` }, b.name)), el('p.meta', {}, b.description),
      b.problems.length ? el('span.pill.bad', {}, 'Breaks its rules') : null))))]));
}

function drawBackground(b) {
  const l = b.looks.find((x) => x.id === view.look), tabs = [{ id: 'common', name: 'Common' }, ...b.looks];
  $('main').replaceChildren(back('#backgrounds', 'Backgrounds'), el('h1', {}, b.name), el('p.meta', {}, b.description),
    b.problems.length ? el('div.errors', {}, el('b', {}, 'This background breaks its rules'), el('ul', {}, b.problems.map((e) => el('li', {}, e)))) : '',
    b.looks.length ? el('nav.tabs.look-tabs', { 'aria-label': `Looks of ${b.name}` }, tabs.map((x) => el('a', {
      href: `#backgrounds/${b.id}/${x.id}`, 'aria-current': x.id === (l?.id ?? 'common') ? 'page' : 'false' }, x.name))) : '',
    ...(l ? lookPanel(b, l) : b.common ? commonPanel(b) : []));
}

const creditLine = (a) => `"${a.name}" by ${a.authors.join(', ')} (${a.url}), ${a.license}`;

/** The two lists of assets of a look, or of the common ones. */
const assetLists = (b, x, whose, credited = []) => [
  el('section.part', {}, el('h2', {}, `In use (${x.in_use.length})`), el('p.meta', {}, `What we have agreed to use in ${whose}.`),
    x.in_use.length ? assetTable(b, x.in_use) : el('p.note', {}, 'None yet.'),
    credited.length ? el('p.with-copy.credits', {}, 'Credits', copyButton('Copy credits', credited.map(creditLine).join('\n'))) : null),
  el('section.part', {}, el('h2', {}, `Proposed (${x.proposed.length})`), el('p.meta', {}, `Ideas for ${whose}, not agreed yet. To use one, or take one out, ask Claude in the chat with its id.`),
    x.proposed.length ? assetTable(b, x.proposed) : el('p.note', {}, 'None left.'))];

/** What all the looks share. */
const commonPanel = (b) => [...assetLists(b, b.common, 'every look'),
  b.to_find.length ? el('section.part', {}, el('h2', {}, 'Still to find'), el('p.meta', {}, `For any look of ${b.name}.`), el('ul', {}, b.to_find.map((t) => el('li', {}, t)))) : ''];

/** One look: its picture and what it is like, and the assets that only it has. Its credits have the common ones too: its video shows them. */
function lookPanel(b, l) {
  const row = (name, value) => (value ? [el('dt', {}, name), el('dd', {}, value)] : []);
  const credited = l.made ? [...b.common.in_use, ...l.in_use].map((id) => b.assets[id]).filter((a) => a && a.source !== HERE) : [];
  return [
    el('section.look', {}, scene(l, l.made ? 'No picture on this computer' : 'Not made yet'),
      el('dl', {}, row('Sky', l.sky), row('Light', l.light), row('Air', l.air), row('Ground', l.ground), row('Map', l.map), row('Seed', String(l.seed)), row('Finish', l.finish),
        row('Workout', l.workouts.length ? l.workouts.map((w) => el('a', { href: `#workouts/${w.id}`, 'aria-label': w.title }, w.title.replace(` · ${b.name}`, ''))) : 'No workout has this map yet'))),
    ...assetLists(b, l, 'this look, besides the common ones', credited)];
}

/** The picture of an asset (backgrounds/thumbs.py), with a link to its page if it has one. */
const thumb = (a) => el(a.url ? 'a.thumb' : 'span.thumb', { ...(a.url && { href: a.url, target: '_blank', rel: 'noopener', tabindex: -1 }), 'aria-hidden': true },
  a.picture ? el('img', { src: a.picture, alt: '', loading: 'lazy' }) : null);

function assetTable(b, ids) {
  const line = ([id, a]) => el('tr', {},
    el('td', {}, el('div.asset', {}, thumb(a), el('div', {}, a.url ? el('a', { href: a.url, target: '_blank', rel: 'noopener' }, a.name) : el('span', {}, a.name),
      el('small', {}, a.kind === 'built' ? HERE : capital(a.kind))))),
    el('td', {}, capital(a.use)),
    el('td', {}, a.rules.length ? el('ul', {}, a.rules.map((r) => el('li', {}, r.text))) : '–'),
    el('td', {}, a.how ?? [a.license.startsWith(a.source) ? a.license : `${a.source}, ${a.license}`, el('small', {}, `By ${a.authors.join(', ')}`)]),
    el('td', {}, a.id ? el('span.with-copy.asset-id', {}, el('code', {}, a.id), copyButton(`Copy the id of ${a.name}`, a.id)) : null));
  return el('div.scroll', {}, el('table.assets', {},
    el('thead', {}, el('tr', {}, ['Asset', 'Used for', 'Rules', 'Where it comes from', 'Id'].map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ids.map((id) => [id, b.assets[id]]).filter(([, a]) => a).map(line))));
}

// ---------------------------------------------------------------------------------------------------------------
// Avatars: the 3D view is the viewer of avatar/web/, embedded; the server serves it, so its `viewer` can be used from here

const viewer = () => $('avatar-viewer')?.contentWindow?.viewer;

// How far each avatar is, worked out by the server from its files
const AVATAR_STATES = { to_generate: 'To generate', to_rig: 'To rig', eyes: 'Eyes to set', ready: 'Ready', missing: 'Not on this computer' };
const avatarStatus = (a) => el(`span.pill${{ ready: '.done', missing: '.bad' }[a.state] ?? ''}`, {}, AVATAR_STATES[a.state]);
const portrait = (a) => (a.portrait ? el('div.portrait', {}, el('img', { src: a.portrait, alt: '' }))
  : el('div.portrait', { 'aria-hidden': true, style: { background: `color-mix(in srgb, ${a.colour} 24%, white)` } }, a.name[0]));

function drawAvatars() {
  const list = view.avatars?.avatars ?? [], ready = list.filter((a) => a.state === 'ready').length;
  $('main').replaceChildren(...(view.missing ? [route().id ? back('#avatars', 'Avatars') : '', el('h1', {}, 'Avatars'), el('p.note.bad', {}, view.missing)] : [
    el('h1', {}, 'Avatars'), el('p.meta', {}, `The instructors of the workouts. ${ready} of ${list.length} ready.`),
    el('ul.cast', {}, list.map((a) => el('li', {}, portrait(a), el('div', {}, el('h2', {}, el('a', { href: `#avatars/${a.id}` }, a.name)),
      el('p.meta', {}, a.description), avatarStatus(a)))))]));
}

function drawAvatar(a) {
  // the 3D view stays in place between draws, until its model changes: loading it again takes seconds and loses the camera
  const key = `${a.id} ${a.model}`;
  if ($('avatar')?.dataset.avatar !== key) {
    $('main').replaceChildren(back('#avatars', 'Avatars'), el('div', { id: 'avatar-head' }), el('div.avatar', { id: 'avatar', 'data-avatar': key },
      a.model ? el('section', { 'aria-label': '3D view' },
        el('iframe', { id: 'avatar-viewer', title: `${a.name} in 3D`, src: `/avatar/web/?${new URLSearchParams({ embed: '', avatar: a.id })}`,
          onload: () => { $('avatar-viewer').contentWindow.addEventListener('viewerchange', drawStage); drawStage(); } }),
        el('div', { id: 'stage' })) : el('section', { id: 'making' }),
      el('div', { id: 'avatar-info' })), el('div', { id: 'avatar-more' }));
  }
  const row = (name, value) => (value ? [el('dt', {}, name), el('dd', {}, value)] : []);
  $('avatar-head').replaceChildren(el('h1', {}, a.name, ' ', avatarStatus(a)), el('p.meta', {}, a.description));
  $('making')?.replaceChildren(...making(a));
  $('avatar-info').replaceChildren(
    el('h2', {}, 'Look'), el('dl', {}, Object.entries(a.look ?? {}).flatMap(([k, v]) => row(capital(k), v)), row('Height', a.height_m && `${a.height_m.toFixed(2)} m`)),
    ...(a.made_with || a.rig || a.movement ? [el('h2', {}, 'Model'),
      el('dl', {}, row('Made with', a.made_with), row('Rig', a.rig), row('Movement', a.movement))] : []),
    el('h2', {}, 'Workouts'), a.workouts.length ? el('ul.plain', {}, a.workouts.map((s) => el('li', {}, el('a', { href: `#workouts/${s.id}` }, s.title))))
      : el('p.note', {}, 'No workout uses this avatar yet.'));
  const size = (f) => (f.size === null ? el('span.unused', {}, 'Not on this computer') : `${(f.size / 1e6).toFixed(1)} MB`);
  $('avatar-more').replaceChildren(
    a.state === 'eyes' ? el('section', {}, el('h2', {}, 'Eyes'), ...askForEyes(a)) : '',
    a.model && (a.picture || a.prompt) ? el('section', {}, el('h2', {}, 'Picture'), el('p.meta', {}, 'The one that the 3D model was made from, and a prompt that describes the final character, to make another one'),
      el('div.reference', {}, a.picture ? el('figure', {}, el('a', { href: a.picture, target: '_blank' }, el('img', { src: a.picture, alt: `${a.name} from the front, arms away from the body` }))) : '',
        a.prompt ? el('div.with-picture', {}, el('p', {}, 'Image 1 is ', view.avatars.style ? el('a', { href: view.avatars.style, download: 'cast_style.png' }, 'cast_style.png') : 'cast_style.png', ', Alicia from the front.'), ...promptBox(a)) : '')) : '',
    a.model ? el('section', {}, el('h2', {}, 'Files'), el('div.scroll', {}, el('table', {},
      el('thead', {}, el('tr', {}, ['File', 'Size'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, a.files.map((f) => el('tr', {}, el('td', {}, f.what), el('td', {}, size(f)))))))) : '');
}

const promptText = (text) => el('div.copyable', {}, el('p.prompt', {}, text), copyButton('Copy prompt', text));
const promptBox = (a) => [promptText(a.prompt)];
const askForEyes = (a) => {
  const text = `Clean the edges of the top of ${a.name}, set the eyes and the mouth in the avatar viewer, and take the portrait`;
  return [el('p.note', {}, 'The eyes are painted on the model and the mouth is closed, so somebody has to measure where the irises are and where the lips meet before they can move. Ask Claude Code for it:'),
    el('div.copyable.command', {}, el('code', {}, text), copyButton('Copy request', text))];
};

// for a good character that Meshy drew more than once, with that picture as the only reference
const ONLY_FRONT = `Keep only the character seen from the front in image 1, exactly as it is: same face, smile, hair, body, clothes and pose. Remove the other figures. Show the whole body, centred, with both hands whole. One character only, front view. Plain light grey background, no text.`;
// for a good character whose top should have another colour, with that picture as the only reference
const NEW_TOP = `Keep the character in image 1 exactly as it is: same face, eyes, smile, hair, skin, body, proportions, pose, shorts or leggings and sneakers. Change only the colour of the sleeveless top to [the new colour], one flat matte colour all over, with its edges the same colour. Whole body, front view, both hands whole. Plain light grey background.`;
const PROMPT_LIMIT = 800;     // characters, in the Image page of Meshy

/** What to do in Meshy to get the model of an avatar, with the names of its pages and settings (checked in December 2026).
    The page moves on by itself when the files arrive. */
function making(a) {
  const [rigged, plain] = a.files, { style } = view.avatars, modelled = plain.size !== null;
  if (a.state === 'missing') return [el('p.note.bad', {}, `The model of ${a.name} is not on this computer. Copy it to ${rigged.path}.`)];
  const step = (name, done, ...content) => el('li', {}, el('details', { open: !done }, el('summary', {}, el('h3', {}, name), done ? el('span.used', {}, 'Done') : null), ...content));
  const say = (...text) => el('p', {}, ...text);
  const list = (...items) => el('ul', {}, items.map((x) => el('li', {}, x)));
  // [setting, value, why]: the value is what to choose in Meshy
  const settings = (...rows) => el('dl', {}, rows.flatMap(([name, value, why]) => [el('dt', {}, name), el('dd', {}, el('span.pill', {}, value), why ? el('small', {}, why) : null)]));
  const save = (f) => el('div.copyable.command', {}, el('span', {}, 'Save it as ', el('code', {}, f.path)), copyButton('Copy name', f.path.split('/').pop()));
  const long = (a.prompt?.length ?? 0) > PROMPT_LIMIT;
  return [el('h2', {}, 'How to make the model in Meshy'),
    el('p.meta', {}, 'It needs the Pro plan. The 3D model costs about 30 credits with its texture, and each picture 9, so get the picture right first.'),
    el('ol.making', {},
      step('Make the picture', modelled,
        say('In Meshy, open ', el('b', {}, 'Image'), ' in the sidebar. Add this picture of Alicia as the reference and paste the prompt.'),
        el('div.reference', {}, style ? el('figure', {}, el('img', { src: style, alt: 'Alicia from the front, arms away from the body' }),
          el('a', { href: style, download: 'cast_style.png' }, 'Download the picture')) : el('p.note.bad', {}, 'The style picture is not on this computer.'),
        settings(['AI Model', 'Nano Banana Pro'], ['Prompt', 'Paste it', 'the one below'],
          ['Refine Prompt', 'Off', 'the wand in the prompt box: on by default, it rewrites the prompt'], ['Image References', 'cast_style.png'],
          ['Styles', 'Default', 'the prompt and the picture give the style'], ['Aspect Ratio', '3:4', 'a tall figure, with room for the arms'], ['Number of images', '2', 'to have a choice'],
          ['Multi-view', 'Off', 'step 3 makes the other views'], ['Pose', 'None', 'the prompt already asks for it; with A-Pose, Meshy drew the character three times'])),
        ...(a.prompt ? [...promptBox(a), el(`p${long ? '.note.bad' : '.meta'}`, {}, `${a.prompt.length} characters of the ${PROMPT_LIMIT} that Meshy allows`)] : [el('p.note.bad', {}, 'This avatar has no prompt yet.')]),
        say('Only the front is needed. Choose the best picture and download it.')),
      step('Check the picture', modelled,
        list('The head, arms and legs are as big and as long as Alicia’s (the bike is built for them), and the eyes as large.', 'There is one figure, from the front, with both hands and both feet whole.',
          'Both irises are whole and look straight ahead. Without that, the eyes cannot move later.', 'The arms are straight and held out to the sides like Alicia’s, not hanging down, and there is a gap between the legs.',
          'The body is slim like Alicia’s. With “athletic, broad shoulders”, Max came out as a bodybuilder with a small head: “slim and fit, not muscular” and “straight arms 45 degrees out from the body” fixed both, as in his prompt.',
          'The legs are as long as Alicia’s and the head, with its hair, as big. Max came with short legs and a big head: the viewer corrects them (proportions), but it is better when the picture has them right. Leo got them right the first time with “head no bigger, legs as long” in the prompt; his second model, from the picture with the sky blue top, came with a longer torso and shorter arms and shins, and needed legs 1.1 and arms 1.08; his third needs legs 1.14 and arms 1.04. Check the legs on the bike even when the picture keeps the proportions: Alicia’s second model came with legs 3% shorter than her first and needs legs 1.06.',
          'No hair touches the shoulders.', 'The mouth is closed, with the line between the lips easy to see: the viewer opens it there. There are no logos, jewellery or glasses.',
          'The skin, eyes, hair and outfit are the ones under Look, on this page.',
          'The top already has the colour it will have in the videos. Leo’s and Alicia’s were made lighter in the viewer, and their edges kept a dark line, which Meshy paints with the texture: they were made again.',
          'The top is smooth, with no line or shadow under the chest: Meshy turns it into a fold, as in Leo’s second model. “No crease, fold, line or shadow under the chest, no visible chest muscles” fixed it in his third.',
          'The irises have their light. If the texture loses it, as in Leo’s third model, the viewer can draw it (glint).'),
        say('If something is wrong, generate again. It is much cheaper than another 3D model.'),
        say('If you like the character but it is drawn more than once, use that picture as the only reference, with the same settings and this prompt:'),
        promptText(ONLY_FRONT),
        say('To change only the colour of the top, use that picture as the only reference, with this prompt and the colour in place of the brackets:'),
        promptText(NEW_TOP)),
      step('Make the 3D model', modelled,
        say('Open ', el('b', {}, 'Model'), ' in the sidebar, then the ', el('b', {}, 'Image to 3D'), ' tab, the one on the left (they only have icons). Upload the picture as the main image.'),
        settings(['Model Type', 'High Detail'], ['Model', 'Meshy 7.5 - Flagship'], ['Multi-view', 'On'],
          ['Left, Back, Right', 'Generate', 'the link next to the slots makes them from the front. The hair, the clothes and the arms must match it, and the face must look to the left in Left and to the right in Right. In Left and Right the top must cover the side of the body from the armpit to the waist: a model of Alicia with straight hair came with skin there, and was dropped. Make a wrong one again, or leave it empty. Look at the cost before you click'],
          ['Resolution', 'Standard', 'it starts in Ultra 2K, which costs 5 credits more; the model is simplified later anyway (Max was made in Ultra 2K and came out fine)'], ['Add Low-Poly, Split', 'Off'], ['Texture', 'On'], ['Texture model', 'Meshy 7', 'Meshy N1 has only 2K'], ['Texture Resolution', '4K', 'like Alicia: the eyes are painted on it'], ['Image Enhancement', 'Off', 'on by default; it can change the face (Max was made with it on and kept the face of his picture)'],
          ['Pose', 'None', 'the picture already has it'], ['License', 'Private', 'only on a paid plan. To see the one of a finished model, open it and click the arrows at the bottom right, next to the thumbs'], ['PBR', 'Off', 'if you see it'], ['Symmetry', 'On', 'if you see it']),
        say('Turn the model around. In grey, look at the shape: separate fingers, smooth eyes with nothing carved in them, solid hair without holes, and a gap between the legs. Long hair must lie on the back, apart from the arms: Zoe’s braids did, with Back made from the front. In colour, look at the irises, round and whole, at the edges of the clothes, and at the sides of the top, under the arms. Do not make it again for torn edges at the neckline and the armholes, which avatar/blender/clean_edges.py cleans afterwards, for thin light lines on the hair and the clothes, which only show in Meshy, or for a reddish patch under the chin, which does not show on the bike. If something bigger is wrong, use the free retry before paying for another. Then ', el('b', {}, 'Download'), ' it as GLB.'), save(plain)),
      step('Simplify it', false,
        say('Select the model and click ', el('b', {}, 'Remesh'), ' in the bar of icons under the model (they show their names when the mouse is over them). It is free, and it cannot be skipped: Meshy does not rig models of more than 300,000 faces, and Ken came with 821,000.'),
        settings(['Target Polycount', 'Fixed, 30K', 'Alicia has 10K, and her outline looks angular up close'], ['Topology', 'Triangle']),
        say('It makes a new model and keeps the first one. The new one keeps the colours: check the face from the front. There is no need to download it.')),
      step('Rig it', false,
        say('Open ', el('b', {}, 'Animate'), ' in the sidebar and select the simplified model: the panel over the 3D view must say 30,000 faces. Click ', el('b', {}, 'Rig'), ', at the top left or under the model.'),
        settings(['Character type', 'Humanoid'], ['Rotate, Offset', '0', 'if the character faces you and the green line goes through the middle of the body'], ['Height', `${(a.height_m ?? 1.7).toFixed(2)} m`, 'scroll down in the panel']),
        say('Confirm: Meshy finds the joints by itself. Play a walking motion to see that the knees and the elbows bend in their place, but do not add it: the viewer has its own (if it is added, as in Ken’s second model, it does no harm). Then click ', el('b', {}, 'Download'), '.'),
        settings(['Format', 'GLB'], ['Skeleton template', 'Mixamo', 'the viewer needs its bone names']), save(rigged), say('This page then shows the 3D view.')),
      step('Set the eyes', false, say('With the model in the 3D view, this page gives you the request for Claude Code, which measures the eyes so that they move and blink.'))),
    el('p.note', {}, 'To paint a model again and keep its shape (another colour for the top), select the simplified model and use Texture in the bar under it: Text Input, Meshy 7 - Flagship, a prompt that describes the whole character, Generate PBR Maps off, 4K. It costs 10 credits and takes about 3 minutes, and the model has to be rigged again. Tried first with Leo, in December 2026.'),
    el('p.note', {}, 'Meshy changes often. If a setting has another name, look for the closest one.')];
}

/** The controls under the 3D view. Its keys change the same things, so it says when to draw them again. */
function drawStage() {
  const v = viewer(), box = $('stage');
  if (!box) return;
  if (!v?.ch.model) { box.replaceChildren(); return; }
  const focused = document.activeElement?.id;
  // the keys work once the 3D view has the focus
  const play = (clip) => { v.playClip(Number(clip)); $('avatar-viewer').contentWindow.focus(); };
  const choice = (name, options) => el('div.choice', { role: 'group', 'aria-label': name }, options.map(([id, text, on, choose]) => el('button', {
    id, 'aria-pressed': on, onclick: choose }, text)));
  const { on: riding, params } = v.ride;
  const clips = v.ch.clips.map((c, i) => [i, c.userData.label.replaceAll('_', ' ')]).sort((a, b) => a[1].localeCompare(b[1], 'en'));
  const chosen = v.ch.clips.indexOf(v.ch.actions.emote?.userData.clip);
  const rpm = el('output', {}, `${params.cadence} rpm`);
  box.replaceChildren(el('div.controls', {},
    v.ride.ready ? choice('Bike', [['on-bike', 'On the bike', riding, () => v.setRiding(true)],
      ['off-bike', 'Off the bike', !riding, () => { v.setRiding(false); $('avatar-viewer').contentWindow.focus(); }]]) : null,
    riding ? [choice('Position', [['seated', 'Seated', !params.standing, () => v.setStanding(false)], ['standing', 'Standing', params.standing, () => v.setStanding(true)]]),
      el('label', {}, 'Cadence', el('input', { id: 'cadence', type: 'range', min: 0, max: 130, value: params.cadence,
        oninput: (e) => { params.cadence = Number(e.target.value); rpm.textContent = `${params.cadence} rpm`; } }), rpm)]
      : clips.length ? [el('label', {}, 'Animation', el('select', { id: 'clip', onchange: (e) => play(e.target.value) },
        clips.map(([i, name]) => { const o = el('option', { value: i }, name); o.selected = i === chosen; return o; }))),
      el('button', { onclick: () => play($('clip').value) }, 'Play')] : null,
    choice('Voice', [['quiet', 'Quiet', !v.talking.speech, () => v.setTalking(false)], ['talking', 'Talking', !!v.talking.speech, () => v.setTalking(true)]])),
  el('p.note', {}, 'Drag to rotate. Click the view to zoom with the wheel and to use the keys: ',
    riding ? 'Space stands up or sits down, B gets off the bike.' : 'WASD or the arrows walk, Shift runs, Space jumps, C crouches, B gets on the bike.',
    ' ', el('a', { href: `/avatar/web/?${new URLSearchParams({ avatar: view.avatar.id })}`, target: '_blank', rel: 'noopener' }, 'Open the full viewer'), ' for every setting.'));
  if (focused) $(focused)?.focus();
}

// ---------------------------------------------------------------------------------------------------------------
// Playback

function setAudio() {
  const src = track()?.song?.audio ?? '';
  if (audio.dataset.src === src) return;
  audio.dataset.src = src;
  audio.pause();
  if (src) audio.src = src; else audio.removeAttribute('src');
}

function toggle() {
  if (audio.paused) audio.play().catch((e) => toast(`Cannot play the song: ${e.message}`, true)); else audio.pause();
}

function tick() {
  const head = $('playhead'), a = track()?.song?.analysis;
  if (!head || !a) return;
  const now = audio.currentTime || 0;
  head.style.left = `${100 * now / head.closest('.lanes').dataset.span}%`;
  for (const row of document.querySelectorAll('.track [data-from]')) {
    row.classList.toggle('now', now > 0 && now >= row.dataset.from && now < row.dataset.to);
  }
  const phase = a.phases.find((p) => now < p.end_s) ?? a.phases[a.phases.length - 1];
  $('now')?.replaceChildren(el('b', {}, mmss(now)), ` ${capital(phase.label)}, ${phase.bpm} BPM`);
  const play = $('play');
  if (play) play.textContent = audio.paused ? 'Play song' : 'Pause';
}

function loop() { tick(); if (!audio.paused) requestAnimationFrame(loop); }
audio.onplay = loop;
audio.onpause = audio.onseeked = audio.onended = tick;

// ---------------------------------------------------------------------------------------------------------------

history.scrollRestoration = 'manual';
const place = () => (view.section === 'music' ? '#music' : view.section === 'avatars' ? `#avatars/${view.avatar?.id ?? ''}` : view.section === 'backgrounds' ? `#backgrounds/${view.background?.id ?? ''}` : view.section === 'books' ? `#books/${view.book?.id ?? ''}` : workout()?.id ?? view.missing);      // nothing on the list
addEventListener('hashchange', async () => {
  if (!view.lib) return;
  const from = place(), { hash } = view.list;
  if (!from) view.list.scroll = scrollY;
  view.refused = null;
  await open();
  const to = place();
  if (showChapter() || showGenre(from === to)) return;
  if (to && to === from) return;      // another track of the same workout: stay where you are
  scrollTo(0, from && !to && location.hash === hash ? view.list.scroll : 0);
  if (!from && !to) $('results').focus({ preventScroll: true });
});
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && track()?.song?.audio && !e.target.closest('button')) { e.preventDefault(); toggle(); }
});

// Files are edited outside the page: look for changes every 2 s.
setInterval(async () => {
  if (view.busy || document.hidden || !view.lib) return;
  try {
    const { revision } = await api('/api/revision');
    if (revision !== view.lib.revision) await load();
  } catch { /* the server is stopped or restarting: try again later */ }
}, 2000);

load().then(() => showChapter() || showGenre()).catch((e) => { $('main').replaceChildren(el('h1', {}, 'Cannot load the studio'), el('p.note', {}, e.message)); });
