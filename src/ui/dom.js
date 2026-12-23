export const $ = (id) => document.getElementById(id);
export function el(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false)); return e; }
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const nr = (n) => Math.round(n).toLocaleString('sv-SE');
export const pct = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(d).replace('.', ',')} %`;
let timer;
export function toast(text, ms = 3200) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), ms); }
export function tip(html, x, y) { const t = $('tip'); if (!html) { t.classList.add('hidden'); return; } t.innerHTML = html; t.classList.remove('hidden'); const m = t.parentElement.getBoundingClientRect(), b = t.getBoundingClientRect(); t.style.left = `${Math.max(6, Math.min(m.width - b.width - 6, x - m.left + 14))}px`; t.style.top = `${Math.max(6, Math.min(m.height - b.height - 6, y - m.top - b.height - 12 < 6 ? y - m.top + 18 : y - m.top - b.height - 12))}px`; }
// Drar: ger rörelsen sedan start, och släpper när fingret släpper
export function drag(e, move, up) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY; const m = (q) => move(q.clientX - x0, q.clientY - y0, q), u = (q) => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); up?.(q); }; addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u); }
