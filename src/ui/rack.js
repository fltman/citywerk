// Racket: varje verksamhet är en modul med dygnsratt, rattar och jack. Bara det som syns byggs.
import { DAYS, FAMILIES, KINDS, SHIFT_KINDS, clock } from '../city/kinds.js';
import { FITS, INS, OUTS, PARAMS, SIGNAL, newId } from '../patch/patch.js';
import { $, drag, esc, nr, tip } from './dom.js';

const W = 160, NS = 'http://www.w3.org/2000/svg', INK = ['in', 'tid', 'drag'], OUTK = ['ut', 'oppet', 'trangsel'];
const polar = (h, r) => { const a = (h / 24) * Math.PI * 2; return [52 + Math.sin(a) * r, 52 - Math.cos(a) * r]; };
const arc = (a, b, r) => { if (b - a >= 23.99) b = a + 23.99; const [x0, y0] = polar(a, r), [x1, y1] = polar(b, r); return `M${x0} ${y0}A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${x1} ${y1}`; };
const FEE = { label: 'AVGIFT', min: 0, max: 60, what: 'Kronor i timmen' };
const toT = (p, v) => (p.log ? Math.log(Math.max(p.min, v) / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min)), fromT = (p, t) => { const u = Math.max(0, Math.min(1, t)), v = p.log ? p.min * (p.max / p.min) ** u : p.min + u * (p.max - p.min); return p.int ? Math.round(v) : Math.round(v * 100) / 100; };

export class Rack {
  constructor(app) {
    this.app = app; this.rail = $('rail'); this.mods = $('mods'); this.wires = $('wires'); this.shown = new Map(); this.filter = 'alla'; this.order = [];
    this.rail.addEventListener('scroll', () => this.draw(), { passive: true });
    this.rail.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.rail.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    $('rack-find').addEventListener('input', () => { this.rail.scrollLeft = 0; this.update(); });
    $('rack-fold').addEventListener('click', () => this.fold());
    addEventListener('resize', () => this.draw());
    this.mods.addEventListener('pointerdown', (e) => this.down(e));
    this.mods.addEventListener('dblclick', (e) => { const k = e.target.closest('.knob'), m = e.target.closest('.mod'); if (k) this.app.edit((p) => { const s = p.set[m.dataset.id]; if (s) { delete s[k.dataset.p]; if (!Object.keys(s).length) delete p.set[m.dataset.id]; } }); });
    this.mods.addEventListener('click', (e) => { const led = e.target.closest('.led'); if (led) { const m = this.byId.get(led.closest('.mod').dataset.id); this.app.edit((p) => { if (m.added) { const a = p.add.find((x) => x.id === m.id); a.off = !m.off; } else { p.set[m.id] = { ...p.set[m.id], off: !m.off }; if (p.set[m.id].off === this.app.baseOff(m.id)) delete p.set[m.id].off; if (!Object.keys(p.set[m.id]).length) delete p.set[m.id]; } }); } });
    this.mods.addEventListener('change', (e) => { const s = e.target.closest('.steps select'); if (!s) return; const m = this.byId.get(s.closest('.mod').dataset.id), steps = [...m.steps]; steps[+s.dataset.i] = s.value; this.app.edit((p) => { p.add.find((a) => a.id === m.id).steps = steps; }); });
    this.mods.addEventListener('pointermove', (e) => { const j = e.target.closest('.jack'), k = e.target.closest('.knob'), g = e.target.closest('.dial'), m = e.target.closest('.mod'); this.app.view.hover = m?.dataset.id ?? null; if (e.buttons) return; if (j) { const s = OUTS[j.dataset.p] ?? INS[j.dataset.p]; tip(`<b>${s.label}</b>${s.what}. ${OUTS[j.dataset.p] ? 'Dra till en annan modul, här eller i staden.' : ''}`, e.clientX, e.clientY); } else if (k) { const p = k.dataset.p === 'fee' ? FEE : PARAMS[k.dataset.p]; tip(`<b>${p.label} ${k.dataset.v}</b>${p.what}`, e.clientX, e.clientY); } else if (g) { const x = this.byId.get(m.dataset.id), h = x.hours[this.app.day]; tip(`<b>${esc(x.name)}</b>${DAYS[this.app.day]}: ${h ? `${clock(h[0])}–${clock(h[1])}` : 'stängt, klicka för att öppna'}. Dra i öppnings- eller stängningstiden. Håll ⌥ för alla dagar.`, e.clientX, e.clientY); } else tip(null); });
    this.mods.addEventListener('pointerleave', () => { tip(null); this.app.view.hover = null; });
    this.wires.addEventListener('dblclick', (e) => { const id = e.target.dataset?.id; if (id) this.app.edit((p) => { p.cables = p.cables.filter((c) => c.id !== id); }); });
    this.wires.addEventListener('click', (e) => { if (e.target.dataset?.id) this.app.panels.show('patch'); });
    this.wires.addEventListener('pointermove', (e) => { const c = this.app.patch.cables.find((x) => x.id === e.target.dataset?.id); if (c) tip(`<b>${esc(this.byId.get(c.a)?.name)} ${OUTS[c.ap].label} → ${esc(this.byId.get(c.b)?.name)} ${INS[c.bp].label}</b>Dubbelklicka för att dra ur kabeln.`, e.clientX, e.clientY); });
    this.wires.addEventListener('pointerleave', () => tip(null));
  }
  fold(on = !document.body.classList.contains('folded')) { document.body.classList.toggle('folded', on); this.app.layout(); }

  chips() {
    const fam = Object.entries(FAMILIES).filter(([k]) => this.app.modules.some((m) => m.family === k && m.k)), wired = this.touched().size, all = [['alla', 'Alla', '#888'], ...(wired ? [['patch', `I patchen ${wired}`, 'var(--accent)']] : []), ...fam.map(([k, f]) => [k, f.label, f.panel])];
    if (!all.some((a) => a[0] === this.filter)) this.filter = 'alla';
    $('chips').replaceChildren(...all.map(([k, label, c]) => { const b = document.createElement('button'); b.textContent = label; b.style.setProperty('--c', c); b.className = k === this.filter ? 'on' : ''; b.onclick = () => { this.filter = k; this.rail.scrollLeft = 0; this.update(); }; return b; }));
  }
  touched() { const p = this.app.patch; return new Set([...p.add.map((a) => a.id), ...Object.keys(p.set), ...p.cables.flatMap((c) => [c.a, c.b])]); }

  update() {
    const { app } = this, find = $('rack-find').value.trim().toLowerCase(), hot = this.touched(), fam = Object.keys(FAMILIES);
    this.byId = new Map(app.modules.map((m) => [m.id, m])); this.chips();
    const v = (m) => app.visits.get(m.id) ?? 0;
    // ordningen får inte hoppa medan någon vrider
    const sort = (m) => (hot.has(m.id) ? -1e9 : 0) + (m.added ? -1e9 : 0) + fam.indexOf(m.family) * 1e6 - (app.rank.get(m.id) ?? 0);
    this.order = app.modules.filter((m) => m.k && (find ? `${m.name} ${m.label}`.toLowerCase().includes(find) : this.filter === 'alla' ? true : this.filter === 'patch' ? hot.has(m.id) : m.family === this.filter)).sort((a, b) => sort(a) - sort(b)); void v;
    this.at = new Map(this.order.map((m, i) => [m.id, i]));
    this.mods.style.width = `${this.order.length * W + 24}px`;
    for (const e of this.shown.values()) e.remove(); this.shown.clear(); this.draw();
  }
  draw() {
    if (!this.at || document.body.classList.contains('folded')) return;
    const from = Math.floor((this.rail.scrollLeft - 40) / W), to = Math.ceil((this.rail.scrollLeft + this.rail.clientWidth + 40) / W), want = new Set(this.order.slice(Math.max(0, from), to).map((m) => m.id));
    for (const [id, e] of this.shown) if (!want.has(id)) { e.remove(); this.shown.delete(id); }
    for (const id of want) if (!this.shown.has(id)) { const e = this.build(this.byId.get(id)); this.mods.append(e); this.shown.set(id, e); }
    this.cables(); this.tick(true);
  }

  knob(m, key, p, v) { const t = toT(p, v), a = -135 + 270 * t, txt = key === 'fee' ? `${Math.round(v)} kr` : p.int ? Math.round(v) : v.toFixed(2).replace('.', ','); return `<div class="knob" data-p="${key}" data-v="${txt}" role="slider" aria-label="${p.label}" aria-valuetext="${txt}" tabindex="-1"><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.5" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.4" stroke-dasharray="1.2 3.7"/><circle cx="14" cy="14" r="9.6" fill="#141518" stroke="#000"/><circle cx="14" cy="14" r="5.8" fill="#e8e4da"/><path d="M14 13V5.5" stroke="#fff" stroke-width="2" stroke-linecap="round" transform="rotate(${a} 14 14)"/></svg><span>${p.label}</span></div>`; }
  dial(m) {
    const h = m.hours[this.app.day], by = this.app.byHour.get(m.id), top = by ? Math.max(1, ...by) : 1, glow = `rgb(${FAMILIES[m.family].glow.map((v) => Math.round(255 * Math.min(1, v) ** 0.6))})`;
    let s = `<svg class="dial" viewBox="0 0 104 104"><circle cx="52" cy="52" r="50" fill="#0b0c0e"/>`;
    for (let i = 0; i < 24; i++) { const [a, b] = polar(i, 49), [c, d] = polar(i, i % 6 ? 47 : 44.5); s += `<path d="M${a} ${b}L${c} ${d}" stroke="#fff" stroke-opacity="${i % 6 ? 0.3 : 0.75}"/>`; }
    s += `<circle cx="52" cy="52" r="40" fill="none" stroke="#24262c" stroke-width="5"/>`;
    if (by) for (let i = 0; i < 24; i++) if (by[i]) { const [a, b] = polar(i + 0.5, 15), [c, d] = polar(i + 0.5, 15 + 19 * (by[i] / top)); s += `<path d="M${a} ${b}L${c} ${d}" stroke="${glow}" stroke-width="3.4" stroke-opacity=".85"/>`; }
    if (h) { s += `<path d="${arc(h[0], h[1], 40)}" fill="none" stroke="${m.off ? '#666' : glow}" stroke-width="5"/>`; if (!m.k.clock) h.forEach((t, i) => { const [x, y] = polar(t, 40); s += `<circle class="grip" data-e="${i}" cx="${x}" cy="${y}" r="9" fill="transparent"/><circle cx="${x}" cy="${y}" r="4.6" fill="#fff" stroke="#000" pointer-events="none"/>`; }); }
    else s += '<text x="52" y="80" text-anchor="middle" fill="#ff7a72" font-size="8.5" font-weight="800">STÄNGT</text>';
    return `${s}<path class="hand" d="M52 18V6" stroke="#ffb32e" stroke-width="2"/><circle cx="52" cy="52" r="13.5" fill="#15161a"/><text class="now" x="52" y="55.8" text-anchor="middle" fill="#fff" font-size="11" font-weight="750"></text></svg>`;
  }
  build(m) {
    const f = FAMILIES[m.family], e = document.createElement('article'), road = m.family === 'trafik', d = m.k.clock;
    e.className = `mod${m.off ? ' off' : ''}${m.added ? ' new' : ''}${this.app.view.selected === m.id ? ' vald' : ''}`; e.dataset.id = m.id; e.style.cssText = `left:${12 + this.at.get(m.id) * W}px;--plate:${f.panel};--ink:${f.ink}`;
    const knobs = d ? '' : m.steps ? `<div class="steps">${m.steps.map((s, i) => `<select data-i="${i}" aria-label="Skift ${i + 1}">${SHIFT_KINDS.map((k) => `<option value="${k}"${k === s ? ' selected' : ''}>${KINDS[k].label}</option>`).join('')}</select>`).join('')}</div>` : m.kind === 'parkering' ? `<div class="knobs">${this.knob(m, 'fee', FEE, m.fee)}${this.knob(m, 'cap', PARAMS.cap, m.cap)}</div>` : road ? '' : `<div class="knobs">${['drag', 'price', 'cap', 'dwell'].map((k) => this.knob(m, k, PARAMS[k], m[k])).join('')}</div>`;
    const jack = (k, s) => `<button class="jack" data-p="${k}" style="--s:transparent" data-s="${s.signal}" aria-label="${s.label}: ${s.what}"><i></i><span>${s.label}</span></button>`;
    e.innerHTML = `<button class="led${m.off ? ' dead' : ''}" title="${m.off ? 'Öppna igen' : 'Stäng verksamheten'}" aria-label="Av och på"></button><h3 title="${esc(m.name)}">${esc(m.name)}</h3><small>${esc(m.label)}</small>${this.dial(m)}${knobs}<div class="jacks"><div class="ins">${road || d ? '' : INK.map((k) => jack(k, INS[k])).join('')}</div><div class="outs">${(d ? ['oppet'] : road ? ['ut'] : OUTK).map((k) => jack(k, OUTS[k])).join('')}</div></div>`;
    return e;
  }
  refresh(id) { const old = this.shown.get(id), m = this.byId.get(id); if (!old || !m) return; const e = this.build(m); old.replaceWith(e); this.shown.set(id, e); }
  // Byt inte ut modulerna medan någon håller i en kabel eller en knapp: då tappas klicket
  steady() { this.still = true; const free = () => { removeEventListener('pointerup', free); removeEventListener('pointercancel', free); setTimeout(() => { this.still = false; if (this.stale) { this.stale = false; this.sync(); } }); }; addEventListener('pointerup', free); addEventListener('pointercancel', free); }
  sync() { if (this.still) { this.stale = true; return; } this.byId = new Map(this.app.modules.map((m) => [m.id, m])); for (const id of [...this.shown.keys()]) this.refresh(id); this.cables(); this.tick(true); }
  tick(force) { const { app } = this, now = performance.now(); if (!force && now - (this.last ?? 0) < 160) return; this.last = now; const occ = app.view.day?.occ, hand = `rotate(${(app.t / 24) * 360} 52 52)`; for (const [id, e] of this.shown) { const m = this.byId.get(id); if (!m) continue; const i = app.view.modules.findIndex((x) => x.id === id), n = occ ? Math.round(occ[i] * app.weight) : 0; e.querySelector('.hand').setAttribute('transform', hand); e.querySelector('.now').textContent = m.k.clock ? '☾' : m.family === 'trafik' ? '' : nr(n); const led = e.querySelector('.led'); if (!m.off) led.classList.toggle('on', app.view.isOpen(m, app.t)); } }

  // ── kablar ──
  spot(id, port) { const i = this.at.get(id); if (i === undefined) return null; const e = this.shown.get(id), j = e?.querySelector(`.jack[data-p="${port}"] i`), y = this.rail.clientHeight - 29; if (j) { const a = j.getBoundingClientRect(), b = this.mods.getBoundingClientRect(); return [a.left - b.left + a.width / 2, a.top - b.top + a.height / 2]; } return [12 + i * W + (INS[port] ? 20 + INK.indexOf(port) * 24 : 92 + OUTK.indexOf(port) * 24), y]; }
  path(a, b) { const d = Math.abs(a[0] - b[0]), low = Math.min(this.rail.clientHeight - 4, Math.max(a[1], b[1]) + 20), up = Math.min(120, 26 + d * 0.13); void low; return `M${a}C${a[0] + (b[0] - a[0]) * 0.18} ${a[1] - up} ${a[0] + (b[0] - a[0]) * 0.82} ${b[1] - up} ${b}`; }
  cables(temp) {
    const out = [];
    for (const c of this.app.patch.cables) { const a = this.spot(c.a, c.ap), b = this.spot(c.b, c.bp); if (!a && !b) continue; const A = a ?? [b[0] - 60, -10], B = b ?? [a[0] + 60, -10], col = SIGNAL[OUTS[c.ap].signal], d = c.a === c.b && a ? `M${a}C${a[0] + 18} ${a[1] - 70} ${b[0] - 18} ${b[1] - 70} ${b}` : this.path(A, B); out.push(`<path d="${d}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="7" transform="translate(2 4)"/><path d="${d}" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round"/><path class="hit" data-id="${c.id}" d="${d}" fill="none" stroke="transparent" stroke-width="16"/>`); for (const q of [a, b]) if (q) out.push(`<circle cx="${q[0]}" cy="${q[1]}" r="6" fill="${col}" stroke="#000"/>`); }
    if (temp) out.push(`<path d="${this.path(temp[0], temp[1])}" fill="none" stroke="${temp[2]}" stroke-width="4.5" stroke-linecap="round"/><circle cx="${temp[1][0]}" cy="${temp[1][1]}" r="6" fill="${temp[2]}"/>`);
    this.wires.setAttribute('width', this.mods.offsetWidth); this.wires.setAttribute('height', this.mods.offsetHeight); this.wires.innerHTML = out.join('');
  }
  connect(a, ap, b) { const { app } = this; if (!b || !this.byId.has(b) || (a === b && ap !== 'trangsel')) return; const m = this.byId.get(b); if (m.family === 'trafik' || m.k.clock) return; const bp = FITS[ap]; if (app.patch.cables.some((c) => c.a === a && c.b === b && c.ap === ap)) return; app.edit((p) => p.cables.push({ id: newId('k'), a, ap, b, bp, amt: a === b ? -1 : 1 })); }

  down(e) {
    const mod = e.target.closest('.mod'); if (!mod || e.button) return; if (!e.target.closest('.knob, .grip, select')) this.steady(); const id = mod.dataset.id, m = this.byId.get(id), { app } = this;
    if (e.target.closest('.led, select')) return;
    const jack = e.target.closest('.jack'), knob = e.target.closest('.knob'), dial = e.target.closest('.dial'), grip = e.target.closest('.grip');
    if (jack) {
      const port = jack.dataset.p, out = !!OUTS[port], sig = SIGNAL[jack.dataset.s], want = out ? FITS[port] : Object.keys(FITS).find((k) => FITS[k] === port), a = this.spot(id, port); tip(null);
      for (const j of this.mods.querySelectorAll(`.jack[data-p="${want}"]`)) { j.classList.add('ok'); j.style.setProperty('--s', sig); }
      app.view.aimCable = true;
      return drag(e, (dx, dy, q) => { this.cables([a, [a[0] + dx, a[1] + dy], sig]); const hit = document.elementFromPoint(q.clientX, q.clientY); const b = $('city').getBoundingClientRect(); app.view.hover = hit?.id === 'city' ? app.view.pick(q.clientX - b.left, q.clientY - b.top)?.id ?? null : hit?.closest?.('.mod')?.dataset.id ?? null; }, (q) => { for (const j of this.mods.querySelectorAll('.jack.ok')) j.classList.remove('ok'); const to = app.view.hover; app.view.hover = null; this.cables(); if (to) { if (out) this.connect(id, port, to); else this.connect(to, want, id); } void q; });
    }
    if (knob) { const key = knob.dataset.p, p = key === 'fee' ? FEE : PARAMS[key], t0 = toT(p, m[key]); tip(null); app.hold(); return drag(e, (dx, dy, q) => { const v = fromT(p, t0 + (dx - dy) / (q.shiftKey ? 700 : 170)); app.edit((x) => this.put(x, id, key, v), { live: true }); this.refresh(id); this.tick(true); }, () => app.release()); }
    if (dial && !m.k.clock) {
      const day = app.day, h = m.hours[day];
      if (!h) { const s = m.hours.find(Boolean) ?? m.k.hours.find(Boolean) ?? [12, 18]; return app.edit((x) => this.put(x, id, 'hours', m.hours.map((o, i) => (i === day || e.altKey ? [...s] : o)))); }
      if (grip) { const end = +grip.dataset.e; tip(null); app.hold(); return drag(e, (dx, dy, q) => { const b = this.shown.get(id).querySelector('.dial').getBoundingClientRect(); let v = (Math.atan2(q.clientX - b.left - b.width / 2, -(q.clientY - b.top - b.height / 2)) / (Math.PI * 2)) * 24; v = Math.round(((v + 24) % 24) * 4) / 4; const now = this.byId.get(id).hours[day] ?? h, next = [...now]; if (end === 0) next[0] = v < 4 ? 4 : Math.min(v, now[1] - 0.5); else next[1] = v <= now[0] ? Math.min(28, v + 24) : v; if (next[1] - next[0] < 0.5) return; app.edit((x) => this.put(x, id, 'hours', this.byId.get(id).hours.map((o, i) => (i === day || (q.altKey && o) ? next : o))), { live: true }); this.refresh(id); this.tick(true); tip(`<b>${clock(next[0])}–${clock(next[1])}</b>${q.altKey ? 'Alla dagar' : DAYS[day]}`, q.clientX, q.clientY); }, () => { tip(null); app.release(); }); }
    }
    app.select(id, { fly: true });
  }
  put(p, id, key, v) { const a = p.add.find((x) => x.id === id); if (a) a[key] = v; else p.set[id] = { ...p.set[id], [key]: v }; }
  reveal(id) { if (!this.at.has(id)) { this.filter = 'alla'; $('rack-find').value = ''; this.update(); } const i = this.at.get(id); if (i === undefined) return; const x = 12 + i * W; if (x < this.rail.scrollLeft + 20 || x + W > this.rail.scrollLeft + this.rail.clientWidth - 20) this.rail.scrollTo({ left: x - this.rail.clientWidth / 2 + W / 2, behavior: 'smooth' }); for (const [k, e] of this.shown) e.classList.toggle('vald', k === id); }
}
void NS;
