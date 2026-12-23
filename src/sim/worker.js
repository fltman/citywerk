// En kärna till för simulatorn. Håller två modeller av samma plats: en full, som bilden och mätarna
// använder, och en mindre och snabbare för sökningen.
import { Model, years } from './model.js';

let model = null, quick = null, stopYears = 0;
self.onmessage = async ({ data: { id, type, ...q } }) => {
  try {
    if (type === 'init') {
      model = new Model(q.city, { ...q.profile, ...q.calibration }).calibrate();
      const calibration = { u0: model.u0, chain: model.chain };
      quick = new Model(q.city, { ...q.profile, ...calibration, size: Math.round(model.size / 2) }).calibrate();
      postMessage({ id, out: { calibration, weight: model.pop(1).weight, residents: model.pop(1).residents, size: model.size, reach: model.profile.outside, catchment: model.catchment } });
    } else if (type === 'day') {
      const { M, res } = model.day(q.patch, q.day, { seed: q.seed ?? 1, record: q.record !== false });
      const out = { ...res, list: M.list.map((m) => ({ id: m.id, parent: m.parent ?? null, kind: m.step ?? m.kind })), lots: M.lots.map((l) => l.id), cables: M.live.map((c) => c.id), seg: Uint8Array.from(model.pop(q.seed ?? 1).seg) };
      postMessage({ id, out }, [out.legs?.buffer, out.stays?.buffer, out.seg.buffer].filter(Boolean));
    } else if (type === 'week') {
      const { M, runs, cost } = (q.quick ? quick : model).week(q.patch, { seeds: q.seeds, days: q.days });
      postMessage({ id, out: { runs: runs.map(({ segBand, closed, fear, sales, visits, cable, ...r }) => ({ ...r, segBand, closed, fear, cable, ...(q.full ? { sales, visits } : {}) })), cost, list: q.full ? M.list.map((m) => m.parent ?? m.id) : null, cables: M.live.map((c) => c.id) } });
    } else if (type === 'years') {
      const mine = ++stopYears;
      for (const y of years(quick, q.patch, { quarters: q.quarters ?? 40, seed: q.seed ?? 3 })) { postMessage({ id, part: y }); await new Promise((r) => setTimeout(r)); if (mine !== stopYears && q.solo) break; }
      postMessage({ id, out: true });
    }
  } catch (e) { postMessage({ id, error: `${e.message}\n${e.stack}` }); }
};
