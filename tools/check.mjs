// Jämför modellen med det lilla som är känt: node tools/check.mjs [plats]
// Siffrorna från 1957 gäller bara Vällingby och skrivs ut för jämförelse, de styr ingenting.
import { readFileSync } from 'node:fs';
import { Model, years } from '../src/sim/model.js';
import { emptyPatch } from '../src/patch/patch.js';

const slug = process.argv[2] ?? 'vallingby', J = (f) => JSON.parse(readFileSync(new URL(`../data/districts/${slug}/${f}.json`, import.meta.url))), city = J('city'), profile = J('profile'), m = new Model(city, profile).calibrate(), n = (v) => Math.round(v).toLocaleString('sv-SE'), row = (a, b, c = '') => console.log(`  ${a.padEnd(46)}${String(b).padStart(12)}   ${c}`);
console.log(`\n${city.name}: ${n(profile.residents ?? 0)} boende, ${m.pop(1).size} simulerade\n`);
['Vardag', 'Fredag', 'Lördag', 'Söndag'].forEach((name, d) => { const { res } = m.day(emptyPatch(), d, { seed: 1 }); row(`${name}, besökare`, n(res.visitors), d ? '' : `platsens siffra ${n(profile.visitors ?? 0)} (kalibrerad)`); if (!d) { row('  kronor per besök', n(res.revenue / res.visitors)); row('  andel som gör mer än ett stopp', `${Math.round((100 * res.multi) / res.trips)} %`); } });
const { M, res } = m.day(emptyPatch(), 0, { seed: 1, record: true }), pop = m.pop(1), f = m.district.field(m.district.mid).dist, bands = [250, 600, 1000], hit = [0, 0, 0], all = [0, 0, 0], band = (i) => (pop.mode[i] === 0 ? bands.findIndex((x) => f[pop.node[i]] < x) : -1);
for (let i = 0; i < pop.size; i++) { const b = band(i); if (b >= 0) all[b]++; }
for (let k = 0; k < res.stays.length; k += 4) { const b = band(res.stays[k + 2]); if (b >= 0 && M.core[res.stays[k + 3]]) hit[b]++; }
console.log('\n  Besök i centrum per 100 boende och vecka');
['0–250 m', '250–600 m', '600–1000 m'].forEach((name, b) => row(`  ${name}`, all[b] ? n((hit[b] / all[b]) * 700) : '–', slug === 'vallingby' ? `1957: ${[430, 270, 150][b]}` : ''));
const y = [...years(m, emptyPatch(), { quarters: 40, seed: 3 })], left = y.at(-1).visitors / y[0].visitors;
console.log(''); row('Tio år utan åtgärder', `${Math.round((left - 1) * 100)} %`, slug === 'vallingby' ? 'ägarnas siffror 2015 → nu: cirka −36 %' : ''); console.log('');
