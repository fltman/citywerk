// Högerpanelen: patchen, upptäckaren, tio år framåt och platsen
import { NEEDS, NEED_LABEL } from '../city/kinds.js';
import { SIGNAL, OUTS, emptyPatch } from '../patch/patch.js';
import { movesOf, titleOf } from '../patch/describe.js';
import { BANDS, GOALS } from '../discover/search.js';
import { SEGMENTS } from '../sim/people.js';
import { METERS } from '../sim/model.js';
import { RULES } from '../sim/params.js';
import { $, drag, el, esc, nr, pct, tip, toast } from './dom.js';

const plain = (s) => (s ?? '').toLowerCase().replace(/ä|å/g, 'a').replace(/ö/g, 'o');
const verdict = (meters) => el('div', { class: 'verdict' }, METERS.map((m) => { const { mean, err } = meters[m.id], sure = Math.abs(mean) > err; return el('div', { title: `${m.what}. Osäkerhet ±${(err * 100).toFixed(1)} procentenheter.` }, el('b', { class: sure ? (mean > 0 ? 'up' : 'down') : '' }, pct(mean)), m.label); }));
const partList = (j) => { const top = Math.max(0.001, ...j.parts.map((p) => Math.abs(p.loss))); return el('ul', { class: 'moves' }, j.parts.map((p) => el('li', {}, el('span', {}, p.text), el('span', { class: 'num dim', title: 'Så mycket tappar helheten om draget tas bort' }, pct(p.loss)), el('div', { class: 'bar' }, el('i', { class: p.loss < 0 ? 'neg' : '', style: `width:${Math.max(1, (Math.abs(p.loss) / top) * 100)}%` }))))); };
const synergy = (j) => { if (j.parts.length < 2) return null; const s = j.synergy, big = Math.abs(s) > 0.004; const e = el('div', { class: 'synergy' }); e.innerHTML = `Var för sig ger dragen tillsammans <b>${pct(j.alone)}</b>. Ihopkopplade ger de <b>${pct(j.score)}</b>. ${!big ? 'De varken hjälper eller stör varandra.' : s > 0 ? `Samspelet är värt <b>${pct(s)}</b>.` : `De konkurrerar delvis om samma människor, <b>${pct(s)}</b>.`}`; return e; };

export class Panels {
  constructor(app) {
    this.app = app; this.tab = null; this.body = $('panel-body');
    $('tabs').addEventListener('click', (e) => { const t = e.target.dataset.tab; if (t) this.show(t === this.tab ? null : t); });
  }
  show(tab) {
    if (this.tab === 'years' && tab !== 'years') this.app.haunt(null);
    this.tab = tab; $('panel').classList.toggle('hidden', !tab); document.body.classList.toggle('side', !!tab); for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === tab);
    this.app.layout(); if (tab) this.render();
  }
  render() { const f = { patch: () => this.patch(), discover: () => this.discover(), years: () => this.years(), dossier: () => this.dossier(), chat: () => this.app.chat.mount(this.body) }[this.tab]; if (f) { this.body.replaceChildren(); f(); } }
  changed() { if (this.tab === 'patch') this.render(); if (this.tab === 'years') { this.runs = null; this.app.haunt(null); this.render(); } else this.runs = null; this.verdict = null; }
  numbers() { if (this.tab === 'patch') this.money(); }

  // ── patchen ──
  patch() {
    const { app } = this, moves = movesOf(app.city, app.patch, app.profile), B = this.body;
    B.append(el('h2', {}, moves.length ? titleOf(app.city, app.patch) : 'Ingenting ändrat än'));
    if (!moves.length) {
      B.append(el('p', {}, `Du ser ${app.city.name} som det är. Vrid på en modul i racket, dra en kabel mellan två verksamheter eller ställ dit något nytt.`));
      if (app.ideas?.length) { B.append(el('h3', {}, 'Börja med en idé för platsen')); for (const i of app.ideas) B.append(el('div', { class: 'item' }, el('div', { class: 'row' }, el('b', {}, i.title), el('span', { class: 'spacer' }), el('button', { class: 'btn small', onclick: () => { app.load(i.patch); toast(`${i.title} är inkopplad`); } }, 'Koppla in')), el('div', {}, i.why))); }
      else B.append(el('button', { class: 'btn', onclick: () => this.show('discover') }, 'Låt Citywerk leta idéer'));
      return;
    }
    B.append(el('p', { class: 'dim', id: 'money' }));
    B.append(el('ul', { class: 'moves' }, moves.map((m) => el('li', {}, el('span', { style: m.cable ? `border-left:3px solid ${SIGNAL[OUTS[m.cable.ap].signal]};padding-left:8px` : '' }, m.text), el('button', { class: 'x', title: 'Ta bort draget', 'aria-label': 'Ta bort draget', onclick: () => app.edit((p) => { const q = m.without(p); for (const k of Object.keys(p)) p[k] = q[k]; }) }, '✕'),
      m.cable && m.cable.ap !== 'oppet' ? el('input', { type: 'range', min: m.cable.ap === 'trangsel' ? -2 : 0, max: 2, step: 0.1, value: m.cable.amt, title: 'Hur starkt signalen verkar', onpointerdown: () => app.hold(), oninput: (e) => app.edit((p) => { p.cables.find((c) => c.id === m.cable.id).amt = +e.target.value; }, { live: true, quiet: true }), onchange: () => app.release() }) : null))));
    B.append(el('div', { class: 'row wrap' }, el('button', { class: 'btn accent', onclick: (e) => this.judge(e.target) }, 'Prova varje drag'), el('button', { class: 'btn', onclick: () => this.show('years') }, 'Spola tio år'), el('button', { class: 'btn', onclick: () => app.load(emptyPatch()) }, 'Dra ur allt')));
    B.append(el('div', { id: 'judged' })); this.money(); if (this.verdict) this.showVerdict();
  }
  money() { const e = $('money'), w = this.app.week; if (!e || !w) return; const gain = w.revenue.value - w.revenue.base; e.textContent = `Kostar uppskattningsvis ${nr(Math.max(0, w.cost))} kr om dagen att driva. Handeln ${gain >= 0 ? 'ökar' : 'minskar'} med ${nr(Math.abs(gain))} kr om dagen i modellen.`; }
  async judge(b) { b.disabled = true; b.textContent = 'Provar på nya människor…'; const p = this.app.patch; try { const v = await this.app.search.judge(p); if (p !== this.app.patch) return; this.verdict = v; this.showVerdict(); } catch (e) { toast(e.message.split('\n')[0]); } b.disabled = false; b.textContent = 'Prova varje drag'; }
  showVerdict() { $('judged')?.replaceChildren(el('h3', {}, 'Vad varje drag bidrar med'), partList(this.verdict), synergy(this.verdict) ?? '', el('p', { class: 'dim' }, 'Stapeln visar vad helheten tappar om draget tas bort, som snitt av de fem mätarna. Provat på fyra omgångar människor som inte använts tidigare.')); }

  // ── upptäckaren ──
  discover() {
    const { app } = this, s = app.search, B = this.body;
    B.append(el('h2', {}, 'Upptäck'), el('p', {}, 'Citywerk hittar på egna patchar, provar dem på stadsdelens människor och sparar den bästa för varje grupp och del av dygnet.'));
    const goal = el('select', { onchange: (e) => { s.goal = e.target.value; s.reset(); app.go = null; this.render(); } }, Object.entries(GOALS).map(([k, g]) => el('option', { value: k, selected: k === s.goal }, g.label)));
    const cost = el('span', { class: 'num' }, `${nr(s.budget)} kr/dag`), bold = el('span', {}, s.daring < 0.34 ? 'försiktigt' : s.daring < 0.67 ? 'lagom' : 'vilt');
    B.append(el('div', { class: 'row' }, el('label', { class: 'fld' }, 'Mål', goal), el('label', { class: 'fld' }, el('span', {}, 'Djärvhet: ', bold), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.daring, oninput: (e) => { s.daring = +e.target.value; bold.textContent = s.daring < 0.34 ? 'försiktigt' : s.daring < 0.67 ? 'lagom' : 'vilt'; } }))), el('div', { class: 'row', style: 'margin:10px 0' }, el('label', { class: 'fld' }, el('span', {}, 'Får kosta ', cost), el('input', { type: 'range', min: 1000, max: 60000, step: 1000, value: s.budget, oninput: (e) => { s.budget = +e.target.value; cost.textContent = `${nr(s.budget)} kr/dag`; } }))));
    this.go = el('button', { class: 'btn accent', onclick: () => this.toggle() }); this.stat = el('span', { class: 'dim num' }); B.append(el('div', { class: 'row' }, this.go, this.stat));
    const grid = this.grid = el('div', { class: 'atlas' }, el('span'), BANDS.map((b) => el('span', { class: 'top' }, b)));
    this.pads = []; SEGMENTS.forEach((g, r) => { grid.append(el('span', {}, g.label)); BANDS.forEach((b, c) => { const i = r * 5 + c, p = el('button', { class: 'pad', 'aria-label': `${g.label}, ${b}`, onclick: () => this.pick(i), onpointermove: (e) => { const q = s.cells[i]; if (q) tip(`<b>${esc(titleOf(app.city, q.patch))}</b>Mest nytta för ${g.label.toLowerCase()}, ${b.toLowerCase()}. ${nr(Math.max(0, q.cost))} kr om dagen.`, e.clientX, e.clientY); }, onpointerleave: () => tip(null) }); this.pads.push(p); grid.append(p); }); });
    B.append(grid, el('p', { class: 'dim' }, 'Procent bättre än i dag, enligt målet ovan. Klicka på en ruta för att koppla in den.'), this.found = el('div')); this.atlas(); if (this.picked != null && s.cells[this.picked]) this.pick(this.picked, true);
  }
  atlas(hot) { if (this.tab !== 'discover' || !this.pads) return; const s = this.app.search, top = Math.max(0.01, ...s.cells.map((c) => c?.score ?? 0)); this.pads.forEach((p, i) => { const c = s.cells[i], f = c ? c.score / top : 0; p.disabled = !c; p.textContent = c ? pct(c.score).replace(' %', '') : ''; p.style.background = c ? `linear-gradient(#ffffff14, transparent), rgba(${Math.round(120 + 135 * f)}, ${Math.round(48 + 110 * f)}, ${Math.round(20 + 24 * f)}, ${0.35 + 0.65 * f})` : ''; p.style.color = f > 0.72 ? '#1a1305' : '#fff'; p.classList.toggle('on', i === this.picked); if (i === hot) { p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash'); } }); this.status(); }
  status() { const s = this.app.search; if (!this.stat) return; this.go.textContent = s.running ? 'Stoppa' : s.tried ? 'Leta vidare' : 'Börja leta'; this.go.className = `btn ${s.running ? 'stop' : 'accent'}`; this.stat.textContent = s.tried ? `${nr(s.tried)} patchar provade${s.running ? `, ${((s.tried - s.n0) / Math.max(0.5, (performance.now() - s.t0) / 1000)).toFixed(0)} i sekunden` : ''}` : ''; }
  toggle() { const s = this.app.search; if (s.running) { s.stop(); clearInterval(this.poll); this.status(); return; } s.start(emptyPatch()).catch((e) => toast(e.message.split('\n')[0])); this.poll = setInterval(() => this.status(), 500); this.status(); }
  async pick(i, silent) {
    const { app } = this, c = app.search.cells[i]; if (!c) return; this.picked = i; this.atlas(); if (!silent) app.load(c.patch, { keepPanel: true });
    const F = this.found; F.replaceChildren(el('h2', { style: 'margin-top:14px' }, titleOf(app.city, c.patch)), el('p', { class: 'dim' }, `Gör mest skillnad för ${SEGMENTS[Math.floor(i / 5)].label.toLowerCase()}, ${BANDS[i % 5].toLowerCase()}. Inkopplad i staden nu.`), this.wait = el('p', { class: 'dim' }, 'Provar på människor som sökningen inte har sett…'));
    try { const j = c.judged ??= await app.search.judge(c.patch); if (this.picked !== i || app.search.cells[i] !== c || this.tab !== 'discover') return; this.wait.remove(); F.append(verdict(j.meters), partList(j), synergy(j) ?? '', el('p', { class: 'dim' }, `Kostar uppskattningsvis ${nr(Math.max(0, j.cost))} kr om dagen. Sökningen trodde på ${pct(c.score)}, det nya provet gav ${pct(j.score)}.`), el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => this.show('years') }, 'Spola tio år'), app.ai ? el('button', { class: 'btn', onclick: () => { this.show('chat'); app.chat.send('Förklara den inkopplade patchen för någon som arbetar med centrumet. Vad är idén, vilken beteendemekanism bygger den på och hur stark är evidensen? Hur provar man den billigt i verkligheten, och vad kan modellen ha fel om?'); } }, '✦ Förklara') : null)); } catch (e) { if (this.wait?.isConnected) this.wait.textContent = e.message.split('\n')[0]; }
  }

  // ── tio år ──
  years() {
    const { app } = this, B = this.body, any = movesOf(app.city, app.patch, app.profile).some((m) => m.kind !== 'world');
    B.append(el('h2', {}, 'Tio år framåt'), el('p', {}, any ? 'Två framtider sida vid sida: allt får vara som det är, eller din patch.' : 'Vad händer om ingen gör något? Koppla in något i patchen för att jämföra.'));
    const c = this.chart = el('canvas', { class: 'years-c', 'aria-label': 'Besökare per dag i tio år' }), log = this.ylog = el('div', { class: 'log' }); this.head = el('p', {}, 'Räknar…'); B.append(c, this.head, el('h3', {}, 'Stänger och öppnar'), log);
    const f = app.profile.why?.drift, src = app.dossier?.facts?.find((x) => x.id === 'besok-per-ar-2015');
    B.append(el('p', { class: 'dim', style: 'margin-top:14px' }, `Dragningskraften från näthandel och andra centrum ökar lite varje kvartal${src ? ', i den takt som gör att ”som det är” fortsätter ungefär som sedan 2015' : ''}. Vilka marginaler varje butik har är antaget, så läs mönstret och inte vilken butik som stänger.`)); void f;
    const at = (e) => { const b = c.getBoundingClientRect(); this.scrub(Math.max(0, Math.min(39, Math.round(((e.clientX - b.left - 34) / (b.width - 44)) * 39)))); }; c.addEventListener('pointerdown', (e) => { at(e); drag(e, (x, y, q) => at(q)); });
    if (!this.runs) this.simulate(any); else this.scrub(this.q ?? 39);
  }
  async simulate(any) {
    const mine = this.runs = { idle: [], patch: any ? [] : null }, world = this.app.patch.world, go = (key, patch) => this.app.pool.run('years', { patch }, { rank: 4, part: (y) => { if (this.runs !== mine) return; mine[key].push(y); this.q = Math.min(mine.idle.length, mine.patch?.length ?? 99) - 1; if (this.q >= 0 && this.tab === 'years') this.scrub(this.q); } });
    try { await Promise.all([go('idle', { ...emptyPatch(), world }), any ? go('patch', this.app.patch) : null]); } catch (e) { toast(e.message.split('\n')[0]); }
  }
  scrub(q) {
    const { idle, patch } = this.runs ?? {}; if (!idle?.length) return; this.q = q; const main = patch ?? idle, y = main[Math.min(q, main.length - 1)], i = idle[Math.min(q, idle.length - 1)], name = (id) => this.app.modules.find((m) => m.id === id)?.name ?? id;
    if (!y || !i) return;
    this.app.haunt(new Set(y.closed)); const year = ((q + 1) / 4).toFixed(q % 4 === 3 ? 0 : 2).replace('.', ',');
    this.head.innerHTML = `Efter ${year} år: ${patch ? `<b>${nr(y.visitors)}</b> besökare om dagen med patchen och ${y.closed.length} stängda, mot <b>${nr(i.visitors)}</b> och ${i.closed.length} utan.` : `<b>${nr(i.visitors)}</b> besökare om dagen och ${i.closed.length} stängda verksamheter.`}`;
    this.ylog.replaceChildren(...main.slice(0, q + 1).flatMap((k) => k.events.map((e) => el('div', {}, `År ${Math.floor(k.q / 4) + 1}: ${name(e.id)} ${e.what}`))).reverse());
    const c = this.chart, d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d); const all = [...idle, ...(patch ?? [])], top = Math.max(...all.map((v) => v.visitors)) * 1.06, X = (k) => 34 + (k / 39) * (w - 44), Y = (v) => h - 20 - (v / top) * (h - 32);
    g.font = '10.5px Inter, sans-serif'; g.fillStyle = '#8b919e'; for (let k = 0; k <= 10; k += 2) { g.textAlign = k === 10 ? 'right' : 'center'; g.fillText(k ? `${k} år` : 'nu', X(k * 3.9), h - 5); } const step = top > 12000 ? 5000 : top > 4000 ? 2000 : 500; g.textAlign = 'right'; for (let v = 0; v < top; v += step) { g.fillStyle = '#26282e'; g.fillRect(34, Y(v), w - 44, 1); g.fillStyle = '#8b919e'; g.fillText(v >= 1000 ? `${v / 1000}k` : v, 29, Y(v) + 3); }
    const line = (r, col, glow) => { for (const k of r) { g.fillStyle = col; g.globalAlpha = 0.28; const n = k.closed.length; g.fillRect(X(k.q) - 2, h - 20 - n * 1.1, glow ? 4 : 2, n * 1.1); g.globalAlpha = 1; } g.beginPath(); r.forEach((k, j) => g[j ? 'lineTo' : 'moveTo'](X(k.q), Y(k.visitors))); g.strokeStyle = col; g.lineWidth = 2.4; g.shadowColor = col; g.shadowBlur = glow ? 9 : 0; g.stroke(); g.shadowBlur = 0; const e = r.at(-1); if (e) { g.textAlign = 'right'; g.fillStyle = col; g.font = '650 11px Inter, sans-serif'; } }; line(idle, '#8fb7b0', false); if (patch) line(patch, '#ffb32e', true); g.fillStyle = '#fff'; g.fillRect(X(q) - 0.5, 8, 1, h - 28); g.textAlign = 'left'; g.font = '650 11px Inter, sans-serif'; g.fillStyle = '#8fb7b0'; g.fillText('Som det är', 40, 12); if (patch) { g.fillStyle = '#ffb32e'; g.fillText('Med patchen', 112, 12); }
  }

  // ── platsen ──
  dossier() {
    const { app } = this, B = this.body, D = app.dossier, tabs = [['nu', 'Platsen'], ['modell', 'Så räknar den'], ['bevis', 'Forskningen']]; this.sub ??= 'nu';
    B.append(el('h2', {}, app.city.name), el('div', { class: 'seg sub' }, tabs.map(([k, t]) => el('button', { class: k === this.sub ? 'on' : '', onclick: () => { this.sub = k; this.render(); } }, t))));
    const link = (s) => (s?.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title || 'Källa') : null), srcs = (l) => el('div', { class: 'dim' }, (l ?? []).flatMap((s, i) => [i ? ', ' : '', link(s)]));
    if (this.sub === 'nu') {
      if (!D) { B.append(el('p', {}, `Ingen har läst in sig på ${app.city.name} än. Siffrorna är schabloner tills det är gjort.`)); const b = el('button', { class: 'btn accent', disabled: !app.ai, onclick: () => app.research(b) }, 'Läs in platsen'); B.append(el('div', {}, b), el('p', { class: 'dim', style: 'margin-top:10px' }, app.ai ? 'En språkmodell söker på nätet efter befolkning, resande, ägare, planer och konkurrenter. Det tar några minuter och kostar OpenRouter-krediter.' : 'Det kräver en OPENROUTER_API_KEY där servern körs.')); return; }
      B.append(el('p', {}, D.summary)); const F = D.facts.filter((f) => f.value !== null && f.value !== undefined);
      B.append(el('div', { class: 'facts' }, F.map((f) => { const kids = [el('b', {}, `${typeof f.value === 'number' ? f.value.toLocaleString('sv-SE') : f.value} `, el('span', { style: 'display:inline;font-weight:500' }, f.unit)), el('span', {}, `${f.label}, ${f.year}`), el('span', { class: `tag ${plain(f.kind)}`, style: 'display:inline-block;margin-top:4px' }, f.kind)]; return f.source?.url ? el('a', { href: f.source.url, target: '_blank', rel: 'noopener', title: `${f.note ?? ''} Källa: ${f.source.title}` }, kids) : el('div', { title: f.note ?? '' }, kids); })));
      const sec = (t, list, f) => { if (list?.length) B.append(el('h3', {}, t), ...list.map(f)); }, it = (x) => el('div', { class: 'item' }, el('b', {}, x.title), el('div', {}, x.text), srcs(x.sources ?? (x.source ? [x.source] : [])));
      sec('Outnyttjat', D.assets, it); sec('Spänningar', D.tensions, it); sec('På gång', D.plans, it); sec('Konkurrenter', D.competitors, (c) => el('div', { class: 'item' }, el('b', {}, Number.isFinite(c.km) ? `${c.name}, ${String(c.km).replace('.', ',')} km` : c.name), el('div', {}, c.pull), srcs([c.source]))); sec('Historia', D.timeline, (t) => el('div', { class: 'item' }, el('b', {}, t.year), el('div', {}, t.text), srcs([t.source]))); sec('Det vi inte vet', D.gaps, (g) => el('div', { class: 'item' }, g));
    } else if (this.sub === 'modell') {
      B.append(el('p', {}, `${nr(app.info.size)} simulerade personer står för ${nr(app.info.weight * app.info.size)} riktiga. De har hem, tidsbudget och behov, och väljer med hänsyn till avstånd, utbud, folkliv, mörker och pris. Modellen är en skiss att pröva idéer mot. Den är ingen prognos.${app.info.reach < app.info.catchment * 0.95 ? ` Av ${nr(app.info.catchment)} i omlandet räknas ${nr(app.info.reach)} som möjliga besökare, så många som behövs för besökstalet om var tredje till fjärde kommer en vardag.` : ''}`));
      const why = app.profile.why ?? {}, lab = { residents: 'Boende', ages: 'Åldrar', workers: 'Arbetar här', outside: 'Omland', arrive: 'Färdsätt', visitors: 'Besökare', stops: 'Stopp per besök', fee: 'P-avgift', modules: 'Urkopplat och rättat', spend: 'Köp' }; const show = (v) => (typeof v === 'number' ? v.toLocaleString('sv-SE') : '');
      if (Object.keys(why).length) B.append(el('h3', {}, 'Kalibrerad efter platsen'), ...Object.entries(why).map(([k, w]) => el('div', { class: 'item' }, el('div', { class: 'row' }, el('b', {}, `${lab[k] ?? k} ${show(app.profile[k])}`), el('span', { class: `tag ${plain(w.kind)}` }, w.kind)), el('div', {}, w.text))));
      B.append(el('h3', {}, 'Beteendets rattar'), ...Object.entries(RULES).map(([, r]) => { const ev = app.evidence?.mechanisms.find((m) => m.id === r.ev); return el('div', { class: 'item' }, el('div', { class: 'row' }, el('b', {}, `${r.label} ${String(r.v).replace('.', ',')}`), ev ? el('span', { class: `tag ${plain(ev.strength)}`, title: 'Hur stark forskningen är' }, ev.strength) : null), el('div', {}, `${r.what}. ${r.kind === 'riktning' ? 'Forskningen stöder riktningen, storleken är vald av oss.' : ''}`)); }));
      const r = app.result; if (r) { const lost = NEEDS.map((n, k) => [n, r.closed.slice(k * 24, k * 24 + 24).reduce((a, b) => a + b, 0) + r.fear.slice(k * 24, k * 24 + 24).reduce((a, b) => a + b, 0)]).sort((a, b) => b[1] - a[1]).filter((x) => x[1]); B.append(el('h3', {}, 'Besök som aldrig blev av den här dagen'), el('p', {}, lost.map(([n, v]) => `${NEED_LABEL[n]} ${nr(v)}`).join(', '))); }
    } else {
      if (!app.evidence) { B.append(el('p', {}, 'Evidensen är inte inläst.')); return; }
      B.append(el('p', {}, 'Det här bygger beteendet på, och hur säkert det är.'), ...app.evidence.mechanisms.map((m) => el('div', { class: 'item' }, el('div', { class: 'row' }, el('b', {}, m.name), el('span', { class: `tag ${plain(m.strength)}` }, m.strength)), el('div', {}, m.claim), m.effect?.value !== null && m.effect?.what ? el('div', { class: 'dim' }, `${String(m.effect.value).replace('.', ',')} ${m.effect.unit}: ${m.effect.what}`) : null, el('div', { class: 'dim' }, m.caveat), srcs(m.sources?.map((s) => ({ url: s.url, title: `${s.authors} (${s.year})` }))))));
      if (app.evidence.cases?.length) B.append(el('h3', {}, 'Platser som provat'), ...app.evidence.cases.map((c) => el('div', { class: 'item' }, el('b', {}, c.place), el('div', {}, `${c.what} ${c.result}`), srcs([c.source]))));
    }
  }
}
