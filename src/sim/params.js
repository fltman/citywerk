// Beteendet i siffror. Varje rad pekar på mekanismen i data/evidence.json som motiverar den.
// kind: 'belagd' = storleken kommer ur forskningen, 'riktning' = forskningen stöder riktningen men
// storleken är vald av oss, 'antagande' = vår gissning, 'kalibrerad' = räknas fram så att platsen stämmer med kända siffror.
export const RULES = {
  distance: { v: 1.9, ev: 'gravity', kind: 'riktning', label: 'Avstånd', what: 'Multiplicerar gruppens motstånd per gångminut' },
  bundle: { v: 0.7, ev: 'linked-trips', kind: 'riktning', label: 'Hela utbudet', what: 'Hur mycket allt som är öppet samtidigt väger när man bestämmer sig för att åka dit' },
  choice: { v: 0.75, ev: 'variety', kind: 'riktning', label: 'Valfrihet', what: 'Nyttan av flera ställen för samma behov' },
  crowd: { v: 0.7, ev: 'social-proof', kind: 'riktning', label: 'Folk drar folk', what: 'Halvfullt lockar mer än tomt' },
  crush: { v: 3, ev: 'social-proof', kind: 'riktning', label: 'Trängsel', what: 'Över 85 % fullt vänder effekten' },
  fear: { v: 1.3, ev: 'evening-safety', kind: 'riktning', label: 'Mörker och tomhet', what: 'Avdrag när det är mörkt och få är ute' },
  eyes: { v: 45, ev: 'evening-safety', kind: 'riktning', label: 'Ögon på gatan', what: 'Så många i närheten gör att rädslan faller till en tredjedel' },
  comfort: { v: 0.35, ev: 'dwell', kind: 'riktning', label: 'Trivsel', what: 'Så mycket längre stannar man där det går att sitta och är grönt' },
  handoff: { v: 3.2, ev: 'linked-trips', kind: 'riktning', label: 'Kabel UT → IN', what: 'Hur starkt en inbjudan från A gör att man går till B' },
  passing: { v: 0.35, ev: 'linked-trips', kind: 'antagande', label: 'Kabel från station och parkering', what: 'Så stor del av inbjudans kraft når den som bara passerar. Det finns ingen mätning att luta sig mot, så talet är försiktigt valt' },
  modulate: { v: 1.4, ev: 'social-proof', kind: 'riktning', label: 'Kabel TRYCK → DRAG', what: 'Hur långt en modul kan styra en annans lockelse' },
  fee: { v: 0.022, ev: 'parking', kind: 'riktning', label: 'P-avgift', what: 'Avdrag per krona för den som kommer med bil' },
  search: { v: 2.4, ev: 'parking', kind: 'riktning', label: 'Leta plats', what: 'Avdrag när parkeringen är mer än 85 % full. Gränsen är en tumregel (Shoup), inget mätresultat' },
  vacancy: { v: 0.6, ev: 'anchor-loss', kind: 'riktning', label: 'Tomma lokaler', what: 'Så mycket sänker tomma skyltfönster lockelsen i grannskapet' },
  reputation: { v: 0.35, ev: 'habit', kind: 'riktning', label: 'Vana', what: 'Att man brukar åka hit gör att man åker hit' },
};
export const rulesOf = (over = {}) => Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, over[k] ?? r.v]));

// Alternativet att stanna hemma, köpa på nätet eller åka någon annanstans, per behov. Högre = svårare att locka hit.
export const ELSEWHERE = { mat: 0.5, ata: 0.35, fika: 0, prylar: 1.0, arende: 0.1, kultur: 0.55, rorelse: 0.35, lek: 0, hang: 0.25 };

// Tröskeln för att alls ta sig iväg, utöver gångtiden i stadsdelen. Med de här värdena faller de boendes besök
// med avståndet ungefär som i den enda mätning vi har (Vällingby 1957, se tools/check.mjs).
export const ACCESS = { home: 2.9, gate: 1.75, car: 1.15, pass: 2.1 };
