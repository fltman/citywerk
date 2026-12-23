import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Model, years } from '../src/sim/model.js';
import { populate } from '../src/sim/people.js';
import { sunset, darkness, sunAt } from '../src/sim/sun.js';
import { applyOps } from '../src/ai/ops.js';
import { District } from '../src/city/district.js';
import { emptyPatch } from '../src/patch/patch.js';

const J = (f) => JSON.parse(readFileSync(new URL(`../data/districts/vallingby/${f}.json`, import.meta.url))), city = J('city'), profile = { ...J('profile'), size: 2600 }, m = new Model(city, profile).calibrate(), district = new District(city);
const patched = (ops) => { const r = applyOps({ city, district, profile }, emptyPatch(), ops); assert.deepEqual(r.errors, []); return r.patch; }, day = (p, seed = 1, d = 0) => m.day(p, d, { seed }).res, base = day(emptyPatch());

test('solen står rätt över Stockholm', () => { assert.ok(Math.abs(sunset(59.36, 17.87, 12) - 14.8) < 0.5, `december ${sunset(59.36, 17.87, 12)}`); assert.ok(sunset(59.36, 17.87, 6) > 20.5); assert.equal(darkness(sunAt(59.36, 17.87, 6, 12).alt), 0); });
test('samma frö ger samma dag, ett annat frö en annan', () => { const a = day(emptyPatch()); assert.equal(a.visitors, base.visitors); assert.deepEqual([...a.visits], [...base.visits]); assert.notEqual(day(emptyPatch(), 2).visitors, base.visitors); });
test('kalibreringen träffar det kända besökstalet', () => { const v = m.week(emptyPatch(), { seeds: [1, 2], days: [0] }).runs.reduce((s, r) => s + r.visitors, 0) / 2; assert.ok(Math.abs(v / profile.visitors - 1) < 0.05, `${v} mot ${profile.visitors}`); });
test('ingen är på två ställen samtidigt, och ingen besöker något stängt', () => {
  const { M, res } = m.day(emptyPatch(), 0, { seed: 1, record: true }), by = new Map(); for (let i = 0; i < res.stays.length; i += 4) { const [a, b, who, v] = res.stays.slice(i, i + 4); (by.get(who) ?? by.set(who, []).get(who)).push([a, b]); const h = M.list[v].hours[0]; assert.ok(h && a >= h[0] - 0.18 && a <= h[1] + 0.02, `${M.list[v].name} kl ${a}`); }
  for (const l of by.values()) { l.sort((x, y) => x[0] - y[0]); for (let i = 1; i < l.length; i++) assert.ok(l[i][0] >= l[i - 1][1] - 1e-4); }
});
test('riktningen är rimlig', () => {
  const near = (f, p) => [1, 2, 3].reduce((s, q) => s + f(day(p, q)) - f(day(emptyPatch(), q)), 0);
  assert.ok(near((r) => r.evening, patched([{ op: 'set', id: 'vallingby-bibliotek', hours: '10-23' }])) > 0, 'biblioteket sent ger mer kväll');
  assert.ok(near((r) => r.visitors, patched([{ op: 'set', id: 'hemkop-stockholm-valling', off: true }, { op: 'set', id: 'coop', off: true }])) < 0, 'utan matbutikerna kommer färre');
  assert.ok(near((r) => r.visitors, patched([{ op: 'world', rival: 0.4 }])) < 0, 'starkare konkurrens tar besökare'); assert.ok(near((r) => r.visitors, patched([{ op: 'world', month: 1, weather: 2 }])) < 0, 'snö i januari');
});
test('en kabel räknar bara dem som kom in', () => { const p = patched([{ op: 'add', ref: 'b', kind: 'matsal', near: 'vallingby', hours: '16-21' }, { op: 'cable', from: 'vallingby', out: 'ut', to: 'b', amount: 2 }]), { M, res } = m.day(p, 0, { seed: 1 }); assert.ok(res.cable[0] > 0 && res.cable[0] <= res.visits[M.list.findIndex((v) => v.id === p.add[0].id)]); });
test('befolkningen är hel och rätt fördelad', () => { const a = populate(city, m.profile, { seed: 1, size: 2600 }); assert.ok(Math.abs(a.weight * 2600 - (profile.residents + profile.workers + profile.outside)) < 1); assert.equal(a.seg.filter((s) => s > 4).length, 0); });
test('tio år utan åtgärder: utförsbacke, inte störtdykning', () => { const y = [...years(m, emptyPatch(), { quarters: 40, seed: 3 })], f = y.at(-1).visitors / y[0].visitors; assert.equal(y.length, 40); assert.ok(f > 0.4 && f < 0.85, `kvar ${f}`); assert.ok(y.every((q) => Number.isFinite(q.visitors) && Number.isFinite(q.revenue))); });
