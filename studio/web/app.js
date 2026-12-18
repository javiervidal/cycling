// Cycling Studio: draws what the server reads from the JSON files. The page keeps no state of its own beyond where you
// are, which lives in the URL:
//   #sessions?q=fjords&level=beginner&page=2    the list of sessions, from /api/library
//   #sessions/<class>/<track>                   one session, from /api/session

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const view = {
  lib: null, query: {}, session: null, track: 0, proposal: null, problem: null, missing: null, busy: false, drawn: 0,
  list: { hash: '#sessions', scroll: 0 },     // the list as it was left, to go back to it
};

const SECTIONS = [['sessions', 'Sessions']];    // the sidebar
const PAGE_SIZE = 50;

const STAGES = [['progress', 'In progress'], ['new', 'Not started'], ['ready', 'Music ready'], ['broken', 'Cannot be read']];
const STATES = {
  no_song: 'No song yet', missing: 'Song not found', no_audio: 'Song without audio',
  new_audio: 'New audio to analyze', not_analyzed: 'Song to analyze', to_adapt: 'Script to adapt', not_local: 'Audio not on this computer',
  adapted: 'Adapted to its song, not in R2 yet', synced: 'Adapted to its song, and the song is in R2',
};
// The status of a track on the chart. Everything before the script is adapted is pending; the tooltip says what is missing.
const STATUS = { adapted: 'Adapted', synced: 'Synced' };
const ICONS = {
  adapted: 'M3 8.5l3.2 3.2L13 5',
  synced: 'M4.6 12.5a3.1 3.1 0 0 1-.3-6.2 4 4 0 0 1 7.7.9 2.7 2.7 0 0 1-.4 5.3zM6 9.3l1.5 1.5 2.6-2.8',
  upload: 'M4.8 11.5a2.9 2.9 0 0 1-.5-5.7 4 4 0 0 1 7.7.9 2.5 2.5 0 0 1-.3 4.8M8 14V8.2M5.9 10.2L8 8.1l2.1 2.1',
};

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const total = (segments) => segments.reduce((sum, s) => sum + s.duration_s, 0);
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

const session = () => view.session;
const track = () => session()?.tracks[view.track];

async function load() {
  view.lib = await api('/api/library');
  for (const [z, colour] of Object.entries(view.lib.zone_colours)) document.documentElement.style.setProperty(`--z${z}`, colour);
  await open();
}

/** The session and track of the URL, or the search and filters of the list. */
function route() {
  const [path, search] = location.hash.slice(1).split('?');
  const [section, id, n] = path.split('/');
  return section === 'sessions' && id ? { id, n } : { query: Object.fromEntries(new URLSearchParams(search)) };
}

/** Reads what the URL asks for and draws it. */
async function open() {
  const ticket = ++view.drawn;
  const { id, n, query } = route();
  const next = { session: null, track: 0, proposal: null, problem: null, missing: null };
  if (id) {
    try {
      next.session = await api(`/api/session?${new URLSearchParams({ id })}`);
      const { tracks } = next.session;
      // without a track in the URL, open the first one that has a song
      next.track = n ? Math.min(Math.max(0, Number(n) - 1 || 0), Math.max(0, tracks.length - 1))
        : Math.max(0, tracks.findIndex((t) => t.song));
    } catch (e) { next.missing = e.message; }
    if (next.session?.tracks[next.track]?.song?.state === 'analyzed') {
      try {
        next.proposal = await api(`/api/fit?${new URLSearchParams({ class: id, track: next.track })}`);
      } catch (e) { next.problem = e.message; }
    }
  } else {
    view.query = query;
    view.list.hash = location.hash || '#sessions';
  }
  if (ticket !== view.drawn) return;    // something else was opened meanwhile
  Object.assign(view, next);
  draw();
}

/** Runs a call that writes files. `what` is the button that shows it is working; `call` returns false if nothing was done. */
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

// ---------------------------------------------------------------------------------------------------------------
// Drawing

function draw() {
  $('tip').hidden = true;
  drawSidebar();
  const s = session();
  document.title = `${s ? s.title : 'Sessions'} · Cycling Studio`;
  if (s) {
    const scroll = document.querySelector('.overview')?.scrollLeft ?? 0;
    $('main').replaceChildren(...[back(), header(s), overview(s), s.tracks.length ? trackPanel(s, track()) : '']);
    const strip = document.querySelector('.overview');
    if (strip) strip.scrollLeft = scroll;
  } else if (view.missing) {
    $('main').replaceChildren(back(), el('h1', {}, 'Cannot open this session'), el('p.note', {}, view.missing));
  } else {
    drawList();
  }
  setAudio();
  tick();
}

function drawSidebar() {
  const inList = !session() && !view.missing;
  $('sidebar').replaceChildren(el('p.brand', {}, 'Cycling Studio'), el('ul', {}, SECTIONS.map(([key, name]) => el('li', {},
    el('a', { href: `#${key}`, 'aria-current': inList ? 'page' : 'true' }, name)))));
}

const back = () => el('a.back', { href: view.list.hash }, svg(16, 16, ['path', { d: 'M10 3L5 8l5 5' }]), 'Sessions');

// ---------------------------------------------------------------------------------------------------------------
// List of sessions

// The filters: name in the URL, label, field of the session, and its choices as {key: name}
const FILTERS = [
  ['level', 'All levels', 'level', () => view.lib.level_names],
  ['music', 'All music', 'music_style', () => view.lib.styles],
  ['landscape', 'All landscapes', 'landscape', () => view.lib.landscapes],
  ['status', 'Any status', 'stage', () => Object.fromEntries(STAGES)],
];
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const listHash = (query) => {
  const search = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString();
  return `#sessions${search ? `?${search}` : ''}`;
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
  return view.lib.sessions.filter((s) => filters.every(([field, value]) => s[field] === value)
    && words.every((w) => plain(`${s.title} ${s.id}`).includes(w)))
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }) || a.id.localeCompare(b.id));
}

function drawList() {
  // the search box stays in place between draws, so that it keeps the focus and the cursor while typing
  if (!$('results')) {
    $('main').replaceChildren(el('h1', {}, 'Sessions'),
      el('div.filters', { role: 'search' },
        el('input', { id: 'q', type: 'search', placeholder: 'Search sessions', 'aria-label': 'Search sessions', autocomplete: 'off',
          oninput: (e) => refine({ q: e.target.value }) }),
        FILTERS.map(([key, all, , choices]) => el('select', { id: `f-${key}`, 'aria-label': capital(key),
          onchange: (e) => refine({ [key]: e.target.value }) },
        el('option', { value: '' }, all), Object.entries(choices()).map(([value, name]) => el('option', { value }, name)))),
        el('button', { id: 'clear', onclick: () => { refine({ q: null, ...Object.fromEntries(FILTERS.map(([key]) => [key, null])) }); $('q').focus(); } }, 'Clear filters')),
      el('div', { id: 'results', tabindex: -1 }));
  }
  const { q = '' } = view.query;
  if ($('q').value !== q) $('q').value = q;
  for (const [key, , , choices] of FILTERS) {
    const value = view.query[key] ?? '';
    $(`f-${key}`).value = Object.hasOwn(choices(), value) ? value : '';
  }
  $('clear').hidden = !q && !activeFilters().length;

  const found = matches(), pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(view.query.page)) || 1), pages), first = (page - 1) * PAGE_SIZE;
  const shown = found.slice(first, first + PAGE_SIZE);
  $('results').replaceChildren(...(shown.length ? [
    el('p.meta', { role: 'status' }, pages > 1 ? `${first + 1}–${first + shown.length} of ${found.length} sessions`
      : `${found.length} session${found.length === 1 ? '' : 's'}`),
    sessionsTable(shown), pages > 1 ? pager(page, pages) : '',
  ] : view.lib.sessions.length ? [el('p.note', { role: 'status' }, 'No session matches the search and the filters.')]
    : [el('p.note', {}, 'No sessions yet. Add a class file to ', el('code', {}, 'workout/classes/'), ' and it shows up here.')]));
}

function sessionsTable(sessions) {
  const stages = Object.fromEntries(STAGES);
  const count = (s, n) => (s.track_count ? `${n} of ${s.track_count}` : '–');
  return el('div.scroll', {}, el('table.sessions', {},
    el('thead', {}, el('tr', {}, ['Session', 'Length', 'Songs', 'Adapted', 'Status'].map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, sessions.map((s) => el('tr', {},
      el('td', {}, el('a', { href: `#sessions/${s.id}` }, s.title), s.title === s.id ? null : el('small', {}, s.id)),
      [s.length_s ? mmss(s.length_s) : '–', count(s, s.songs), count(s, s.adapted)].map((v) => el('td', {}, v)),
      el('td', {}, s.stage === 'broken' ? el('span.pill.bad', {}, stages.broken)
        : [stages[s.stage], s.errors.length ? el('span.pill.bad.after', {}, 'Breaks its rules') : null]))))));
}

function pager(page, pages) {
  const link = (name, to) => (to < 1 || to > pages ? el('span', { 'aria-disabled': true }, name)
    : el('a', { href: listHash({ ...view.query, page: to > 1 ? to : null }) }, name));
  return el('nav.pager', { 'aria-label': 'Pages' }, link('Previous', page - 1), `Page ${page} of ${pages}`, link('Next', page + 1));
}

// ---------------------------------------------------------------------------------------------------------------
// One session

function header(s) {
  const lib = view.lib;
  const bits = [lib.level_names[s.level], lib.landscapes[s.landscape], lib.styles[s.music_style], s.avatar && capital(s.avatar),
    s.languages?.join(', '), s.seed !== undefined && `seed ${s.seed}`].filter(Boolean);
  const range = lib.levels[s.level]?.duration;
  return el('header', {},
    el('h1', {}, s.title),
    el('p.meta', {}, bits.join(' · ')),
    s.length_s ? el('p.meta', {}, `${mmss(s.length_s)} long${range ? ` (allowed ${mmss(range[0])}–${mmss(range[1])})` : ''}, `
      + `${s.tracks.length} tracks, ${s.songs} with a song, ${s.adapted} adapted. `, el('code', {}, s.file)) : null,
    s.errors.length ? el('div.errors', {}, el('b', {}, 'This class breaks its rules'),
      el('ul', {}, s.errors.map((e) => el('li', {}, e)))) : null);
}

const describe = (s) => `Zone ${s.zone}, ${s.position}, ${s.cadence_rpm} rpm, ${s.grade_pct}% grade`;

function overview(s) {
  if (!s.tracks.length) return '';
  const columns = s.tracks.map((t, i) => el('div.ov-column', { style: { flexGrow: t.length_s } }, status(t), el('button.ov-track', {
    'aria-pressed': i === view.track,
    onclick: () => { location.hash = `sessions/${s.id}/${i + 1}`; },
    tip: `${t.name}\n${mmss(t.start_s)}–${mmss(t.start_s + t.length_s)} (${mmss(t.length_s)})\n${t.work_method}\n${onBeat(t) ? 'Ridden on the beat\n' : ''}${STATES[t.state]}`,
  },
  el('span.ov-bars', {}, t.segments.map((g) => el(`span.z${g.zone}${g.position === 'standing' ? '.standing' : ''}`,
    { style: { flex: `${g.duration_s} 1 0`, height: `${g.zone * 20}%` } }))),
  el('span.ov-text', {}, el('span.ov-name', {}, el('b', {}, t.name), onBeat(t) ? el('span.pill', {}, 'On the beat') : null), el('span', {}, mmss(t.length_s)),
    el(t.song ? 'span.has-song' : 'span', {}, t.song?.song?.title ?? STATES[t.state])))));
  return el('section', { 'aria-label': 'Whole class' },
    el('div.overview', {}, el('div.overview-in', {}, columns)),
    el('div.legend', {}, [1, 2, 3, 4, 5].filter((z) => z <= (view.lib.levels[s.level]?.max_zone ?? 5))
      .map((z) => el('span', {}, el(`i.z${z}`), `Zone ${z}`)), el('span', {}, el('i.standing'), 'Standing')));
}

const icon = (name) => svg(16, 16, ['path', { d: ICONS[name] }]);

/** Above each track of the chart: pending, adapted or synced, and the button that uploads the song of an adapted one. */
function status(t) {
  const name = STATUS[t.state], uploading = t.song && view.busy === `sync ${t.song.id}`;
  return el('div.ov-status', {},
    el(`span.status${name ? `.${t.state}` : ''}`, { tip: STATES[t.state] }, name ? icon(t.state) : null, el('span', {}, name ?? 'Pending')),
    t.state === 'adapted' ? el(`button.upload${uploading ? '.working' : ''}`, {
      disabled: Boolean(view.busy), onclick: () => upload(t.song),
      'aria-label': `${uploading ? 'Uploading' : 'Upload'} the song of ${t.name} to R2`,
      tip: uploading ? 'Uploading the song to R2…' : 'Upload the song to R2',
    }, icon('upload')) : null);
}

function trackPanel(s, t) {
  const p = view.proposal;
  const changed = p && !same(p.segments, t.segments);
  return el('section.track', {},
    el('div.track-head', {}, el('div', {}, el('h2', {}, t.name,
      onBeat(t) ? el('span.pill', { tip: 'The instructor announces it: one pedal stroke, right or left, on every beat' }, 'On the beat') : null),
      el('p.meta', {}, `${capital(t.type)} · ${t.work_method} · starts at ${mmss(t.start_s)}`))),
    facts(t),
    lanes(t, p?.segments),
    t.song ? controls(s, t, changed) : null,
    notes(s, t, changed),
    el('div.columns.scripts', {},
      p ? table('Song', p.segments) : null,
      p && !changed ? el('section', {}, el('h3', {}, 'Script'), check()) : table('Script', t.segments)),
    t.song?.song ? [songCard(t.song), lyricsCard(t.song)] : null);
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
      STATUS[t.state] ? 'same as the script' : `script is ${mmss(t.length_s)}`),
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

function controls(s, t, changed) {
  const song = t.song, p = view.proposal;
  const ready = song.state === 'analyzed', fresh = song.state === 'new_audio';
  return el('div.controls', {},
    song.audio ? el('button', { id: 'play', onclick: toggle }, audio.paused ? 'Play song' : 'Pause') : null,
    el('span.now', { id: 'now' }),
    el('span.push'),
    ready || fresh || song.state === 'not_analyzed' ? el(ready ? 'button' : 'button.main', {
      disabled: Boolean(view.busy) || !(song.local || fresh) || Boolean(song.error),
      onclick: () => act('song', () => api('/api/analyze', { song: song.id }), fresh ? `${song.new_file} analyzed: it is now the song’s audio` : 'Song analyzed'),
    }, view.busy === 'song' ? 'Working…' : ready ? 'Analyze again' : 'Analyze song') : null,
    ready ? el('button.main', {
      disabled: Boolean(view.busy) || !changed || p.errors.length > 0,
      onclick: () => act('script', () => api('/api/apply', { class: s.id, track: view.track, revision: p.revision }),
        `${t.name} adapted in ${s.file}`),
    }, 'Adapt script') : null);
}

function notes(s, t, changed) {
  const song = t.song, p = view.proposal, out = [];
  const say = (...text) => out.push(el('p.note', {}, ...text));
  const fail = (...text) => out.push(el('p.note.bad', {}, ...text));
  if (song?.error) fail(song.error);
  if (!song) {
    say(`No song yet. It needs about ${mmss(t.length_s)} of ${t.music.mood ? `${t.music.mood} ` : ''}${(view.lib.styles[s.music_style] ?? '').toLowerCase()} music at ${t.music.bpm} BPM${onBeat(t) ? ', with a clear, steady beat to pedal on' : ''}. `
      + 'Make it with the workflow in music/README.md, then add ', el('code', {}, `"song": "<book>/<song>"`), ' to this track’s music in ', el('code', {}, s.file), '.');
  } else if (song.state === 'missing') {
    fail('There is no ', el('code', {}, `music/songs/${song.id}/song.json`), '.');
  } else if (song.state === 'no_audio') {
    say('The song has no audio yet. Copy the WAV from Suno into ', el('code', {}, `music/songs/${song.id}/`), ' and it shows up here.');
  } else if (song.state === 'new_audio') {
    say(el('b', {}, `New audio: ${song.new_file}. `), 'Analyze it to make it the song’s audio and adapt the script to it.');
  } else if (!song.local && !song.error) {
    fail('The audio is not on this computer. Run ', el('code', {}, `python3 music/sync.py pull ${song.id}`), ' to play or analyze it.');
  }
  if (view.problem) fail(view.problem);
  if (p && changed) {
    const other = p.balance.map((b) => `${b.track} goes from ${b.from_s} to ${b.to_s} s`).join(', ');
    say('Loud phases get this track’s harder efforts and quiet ones the easier efforts. ',
    el('b', {}, `The track goes from ${mmss(p.from_s)} to ${mmss(p.to_s)}. `),
    other ? `To keep the class within its limits, ${other}. ` : '',
    `The class is ${mmss(p.class_to_s)} long.`);
    if (p.errors.length) fail(`It cannot be applied: ${p.errors.join('; ')}`);
  }
  return el('div', {}, out);
}

function table(name, segments) {
  let start = 0;
  return el('section', {}, el('h3', {}, name), el('div.scroll', {}, el('table', { 'data-script': name },
    el('thead', {}, el('tr', {}, ['Time', 'Length', 'Zone', 'Position', 'Cadence', 'Grade', 'Cue'].map((h) => el('th', {}, h)))),
    el('tbody', {}, segments.map((g) => {
      const from = start;
      start += g.duration_s;
      return el('tr', { 'data-from': from, 'data-to': start }, [`${mmss(from)}`, `${g.duration_s} s`].map((v) => el('td', {}, v)),
        el('td', {}, el(`i.z${g.zone}`), `Z${g.zone}`), [capital(g.position), `${g.cadence_rpm} rpm`, `${g.grade_pct}%`, g.cue ?? ''].map((v) => el('td', {}, v)));
    })))));
}

/** A button that copies a text to paste in Suno. */
const copyButton = (label, text, done) => el('button.copy', {
  onclick: () => navigator.clipboard.writeText(text).then(() => toast(done), (e) => toast(`Cannot copy: ${e.message}`, true)),
}, label);

function songCard({ id, song }) {
  const ref = song.reference ?? {};
  const row = (name, value) => (value ? [el('dt', {}, name), el('dd', {}, value)] : []);
  const source = [ref.book, ref.author, ref.chapter !== undefined && `chapter ${ref.chapter}`].filter(Boolean).join(', ');
  return el('section.song', {}, el('h3', {}, `Song: ${song.title}`),
    el('h4', {}, 'Brief'), el('p.meta', {}, 'What the song must be'),
    el('dl', {}, row('Category', view.lib.styles[song.category] ?? song.category),
      row('Based on', source && /^https?:\/\//.test(ref.url ?? '')
        ? el('a', { href: ref.url, target: '_blank', rel: 'noopener', title: `Open the book: ${ref.url}` }, source) : source),
      row('Moment', ref.focus),
      row('Written for', [[song.track_type && `${song.track_type} track`, song.bpm && `${song.bpm} BPM`, song.energy && `energy ${song.energy} of 5`].filter(Boolean).join(', '),
        song.track_type === 'climb' ? el('span.pill.after', {}, 'On the beat') : '']),
      row('Lyrics', [song.lyrics?.point_of_view, song.lyrics?.feeling].filter(Boolean).join('; ')),
      row('Sound', ['genre', 'mood', 'drums', 'bass', 'instruments', 'vocals', 'production'].map((k) => song.sound?.[k]).filter(Boolean).join('; ')),
      row('Avoid', song.sound?.avoid),
      row('Structure', song.structure?.map((p) => p.section).join(' → ')),
      row('Folder', el('code', {}, `music/songs/${id}/`))),
    el('h4', {}, 'For Suno'), el('p.meta', {}, 'What to set and paste, with the lyrics below'),
    el('dl', {},
      row('Vocal gender', song.sound?.vocal_gender && el('span.pill', {}, capital(song.sound.vocal_gender))),
      row('Duration', song.target_duration_s && el('span.pill', {}, mmss(song.target_duration_s))),
      row('Styles', song.style && el('div.copyable', {}, el('p', {}, song.style), copyButton('Copy styles', song.style, 'Styles copied'))),
      row('Exclude styles', song.exclude_styles && el('div.copyable', {}, el('p', {}, song.exclude_styles),
        copyButton('Copy exclude styles', song.exclude_styles, 'Exclude styles copied')))));
}

// English and Spanish side by side, section by section: each row holds a line and its translation.
function lyricsCard({ id, lyrics, sections, translation }) {
  if (!lyrics) return null;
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
    el('div.lyrics-head', {}, el('h3', {}, 'Lyrics'), copyButton('Copy lyrics', lyrics, 'English lyrics copied, with the section tags for Suno')),
    aligned ? null : el('p.note.bad', {}, translation.length ? 'The translation does not match the lyrics line by line. ' : 'No Spanish translation yet. ',
      'Run ', el('code', {}, `/cycling-lyrics music/songs/${id}`), ' and ask for the translation.'),
    el('div.verse.languages', {}, el('span'), el('div.pair', {}, el('p', {}, 'English'), el('p', {}, 'Spanish'))),
    sections.map(verse));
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
  for (const row of document.querySelectorAll('tr[data-from]')) {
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
const place = () => session()?.id ?? view.missing;      // nothing on the list
addEventListener('hashchange', async () => {
  if (!view.lib) return;
  const from = place(), { hash } = view.list;
  if (!from) view.list.scroll = scrollY;
  await open();
  const to = place();
  if (to && to === from) return;      // another track of the same session: stay where you are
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

load().catch((e) => { $('main').replaceChildren(el('h1', {}, 'Cannot load the sessions'), el('p.note', {}, e.message)); });
