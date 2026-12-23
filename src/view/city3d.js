// Stadsdelen på sin ratt. Allt som rör sig är en funktion av klockan: samma dagslista som mätarna
// räknat på, uppslagen vid tiden t. Därför går det att spola åt båda hållen.
import earcut from '../../vendor/earcut.js';
import { FAMILIES } from '../city/kinds.js';
import { SEGMENTS } from '../sim/people.js';
import { darkness, sunAt } from '../sim/sun.js';
import { SIGNAL } from '../patch/patch.js';
import { cross, lookAt, mesh, mix, mul, norm, ortho, perspective, program, project, smooth, sub, texture } from './gl.js';
import * as S from './shaders.js';

const TAIL = 7, SLOTS = 138;
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const LEAVES = [[[.16, .14, .11], [.2, .17, .13]], [[.16, .14, .11], [.2, .17, .13]], [[.18, .17, .1], [.22, .2, .12]], [[.2, .28, .09], [.28, .34, .12]], [[.15, .32, .08], [.24, .4, .11]], [[.1, .25, .07], [.17, .32, .1]], [[.09, .23, .07], [.15, .29, .09]], [[.1, .22, .07], [.17, .27, .08]], [[.22, .24, .06], [.42, .3, .06]], [[.5, .2, .035], [.62, .36, .05]], [[.3, .15, .06], [.24, .17, .09]], [[.16, .14, .11], [.2, .17, .13]]];

export class CityView {
  constructor(canvas, overlay) {
    this.canvas = canvas; this.overlay = overlay; this.ink = overlay.getContext('2d');
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Citywerk behöver WebGL2');
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
    this.P = { depth: program(gl, S.DEPTH_VS, S.DEPTH_FS), treeDepth: program(gl, S.TREE_DEPTH_VS, S.DEPTH_FS), house: program(gl, S.HOUSE_VS, S.HOUSE_FS), ground: program(gl, S.GROUND_VS, S.GROUND_FS), tree: program(gl, S.TREE_VS, S.TREE_FS), flow: program(gl, S.FLOW_VS, S.FLOW_FS), dot: program(gl, S.DOT_VS, S.DOT_FS), cable: program(gl, S.CABLE_VS, S.CABLE_FS), plate: program(gl, S.PLATE_VS, S.PLATE_FS), led: program(gl, S.LED_VS, S.LED_FS), down: program(gl, S.QUAD_VS, S.DOWN_FS), up: program(gl, S.QUAD_VS, S.UP_FS), final: program(gl, S.QUAD_VS, S.FINAL_FS) };
    this.shadow = texture(gl, 4096, 4096, { internal: gl.DEPTH_COMPONENT32F, format: gl.DEPTH_COMPONENT, type: gl.FLOAT, filter: gl.LINEAR });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0); gl.drawBuffers([gl.NONE]);
    this.quad = gl.createVertexArray();
    this.cam = { x: 0, z: 0, dist: 1500, yaw: -0.5, pitch: 0.72 }; this.goal = { ...this.cam };
    this.dots = new Float32Array(8 * 60000); this.scale = 1; this.slow = 0; this.inset = { right: 0, bottom: 0 };
    this.modules = []; this.cables = []; this.hover = null; this.selected = null; this.idle = 0;
  }

  // ── staden ──
  setCity(city, district) {
    const gl = this.gl;
    Object.assign(this, { city, district, day: null, flowReady: false });
    this.rim = Math.min(city.r * 0.8, 690);
    const H = [], put = (...v) => { for (const x of v) H.push(x); };
    this.roofs = new Float32Array(city.buildings.length);
    city.buildings.forEach((b, i) => {
      const p = b.p, k = b.home ? 0 : /retail|commercial|office|school|kindergarten|yes|industrial/.test(b.type) ? 1 : 2, h = b.h;
      this.roofs[i] = h;
      if (!p.some((q) => Math.hypot(...q) < this.rim + 5)) return;
      let u = 0;
      for (let a = p.length - 1, c = 0; c < p.length; a = c++) {
        const [ax, ay] = p[a], [bx, by] = p[c], l = Math.hypot(bx - ax, by - ay); if (l < 0.05) continue;
        const nx = (by - ay) / l, nz = (bx - ax) / l, v = (x, y, uu, t) => put(x, t, -y, nx, 0, nz, uu, t, i, k, h);
        v(ax, ay, u, 0); v(bx, by, u + l, 0); v(bx, by, u + l, h); v(ax, ay, u, 0); v(bx, by, u + l, h); v(ax, ay, u, h); u += l;
      }
      const tri = earcut(p.flat());
      for (const t of tri) put(p[t][0], h, -p[t][1], 0, 1, 0, 0, 0, i, k, h);
    });
    this.houses = mesh(gl, this.P.house, [{ data: Float32Array.from(H), attrs: [['p', 3], ['n', 3], ['uv', 2], ['b', 3]] }]); this.houses.count = H.length / 11;
    this.housesDepth = this.depthOf(this.houses.buffers[0], 11);
    this.glowSize = [256, Math.ceil(city.buildings.length / 256) || 1]; this.glowData = new Float32Array(this.glowSize[0] * this.glowSize[1] * 4);
    this.glowTex = texture(gl, ...this.glowSize, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: this.glowData });

    // marken
    const G = [], flat = (p, y, col, k, holes = []) => { const at = [], all = [...p]; for (const h of holes) { at.push(all.length); all.push(...h); } for (const t of earcut(all.flat(), at)) G.push(all[t][0], y, -all[t][1], ...col, k); };
    const disc = (r, y, col, k, n = 160) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319; G.push(0, y, 0, ...col, k, Math.cos(b) * r, y, Math.sin(b) * r, ...col, k, Math.cos(a) * r, y, Math.sin(a) * r, ...col, k); } };
    const R = this.rim + 34; disc(R, -0.5, [.075, .078, .086], 0);
    for (let i = 0; i < 720; i++) { const a = (i / 720) * 6.28319, b = ((i + 1) / 720) * 6.28319, q = [[a, R, -0.5], [b, R, -0.5], [b, R + 14, -62], [a, R, -0.5], [b, R + 14, -62], [a, R + 14, -62]]; for (const [t, r, y] of q) G.push(Math.cos(t) * r, y, Math.sin(t) * r, .1, .1, .1, 5); }
    const greens = [[.085, .115, .055], [.075, .10, .05], [.055, .085, .045], [.075, .13, .07]];
    city.green.forEach((g, i) => flat(g.p, 0.02 + i * 0.0006, greens[g.k], 2));
    city.sea?.forEach((s) => flat(s.p, 0.14, [.025, .095, .14], 3, s.holes));
    city.water.forEach((p) => flat(p, 0.16, [.02, .05, .075], 3));
    city.squares.forEach((p) => flat(p, 0.2, [.21, .19, .175], 4));
    const ribbon = (p, w, y, col, k) => { for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], l = Math.hypot(bx - ax, by - ay); if (l < 0.1) continue; const nx = ((by - ay) / l) * w / 2, ny = (-(bx - ax) / l) * w / 2, ex = ((bx - ax) / l) * w * 0.25, ey = ((by - ay) / l) * w * 0.25; const q = [[ax + nx - ex, ay + ny - ey], [bx + nx + ex, by + ny + ey], [bx - nx + ex, by - ny + ey], [ax - nx - ex, ay - ny - ey]]; for (const t of [0, 1, 2, 0, 2, 3]) G.push(q[t][0], y, -q[t][1], ...col, k); } };
    for (const r of city.roads) ribbon(r.p, r.w, r.walk ? 0.26 : 0.22, r.walk ? [.135, .13, .125] : [.10, .102, .11], 1);
    for (const r of city.rails) if (!r.under) { ribbon(r.p, 4.2, 0.3, [.07, .065, .06], 1); ribbon(r.p, 0.5, 0.36, [.32, .32, .33], 1); }
    this.ground = mesh(gl, this.P.ground, [{ data: Float32Array.from(G), attrs: [['p', 3], ['col', 3], ['k', 1]] }]); this.ground.count = G.length / 7;

    // träden
    const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]], ball = [];
    for (const f of F) { const [a, b, c] = f.map((i) => V[i]), m = [norm(mix(a, b, .5)), norm(mix(b, c, .5)), norm(mix(c, a, .5))]; for (const q of [[a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], c], m]) for (const v of q) ball.push(...v); }
    const T = city.trees.filter((q) => Math.hypot(...q) < this.rim).flatMap(([x, y], i) => [x, -y, 2.3 + ((i * 7919) % 100) / 42, ((i * 104729) % 100) / 100]);
    const layout = [{ data: Float32Array.from(ball), attrs: [['p', 3]] }, { data: Float32Array.from(T), attrs: [['at', 4]], each: 1 }];
    this.trees = mesh(gl, this.P.tree, layout); this.trees.count = ball.length / 3; this.trees.n = T.length / 4; this.treesDepth = mesh(gl, this.P.treeDepth, layout);

    // flödet
    const E = [];
    this.edgeOf = new Map();
    city.edges.forEach(([a, b], i) => { this.edgeOf.set(a * 131072 + b, i); this.edgeOf.set(b * 131072 + a, i); const [ax, ay] = city.nodes[a], [bx, by] = city.nodes[b], l = Math.hypot(bx - ax, by - ay) || 1, nx = ((by - ay) / l) * 2.6, ny = (-(bx - ax) / l) * 2.6; const q = [[ax + nx, ay + ny, 1], [bx + nx, by + ny, 1], [bx - nx, by - ny, -1], [ax - nx, ay - ny, -1]]; for (const t of [0, 1, 2, 0, 2, 3]) E.push(q[t][0], 0.7, -q[t][1], i, q[t][2], 0); });
    this.flowMesh = mesh(gl, this.P.flow, [{ data: Float32Array.from(E), attrs: [['p', 3], ['e', 3]] }]); this.flowMesh.count = E.length / 6;
    this.flowRows = Math.ceil(city.edges.length / 1024) * 24; this.flowTex = texture(gl, 1024, this.flowRows, { internal: gl.R32F, format: gl.RED, type: gl.FLOAT });

    this.dotMesh = mesh(gl, this.P.dot, [{ data: this.dots.byteLength, attrs: [['p', 4], ['c', 4]], dynamic: true }]);
    this.cableMesh = mesh(gl, this.P.cable, [{ data: null, attrs: [['p', 3], ['n', 3], ['d', 4]], dynamic: true }]); this.cableDepth = this.depthOf(this.cableMesh.buffers[0], 10);
    this.plateMesh = mesh(gl, this.P.plate, [{ data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), attrs: [['p', 2]] }]);
    this.ledData = new Float32Array(144 * 2 * 4); this.ledMesh = mesh(gl, this.P.led, [{ data: new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]), attrs: [['p', 2]] }, { data: this.ledData, attrs: [['d', 4]], each: 1, dynamic: true }]);
    this.inkTex = this.engrave(city);
    // lyktor längs gångvägarna
    this.lamps = [];
    for (const r of city.roads) { let left = 14; for (let i = 1; i < r.p.length; i++) { const [ax, ay] = r.p[i - 1], [bx, by] = r.p[i], l = Math.hypot(bx - ax, by - ay); while (left < l) { const x = ax + ((bx - ax) * left) / l, y = ay + ((by - ay) * left) / l; if (Math.hypot(x, y) < this.rim - 10 && !this.lamps.some((q) => Math.abs(q[0] - x) < 17 && Math.abs(q[1] + y) < 17)) this.lamps.push([x, -y]); left += 32; } left -= l; } }
  }
  depthOf(buffer, stride) { const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); const a = gl.getAttribLocation(this.P.depth.p, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, stride * 4, 0); gl.bindVertexArray(null); return vao; }

  engrave(city) {
    const gl = this.gl, c = document.createElement('canvas'), n = c.width = c.height = 4096, g = c.getContext('2d'), size = this.plateSize = 1900, k = n / (size * 2), R = this.rim;
    g.translate(n / 2, n / 2); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 144; i++) { const a = (i / 144) * Math.PI * 2, big = i % 6 === 0, r0 = (R + 226) * k; g.lineWidth = big ? 5 : 2.2; g.globalAlpha = big ? 0.95 : 0.45; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * (r0 + (big ? 26 : 13)), -Math.cos(a) * (r0 + (big ? 26 : 13))); g.stroke(); }
    g.globalAlpha = 0.95;
    for (let h = 0; h < 24; h++) { const a = (h / 24) * Math.PI * 2, r = (R + 276) * k; g.save(); g.translate(Math.sin(a) * r, -Math.cos(a) * r); g.rotate(a + (h > 6 && h < 18 ? Math.PI : 0)); g.font = `${h % 6 ? 600 : 800} ${h % 6 ? 46 : 62}px Inter, "Helvetica Neue", Arial`; g.fillText(String(h).padStart(2, '0'), 0, 0); g.restore(); }
    const arc = (text, r, at, font, gap) => { g.font = font; const w = [...text].map((q) => g.measureText(q).width + gap), all = w.reduce((s, v) => s + v, 0); let a = at + all / 2 / r; [...text].forEach((q, i) => { a -= w[i] / 2 / r; g.save(); g.translate(Math.sin(a) * r, -Math.cos(a) * r); g.rotate(a + Math.PI); g.fillText(q, 0, 0); g.restore(); a -= w[i] / 2 / r; }); };
    arc(city.name.toUpperCase(), (R + 392) * k, Math.PI, '800 128px Inter, "Helvetica Neue", Arial', 40);
    g.globalAlpha = 0.5; arc('CITYWERK  ·  MODELL 24', (R + 486) * k, Math.PI, '600 34px Inter, "Helvetica Neue", Arial', 14);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }

  // ── modulerna och kablarna ──
  setPatch(modules, cables, world) {
    this.world = world;
    const roof = (m) => { let h = m.house >= 0 ? this.roofs[m.house] : 0; if (m.added && m.house === undefined) h = 0; return h; };
    this.modules = modules.map((m) => ({ ...m, wx: m.x, wz: -m.y, top: roof(m) + 3, glow: FAMILIES[m.family]?.glow ?? [1, 1, 1] }));
    this.byId = new Map(this.modules.map((m) => [m.id, m]));
    // flera moduler i samma hus får inte stå på varandra
    const spots = [];
    for (const m of this.modules) { for (let k = 0; k < 24; k++) { const a = k * 2.4, r = k ? 5 + 2.6 * Math.sqrt(k) * 1.7 : 0, x = m.wx + Math.cos(a) * r, z = m.wz + Math.sin(a) * r; if (spots.every((s) => (s[0] - x) ** 2 + (s[1] - z) ** 2 > 110)) { m.px = x; m.pz = z; break; } } m.px ??= m.wx; m.pz ??= m.wz; spots.push([m.px, m.pz]); }
    if (this.day) { const at = new Map(this.modules.map((m, i) => [m.id, i])); this.day.owner = this.day.list.map((v) => at.get(v.parent ?? v.id) ?? -1); this.day.occ = new Float32Array(this.modules.length); }
    this.setCables(cables);
  }
  setCables(cables) {
    const gl = this.gl, D = [], put = (p, n, d) => D.push(...p, ...n, ...d), ports = new Map();
    this.cables = cables.filter((c) => this.byId.has(c.a) && this.byId.has(c.b)).slice(0, 62);
    const post = (id) => { const m = this.byId.get(id); return [m.px, m.top + 26, m.pz]; };
    const tube = (pts, rad, i, metal) => { const ring = 9; let up = [0, 1, 0], prev = null, along = 0; pts.forEach((p, k) => { const t = norm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])); const x = norm(cross(Math.abs(t[1]) > 0.98 ? [1, 0, 0] : up, t)), y = cross(t, x); if (k) along += Math.hypot(...sub(p, pts[k - 1])); const now = Array.from({ length: ring + 1 }, (_, q) => { const a = (q / ring) * 6.28319, n = [0, 1, 2].map((j) => x[j] * Math.cos(a) + y[j] * Math.sin(a)); return { p: p.map((v, j) => v + n[j] * (Array.isArray(rad) ? rad[k] : rad)), n, l: along }; }); if (prev) for (let q = 0; q < ring; q++) for (const v of [prev[q], now[q], now[q + 1], prev[q], now[q + 1], prev[q + 1]]) put(v.p, v.n, [v.l, i, metal, 0]); prev = now; }); };
    this.cables.forEach((c, i) => {
      const a = post(c.a), b = post(c.b), d = Math.hypot(a[0] - b[0], a[2] - b[2]), pts = [];
      const lift = 8 + Math.min(70, d * 0.12) * (c.a === c.b ? 0 : 1); a[1] += lift; b[1] += lift;
      if (c.a === c.b) { for (let k = 0; k <= 28; k++) { const q = (k / 28) * Math.PI * 2; pts.push([a[0] + Math.sin(q) * 14 + 0.01 * k, a[1] + 10 - Math.cos(q) * 10, a[2] + (k / 28) * 3]); } }
      else { const sag = Math.min(a[1] * 0.8, d * 0.2 + 4); for (let k = 0; k <= 40; k++) { const s = k / 40, p = mix(a, b, s); p[1] -= sag * 4 * s * (1 - s); pts.push(p); } }
      tube(pts, 1.15, i, 0);
      for (const [id, top] of [[c.a, a], [c.b, b]]) { const m = this.byId.get(id), key = `${id}${Math.round(top[1])}`; tube([[top[0], top[1] - 7, top[2]], [top[0], top[1] - 6.9, top[2]], [top[0], top[1] + 1.4, top[2]], [top[0], top[1] + 1.5, top[2]]], [0.01, 2.1, 2.1, 0.01], i, 0); if (!ports.has(key)) { ports.set(key, 1); tube([[top[0], m.top - 6, top[2]], [top[0], top[1] - 6, top[2]]], 0.55, i, 1); } }
    });
    const data = Float32Array.from(D); this.cableMesh.count = data.length / 10;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cableMesh.buffers[0]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    this.cableCol = new Float32Array(256);
  }

  // ── dagen ──
  setDay(list, res, base) {
    const { legs, stays } = res, n = stays.length / 4, at = new Map(this.modules.map((m, i) => [m.id, i]));
    const owner = list.map((v) => at.get(v.parent ?? v.id) ?? -1);
    // varje besök får en egen plats i ljuspelaren, den lägsta lediga
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => stays[a * 4] - stays[b * 4]), slot = new Uint16Array(n), free = this.modules.map(() => []);
    for (const i of order) { const m = owner[stays[i * 4 + 3]]; if (m < 0) continue; const f = free[m], t = stays[i * 4]; let k = 0; while (k < f.length && f[k] > t) k++; f[k] = stays[i * 4 + 1]; slot[i] = k; }
    const flow = new Float32Array(1024 * this.flowRows), L = legs.length / 6;
    const walks = Array(L);
    for (let i = 0; i < L; i++) { const w = walks[i] = this.district.walk(legs[i * 6 + 3], legs[i * 6 + 4]), h = Math.floor(legs[i * 6]) % 24; for (let k = 1; k < w.ids.length; k++) { const e = this.edgeOf.get(w.ids[k - 1] * 131072 + w.ids[k]); if (e !== undefined) flow[((Math.floor(e / 1024) * 24 + h) * 1024) + (e % 1024)] += 1; } }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.flowTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, this.flowRows, gl.RED, gl.FLOAT, flow);
    const top = Float32Array.from(flow.filter((v) => v > 0)).sort(); this.flowGain = 1 / Math.max(6, top[Math.floor(top.length * 0.985)] ?? 6);
    this.day = { list, legs, stays, slot, owner, walks, L, n, seg: res.seg, presence: res.presence, base, occ: new Float32Array(this.modules.length) };
    this.peak = Math.max(...res.presence, ...(base ?? [0])) || 1;
  }

  // ── ljuset ──
  light(hour) {
    const w = this.world ?? { month: 10, weather: 0 }, { alt, az } = sunAt(this.city.lat, this.city.lon, w.month, hour), night = darkness(alt), up = smooth(-0.03, 0.12, alt), high = smooth(0.05, 0.55, alt), dull = w.weather ? 0.45 : 1;
    const el = Math.max(alt, 0.1), day = norm([Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]), moon = norm([0.45, 0.8, 0.35]);
    const dir = up > 0.02 ? day : moon;
    const sun = up > 0.02 ? mix([2.3, 0.92, 0.3], [1.5, 1.33, 1.12], high).map((v) => v * up * dull) : [0.075, 0.1, 0.17].map((v) => v * smooth(0.02, -0.12, alt));
    const dusk = smooth(-0.22, 0.0, alt) * (1 - smooth(0.05, 0.3, alt));
    const sky = mix(mix([0.036, 0.05, 0.1], [0.23, 0.28, 0.37], smooth(-0.12, 0.4, alt)), [0.3, 0.2, 0.32], dusk * 0.55), fog = mix(mix([0.008, 0.01, 0.02], [0.05, 0.06, 0.078], smooth(-0.1, 0.35, alt)), [0.11, 0.055, 0.06], dusk * 0.7);
    return { dir, sun, sky, fog, night, ground: sky.map((v) => v * 0.3), snow: w.weather === 2 ? 1 : 0, wet: w.weather === 1 ? 1 : 0 };
  }

  resize() {
    const gl = this.gl, r = Math.min(2, devicePixelRatio || 1) * this.scale, w = Math.max(2, Math.round(this.canvas.clientWidth * r)), h = Math.max(2, Math.round(this.canvas.clientHeight * r));
    if (w === this.w && h === this.h) return;
    Object.assign(this, { w, h }); this.canvas.width = w; this.canvas.height = h;
    const d = Math.min(2, devicePixelRatio || 1); this.overlay.width = this.canvas.clientWidth * d; this.overlay.height = this.canvas.clientHeight * d; this.od = d;
    for (const t of this.targets ?? []) { gl.deleteFramebuffer(t.fb); if (t.tex) gl.deleteTexture(t.tex); for (const b of t.rb ?? []) gl.deleteRenderbuffer(b); }
    const ms = { fb: gl.createFramebuffer(), rb: [gl.createRenderbuffer(), gl.createRenderbuffer()], w, h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fb);
    [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT32F, gl.DEPTH_ATTACHMENT]].forEach(([f, a], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, ms.rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, ms.rb[i]); });
    const target = (tw, th) => { const tex = texture(gl, tw, th, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { fb, tex, w: tw, h: th }; };
    this.ms = ms; this.flat = target(w, h); this.mips = [1, 2, 3, 4, 5, 6].map((k) => target(Math.max(2, w >> k), Math.max(2, h >> k))); this.targets = [ms, this.flat, ...this.mips];
  }

  camera(dt) {
    const c = this.cam, g = this.goal, k = 1 - Math.exp(-dt * 7);
    for (const q of ['x', 'z', 'dist', 'yaw', 'pitch']) c[q] += (g[q] - c[q]) * k;
    if (this.spin) g.yaw += dt * 0.025;
    const eye = [c.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist];
    const P = perspective(0.56, this.w / this.h, Math.max(4, c.dist * 0.05), c.dist + 5200), r = this.w / Math.max(1, this.canvas.clientWidth);
    P[8] = (this.inset.right * r) / this.w; P[9] = (-this.inset.bottom * r) / this.h;   // mitten av den synliga ytan, inte av skärmen
    this.eye = eye; this.VP = mul(P, lookAt(eye, [c.x, 0, c.z], [0, 1, 0])); this.px = (this.h / 2) * P[5];
    return this.VP;
  }

  // Människorna just nu: en komet per promenad, en ljusprick per besökare i pelaren
  people(t, speed, night) {
    const D = this.dots, day = this.day; let n = 0;
    const near = Math.max(0.42, Math.min(1, this.cam.dist / 850)), dot = (x, y, z, s, c, a) => { if (n >= 59990) return; const o = n++ * 8; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = s * near; D[o + 4] = c[0]; D[o + 5] = c[1]; D[o + 6] = c[2]; D[o + 7] = a; };
    if (night > 0.05) for (const [x, z] of this.lamps) dot(x, 5, z, 5.2, [1, 0.6, 0.26], 0.34 * night);
    if (!day) return n;
    const { legs, stays, slot, owner, walks, L, seg } = day, occ = day.occ.fill(0), back = Math.max(9, Math.min(150, speed * 78 * 0.16)) / TAIL;
    for (let i = 0; i < L; i++) {
      const a = legs[i * 6], b = legs[i * 6 + 1]; if (t < a || t > b) continue;
      const w = walks[i], c = SEGMENTS[seg[legs[i * 6 + 2]]].color, off = ((legs[i * 6 + 2] * 37) % 11) / 11 - 0.5; let d = ((t - a) / (b - a)) * w.total, k = 0;
      let hi = w.len.length - 1, lo = 0; while (lo < hi) { const m = (lo + hi) >> 1; if (w.len[m] < d) lo = m + 1; else hi = m; } k = Math.max(1, lo);
      for (let q = 0; q < TAIL; q++) { while (k > 1 && w.len[k - 1] > d) k--; const l = w.len[k] - w.len[k - 1] || 1, s = Math.max(0, (d - w.len[k - 1]) / l), x0 = w.pts[2 * k - 2], y0 = w.pts[2 * k - 1], dx = w.pts[2 * k] - x0, dy = w.pts[2 * k + 1] - y0; const x = x0 + dx * s + (-dy / l) * off * 3.4, y = y0 + dy * s + (dx / l) * off * 3.4; if (x * x + y * y < this.rim * this.rim) dot(x, 2, -y, q ? 4.6 - q * 0.42 : 6.4, c, q ? 0.5 * (1 - q / TAIL) : 1); d -= back; if (d <= 0) break; }
    }
    for (let i = 0; i < day.n; i++) {
      const a = stays[i * 4], b = stays[i * 4 + 1]; if (t < a || t > b) continue;
      const m = owner[stays[i * 4 + 3]]; if (m < 0) continue;
      const M = this.modules[m]; occ[m]++;
      if (Math.hypot(M.px, M.pz) > this.rim) continue;
      const k = slot[i], ring = Math.floor(k / 7), rise = Math.min(1, (t - a) / 0.05) * Math.min(1, (b - t) / 0.04), ang = (k % 7) * 0.8976 + ring * 0.42 + this.time * 0.25, r = 3.6 * (0.4 + 0.6 * rise);
      dot(M.px + Math.cos(ang) * r, (M.top + 3 + ring * 3.1) * rise + 2 * (1 - rise), M.pz + Math.sin(ang) * r, 4.3, SEGMENTS[seg[stays[i * 4 + 2]]].color, 0.35 + 0.6 * rise);
    }
    // modulens lampa: tänd när det är öppet
    for (const m of this.modules) { if (!m.k || Math.hypot(m.px, m.pz) > this.rim) continue; const on = this.isOpen(m, t), hot = m.id === this.hover || m.id === this.selected; dot(m.px, m.top, m.pz, hot ? 15 : m.dead ? 11 : m.added || m.changed ? 10 : on ? 6.5 : 3, m.off ? [1, 0.05, 0.05] : m.glow, hot || m.dead ? 1 : on ? 0.95 : 0.3); }
    return n;
  }
  isOpen(m, t) { const h = m.hours?.[this.dayType ?? 0]; return !m.off && !!h && t >= h[0] && t < h[1]; }

  render(t, now, dt, speed) {
    const gl = this.gl, P = this.P; if (!this.city) return;
    this.time = now; this.resize(); const VP = this.camera(dt), l = this.light(t), hr = ((t % 24) + 24) % 24;
    // skuggorna
    const SM = mul(ortho(this.rim * 1.08, 100, 3600), lookAt(l.dir.map((v) => v * 1800), [0, 0, 0], [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB); gl.viewport(0, 0, 4096, 4096); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.useProgram(P.depth.p); P.depth.set({ uVP: SM }); gl.bindVertexArray(this.housesDepth); gl.drawArrays(gl.TRIANGLES, 0, this.houses.count); if (this.cableMesh.count) { gl.bindVertexArray(this.cableDepth); gl.drawArrays(gl.TRIANGLES, 0, this.cableMesh.count); }
    gl.useProgram(P.treeDepth.p); P.treeDepth.set({ uVP: SM }); gl.bindVertexArray(this.treesDepth.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.trees.count, this.trees.n); gl.disable(gl.POLYGON_OFFSET_FILL);

    const n = this.people(t, speed, l.night), U = { uVP: VP, uSun: l.dir, uSunCol: l.sun, uSkyCol: l.sky, uGroundCol: l.ground, uFog: l.fog, uEye: this.eye, uShadowM: SM, uShadow: this.shadow, uNight: l.night, uSnow: l.snow, uWet: l.wet, uTime: now, uRim: this.rim, uHour: hr };
    // skyltfönstren lyser i den öppna modulens färg, starkare ju fler som är där
    const G = this.glowData.fill(0);
    this.modules.forEach((m, i) => { if (m.house < 0 || !m.k || !this.isOpen(m, t)) return; const o = m.house * 4, f = Math.min(1, (this.day?.occ[i] ?? 0) / 12), a = 0.35 + 0.65 * f, s = G[o + 3] + a; for (let c = 0; c < 3; c++) G[o + c] = (G[o + c] * G[o + 3] + m.glow[c] * a) / s; G[o + 3] = Math.min(1.1, s); });
    gl.bindTexture(gl.TEXTURE_2D, this.glowTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ...this.glowSize, gl.RGBA, gl.FLOAT, G);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fb); gl.viewport(0, 0, this.w, this.h); gl.clearColor(...l.fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const draw = (prog, m, extra, inst) => { gl.useProgram(prog.p); prog.set({ ...U, ...extra }); gl.bindVertexArray(m.vao); if (inst) gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, inst); else gl.drawArrays(gl.TRIANGLES, 0, m.count); };
    this.plateMesh.count = 6; draw(P.plate, this.plateMesh, { uY: -62, uSize: this.plateSize, uInk: this.inkTex });
    draw(P.ground, this.ground); draw(P.house, this.houses, { uGlow: this.glowTex });
    const [la, lb] = LEAVES[(this.world?.month ?? 10) - 1]; draw(P.tree, this.trees, { uLeafA: la, uLeafB: lb }, this.trees.n);
    if (this.cableMesh.count) { this.cables.forEach((c, i) => { const col = rgb(SIGNAL[{ ut: 'folk', oppet: 'grind', trangsel: 'cv' }[c.ap]]), a = this.byId.get(c.a), k = { ut: 0, oppet: 1, trangsel: 2 }[c.ap], ai = this.modules.indexOf(a), lvl = k === 0 ? Math.min(0.98, (c.use ?? 0)) : k === 1 ? (this.isOpen(a, t) ? 0.95 : 0) : Math.min(0.98, ((this.day?.occ[ai] ?? 0) * (this.weight ?? 6)) / Math.max(8, a.cap ?? 40)); this.cableCol.set([...col, k + lvl], i * 4); }); draw(P.cable, this.cableMesh, { uCol: this.cableCol, uThin: 1 - Math.min(1, Math.max(0, (this.cam.dist - 180) / 700)) }); }
    this.leds(hr); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    this.ledMesh.count = 6; draw(P.led, this.ledMesh, { uY: -60, uR: this.rim + 70 }, 288);
    if (this.day) draw(P.flow, this.flowMesh, { uFlow: this.flowTex, uGain: this.flowGain });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dotMesh.buffers[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dots, 0, n * 8);
    gl.useProgram(P.dot.p); P.dot.set({ uVP: VP, uPx: this.px, uNight: l.night }); gl.bindVertexArray(this.dotMesh.vao); gl.drawArrays(gl.POINTS, 0, n);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // glöden
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat.fb); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindVertexArray(this.quad); gl.useProgram(P.down.p);
    let src = this.flat; this.mips.forEach((m, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h); P.down.set({ uTex: src.tex, uStep: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3); src = m; });
    gl.useProgram(P.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i - 1], s = this.mips[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h); P.up.set({ uTex: s.tex, uStep: [1 / s.w, 1 / s.h], uAmt: 0.75 }); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.useProgram(P.final.p); P.final.set({ uTex: this.flat.tex, uBloom: this.mips[0].tex, uTime: now % 10, uAsp: this.w / this.h, uExp: mix(1.0, 1.25, l.night) }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.labels(t);
  }

  // Dygnet runt kanten: hur många som är i centrum varje tio minuter, med dagens läge som svag skugga
  leds(hr) {
    const d = this.ledData, day = this.day, at = Math.floor(hr * 6) % 144;
    for (let i = 0; i < 144; i++) { const slot = i - 30 < 0 ? i + 114 : i - 30, v = day && slot < SLOTS ? day.presence[slot] / this.peak : 0, b = day?.base && slot < SLOTS ? day.base[slot] / this.peak : 0, a = ((i + 0.5) / 144) * Math.PI * 2; d.set([a, 3 + 142 * b, 0, 0], i * 4); d.set([a, 3 + 142 * v, v, i === at ? 1 : 0], (144 + i) * 4); if (i === at) d[(144 + i) * 4 + 1] = Math.max(60, 3 + 142 * v); }
    for (let i = 0; i < 144; i++) d[i * 4 + 2] = -0.9;
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.ledMesh.buffers[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
  }

  // ── namnen ──
  screen(p) { const q = project(this.VP, p); return q[2] > 0 ? [((q[0] + 1) / 2) * this.canvas.clientWidth, ((1 - q[1]) / 2) * this.canvas.clientHeight, q[2]] : null; }
  labels(t) {
    const g = this.ink; g.setTransform(this.od, 0, 0, this.od, 0, 0); g.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const show = [], many = this.quiet ? 0 : this.cam.dist > 1300 ? 9 : this.cam.dist > 700 ? 18 : 34, wired = new Set(this.cables.flatMap((c) => [c.a, c.b]));
    this.modules.forEach((m, i) => { if (!m.k || Math.hypot(m.px, m.pz) > this.rim) return; const n = this.day?.occ[i] ?? 0, must = m.id === this.hover || m.id === this.selected; const s = this.screen([m.px, m.top + 6 + Math.floor(n / 7) * 3.1, m.pz]); m.sx = s; if (!s) return; show.push([must ? 1e6 : (m.added || m.changed || wired.has(m.id) ? 500 : 0) + n * (m.family === 'trafik' ? 0 : 1) + (m.kind === 'station' ? 60 : 0), m, s, n, must]); });
    show.sort((a, b) => b[0] - a[0]); const taken = []; let k = 0;
    g.textBaseline = 'middle';
    for (const [rank, m, [x, y], n, must] of show) { if (k >= many && !must) break; if (rank < 1) break; g.font = `600 ${must ? 13 : 11.5}px Inter, -apple-system, sans-serif`; const count = n ? ` ${Math.round(n * (this.weight ?? 1))}` : '', w = g.measureText(m.name + count).width + 18, X = x + 9, Y = y - 12; if (x < 0 || y < 0 || x > this.canvas.clientWidth || y > this.canvas.clientHeight) continue; if (!must && taken.some((q) => X < q[0] + q[2] && X + w > q[0] && Math.abs(Y - q[1]) < 19)) continue; taken.push([X, Y, w]); k++;
      g.fillStyle = must ? 'rgba(12,13,16,.94)' : 'rgba(12,13,16,.68)'; g.beginPath(); g.roundRect(X, Y - 9.5, w, 19, 3); g.fill(); const c = m.glow.map((v) => Math.round(255 * Math.min(1, v) ** 0.6)); g.fillStyle = `rgb(${c})`; g.fillRect(X, Y - 9.5, 2.5, 19); g.fillStyle = m.off ? '#ff7a7a' : '#f0f1f4'; g.fillText(m.name, X + 8, Y + 0.5); if (count) { g.fillStyle = `rgb(${c})`; g.fillText(count, X + 8 + g.measureText(m.name).width, Y + 0.5); } }
  }

  pick(x, y) { let best = null, d = 20 * 20; for (const m of this.modules) { if (!m.k || !m.sx) continue; const p = this.screen([m.px, m.top, m.pz]); if (!p) continue; const top = m.sx, l = Math.max(1, p[1] - top[1]), yy = Math.max(top[1], Math.min(p[1], y)), xx = p[0] + ((top[0] - p[0]) * (p[1] - yy)) / l, e = (xx - x) ** 2 + (yy - y) ** 2; if (e < d) { d = e; best = m; } } return best; }
  // Var på marken pekar musen?
  groundAt(x, y) { const nx = (x / this.canvas.clientWidth) * 2 - 1, ny = 1 - (y / this.canvas.clientHeight) * 2, m = this.VP; const a = m[0] - nx * m[3], b = m[8] - nx * m[11], c = m[12] - nx * m[15], d = m[1] - ny * m[3], e = m[9] - ny * m[11], f = m[13] - ny * m[15], det = a * e - b * d; return Math.abs(det) < 1e-9 ? null : { x: (b * f - c * e) / det, y: -((c * d - a * f) / det) }; }
  fly(m, dist = 420) { Object.assign(this.goal, { x: m.px ?? m.x, z: m.pz ?? -m.y, dist }); this.spin = false; }
}
