import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHours } from '../src/city/hours.js';
import { buildCity, area, inside } from '../src/city/build.js';
import { sea } from '../src/city/sea.js';
import { hoursOf, applyOps } from '../src/ai/ops.js';
import { tidy } from '../src/ai/server.mjs';
import { District } from '../src/city/district.js';
import { emptyPatch, resolve } from '../src/patch/patch.js';
import { movesOf, hoursText } from '../src/patch/describe.js';

test('öppettider från OpenStreetMap blir fyra dagstyper', () => {
  assert.deepEqual(parseHours('Mo-Fr 10:00-19:00; Sa 10:00-17:00; Su 11:00-17:00'), [[10, 19], [10, 19], [10, 17], [11, 17]]);
  assert.deepEqual(parseHours('Mo-Su 07:00-22:00'), [[7, 22], [7, 22], [7, 22], [7, 22]]);
  assert.deepEqual(parseHours('24/7')[0], [0, 24]);
  assert.equal(parseHours('ring och fråga'), null);
  const late = parseHours('Fr-Sa 18:00-02:00'); assert.deepEqual(late[1], [18, 26]); assert.equal(late[0], null);
});
test('assistentens tider', () => {
  assert.deepEqual(hoursOf('9-21')[3], [9, 21]); assert.deepEqual(hoursOf('18-02')[0], [18, 26]); assert.deepEqual(hoursOf('9:30–17')[0], [9.5, 17]);
  assert.deepEqual(hoursOf(['samma', '9-23', null, '10-16'], [[8, 20], null, null, null]), [[8, 20], [9, 23], null, [10, 16]]);
  assert.throws(() => hoursOf('hela natten')); assert.throws(() => hoursOf('12-12:10'));
});

// Ett litet centrum: två gator i kors, fyra hus, en butik, en bio och en station
const L = 59, M = 18, dx = 1 / (111320 * Math.cos((L * Math.PI) / 180)), dy = 1 / 111320, P = (x, y) => ({ lat: L + y * dy, lon: M + x * dx }), box = (x, y, w, h) => [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h), P(x, y)];
let nid = 1; const way = (tags, geometry) => ({ type: 'way', id: nid++, tags, geometry, nodes: geometry.map((g) => `${g.lat.toFixed(7)},${g.lon.toFixed(7)}`) });
const node = (tags, x, y) => ({ type: 'node', id: nid++, tags, ...P(x, y) });
const osm = { elements: [
  way({ highway: 'pedestrian' }, [P(-300, 0), P(-100, 0), P(0, 0), P(100, 0), P(300, 0)]), way({ highway: 'residential' }, [P(0, -300), P(0, 0), P(0, 300)]),
  way({ building: 'apartments', 'building:levels': '6' }, box(20, 20, 60, 14)), way({ building: 'apartments', 'building:levels': '4' }, box(-120, 30, 60, 14)), way({ building: 'retail' }, box(20, -50, 50, 40)), way({ building: 'yes' }, box(-90, -60, 50, 40)),
  node({ shop: 'supermarket', name: 'Hallen', opening_hours: 'Mo-Su 08:00-21:00' }, 40, -30), node({ amenity: 'cinema', name: 'Saga' }, -60, -40), node({ amenity: 'cafe', name: 'Bönan' }, 30, -20), node({ amenity: 'library', name: 'Biblan' }, -70, -30), node({ railway: 'station', name: 'Byn' }, -200, 0), node({ highway: 'bus_stop', name: 'Torget' }, 90, 5),
] };
export const town = buildCity(osm, { lat: L, lon: M, r: 600, name: 'Provstad', slug: 'provstad' });
test('kartan blir hus, gator och moduler', () => {
  assert.equal(town.buildings.length, 4); assert.ok(town.buildings[0].home > 0); const ids = town.modules.map((m) => m.id);
  for (const id of ['hallen', 'saga', 'bonan', 'biblan', 'byn']) assert.ok(ids.includes(id), id);
  assert.equal(town.modules.find((m) => m.id === 'byn').name, 'Byn station'); assert.deepEqual(town.modules.find((m) => m.id === 'hallen').hours[0], [8, 21]);
  const d = new District(town), a = d.nearest(-200, 0), b = d.nearest(100, 0), w = d.walk(a, b); assert.ok(Math.abs(w.total - 300) < 15, `${w.total} m`);
  assert.ok(Math.abs(Math.abs(area([[0, 0], [10, 0], [10, 10], [0, 10]])) - 100) < 1e-6); const sq = [[0, 0], [10, 0], [10, 10], [0, 10]]; assert.ok(inside(sq, 5, 5)); assert.ok(!inside(sq, 15, 5));
});

const place = { city: town, district: new District(town), profile: {} };
test('drag från assistenten: fel hoppas över, resten görs', () => {
  const refs = new Map(), r = applyOps(place, emptyPatch(), [{ op: 'add', ref: 'a', kind: 'bastu', near: 'biblan', hours: '15-22' }, { op: 'cable', from: 'a', out: 'ut', to: 'bonan', amount: 9 }, { op: 'cable', from: 'finns-inte', out: 'ut', to: 'bonan' }, { op: 'set', id: 'bonan', drag: 99, hours: ['samma', '9-23', null, 'samma'] }, { op: 'cable', from: 'bonan', to: 'bonan', out: 'trangsel', amount: 1 }, { op: 'cable', from: 'bonan', to: 'byn', out: 'ut' }], refs);
  assert.equal(r.errors.length, 3); assert.equal(r.patch.add.length, 1); assert.equal(r.patch.cables.length, 1); assert.equal(r.patch.cables[0].amt, 2); assert.equal(r.patch.set.bonan.drag, 8); assert.equal(refs.get('a'), r.patch.add[0].id);
});
test('varje drag går att ta bort för sig, och allt utan drag är platsen som den är', () => {
  const { patch } = applyOps(place, emptyPatch(), [{ op: 'add', ref: 'a', kind: 'matsal', near: 'saga' }, { op: 'cable', from: 'saga', out: 'ut', to: 'a' }, { op: 'set', id: 'biblan', hours: '9-23', drag: 4 }]), moves = movesOf(town, patch);
  assert.equal(moves.length, 4); let p = patch; for (const m of moves) p = m.without(p); assert.deepEqual(p, emptyPatch());
  assert.equal(moves.find((m) => m.kind === 'add').without(patch).cables.length, 0, 'kabeln följer med modulen'); assert.equal(patch.add.length, 1, 'originalet är orört');
});
test('kedjan för värden: patch före plats före karta före slag', () => {
  const g = (patch, profile) => resolve(town, patch, profile).modules.find((m) => m.id === 'hallen');
  assert.deepEqual(g(emptyPatch(), {}).hours[0], [8, 21]); assert.equal(g(emptyPatch(), { modules: { hallen: { cap: 77 } } }).cap, 77); assert.equal(g({ ...emptyPatch(), set: { hallen: { cap: 50 } } }, { modules: { hallen: { cap: 77 } } }).cap, 50);
});
test('öppettider i text', () => { assert.equal(hoursText([[9, 21], [9, 21], [9, 21], [9, 21]]), 'alla dagar 09:00–21:00'); assert.match(hoursText([[9, 21], [9, 21], null, null]), /^VA–FR /); });

test('en inläst plats städas: orimligt kläms, okänt kastas, tunt underlag vägras', () => {
  const facts = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, label: 'x', value: i, unit: '', year: 2025, kind: i ? 'uppmätt' : 'skrönor', source: { title: 't', url: 'https://example.org/' } }));
  const t = tidy({ dossier: { summary: 'En plats.', facts, assets: null, gaps: ['a', 3] }, profile: { residents: 9e9, ages: { unga: 1, vuxna: 1, familjer: 1, seniorer: 1 }, workers: 'många', modules: { saga: { off: true, hack: 1 }, spöke: { off: true } } }, ideas: [{ title: 'Bra', why: '', ops: [{ op: 'add', kind: 'scen', near: 'saga' }] }, { title: 'Trasig', ops: [{ op: 'add', kind: 'rymdhamn' }] }] }, town);
  assert.equal(t.profile.residents, 80000); assert.equal(t.profile.workers, undefined); assert.deepEqual(t.profile.modules, { saga: { off: true } }); assert.equal(t.profile.ages.unga, 0.25); assert.equal(t.dossier.facts[0].kind, 'påstått'); assert.deepEqual(t.dossier.gaps, ['a']); assert.equal(t.ideas.length, 1);
  assert.throws(() => tidy({ dossier: { summary: 'x', facts: [] } }, town), /för tunt/);
});

test('kustlinjer blir hav, med land till vänster', () => {
  const wet = (S, x, y) => S.some((s) => inside(s.p, x, y) && !s.holes.some((h) => inside(h, x, y)));
  const coast = [[[-200, 0], [0, 0]], [[0, 0], [200, 0]]];                                        // två streck österut: land i norr, hav i söder
  const S = sea(coast, 100); assert.equal(S.length, 1); assert.ok(wet(S, 0, -50)); assert.ok(!wet(S, 0, 50)); assert.ok(Math.abs(Math.abs(area(S[0].p)) - Math.PI * 5000) < 60);
  const isle = [[-20, -60], [20, -60], [20, -30], [-20, -30], [-20, -60]];                         // en ö i havet
  const T = sea([...coast, isle], 100); assert.ok(!wet(T, 0, -45)); assert.ok(wet(T, 0, -80)); assert.equal(T[0].holes.length, 1);
  const U = sea([isle], 100); assert.ok(wet(U, 0, 50)); assert.ok(!wet(U, 0, -45));                // bara en ö: hav hela vägen runt
  const sound = [[[-200, 20], [200, 20]], [[200, -20], [-200, -20]]], V = sea(sound, 100); assert.ok(wet(V, 0, 0)); assert.ok(!wet(V, 0, 50)); assert.ok(!wet(V, 0, -50));   // ett sund mellan två kuster
  assert.deepEqual(sea([], 100), []); assert.deepEqual(sea([[[-50, 0], [50, 0]]], 100), []);        // inget hav av en lös ände
});
