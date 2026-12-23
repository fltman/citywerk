// Assistenten. Webbläsaren äger patchen och kör verktygen, servern förmedlar bara till modellen.
import { NEEDS, NEED_LABEL, DAYS, clock } from '../city/kinds.js';
import { applyOps } from '../ai/ops.js';
import { emptyPatch } from '../patch/patch.js';
import { movesOf, titleOf } from '../patch/describe.js';
import { METERS } from '../sim/model.js';
import { el, esc, nr, pct } from './dom.js';

const ROUNDS = 10, ASK = ['Hitta en oväntad idé som bara skulle fungera här', 'Vad gör vi med kvällarna?', 'Vilka garage och lokaler står tomma, och när?', 'Hur får vi olika grupper att mötas?'];
const rich = (s) => esc(s.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

export class Chat {
  constructor(app, post) { Object.assign(this, { app, post }); this.reset(); }
  reset() { this.history = []; this.items = []; this.refs = new Map(); this.session = (this.session ?? 0) + 1; this.busy = false; this.cost = 0; this.slug = this.app.slug; if (this.log?.isConnected) this.mount(this.host); }
  mount(host) {
    if (this.slug !== this.app.slug) { this.host = null; this.log = null; this.reset(); }
    this.host = host; host.replaceChildren(); const { app } = this;
    if (!app.ai) { host.append(el('h2', {}, 'Assistenten'), el('p', {}, 'Den behöver en nyckel från OpenRouter. Sätt OPENROUTER_API_KEY i terminalen där servern startas och starta om. Allt annat i Citywerk fungerar utan.')); return; }
    this.log = el('div', { class: 'chat-log', 'aria-live': 'polite' });
    this.input = el('textarea', { rows: 2, placeholder: `Vad vill du prova i ${app.city?.name ?? 'stadsdelen'}?`, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); } if (e.key === 'Escape') this.input.blur(); e.stopPropagation(); } });
    this.button = el('button', { class: 'btn accent', type: 'submit' }, 'Skicka'); this.foot = el('span', { class: 'dim num' });
    host.append(this.log, el('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); if (this.busy) { this.session++; this.busy = false; this.add('ops', 'Avbrutet.'); this.state(); } else this.send(); } }, this.input, el('div', { class: 'row' }, this.foot, el('div', { class: 'row' }, el('button', { class: 'btn small', type: 'button', onclick: () => this.reset() }, 'Nytt samtal'), this.button))));
    if (!this.items.length) this.log.append(el('h2', {}, 'Assistenten'), el('p', {}, app.dossier ? `Den har läst underlaget om ${app.city.name} och forskningen, och kan koppla in sina idéer i patchen.` : `Ingen har läst in sig på ${app.city.name} än. Assistenten ser kartan men vet inte mer om platsen.`), el('div', { style: 'display:flex;flex-direction:column;gap:7px;align-items:flex-start' }, ASK.map((q) => el('button', { class: 'btn', style: 'white-space:normal;text-align:left', onclick: () => this.send(q) }, q))));
    for (const i of this.items) this.draw(i); this.state(); setTimeout(() => this.input.focus(), 30);
  }
  draw(i) { if (!this.log?.isConnected) return; this.log.append(el('div', { class: `msg ${i.kind}`, innerHTML: rich(i.text) })); this.host.scrollTop = 1e9; }
  add(kind, text) { const i = { kind, text }; if (!this.items.length && this.log) this.log.replaceChildren(); this.items.push(i); this.draw(i); }
  state(what) { if (!this.button) return; this.button.textContent = this.busy ? 'Stoppa' : 'Skicka'; this.button.className = `btn ${this.busy ? 'stop' : 'accent'}`; this.foot.textContent = this.busy ? what ?? 'Tänker…' : this.cost ? `$${this.cost.toFixed(2)} hittills` : ''; }

  // Läget skickas med varje fråga och ändras aldrig i efterhand: historiken måste vara densamma från gång till gång
  context() {
    const { app } = this, w = app.week, moves = movesOf(app.city, app.patch, app.profile), top = [...app.visits].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([id, v]) => `${app.modules.find((m) => m.id === id)?.name} ${nr(v)}`).join(', ');
    return `[Läget: ${DAYS[app.day].toLowerCase()} klockan ${clock(app.t)}.${app.view.selected ? ` Markerad modul: ${app.view.selected}.` : ''}\nPatchen: ${moves.length ? moves.map((m) => `${m.text} (${m.cable ? `${m.cable.a} → ${m.cable.b}` : m.id ?? m.kind})`).join('; ') : 'tom, platsen som den är'}.\n${w ? this.numbers(w) : ''}\nBesök i dag: ${top}.]`;
  }
  numbers(w) { return `Mätarna, snitt över veckan mot i dag: ${METERS.map((m) => `${m.label.toLowerCase()} ${nr(w[m.id].value)} (${pct(w[m.id].mean)} ± ${(w[m.id].err * 100).toFixed(1)})`).join(', ')}. Driften kostar ungefär ${nr(Math.max(0, w.cost))} kr per dag.`; }

  async send(text = this.input?.value.trim()) {
    if (!text || this.busy || !this.app.ai) return; const session = this.session, gone = () => session !== this.session; if (this.input) this.input.value = '';
    this.history.push({ role: 'user', content: `${this.context()}\n\n${text}` }); this.add('user', text); this.busy = true; this.state();
    try {
      for (let round = 0; round < ROUNDS; round++) {
        const r = await this.post('/api/chat', { slug: this.app.slug, messages: this.history }); if (gone()) return;
        this.cost += r.cost ?? 0; this.history.push(r.message); if (r.message.content?.trim()) this.add('assistant', r.message.content); if (r.cut) this.add('error', 'Svaret blev för långt och klipptes av.');
        if (!r.message.tool_calls?.length) break;
        for (const c of r.message.tool_calls) { let out; try { out = await this.run(c.function.name, JSON.parse(c.function.arguments || '{}')); } catch (e) { out = { fel: e.message.split('\n')[0] }; } if (gone()) return; this.history.push({ role: 'tool', tool_call_id: c.id, content: typeof out === 'string' ? out : JSON.stringify(out) }); }
        this.state();
      }
    } catch (e) { if (!gone()) { this.add('error', e.message); const last = this.history.at(-1); if (last?.role === 'user') this.history.pop(); } }
    if (!gone()) { this.busy = false; this.state(); }
  }
  async run(name, a) {
    const { app } = this;
    if (name === 'edit_patch') {
      this.state('Kopplar…'); const before = a.clear ? emptyPatch() : app.patch, r = applyOps(app, before, a.ops, this.refs); app.load(r.patch, { keep: true }); this.add('ops', r.done.length ? `Kopplat: ${movesOf(app.city, r.patch, app.profile).map((m) => m.text).join('. ')}.` : 'Inget gick att koppla.');
      const w = await app.settled(); return { gjort: r.done, fel: r.errors, patchen: movesOf(app.city, r.patch, app.profile).map((m) => m.text), resultat: this.numbers(w) };
    }
    if (name === 'test_moves') { if (!movesOf(app.city, app.patch, app.profile).length) return { fel: 'Patchen är tom' }; this.state('Provar på nya människor…'); const j = await app.search.judge(app.patch); this.add('ops', `Provat ${titleOf(app.city, app.patch)} på nya människor: ${pct(j.score)} i snitt${j.parts.length > 1 ? `, samspel ${pct(j.synergy)}` : ''}.`); return { matare: Object.fromEntries(METERS.map((m) => [m.label, `${pct(j.meters[m.id].mean)} ± ${(j.meters[m.id].err * 100).toFixed(1)}`])), helheten: pct(j.score), dragen_var_for_sig_tillsammans: pct(j.alone), samspel: pct(j.synergy), drag: j.parts.map((p) => ({ drag: p.text, ensamt: pct(p.solo), tappet_om_det_tas_bort: pct(p.loss) })) }; }
    if (name === 'look') {
      const day = [0, 1, 2, 3].includes(a.day) ? a.day : app.day; this.state('Tittar…'); const res = await app.pool.run('day', { patch: app.patch, day, record: false }, { rank: 3 });
      if (a.what === 'hours') return `${DAYS[day]}, personer på plats: ${Array.from({ length: 23 }, (_, i) => `${clock(5 + i)} ${nr(res.presence[i * 6])}`).join(', ')}`;
      if (a.what === 'lost') return `${DAYS[day]}. Behov som inte möttes, per timme:\n${NEEDS.map((n, k) => { const h = Array.from({ length: 24 }, (_, i) => [i, res.closed[k * 24 + i], res.fear[k * 24 + i]]).filter((x) => x[1] + x[2] > 3); return h.length ? `${NEED_LABEL[n]}: ${h.map((x) => `${clock(x[0])} stängt ${nr(x[1])}${x[2] > 3 ? `, otryggt ${nr(x[2])}` : ''}`).join('; ')}` : null; }).filter(Boolean).join('\n')}`;
      const s = app.sum(res), ids = a.ids?.map((i) => this.refs.get(i) ?? i) ?? [...s.visits].sort((x, y) => y[1] - x[1]).slice(0, 30).map((x) => x[0]); return `${DAYS[day]}, besök per modul:\n${ids.map((id) => { const h = s.byHour.get(id); if (!h) return `${id}: finns inte`; const top = [...h].map((v, i) => [i, v]).sort((x, y) => y[1] - x[1]).slice(0, 3).map((x) => clock(x[0])); return `${app.modules.find((m) => m.id === id)?.name} (${id}): ${nr(s.visits.get(id))}, mest kl ${top.join(', ')}`; }).join('\n')}`;
    }
    return { fel: `Okänt verktyg ${name}` };
  }
}
