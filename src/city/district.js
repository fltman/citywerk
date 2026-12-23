// En stad i minnet: gångnätet med kortaste vägar, och räkning av avstånd en gång per dörr.
export const WALK = 78;   // meter i minuten, 4,7 km/h

export class District {
  constructor(city) {
    this.city = city;
    const n = city.nodes.length, deg = new Int32Array(n + 1);
    for (const [a, b] of city.edges) { deg[a + 1]++; deg[b + 1]++; }
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    const at = deg.slice(), to = new Int32Array(city.edges.length * 2), w = new Float32Array(city.edges.length * 2);
    for (const [a, b, cost] of city.edges) {
      const d = Math.hypot(city.nodes[a][0] - city.nodes[b][0], city.nodes[a][1] - city.nodes[b][1]) * cost;
      to[at[a]] = b; w[at[a]++] = d; to[at[b]] = a; w[at[b]++] = d;
    }
    Object.assign(this, { n, start: deg, to, w, fields: new Map(), walks: new Map() });
  }

  // Avstånd från alla noder till en, och nästa steg på vägen dit
  field(goal) {
    const old = this.fields.get(goal);
    if (old) return old;
    const { n, start, to, w } = this, dist = new Float32Array(n).fill(1e9), next = new Int32Array(n).fill(-1);
    const heap = new Int32Array(n * 3 + 8), key = new Float32Array(n * 3 + 8);
    let size = 0;
    const push = (v, k) => { let i = size++; while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = v; key[i] = k; };
    dist[goal] = 0; next[goal] = goal; push(goal, 0);
    while (size) {
      const v = heap[0], d = key[0], lv = heap[--size], lk = key[size];
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && key[c + 1] < key[c]) c++; if (key[c] >= lk) break; heap[i] = heap[c]; key[i] = key[c]; i = c; }
      heap[i] = lv; key[i] = lk;
      if (d > dist[v]) continue;
      for (let e = start[v]; e < start[v + 1]; e++) { const u = to[e], q = d + w[e]; if (q < dist[u] - 1e-4) { dist[u] = q; next[u] = v; push(u, q); } }
    }
    const f = { dist, next };
    this.fields.set(goal, f);
    return f;
  }

  // Vägen mellan två noder som punkter med ackumulerad längd, för den som ritar
  walk(a, b) {
    const key = a * 131072 + b;
    let p = this.walks.get(key);
    if (p) return p;
    const { next } = this.field(b), pts = [], ids = [];
    for (let v = a, guard = 0; guard < 4000; guard++) { pts.push(this.city.nodes[v][0], this.city.nodes[v][1]); ids.push(v); if (v === b || next[v] < 0) break; v = next[v]; }
    const len = new Float32Array(pts.length / 2);
    for (let i = 1; i < len.length; i++) len[i] = len[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    p = { pts: Float32Array.from(pts), len, total: len[len.length - 1], ids };
    this.walks.set(key, p);
    return p;
  }

  nearest(x, y) {
    let best = 0, d = 1e9;
    this.city.nodes.forEach((q, i) => { const e = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (e < d) { d = e; best = i; } });
    return best;
  }
}
