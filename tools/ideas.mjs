// Idéer som drag → patchar, provade på nya människor: node tools/ideas.mjs vallingby [--spara]
// Läser data/districts/<plats>/ideas.src.json [{title, why, ops}] och skriver ideas.json som appen läser.
import { readFile, writeFile } from 'node:fs/promises';
import { District } from '../src/city/district.js';
import { applyOps } from '../src/ai/ops.js';
import { emptyPatch } from '../src/patch/patch.js';
import { Search } from '../src/discover/search.js';
import { METERS } from '../src/sim/model.js';
import { headless } from './headless.mjs';

const slug = process.argv[2] ?? 'vallingby', dir = new URL(`../data/districts/${slug}/`, import.meta.url), json = async (f) => JSON.parse(await readFile(new URL(f, dir), 'utf8'));
const [city, profile, src] = await Promise.all([json('city.json'), json('profile.json'), json('ideas.src.json').catch(() => json('ideas.json'))]), district = new District(city), pool = await headless(city, profile), search = new Search({ pool, city, district, profile, onChange() {} });
const p = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}`, out = [];
const tests = src.map((i) => {
  const r = i.ops ? applyOps({ city, district, profile }, emptyPatch(), i.ops) : { patch: i.patch, errors: [] }; if (r.errors.length) { console.log(`✗ ${i.title}\n  ${r.errors.join('\n  ')}`); return null; }
  return { i, r, j: search.judge(r.patch) };
}).filter(Boolean);
for (const { i, r, j: soon } of tests) {
  const j = await soon; out.push({ title: i.title, why: i.why, patch: r.patch });
  console.log(`${i.title}: ${p(j.score)} % (samspel ${p(j.synergy)}), ${METERS.map((m) => `${m.id} ${p(j.meters[m.id].mean)}±${(j.meters[m.id].err * 100).toFixed(1)}`).join(', ')}, ${Math.round(j.cost)} kr/dag`); for (const q of j.parts) console.log(`   ${p(q.solo).padStart(5)} ensamt, ${p(q.loss).padStart(5)} i helheten: ${q.text}`);
}
if (process.argv.includes('--spara')) { await writeFile(new URL('ideas.json', dir), JSON.stringify(out, null, 1)); console.log(`Sparade ${out.length} idéer`); }
pool.stop();
