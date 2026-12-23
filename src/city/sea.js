// Kustlinjer i OpenStreetMap är öppna streck med land till vänster och vatten till höger. Här sys de ihop,
// klipps mot stadsdelens cirkel och sluts till havsytor. Öar som ryms helt i cirkeln blir hål.
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3;
const turn = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s; };   // över noll är motsols, alltså land
const within = (p, [x, y]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

function stitch(lines) {
  const left = lines.filter((l) => l.length > 1).map((l) => [...l]), out = [];
  while (left.length) {
    const line = left.pop();
    for (let more = true; more && !same(line[0], line.at(-1));) {
      more = false;
      for (let i = 0; i < left.length; i++) {
        if (same(line.at(-1), left[i][0])) line.push(...left.splice(i, 1)[0].slice(1)); else if (same(left[i].at(-1), line[0])) line.unshift(...left.splice(i, 1)[0].slice(0, -1)); else continue;
        more = true; break;
      }
    }
    out.push(line);
  }
  return out;
}

// Var sträckan a–b korsar cirkeln, som andelar av sträckan
function cuts([ax, ay], [bx, by], R) {
  const dx = bx - ax, dy = by - ay, a = dx * dx + dy * dy, b = 2 * (ax * dx + ay * dy), d = b * b - 4 * a * (ax * ax + ay * ay - R * R);
  if (!a || d <= 0) return []; const q = Math.sqrt(d); return [(-b - q) / (2 * a), (-b + q) / (2 * a)].filter((t) => t > 0 && t < 1);
}

export function sea(lines, R) {
  const chains = [], rings = [], out = [], inn = (q) => Math.hypot(...q) < R, step = Math.PI / 90;
  for (let line of stitch(lines)) {
    const closed = same(line[0], line.at(-1));
    if (closed && line.every(inn)) { rings.push(line.slice(0, -1)); continue; }
    if (closed) { const i = line.findIndex((q) => !inn(q)); line = [...line.slice(i, -1), ...line.slice(0, i + 1)]; }
    let run = inn(line[0]) ? [line[0]] : null; if (run) run.loose = true;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      for (const t of cuts(a, b, R)) { const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (run) { run.push(q); if (!run.loose) chains.push(run); run = null; } else run = [q]; }
      if (run) run.push(b);
    }
  }
  // Från varje utgång går vi medsols längs cirkeln till nästa ingång: då ligger vattnet hela tiden till höger
  const ang = (q) => Math.atan2(q[1], q[0]), gap = (a, b) => (((a - b) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), left = new Set(chains);
  while (left.size) {
    const first = left.values().next().value, p = []; let c = first;
    for (let guard = 0; guard <= chains.length; guard++) {
      left.delete(c); p.push(...c); const from = ang(c.at(-1)); const next = chains.reduce((best, d) => (gap(from, ang(d[0])) < gap(from, ang(best[0])) ? d : best), first), turnBy = gap(from, ang(next[0]));
      for (let k = step; k < turnBy; k += step) p.push([Math.cos(from - k) * R, Math.sin(from - k) * R]);
      if (next === first || !left.has(next)) break; c = next;
    }
    out.push({ p, holes: [] });
  }
  const land = rings.filter((r) => turn(r) > 0); for (const r of rings) if (turn(r) < 0) out.push({ p: r, holes: [] });
  if (!out.length && land.length) out.push({ p: Array.from({ length: 180 }, (_, i) => [Math.cos(-i * step * 1) * R, Math.sin(-i * step) * R]), holes: [] });
  for (const r of land) out.find((o) => within(o.p, r[0]))?.holes.push(r);
  const r1 = (v) => Math.round(v * 10) / 10, tidy = (p) => p.map((q) => q.map(r1)); return out.map((o) => ({ p: tidy(o.p), holes: o.holes.map(tidy) }));
}
