// Solens gång för platsen och månaden (den 15:e), i svensk klocktid.
export function sunAt(lat, lon, month, hour) {
  const day = 15 + (month - 1) * 30.4, rad = Math.PI / 180;
  const b = ((day - 81) * 2 * Math.PI) / 364, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const dec = 23.45 * Math.sin(b) * rad, zone = month > 3 && month < 11 ? 2 : 1;
  const solar = hour - zone + lon / 15 + eq / 60, ha = (solar - 12) * 15 * rad, la = lat * rad;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha));   // från norr, österut
  return { alt, az };
}
export function sunset(lat, lon, month) {
  for (let h = 12; h < 27; h += 1 / 12) if (sunAt(lat, lon, month, h).alt < -0.0145) return h;
  return 27;
}
// 0 i dagsljus, 1 när det är mörkt på riktigt (solen 8° under horisonten)
export const darkness = (alt) => Math.max(0, Math.min(1, (0.02 - alt) / 0.16));
export const TEMP = [-2, -2, 2, 7, 12, 17, 19, 18, 13, 8, 3, 0];   // medeltemperatur, Mälardalen
