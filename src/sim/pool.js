// Fördelar körningarna på datorns kärnor. Det användaren väntar på går före sökningen.
export class Pool {
  constructor(n = Math.max(2, Math.min(8, (globalThis.navigator?.hardwareConcurrency || 4) - 2))) { this.n = n; this.workers = []; this.queue = []; this.jobs = new Map(); this.next = 1; }
  async start(city, profile, calibration) {
    this.stop();
    this.workers = Array.from({ length: this.n }, () => { const w = new globalThis.Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.free = false; w.onmessage = (e) => this.done(w, e.data); w.onerror = (e) => console.error('worker', e.message, e.filename, e.lineno); return w; });
    // den första räknar fram kalibreringen, de andra får den
    const first = await this.on(this.workers[0], 'init', { city, profile, calibration });
    await Promise.all(this.workers.slice(1).map((w) => this.on(w, 'init', { city, profile, calibration: first.calibration })));
    for (const w of this.workers) w.free = true;
    this.pump();
    return first;
  }
  stop() { for (const w of this.workers) w.terminate(); for (const j of this.jobs.values()) j.no(new Error('avbruten')); this.jobs.clear(); this.queue = []; this.workers = []; }
  on(w, type, q, part) { return new Promise((yes, no) => { const id = this.next++; this.jobs.set(id, { yes, no, part, w }); w.free = false; w.postMessage({ id, type, ...q }); }); }
  done(w, { id, out, part, error }) { const j = this.jobs.get(id); if (!j) return; if (part) { j.part?.(part); return; } this.jobs.delete(id); w.free = true; if (error) j.no(new Error(error)); else j.yes(out); this.pump(); }
  run(type, q, { rank = 1, part } = {}) { return new Promise((yes, no) => { this.queue.push({ type, q, rank, part, yes, no }); this.queue.sort((a, b) => b.rank - a.rank); this.pump(); }); }
  pump() { if (!this.queue.length) return; for (const w of this.workers) { if (!w.free) continue; const j = this.queue.shift(); if (!j) return; this.on(w, j.type, j.q, j.part).then(j.yes, j.no); } }
}
