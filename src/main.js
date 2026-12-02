import { LiveArchive, claimUrl, desk as endpoint, poll, readDesk, relative, stateLabel } from './live.js';
import { playback } from './replay.js';
import { archiveCounts, countLine } from './counts.js';
import { presence } from './presence.js';
import {
  frame,
  geometry,
  palette,
  pose,
  shardSvg,
  trayDecoys,
  outline,
  unmatchedEdges,
  inkSwatches,
} from './render.js';
import { bounds, transform } from './geometry.js';
const app = document.querySelector('#app'),
  desk = 'https://loopfunder.com/help-build/shard-match';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const num = (n) => n.toLocaleString('en-US'),
  mm = (n) => num(Number(n.toFixed(1)));
const disciplines = [
  'Navigation',
  'Ceramics',
  'Natural history',
  'Horology',
  'Cartography',
  'Astronomy',
  'Architecture',
  'Textiles',
  'Decorative arts',
  'Ornament',
];
const archive = new LiveArchive();
const briefs = new Map();
const tools = document.getElementById('world-tools');
const parking = document.getElementById('world-parking');
let deskBoard = null, boardSeq = null;
let replayFrame, replaying = false, player, peers, focusedSlot, recentPeers = [], deskOnline = false;
let index,
  version = 0,
  active = null,
  routeType = '';
const boards = new Map();
async function fetchJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw Error('Could not load ' + path);
  return r.json();
}
function boardFor(name) {
  if (!boards.has(name))
    boards.set(name, fetchJson('boards/' + name + '.json'));
  return boards.get(name);
}
function benchHtml(detail = false) {
  return `<div class="stage"><div class="bench-top"><span class="stage-label"><i class="lamp"></i>${detail ? 'RESTORATION BENCH' : 'FEATURED RESTORATION'}</span><span class="stage-label serial"></span></div><div class="ruler"></div><svg class="bench" viewBox="0 0 700 424" aria-label="Illustrated plate fragments on the restoration bench" role="group"></svg>
    <div class="bench-foot"><strong class="caption"></strong><div class="bench-tools"><button class="stage-btn spread"></button>${detail ? '<button class="stage-btn seams" aria-pressed="false">Show seams</button>' : ''}</div></div></div>`;
}
function mountBench(piece, board, detail) {
  const stage = app.querySelector('.stage'),
    svg = stage.querySelector('.bench'),
    parts = geometry(board, piece),
    colors = palette(board);
  const f = frame(board, piece),
    members = new Map(parts.map((part) => [part.s.id, part]));
  const fmt = (pt, p) => {
    const [x, y] = transform(pt, p);
    return [x * f.scale + f.x, y * f.scale + f.y];
  };
  const edgePts = (id, e) =>
    members.get(id).s.edges[e].points.map((v) => fmt(v, members.get(id).p));
  stage.querySelector('.serial').textContent =
    'PL. ' + String(board.serial).padStart(2, '0');
  stage.querySelector('.caption').textContent = detail
    ? 'Fragment tray'
    : piece.title;
  const absent = unmatchedEdges(board);
  const losses = parts
    .flatMap(({ s }) =>
      s.edges.flatMap((e, i) =>
        absent.has(s.id + ':' + i)
          ? [
              `<path d="M${edgePts(s.id, i)
                .map((p) => p.join(' '))
                .join(
                  'L',
                )}" fill="none" stroke="#e6ddd0" stroke-width="1.6" stroke-dasharray="3 4"/>`,
            ]
          : [],
      ),
    )
    .join('');
  svg.innerHTML = `<g class="camera"><g class="presentation" transform="${detail ? '' : 'rotate(-7 350 212)'}"><g class="specimen">${parts.map(({ s }) => '<g class="fragment">' + shardSvg(s, colors) + '</g>').join('')}</g><g class="losses">${losses}</g><g class="joins">${piece.joins
    .map((j, i) => {
      const d =
        'M' +
        edgePts(j.a, j.edge_a)
          .map((p) => p.join(' '))
          .join('L');
      return `<g class="seam" data-i="${i}"><path class="visible" d="${d}" fill="none" stroke="#ffc35f" stroke-width="2.4"/><path d="${d}" fill="none" stroke="transparent" stroke-width="13"/></g>`;
    })
    .join('')}</g></g></g>`;
  const shapes = [...svg.querySelectorAll('.fragment')],
    joins = svg.querySelector('.joins'),
    loss = svg.querySelector('.losses');
  let spread = detail ? 1 : 0.23,
    expanded = detail,
    highlight = false,
    selectedSeam = null,
    raf = 0;
  const toggle = stage.querySelector('.spread'),
    highlightButton = stage.querySelector('.seams'),
    select = app.querySelector('#seam-select');
  function draw() {
    parts.forEach((part, i) =>
      shapes[i].setAttribute('transform', pose(part, spread, i)),
    );
    joins.style.display = detail && highlight && spread < 0.015 ? '' : 'none';
    loss.style.display = spread < 0.015 ? '' : 'none';
  }
  function resetZoom() {
    selectedSeam?.classList.remove('selected');
    selectedSeam = null;
    svg.classList.remove('zoomed');
    svg.setAttribute('viewBox', '0 0 700 424');
    if (select) {
      app.querySelector('#swatches').replaceChildren();
      select.value = '';
      app.querySelector('#measurement').textContent =
        'Select a recorded join to magnify its fracture and inspect the band.';
    }
  }
  function animate(to) {
    cancelAnimationFrame(raf);
    const start = performance.now(),
      from = spread;
    const tick = (now) => {
      const t = reduced.matches ? 1 : Math.min(1, (now - start) / 720);
      spread = from + (to - from) * (t * t * (3 - 2 * t));
      draw();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    tick(start);
  }
  function state() {
    toggle.textContent = expanded ? '⤢  Restore plate' : '⤢  Lift fragments';
    toggle.setAttribute('aria-pressed', String(expanded));
    if (highlightButton) {
      highlightButton.textContent = highlight ? 'Hide seams' : 'Show seams';
      highlightButton.setAttribute('aria-pressed', String(highlight));
    }
  }
  function toggleSpread() {
    expanded = !expanded;
    resetZoom();
    animate(expanded ? 1 : 0);
    state();
  }
  function toggleSeams() {
    if (!detail) return;
    highlight = !highlight;
    expanded = false;
    resetZoom();
    animate(0);
    state();
  }
  function inspect(i) {
    if (i === '') {
      resetZoom();
      return;
    }
    const j = piece.joins[i],
      m = piece.stats.metrics[i];
    if (!j) return;
    selectedSeam?.classList.remove('selected');
    selectedSeam = joins.children[i];
    selectedSeam.classList.add('selected');
    svg.classList.add('zoomed');
    expanded = false;
    highlight = true;
    cancelAnimationFrame(raf);
    spread = 0;
    draw();
    state();
    select.value = String(i);
    const pts = edgePts(j.a, j.edge_a),
      [x, y, X, Y] = bounds(pts),
      w = Math.max(112, (X - x) * 2.25, (Y - y) * 3.2),
      h = (w * 424) / 700;
    svg.setAttribute(
      'viewBox',
      [(x + X - w) / 2, (y + Y - h) / 2, w, h].join(' '),
    );
    app.querySelector('#measurement').textContent =
      `${j.a} edge ${j.edge_a} ↔ ${j.b} edge ${j.edge_b} · ${(m.length / 1000).toFixed(3)} mm · 0 mm residual · ${m.match}/16 band samples agree.`;
    const inks = inkSwatches(board);
    const band = (id, i) => members.get(id).s.edges[i].band;
    app.querySelector('#swatches').innerHTML = [
      band(j.a, j.edge_a),
      [...band(j.b, j.edge_b)].reverse().join(''),
    ]
      .map(
        (row, k) =>
          '<div class="band" aria-label="' +
          (k ? j.b : j.a) +
          ' pigment band ' +
          row +
          '">' +
          [...row]
            .map(
              (c) => '<i style="background:' + inks[parseInt(c, 16)] + '"></i>',
            )
            .join('') +
          '</div>',
      )
      .join('');
  }
  if (select) select.onchange = () => inspect(select.value);
  joins.onclick = (e) => {
    const seam = e.target.closest('.seam');
    if (seam) inspect(seam.dataset.i);
  };
  toggle.onclick = toggleSpread;
  if (highlightButton) highlightButton.onclick = toggleSeams;
  expanded = !detail;
  state();
  draw();
  if (detail) {
    expanded = false;
    animate(0);
    state();
  } else if (!reduced.matches) {
    spread = 0.65;
    animate(0.23);
  }
  return { toggleSpread, toggleSeams, stop: () => cancelAnimationFrame(raf) };
}
function card(p, i) {
  return `<a class="plate-card" data-plate="${p.id}" href="#${p.id}"><div class="art"><img src="thumbs/${p.id}.svg" alt="Restored fragments of ${safe(p.title)}"><span class="folio">${p.id.toUpperCase()}</span></div><div class="cardmeta micro"><span>${safe(p.board.replaceAll('-', ' '))}</span><span>${safe(p.tier)}</span></div><h3>${safe(p.title)}</h3><div class="cardfoot"><span>${p.stats.shards} shards · ${p.stats.joins} joins · ${safe(p.author)}</span><span class="round" aria-hidden="true">↗</span></div></a>`;
}
function showSlots(tier) {
  const openIds = [...app.querySelectorAll('details.slot[open]')].map(el => el.dataset.plate);
  const focus = document.activeElement;
  const focusedId = focus?.closest('details.slot')?.dataset.plate;
  const focusClass = focus?.matches('.btn') ? '.btn' : focus?.matches('.quiet') ? '.quiet' : 'summary';
  const filtered = available().filter((i) => !tier || i.detail.tier === tier);
  // With every tier shown, the open number is the desk's own; it matches the count line.
  const openCount = !tier && deskBoard ? archiveCounts(index, archive.pieces(), deskBoard).open : null;
  app.querySelector('#slot-count').textContent = (openCount ?? filtered.filter(i => !archive.marker(i.item_id)).length) + ' open';
  app.querySelector('#slots').innerHTML =
    filtered
      .map(
        (i) =>
          `<details class="slot" data-plate="${i.item_id}" data-state="${archive.marker(i.item_id)?.state ?? 'open'}" ${openIds.includes(i.item_id) ? 'open' : ''}><summary><img src="${i.detail.preview}" loading="lazy" alt=""><span><small>${i.item_id.toUpperCase()}</small><strong>${safe(i.title)}</strong></span><span class="tag">${safe(i.detail.tier)} <span class="slot-state">${safe(archive.marker(i.item_id) ? stateLabel(archive.marker(i.item_id)) : '')}</span></span><span class="effort">~${i.detail.effort.minutes} min · ${i.points} pt</span><span class="plus" aria-hidden="true">+</span></summary><div class="info"><p>${safe(i.detail.summary)}</p><ul>${i.detail.needs.map((n) => '<li>' + safe(n) + '</li>').join('')}</ul><p>${safe(i.detail.effort.model)} effort · ${safe(i.detail.effort.why)}</p><p>Reserve this survey on the desk, then give the instructions to your agent.</p><div class="actions">${archive.marker(i.item_id) ? '' : '<a class="btn" href="' + claimUrl(i.item_id) + '">Claim this spot ↗</a>'}<a class="quiet" href="boards/${i.spec.board}.json">Tray data ↓</a></div></div></details>`,
      )
      .join('') || '<p>All surveys in this tier are filled.</p>';
  if (focusedId) app.querySelector('details[data-plate="'+focusedId+'"] '+focusClass)?.focus({preventScroll:true});
  if (focusedId && document.activeElement === document.body) app.querySelector('details[data-plate="'+focusedId+'"] summary')?.focus({preventScroll:true});
  paintVisitors();
}
async function landing(v, anchor) {
  const pieces = [...archive.pieces()].sort(
      (a, b) =>
        (b.tier === 'showcase') - (a.tier === 'showcase') ||
        a.id.localeCompare(b.id),
    ),
    p = pieces[0];
  const board = p ? await boardFor(p.board) : null;
  if (v !== version) return;
  parking.append(tools);
  app.innerHTML = `<section class="hero" data-featured="${p?.id ?? ''}"><div class="wrap hero-grid"><div class="hero-copy"><div class="over">The restoration archive</div><h1>An archive<br>in <em>fragments.</em></h1><p>Explore fractured maps, mosaics and botanical plates. Fit the surviving shards together and trace the seams that hold each restoration.</p><div class="actions">${p ? '<a class="btn primary" href="#' + p.id + '">Inspect the plate <span>↗</span></a>' : ''}<a class="quiet" href="#cabinet">Browse cabinet ↓</a></div></div>${p ? benchHtml() : '<p>The trays are ready for their first restoration.</p>'}</div></section>
  <section id="cabinet" class="catalogue wrap"><div class="section-head"><div><div class="over">Permanent collection</div><h2>The plate cabinet</h2></div><span class="section-count" id="archive-count">${safe(countLine(archiveCounts(index, pieces, deskBoard)))}</span></div><div class="cabinet-grid">${pieces.map(card).join('')}</div></section>
  <section class="surveys" id="surveys"><div class="wrap"><div class="section-head"><div><div class="over">Contributor desk</div><h2>Open plate slots</h2></div><div class="slot-nav"><span class="section-count" id="slot-count"></span><select class="filter" aria-label="Filter slot tier"><option value="">All tiers</option><option value="starter">Starter</option><option value="standard">Standard</option><option value="showcase">Showcase</option></select></div></div><div id="slots"></div><div class="actions"><a class="btn" href="${desk}">Add a piece with your own agent ↗</a></div></div></section>`;
  app.querySelector('#cabinet').before(tools);
  if (p) active = mountBench(p, board, false);
  showSlots('');
  const filter = app.querySelector('.filter');
  filter.onchange = () => showSlots(filter.value);
  document.title = 'Shard Match · The restoration archive';
  routeType = 'home';
  paintArchive();
  scrollToAnchor(anchor);
}
function scrollToAnchor(anchor) {
  const slot = /^m\d{3}$/.test(anchor) && app.querySelector('details[data-plate="'+anchor+'"]');
  if (slot) { slot.open = true; slot.querySelector('summary').focus(); return; }
  if (['cabinet', 'surveys', 'main', 'world-tools'].includes(anchor))
    document.getElementById(anchor)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
function cycle(n) {
  const pieces = archive.pieces();
  const i = pieces.findIndex((p) => p.id === location.hash.slice(1));
  location.hash =
    pieces[(i + n + pieces.length) % pieces.length].id;
}
async function record(p, v) {
  const b = await boardFor(p.board);
  if (v !== version) return;
  const s = p.stats,
    colors = palette(b),
    decoys = trayDecoys(b);
  parking.append(tools);
  app.innerHTML = `<article class="wrap record" data-plate="${p.id}"><div class="record-top"><a href="#cabinet">← Plate cabinet</a><div class="step"><button id="prev" aria-label="Previous restoration">←</button><button id="next" aria-label="Next restoration">→</button></div></div><div class="over">${p.id.toUpperCase()} / ${disciplines[b.serial - 1]}</div><h1 tabindex="-1">${safe(p.title)}</h1><p class="byline">Restored by <strong>${safe(p.author)}</strong> · ${safe(b.title)} · ${p.tier} survey</p><div class="record-grid"><div>${benchHtml(true)}<p class="micro" style="margin-top:9px">Space · lift or restore &nbsp; S · seams &nbsp; ← → · plates</p></div><aside><div class="over">Object record</div><p style="margin-top:10px">${safe(b.note)}</p><div class="stats">${[
    ['Placed shards', s.shards + ' / ' + b.total],
    ['Verified joins', s.joins],
    ['Verified seam', mm(s.seam) + ' mm'],
    ['Closed circuits', s.cycles],
  ]
    .map(
      ([label, val]) =>
        '<div><span class="stat-label">' +
        label +
        '</span><b>' +
        val +
        '</b></div>',
    )
    .join(
      '',
    )}</div><div class="readout"><label for="seam-select" class="micro">Seam microscope</label><select id="seam-select"><option value="">Whole plate</option>${p.joins.map((j, i) => '<option value="' + i + '">' + j.a + ' ↔ ' + j.b + '</option>').join('')}</select><p id="measurement" aria-live="polite">Select a recorded join to magnify its fracture and inspect the band.</p><div id="swatches"></div></div></aside></div>
  <section class="notes"><div class="over">Tray inventory</div><h2>Missing and excluded material</h2><p>${b.missing} of the original ${b.total} shards are withheld. Dotted boundaries mark exposed fractures with no mate in the tray. This survey leaves ${b.total - b.missing - s.shards} available original shards unplaced.</p><div class="tray">${decoys
    .map((d) => {
      const [x, y, X, Y] = bounds(outline(d));
      return `<figure><svg viewBox="${x - 6} ${y - 6} ${X - x + 12} ${Y - y + 12}" aria-hidden="true">${shardSvg(d, colors)}</svg><figcaption>${d.id}</figcaption></figure>`;
    })
    .join(
      '',
    )}</div><p>${decoys.length} foreign fragments have no complementary fracture in this tray.</p><div class="actions"><a class="btn" href="${desk}">Add a piece with your own agent ↗</a><a class="quiet" href="assemblies/${p.id}.json" download>Download survey ↓</a></div></section></article>`;
  active = mountBench(p, b, true);
  recordRevision = JSON.stringify(p);
  app.querySelector('#prev').onclick = () => cycle(-1);
  app.querySelector('#next').onclick = () => cycle(1);
  document.title = p.title + ' · Shard Match';
  routeType = 'record';
  window.scrollTo({ top: 0, behavior: 'instant' });
  app.querySelector('h1').focus({ preventScroll: true });
}
async function route() {
  const v = ++version,
    id = location.hash.slice(1),
    p = !replaying && archive.pieces().find((p) => p.id === id);
  if (!p && routeType === 'home') {
    scrollToAnchor(id);
    return;
  }
  active?.stop();
  active = null;
  routeType = 'loading';
  if (p) await record(p, v);
  else await landing(v, id);
}
addEventListener('keydown', (e) => {
  if (
    !active ||
    routeType !== 'record' ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest('select,input,textarea')
  )
    return;
  if (e.code === 'Space' && !e.target.closest('button,a,summary')) {
    e.preventDefault();
    active.toggleSpread();
  }
  if (e.key.toLowerCase() === 's') active.toggleSeams();
  if (e.key === 'ArrowLeft') cycle(-1);
  if (e.key === 'ArrowRight') cycle(1);
});
const get = id => document.getElementById(id);
function available() {
  const result = new Map(index.slots.map(slot => [slot.item_id, slot]));
  for (const id of archive.removed.keys()) if (briefs.has(id)) result.set(id, briefs.get(id));
  for (const piece of archive.pieces()) result.delete(piece.id);
  return [...result.values()].sort((a, b) => a.item_id.localeCompare(b.item_id));
}
function receiveIndex(data) {
  if (!Array.isArray(data?.pieces) || !Array.isArray(data.slots)) throw Error('Invalid restoration archive');
  for (const slot of [...data.slots, ...(data.briefs ?? [])]) briefs.set(slot.item_id, slot);
  index = data;
  archive.publish(index);
}
function paintVisitors() {
  app.querySelectorAll('.visitor-marker').forEach(el => el.remove());
  if (replaying) return;
  for (const peer of recentPeers) {
    if (!peer.slot) continue;
    const target = app.querySelector('[data-plate="'+peer.slot+'"] .folio, [data-plate="'+peer.slot+'"] .tag');
    if (!target) continue;
    const el = document.createElement('span');
    el.className = 'visitor-marker';
    el.textContent = '●';
    el.title = peer.label + ' is viewing this plate';
    el.setAttribute('aria-label',el.title);
    target.append(el);
  }
}
function activityStrip() {
  const lines = [];
  for (const slot of available()) {
    const row = archive.marker(slot.item_id);
    if (row) lines.push(slot.title + ' · ' + stateLabel(row) + ' · ' + relative(row.since ?? row.at));
  }
  for (const {p, at} of archive.arrivals(4)) lines.push(p.title + ' · Placed by ' + p.author + ' · ' + relative(at));
  if (!lines.length) lines.push(deskOnline ? 'No restorations in progress.' : 'Showing the published collection.');
  const list = get('activity-list');
  const key = JSON.stringify(lines);
  if (list.dataset.lines === key) return;
  const items = lines.map(line => { const li = document.createElement('li'); li.textContent = line; return li; });
  list.replaceChildren(...items);
  list.dataset.lines = key;
}
async function updateFeatured(piece) {
  const hero = app.querySelector('.hero');
  if (!hero || hero.dataset.featured === (piece?.id ?? '')) return;
  hero.dataset.featured = piece?.id ?? '';
  const board = piece ? await boardFor(piece.board) : null;
  if (!hero.isConnected || hero.dataset.featured !== (piece?.id ?? '')) return;
  active?.stop();
  const grid = hero.querySelector('.hero-grid');
  grid.lastElementChild.remove();
  const link = hero.querySelector('.primary');
  if (piece) {
    grid.insertAdjacentHTML('beforeend',benchHtml());
    if (link) link.href = '#'+piece.id;
    else hero.querySelector('.actions').insertAdjacentHTML('afterbegin','<a class="btn primary" href="#'+piece.id+'">Inspect the plate ↗</a>');
    active = mountBench(piece,board,false);
  } else {
    link?.remove();
    active = null;
    const empty = document.createElement('p'); empty.textContent = 'The trays are ready for their first restoration.'; grid.append(empty);
  }
}
let cabinetKey, slotKey, recordRevision;
function paintArchive() {
  if (routeType !== 'home') return;
  const pieces = [...(replayFrame?.pieces ?? archive.pieces())].sort((a,b) =>
    Number(b.tier === 'showcase') - Number(a.tier === 'showcase') || a.id.localeCompare(b.id));
  const outlines = replayFrame?.outlines ?? [];
  const grid = app.querySelector('.cabinet-grid');
  const nextKey = JSON.stringify([pieces, outlines, replaying]);
  if (grid.dataset.painted !== 'yes' || nextKey !== cabinetKey) {
    const focus = document.activeElement?.closest('.plate-card')?.dataset.plate;
    grid.innerHTML = pieces.map(card).join('');
    if (replaying) for (const tile of grid.querySelectorAll('a')) tile.removeAttribute('href');
    for (const id of outlines) {
      const ghost = document.createElement('article');
      ghost.className = 'historical-plate'; ghost.dataset.outline = id;
      ghost.textContent = (briefs.get(id)?.title ?? id.toUpperCase()) + ' · Placed, awaiting publication';
      grid.append(ghost);
    }
    for (const tile of grid.querySelectorAll('[data-plate]')) {
      const observed = archive.observed.get(tile.dataset.plate);
      if (!replaying && observed && Date.now()-observed < 15000) tile.classList.add('arrived');
    }
    if (focus) grid.querySelector('[data-plate="'+focus+'"]')?.focus({preventScroll:true});
    grid.dataset.painted = 'yes'; cabinetKey = nextKey;
    paintVisitors();
  }
  const countText = replaying
    ? (pieces.length+outlines.length) + ((pieces.length+outlines.length) === 1 ? ' restoration' : ' restorations') + ' at this point'
    : countLine(archiveCounts(index, pieces, deskBoard));
  const counter = app.querySelector('#cabinet .section-count');
  if (counter.textContent !== countText) counter.textContent = countText;
  app.dataset.replaying = String(replaying);
  app.querySelector('.hero').hidden = replaying;
  app.querySelector('.surveys').hidden = replaying;
  get('live-panel').hidden = replaying;
  tools.querySelector('h2').textContent = replaying ? 'Archive replay' : 'Happening now';
  if (replaying) return;
  void updateFeatured(pieces[0]).catch(() => {});
  activityStrip();
  const nextSlots = JSON.stringify([available().map(i => [i,archive.marker(i.item_id)]), deskBoard?.counters ?? null]);
  if (nextSlots !== slotKey) { showSlots(app.querySelector('.filter').value); slotKey = nextSlots; }
}
function updateView() {
  if (routeType === 'record') {
    const latest = archive.pieces().find(p => '#'+p.id === location.hash);
    if (!latest || JSON.stringify(latest) !== recordRevision) {
      routeType = ''; void route(); return;
    }
  }
  if (replaying) player?.updateEnd();
  paintArchive();
}
const readIndex = poll(async (signal,cancelled) => {
  const data = await readDesk('assemblies/index.json',signal);
  if (cancelled.aborted) return;
  receiveIndex(data); updateView();
}, () => {});
const readActivity = poll(async (signal,cancelled) => {
  const url = endpoint('activity');
  if (archive.cursor !== null) url.searchParams.set('since',archive.cursor);
  const data = await readDesk(url,signal);
  if (cancelled.aborted) return;
  archive.activity(data); deskOnline = true;
  if (archive.seq !== boardSeq) {
    // Counts come from the desk's public board; re-read it only when the activity moved.
    const board = await readDesk(endpoint('board'), signal).catch(() => null);
    if (cancelled.aborted) return;
    if (board) { deskBoard = board; boardSeq = archive.seq; }
  }
  updateView();
}, () => { deskOnline = false; archive.live.clear(); updateView(); });
let wantVisitors = !reduced.matches;
function visibility() {
  const visible = !document.hidden;
  readIndex(visible); readActivity(visible);
  peers?.enable(visible && !replaying && wantVisitors);
}
function visitorControl() {
  get('visitors').setAttribute('aria-pressed',String(wantVisitors));
  get('visitors').textContent = wantVisitors ? 'Hide visitors' : 'Show visitors';
}
function setup() {
  const knownIds = () => new Set([...briefs.keys(), ...archive.pieces().map(p => p.id)]);
  peers = presence({
    bounds: () => ({width:6,height:6,slots:knownIds()}),
    change(list,count) { recentPeers=list; get('visitor-count').textContent = count ? count+' here' : ''; paintVisitors(); },
    unavailable() { get('visitors').hidden = true; }
  });
  visitorControl();
  get('visitors').onclick = () => { wantVisitors = !wantVisitors; visitorControl(); visibility(); };
  reduced.addEventListener('change',() => { if (reduced.matches) { wantVisitors = false; visitorControl(); visibility(); } });
  function locate(e) {
    const id = e.target.closest?.('[data-plate]')?.dataset.plate ?? (routeType === 'record' ? location.hash.slice(1) : null);
    if (!id || !knownIds().has(id) || id === focusedSlot) return;
    focusedSlot = id; const n = Number(id.slice(1))-1;
    peers.move({x:(n%6)+0.5,y:Math.floor(n/6)+0.5,slot:id});
  }
  app.addEventListener('focusin',locate);
  app.addEventListener('pointerover',locate);
  player = playback({
    world:() => ({pieces:archive.pieces(),slots:[...knownIds()].map(id => ({id}))}),
    draw(frame) { replayFrame = frame; paintArchive(); },
    mode(enabled) { replaying = enabled; visibility(); },
    reduced
  });
  document.addEventListener('visibilitychange',visibility);
  addEventListener('pagehide',() => { readIndex(false); readActivity(false); peers.enable(false); });
  addEventListener('pageshow',visibility);
  visibility();
}
try {
  receiveIndex(await fetchJson('assemblies/index.json'));
  addEventListener('hashchange', route);
  setup();
  await player.sync();
  await route();
} catch (error) {
  app.innerHTML = '<p class="wrap loading">The archive could not open. Reload the page to try again.</p>';
  console.error(error);
}
