// OSM:s opening_hours till fyra dagstyper: vardag (tisdag), fredag, lördag, söndag. En öppen tid per dag:
// första öppning till sista stängning. Det som inte går att läsa ger null, och då gäller typens vanliga tider.
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const PICK = [1, 4, 5, 6];

export function parseHours(text) {
  if (!text) return null;
  if (/24\/7/.test(text)) return PICK.map(() => [0, 24]);
  const week = Array(7).fill(null);
  let days = null, read = false;
  // "Mo-Th 08:00-24:00, Fr 08:00-01:00" skiljer med komma, "Mo, We 10:00-20:00" listar dagar med komma
  for (const part of text.split(/;|,(?=\s*(?:Mo|Tu|We|Th|Fr|Sa|Su)[^;]*?\d)/)) {
    const names = [...part.matchAll(/(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?/g)];
    const now = [];
    for (const [, a, b] of names) {
      const i = WEEK.indexOf(a), j = b ? WEEK.indexOf(b) : i;
      for (let d = i; ; d = (d + 1) % 7) { now.push(d); if (d === j) break; }
    }
    const spans = [...part.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].map(([, a, b, c, d]) => {
      const from = +a + b / 60;
      let to = +c + d / 60;
      if (to <= from) to += 24;
      return [from, to];
    });
    if (!spans.length) {
      if (/off|closed/.test(part)) { for (const d of now) week[d] = null; read = true; }
      else if (now.length) days = [...(days ?? []), ...now];   // "Mo, We 10-20": Mo väntar på sin tid
      continue;
    }
    const target = [...(days ?? []), ...now];
    days = null;
    const span = [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))];
    for (const d of target.length ? target : [0, 1, 2, 3, 4, 5, 6]) week[d] = span;
    read = true;
  }
  return read ? PICK.map((d) => week[d]) : null;
}
