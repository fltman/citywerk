// Pulsen och VU-mätarna
import { NEEDS, NEED_LABEL, clock } from '../city/kinds.js';
import { METERS } from '../sim/model.js';
import { darkness, sunAt } from '../sim/sun.js';
import { $, drag, nr, pct, tip } from './dom.js';

const T0 = 5, T1 = 28, angle = (d) => 50 * Math.tanh(d * 3.4);
export class Meters {
  constructor() {
    const mark = [-0.5, -0.2, -0.1, 0, 0.1, 0.2, 0.5].map((d) => { const a = ((angle(d) - 90) * Math.PI) / 180, p = (r) => `${(70 + Math.cos(a) * r).toFixed(1)} ${(78 + Math.sin(a) * r).toFixed(1)}`; const [x, y] = p(63).split(' '); return `<path d="M${p(50)}L${p(57)}" stroke="${d > 0 ? '#2d6b35' : d < 0 ? '#a32018' : '#222'}" stroke-width="${d ? 1.2 : 2}"/><text x="${x}" y="${+y + 2.5}" text-anchor="middle" font-size="7" font-weight="700" fill="#33291a">${d > 0 ? '+' : ''}${Math.round(d * 100)}</text>`; }).join('');
    $('meters').innerHTML = METERS.map((m) => `<div class="vu" id="vu-${m.id}"><svg viewBox="0 0 140 58" aria-hidden="true"><path d="M31.7 45.9A50 50 0 0 1 108.3 45.9" fill="none" stroke="#33291a" stroke-width="1"/>${mark}<g class="needle"><path d="M70 78V25" stroke="#111" stroke-width="1.5"/></g></svg><div class="vu-name">${m.label}</div><div class="vu-row"><b>–</b><span class="d">räknar</span></div></div>`).join('');
    for (const m of METERS) { const e = $(`vu-${m.id}`); e.addEventListener('pointermove', (q) => tip(`<b>${m.label}</b>${m.what}, i snitt över veckan.${this.now ? ` I dag ${nr(this.now[m.id].base)} ${m.unit}. Osäkerheten ±${(this.now[m.id].err * 100).toFixed(1).replace('.', ',')} procentenheter är slumpen i modellen, inte felet i den.` : ''}`, q.clientX, q.clientY)); e.addEventListener('pointerleave', () => tip(null)); }
  }
  set(now) { this.now = now; for (const m of METERS) { const e = $(`vu-${m.id}`), { value, mean, err } = now[m.id], sure = Math.abs(mean) > err && Math.abs(mean) > 0.0005; e.querySelector('.needle').style.transform = `rotate(${angle(mean)}deg)`; e.querySelector('b').textContent = m.id === 'revenue' ? `${(value / 1e6).toFixed(2).replace('.', ',')} mkr` : nr(value); const d = e.querySelector('.d'); d.textContent = Math.abs(mean) < 0.0005 ? 'som i dag' : pct(mean); d.className = `d${sure ? (mean > 0 ? ' up' : ' down') : ''}`; } }
}

export class Pulse {
  constructor(app) {
    this.app = app; this.c = $('pulse'); const s = $('scope');
    const at = (e) => { const b = this.c.getBoundingClientRect(); return T0 + ((e.clientX - b.left - 12) / (b.width - 24)) * (T1 - T0); };
    s.addEventListener('pointerdown', (e) => { app.setTime(Math.max(T0, Math.min(T1 - 0.02, at(e)))); drag(e, (x, y, q) => app.setTime(Math.max(T0, Math.min(T1 - 0.02, at(q))))); });
    s.addEventListener('pointermove', (e) => { if (e.buttons) return; const r = app.result; if (!r) return; const t = at(e), i = Math.max(0, Math.min(137, Math.floor((t - T0) * 6))), h = Math.floor(t) % 24; const lost = NEEDS.map((n, k) => [NEED_LABEL[n], r.closed[k * 24 + h], r.fear[k * 24 + h]]).sort((a, b) => b[1] + b[2] - a[1] - a[2]).filter((x) => x[1] + x[2] > 0).slice(0, 3); const b = app.baseDays[app.day]; tip(`<b>${clock(t)} · ${nr(r.presence[i])} personer</b>${b ? `I dag ${nr(b.presence[i])}. ` : ''}${lost.length ? `<br>Ville den timmen, men det var stängt eller kändes otryggt: ${lost.map((x) => `${x[0].toLowerCase()} (${nr(x[1] + x[2])})`).join(', ')}.` : ''}`, e.clientX, e.clientY); });
    s.addEventListener('pointerleave', () => tip(null));
  }
  draw() {
    const { app, c } = this, d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); this.dirty = true; }
    if (!this.back) this.back = document.createElement('canvas');
    const X = (t) => 12 + ((t - T0) / (T1 - T0)) * (w - 24), g = c.getContext('2d');
    if (this.dirty) {
      this.dirty = false; this.back.width = c.width; this.back.height = c.height; const b = this.back.getContext('2d'); b.scale(d, d); const r = app.result, base = app.baseDays[app.day], floor = h - 17, top = 16, city = app.city;
      if (city) for (let x = 12; x < w - 12; x += 3) { const n = darkness(sunAt(city.lat, city.lon, app.world.month, T0 + ((x - 12) / (w - 24)) * (T1 - T0)).alt); b.fillStyle = `rgba(${70 - 50 * n},${95 - 65 * n},${100 - 30 * n},${0.18 + 0.12 * n})`; b.fillRect(x, 0, 3, floor); }
      b.font = '10.5px ui-monospace, Menlo, monospace'; b.textAlign = 'center'; for (let t = 5; t <= 28; t++) { b.fillStyle = 'rgba(255,255,255,.07)'; b.fillRect(X(t), 0, 1, floor); if (w > 900 || t % 2) { b.fillStyle = '#8b919e'; b.fillText(String(t % 24).padStart(2, '0'), X(t), h - 5); } }
      if (r) {
        const max = Math.max(...r.presence, ...(base?.presence ?? [0])) * 1.04 || 1, Y = (v) => floor - (v / max) * (floor - top), line = (p) => { b.beginPath(); p.forEach((v, i) => { const s = (p[Math.max(0, i - 1)] + v * 2 + p[Math.min(p.length - 1, i + 1)]) / 4; b[i ? 'lineTo' : 'moveTo'](X(T0 + (i + 0.5) / 6), Y(s)); }); };
        const lost = Array.from({ length: 24 }, (_, q) => NEEDS.reduce((s, _n, k) => s + r.closed[k * 24 + q] + r.fear[k * 24 + q], 0)), lm = Math.max(...(app.baseLost ??= lost.slice()), ...lost) || 1;
        for (let t = 5; t < 28; t++) { const v = lost[t % 24] / lm; if (v > 0.01) { const q = b.createLinearGradient(0, 0, 0, v * 40 + 2); q.addColorStop(0, 'rgba(255,75,92,.85)'); q.addColorStop(1, 'rgba(255,75,92,.12)'); b.fillStyle = q; b.fillRect(X(t) + 2, 0, X(t + 1) - X(t) - 4, v * 40 + 1); } }
        if (base) { line(base.presence); b.strokeStyle = 'rgba(160,215,205,.75)'; b.lineWidth = 1.3; b.setLineDash([4, 3]); b.stroke(); b.setLineDash([]); }
        line(r.presence); b.save(); b.shadowColor = '#ffb32e'; b.shadowBlur = 11; b.strokeStyle = '#ffc65c'; b.lineWidth = 2.2; b.stroke(); b.stroke(); b.restore(); b.lineTo(X(T1), floor); b.lineTo(X(T0), floor); const q = b.createLinearGradient(0, top, 0, floor); q.addColorStop(0, 'rgba(255,179,46,.30)'); q.addColorStop(1, 'rgba(255,179,46,.02)'); b.fillStyle = q; b.fill();
        b.textAlign = 'left'; b.font = '600 11px Inter, sans-serif'; const tag = (n, col, s, dash) => { const x = 20, y = h - 61 + n * 16; b.strokeStyle = b.fillStyle = col; b.lineWidth = 2; b.setLineDash(dash ? [4, 3] : []); b.beginPath(); b.moveTo(x, y); b.lineTo(x + 16, y); b.stroke(); b.setLineDash([]); b.fillStyle = '#d5d8df'; b.fillText(s, x + 21, y + 4); }; tag(0, '#ffc65c', 'I centrum'); tag(1, '#a0d7cd', 'I dag', true); tag(2, '#ff4b5c', 'Ville hit, stängt/otryggt');
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.drawImage(this.back, 0, 0); g.setTransform(d, 0, 0, d, 0, 0); const x = X(app.t); g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.fillRect(x - 0.75, 0, 1.5, h - 16); g.shadowBlur = 0;
  }
}
