// OpenStreetMap till en stad som går att spela på: hus, gångnät, moduler, platser, träd.
// Koordinater i meter från mitten, x österut och y norrut.
import { kindOf } from './kinds.js';
import { parseHours } from './hours.js';
import { sea } from './sea.js';

export function overpassQuery(lat, lon, r) {
  const a = `(around:${r},${lat},${lon})`;
  return `[out:json][timeout:90];
(
  way["building"]${a}; relation["building"]${a};
  way["highway"]${a}; relation["highway"="pedestrian"]${a}; way["place"="square"]${a};
  nwr["shop"]${a}; nwr["disused:shop"]${a}; nwr["amenity"]${a}; nwr["leisure"]${a}; nwr["office"]${a}; nwr["tourism"~"museum|gallery"]${a}; nwr["healthcare"]${a};
  nwr["railway"~"^(station|halt|subway_entrance|tram_stop)$"]${a}; way["railway"~"^(rail|subway|light_rail|tram)$"]${a};
  node["highway"="bus_stop"]${a}; node["natural"="tree"]${a};
  way["natural"~"^(water|wood|scrub|grassland|heath|tree_row)$"]${a}; relation["natural"~"^(water|wood)$"]${a};
  way["landuse"~"^(grass|forest|meadow|allotments|recreation_ground|cemetery|village_green)$"]${a};
  way["natural"="coastline"](around:${Math.round(r * 1.1)},${lat},${lon});
);
out body geom;`;
}

const HOMES = { apartments: 3.6, residential: 3.4, house: 1.6, detached: 1.6, semidetached_house: 1.8, terrace: 2, bungalow: 1.2, dormitory: 4 };
const LEVELS = { retail: 2, commercial: 3, office: 4, school: 2, kindergarten: 1.2, church: 3, chapel: 1.6, garage: 0.8, garages: 0.8, shed: 0.7, roof: 1.2, industrial: 1.8, service: 1, greenhouse: 1, cabin: 1, public: 2.5, civic: 2.5, hospital: 5, hotel: 5 };
const NO_WALK = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'construction', 'proposed', 'raceway', 'corridor', 'elevator', 'platform', 'bus_stop', 'rest_area', 'services']);
const STEP = 14;   // meter mellan noder på långa kanter, så att en modul alltid har en dörr i närheten

export const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
export const middle = (p) => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };
export function inside(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}
function toEdge(p, x, y) {
  let best = 1e9;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}
const r1 = (v) => Math.round(v * 10) / 10;

export function buildCity(osm, { lat, lon, r, name, slug }) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
  const xy = (la, lo) => [r1((lo - lon) * kx), r1((la - lat) * ky)];
  const ring = (g) => { const p = g.filter(Boolean).map((q) => xy(q.lat, q.lon)); if (p.length > 1 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) p.pop(); return p; };
  const near = (p, m = r) => p.some(([x, y]) => Math.hypot(x, y) < m);
  const seen = new Set();
  const all = osm.elements.filter((e) => { const id = e.type + e.id; if (seen.has(id)) return false; seen.add(id); return true; });
  // En relations ytterkant kan ligga i flera vägar: sy ihop dem ände mot ände
  const outers = (e) => {
    const parts = (e.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.filter(Boolean).map((q) => xy(q.lat, q.lon)));
    const out = [], same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3;
    while (parts.length) {
      let line = parts.pop();
      for (let more = true; more && !same(line[0], line.at(-1));) {
        more = false;
        for (let i = 0; i < parts.length; i++) {
          const q = parts[i];
          if (same(line.at(-1), q[0])) line = line.concat(q.slice(1));
          else if (same(line.at(-1), q.at(-1))) line = line.concat(q.slice(0, -1).reverse());
          else continue;
          parts.splice(i, 1); more = true; break;
        }
      }
      if (same(line[0], line.at(-1))) line.pop();
      if (line.length > 2) out.push(line);
    }
    return out;
  };
  const rings = (e) => (e.type === 'relation' ? outers(e) : e.geometry ? [ring(e.geometry)] : []).filter((p) => p.length > 2);
  const at = (e) => (e.type === 'node' ? xy(e.lat, e.lon) : e.geometry ? middle(ring(e.geometry)) : outers(e)[0] ? middle(outers(e)[0]) : null);

  // ── hus ──
  const buildings = [];
  for (const e of all) {
    const t = e.tags ?? {};
    if (!t.building || e.type === 'node') continue;
    for (const p of rings(e)) {
      if (!near(p)) continue;
      const a = Math.abs(area(p)), type = t.building;
      if (a < 12) continue;
      const lv = parseFloat(t['building:levels']) || HOMES[type] || LEVELS[type] || (a > 900 ? 2.4 : a > 150 ? 2.5 : 1.3);
      const h = parseFloat(t.height) || lv * 3.1 + (type in HOMES ? 1.2 : 0.8);
      const home = type in HOMES || (type === 'yes' && a > 90 && a < 900 && lv > 1.4 && !t.shop && !t.amenity);
      buildings.push({ p: area(p) < 0 ? p.reverse() : p, h: r1(h), home: home ? Math.round(a * Math.max(1, Math.round(lv))) : 0, type });
    }
  }
  // samma hus finns ibland både som väg och relation
  const spots = new Map();
  const houses = buildings.filter((b) => { const m = middle(b.p), key = `${Math.round(m[0] / 3)},${Math.round(m[1] / 3)}`; if (spots.has(key)) return false; spots.set(key, 1); return true; });

  // ── gångnät ──
  const nodes = [], edges = [], index = new Map();
  const add = (x, y) => { nodes.push([x, y]); return nodes.length - 1; };
  const nodeOf = (id, g) => { if (!index.has(id)) index.set(id, add(...xy(g.lat, g.lon))); return index.get(id); };
  const link = (a, b, cost, kind) => {
    const [ax, ay] = nodes[a], [bx, by] = nodes[b], d = Math.hypot(ax - bx, ay - by), n = Math.max(1, Math.ceil(d / STEP));
    let last = a;
    for (let i = 1; i <= n; i++) {
      const next = i === n ? b : add(r1(ax + ((bx - ax) * i) / n), r1(ay + ((by - ay) * i) / n));
      edges.push([last, next, cost, kind]);
      last = next;
    }
  };
  const roads = [], squares = [];
  const WIDE = { primary: 9, secondary: 8, tertiary: 7, residential: 5.5, unclassified: 5.5, service: 3.5, living_street: 5, pedestrian: 5, footway: 2.2, path: 1.6, cycleway: 2.6, steps: 2.2 };
  for (const e of all) {
    const t = e.tags ?? {};
    if (t.place === 'square' || (t.highway === 'pedestrian' && (t.area === 'yes' || e.type === 'relation'))) for (const p of rings(e)) if (near(p)) squares.push(p);
    if (e.type !== 'way' || !t.highway || NO_WALK.has(t.highway) || /^(no|private)$/.test(t.foot ?? '') || (t.access === 'private' && !t.foot) || !e.geometry) continue;
    const cost = t.highway === 'steps' ? 1.6 : /primary|secondary/.test(t.highway) ? 1.15 : 1;
    const walk = /pedestrian|footway|path|steps|cycleway|living_street/.test(t.highway) ? 1 : 0;
    const ids = e.nodes.map((id, i) => (e.geometry[i] && Math.hypot(...xy(e.geometry[i].lat, e.geometry[i].lon)) < r * 1.05 ? nodeOf(id, e.geometry[i]) : -1));
    let line = [];
    const lines = [line];
    for (const [i, a] of ids.entries()) { if (a >= 0) line.push(nodes[a]); else if (line.length) lines.push(line = []); if (i && a >= 0 && ids[i - 1] >= 0 && a !== ids[i - 1]) link(ids[i - 1], a, cost, walk); }
    if (t.area !== 'yes') for (const l of lines) if (l.length > 1) roads.push({ p: l, w: WIDE[t.highway] ?? 4, walk });
    if (t.area === 'yes') {   // tvärs över ett torg, inte runt det
      const p = ring(e.geometry), k = ids.filter((a, i) => a >= 0 && ids.indexOf(a) === i).slice(0, 60);
      for (let i = 0; i < k.length; i++) for (let j = i + 2; j < k.length; j++) {
        const [ax, ay] = nodes[k[i]], [bx, by] = nodes[k[j]];
        if ([0.1, 0.3, 0.5, 0.7, 0.9].every((s) => inside(p, ax + (bx - ax) * s, ay + (by - ay) * s))) link(k[i], k[j], 1, 1);
      }
    }
  }
  // bara det största sammanhängande nätet: en ö går inte att gå till
  const next = nodes.map(() => []);
  for (const [a, b] of edges) { next[a].push(b); next[b].push(a); }
  const group = new Int32Array(nodes.length).fill(-1);
  let biggest = 0, most = 0;
  for (let i = 0, g = 0; i < nodes.length; i++) {
    if (group[i] >= 0) continue;
    const stack = [i];
    let n = 0;
    group[i] = g;
    while (stack.length) { const a = stack.pop(); n++; for (const b of next[a]) if (group[b] < 0) { group[b] = g; stack.push(b); } }
    if (n > most) { most = n; biggest = g; }
    g++;
  }
  const renum = new Int32Array(nodes.length).fill(-1), kept = [];
  nodes.forEach((n, i) => { if (group[i] === biggest) { renum[i] = kept.length; kept.push(n); } });
  const keptEdges = edges.filter(([a]) => renum[a] >= 0).map(([a, b, c, w]) => [renum[a], renum[b], c, w]);
  const snap = (x, y) => { let best = 0, d = 1e9; for (let i = 0; i < kept.length; i++) { const q = Math.hypot(kept[i][0] - x, kept[i][1] - y); if (q < d) { d = q; best = i; } } return best; };

  // ── moduler ──
  const houseAt = (x, y) => {
    let best = -1, d = 14;
    houses.forEach((b, i) => { if (Math.abs(b.p[0][0] - x) > 250 || Math.abs(b.p[0][1] - y) > 250) return; const e = inside(b.p, x, y) ? 0 : toEdge(b.p, x, y); if (e < d) { d = e; best = i; } });
    return best;
  };
  const found = [];
  let empty = 0;
  for (const e of all) {
    const t = e.tags ?? {}, kind = kindOf(t);
    if (!kind) continue;
    const q = at(e);
    if (!q || Math.hypot(...q) > r) continue;
    if (kind === 'tom') { empty++; found.push({ kind: 'tom', name: 'Tom lokal', q, osm: e.type + e.id }); continue; }
    if (!t.name && !['lekplats'].includes(kind)) continue;
    found.push({ kind, name: t.name ?? 'Lekplats', q, hours: parseHours(t.opening_hours), osm: `${e.type}/${e.id}`, size: e.type === 'node' ? 0 : Math.abs(area(rings(e)[0] ?? [[0, 0]])), addr: t['addr:street'] ? `${t['addr:street']} ${t['addr:housenumber'] ?? ''}`.trim() : '' });
  }
  // samma butik inlagd två gånger: behåll den som har öppettider
  found.sort((a, b) => (b.hours ? 1 : 0) - (a.hours ? 1 : 0));
  const modules = [];
  const plain = (s) => s.toLowerCase().replace(/[^a-zåäö0-9]/g, '');
  for (const m of found) {
    if (m.kind !== 'tom' && modules.some((o) => o.kind === m.kind && plain(o.name) === plain(m.name) && Math.hypot(o.q[0] - m.q[0], o.q[1] - m.q[1]) < 160)) continue;
    modules.push(m);
  }
  // stationsentréer, busshållplatser och parkeringar är stadsdelens ingångar
  const entries = all.filter((e) => e.type === 'node' && e.tags?.railway === 'subway_entrance' && Math.hypot(...at(e)) < r).map((e) => ({ q: at(e), name: e.tags.name }));
  const stations = all.filter((e) => /^(station|halt|tram_stop)$/.test(e.tags?.railway ?? '') && at(e) && Math.hypot(...at(e)) < r).map((e) => ({ q: at(e), name: e.tags.name ?? 'Station' }));
  const gates = [];
  for (const s of entries.length ? entries : stations) if (!gates.some((g) => Math.hypot(g.q[0] - s.q[0], g.q[1] - s.q[1]) < 60)) gates.push({ kind: 'station', name: s.name ?? stations[0]?.name ?? 'Station', q: s.q });
  const wind = ([x, y]) => (Math.hypot(x, y) < 70 ? 'mittersta' : ['östra', 'nordöstra', 'norra', 'nordvästra', 'västra', 'sydvästra', 'södra', 'sydöstra'][Math.round(((Math.atan2(y, x) / Math.PI) * 4 + 8)) % 8]);
  for (const g of gates) g.show = gates.length > 1 && gates.filter((o) => o.name === g.name).length > 1 ? `${g.name}, ${wind(g.q)} uppgången` : `${g.name} station`;
  const stops = [];
  for (const e of all.filter((n) => n.tags?.highway === 'bus_stop')) {
    const q = at(e), o = stops.find((s) => Math.hypot(s.q[0] - q[0], s.q[1] - q[1]) < 90);
    if (o) o.n++; else if (Math.hypot(...q) < r * 0.8) stops.push({ kind: 'buss', name: e.tags.name ?? 'Buss', show: e.tags.name ? `Buss ${e.tags.name}` : 'Buss', q, n: 1 });
  }
  stops.sort((a, b) => b.n - a.n);
  const lots = [];
  for (const e of all.filter((n) => n.tags?.amenity === 'parking' && !/private|permit/.test(n.tags.access ?? ''))) {
    const t = e.tags, q = at(e);
    if (!q || Math.hypot(...q) > r * 0.75) continue;
    const a = e.type === 'node' ? 0 : Math.abs(area(rings(e)[0] ?? [[0, 0]]));
    const cap = parseInt(t.capacity) || Math.round((a / 27) * (t.parking === 'multi-storey' ? parseInt(t['building:levels']) || 3 : 1)) || 0;
    if (cap >= 18) lots.push({ kind: 'parkering', name: t.name ?? 'Parkering', q, cap });
  }
  lots.sort((a, b) => b.cap - a.cap);
  const slugs = new Map();
  const idOf = (s) => { const b = s.toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'modul', n = (slugs.get(b) ?? 0) + 1; slugs.set(b, n); return n > 1 ? `${b}-${n}` : b; };
  const mods = [...modules, ...gates, ...stops.slice(0, 8), ...lots.slice(0, 14)].map((m) => ({
    id: idOf(m.name), kind: m.kind, name: m.show ?? m.name, x: r1(m.q[0]), y: r1(m.q[1]), node: snap(...m.q), house: m.kind === 'buss' || m.kind === 'station' || m.kind === 'parkering' ? -1 : houseAt(...m.q),
    ...(m.hours ? { hours: m.hours } : {}), ...(m.cap ? { cap: m.cap } : {}), ...(m.size > 400 ? { size: Math.round(m.size) } : {}), ...(m.osm ? { osm: m.osm } : {}),
  }));

  // ── grönt, vatten, spår, bänkar ──
  const green = [], water = [], rails = [];
  for (const e of all) {
    const t = e.tags ?? {};
    if (t.building) continue;
    if (t.natural === 'water') { for (const p of rings(e)) if (near(p, r * 1.2)) water.push(p); }
    else if (/^(wood|scrub|grassland|heath)$/.test(t.natural ?? '') || /^(grass|forest|meadow|allotments|recreation_ground|cemetery|village_green)$/.test(t.landuse ?? '') || /^(park|garden|pitch|nature_reserve)$/.test(t.leisure ?? '')) {
      const wood = t.natural === 'wood' || t.landuse === 'forest';
      for (const p of rings(e)) if (near(p) && Math.abs(area(p)) > 60 && Math.abs(area(p)) < 9e5) green.push({ p, k: wood ? 2 : t.natural === 'scrub' ? 1 : t.leisure === 'pitch' ? 3 : 0 });
    }
    if (/^(rail|subway|light_rail|tram)$/.test(t.railway ?? '') && e.geometry && !t['disused:railway'] && t.service !== 'yard') { const p = ring(e.geometry); if (near(p)) rails.push({ p, under: t.tunnel === 'yes' ? 1 : 0 }); }
  }
  green.sort((a, b) => Math.abs(area(b.p)) - Math.abs(area(a.p)));
  const trees = all.filter((e) => e.tags?.natural === 'tree').map((e) => at(e)).filter((q) => Math.hypot(...q) < r);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const clear = (x, y) => !houses.some((b) => Math.abs(b.p[0][0] - x) < 120 && Math.abs(b.p[0][1] - y) < 120 && inside(b.p, x, y));
  for (const g of green) {
    if (g.k === 3) continue;
    const a = Math.abs(area(g.p)), xs = g.p.map((q) => q[0]), ys = g.p.map((q) => q[1]);
    const n = Math.min(260, Math.round(a / (g.k === 2 ? 90 : g.k === 1 ? 160 : 520)));
    for (let i = 0; i < n && trees.length < 4200; i++) {
      const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), y = Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys));
      if (Math.hypot(x, y) < r && inside(g.p, x, y) && clear(x, y)) trees.push([r1(x), r1(y)]);
    }
  }
  const coast = sea(all.filter((e) => e.tags?.natural === 'coastline' && e.geometry).map((e) => e.geometry.filter(Boolean).map((q) => xy(q.lat, q.lon))), r);
  const benches = all.filter((e) => e.tags?.amenity === 'bench').map((e) => at(e)).filter((q) => q && Math.hypot(...q) < r);

  return {
    slug, name, lat, lon, r, built: new Date().toISOString().slice(0, 10), osmDate: osm.osm3s?.timestamp_osm_base ?? null, empty,
    buildings: houses, nodes: kept, edges: keptEdges, roads, squares, modules: mods, green, water, ...(coast.length ? { sea: coast } : {}), rails, trees, benches,
  };
}
