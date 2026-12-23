// Slår upp en stadsdel, hämtar den från OpenStreetMap och sparar den på disk. Körs på servern.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildCity, overpassQuery } from './build.js';

export const DISTRICTS = fileURLToPath(new URL('../../data/districts', import.meta.url));
const AGENT = { 'User-Agent': 'Citywerk/0.1 (local app)' };
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

export const slugOf = (s) => s.split(',')[0].toLowerCase().trim().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

async function locate(q) {
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.search = new URLSearchParams({ q, format: 'jsonv2', limit: '5', countrycodes: 'se,no,dk,fi', 'accept-language': 'sv' });
  const res = await fetch(u, { headers: AGENT, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Platssökningen svarade ${res.status}`);
  const hits = await res.json();
  if (!hits.length) throw new Error(`Hittar ingen plats som heter ”${q}”. Prova med stad också, t.ex. ”Skärholmen, Stockholm”.`);
  // en station eller ett centrum ligger mitt i, medan en stadsdels mittpunkt ofta hamnar i ett villaområde
  const c = new URL(u);
  c.searchParams.set('q', `${q.split(',')[0]} centrum${q.includes(',') ? `,${q.split(',').slice(1).join(',')}` : ''}`);
  const centre = await fetch(c, { headers: AGENT, signal: AbortSignal.timeout(15000) }).then((x) => (x.ok ? x.json() : [])).catch(() => []);
  const near = centre.find((h) => Math.hypot((h.lat - hits[0].lat) * 111, (h.lon - hits[0].lon) * 56) < 2.5);
  return { lat: +(near ?? hits[0]).lat, lon: +(near ?? hits[0]).lon, name: hits[0].name || q, full: hits[0].display_name };
}

// Den öppna kartservern är ofta full och ber om växande väntan mellan försöken
async function overpass(q) {
  let last;
  for (const wait of [0, 5, 15, 30]) for (const url of MIRRORS) {
    if (wait && url === MIRRORS[0]) await new Promise((ok) => setTimeout(ok, wait * 1000));
    try {
      const res = await fetch(url, { method: 'POST', headers: { ...AGENT, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`Overpass svarade ${res.status}`);
      const text = await res.text(); if (!text.startsWith('{')) throw new Error('servern är överbelastad, vänta någon minut och prova igen'); return JSON.parse(text);
    } catch (e) { last = e; }
  }
  throw new Error(`Kartdatan gick inte att hämta: ${last.message}`);
}

export async function fetchCity(q, { lat, lon, r = 850, fresh = false } = {}) {
  const slug = slugOf(q), file = join(DISTRICTS, slug, 'city.json');
  if (!slug) throw new Error('Ange en stadsdel');
  if (!fresh) { const old = await readFile(file, 'utf8').catch(() => null); if (old) return JSON.parse(old); }
  const place = lat && lon ? { lat, lon, name: q.split(',')[0] } : await locate(q);
  const city = buildCity(await overpass(overpassQuery(place.lat, place.lon, r)), { ...place, r, slug });
  if (city.modules.length < 5 || city.nodes.length < 50) throw new Error(`Det finns för lite på kartan runt ”${place.name}” för att spela på.`);
  if (place.full) city.full = place.full;
  await mkdir(join(DISTRICTS, slug), { recursive: true });
  await writeFile(file, JSON.stringify(city));
  return city;
}
