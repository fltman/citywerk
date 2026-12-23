// Vad en verksamhet är som modul: vilka behov den svarar mot och var rattarna står från början.
// Siffrorna är rimliga utgångslägen, inte mätningar. Det som är belagt står i data/evidence.json.

export const NEEDS = ['mat', 'ata', 'fika', 'prylar', 'arende', 'kultur', 'rorelse', 'lek', 'hang'];
export const NEED_LABEL = { mat: 'Handla mat', ata: 'Äta ute', fika: 'Fika', prylar: 'Shoppa', arende: 'Ärenden', kultur: 'Kultur', rorelse: 'Röra på sig', lek: 'Leka', hang: 'Bara vara' };

export const DAYS = ['Vardag', 'Fredag', 'Lördag', 'Söndag'];
export const DAY_SHORT = ['VA', 'FR', 'LÖ', 'SÖ'];
export const DAY_WEIGHT = [4, 1, 1, 1];

// Panelfärger per familj. glow är ljuset i staden, panel är frontplåten i racket.
export const FAMILIES = {
  mat: { label: 'Mat', panel: '#6a7040', ink: '#fff', glow: [1.0, 0.72, 0.25] },
  krog: { label: 'Krog & kafé', panel: '#c9581a', ink: '#fff', glow: [1.0, 0.42, 0.18] },
  handel: { label: 'Handel', panel: '#c3c6cb', ink: '#15161a', glow: [0.42, 0.72, 1.0] },
  service: { label: 'Service & vård', panel: '#8d949e', ink: '#15161a', glow: [0.75, 0.84, 1.0] },
  kultur: { label: 'Kultur', panel: '#8c1f2d', ink: '#fff', glow: [1.0, 0.25, 0.42] },
  rorelse: { label: 'Rörelse', panel: '#1d6b63', ink: '#fff', glow: [0.2, 0.95, 0.72] },
  skola: { label: 'Skola & jobb', panel: '#2a4f86', ink: '#fff', glow: [0.45, 0.55, 1.0] },
  plats: { label: 'Plats', panel: '#3f5a2c', ink: '#fff', glow: [0.62, 0.95, 0.35] },
  event: { label: 'Händelse', panel: '#5b2f86', ink: '#fff', glow: [0.82, 0.4, 1.0] },
  trafik: { label: 'Trafik', panel: '#26282d', ink: '#fff', glow: [0.95, 0.93, 0.85] },
  tid: { label: 'Tid', panel: '#1b1c20', ink: '#ffae2c', glow: [1.0, 0.8, 0.4] },
};

const S = [10, 19], L = [10, 17], N = null;
const shop = [S, S, [10, 17], [11, 17]];
const k = (label, family, needs, o) => ({ label, family, needs, drag: 1, cap: 30, dwell: 15, spend: 0, social: 0.1, cost: 300, hours: shop, comfort: 0, light: 0, ...o });

// drag: dragningskraft (1 = en vanlig butik). cap: hur många som ryms. dwell: minuter. spend: kr per besök.
// social: hur stor del av tiden där som är med andra. cost: kr per öppen timme (personal + lokal, antagande).
export const KINDS = {
  livs: k('Matbutik', 'mat', { mat: 1 }, { drag: 5, cap: 160, dwell: 20, spend: 260, cost: 2600, hours: [[8, 22], [8, 22], [8, 22], [8, 22]] }),
  narlivs: k('Närlivs', 'mat', { mat: 0.45, fika: 0.15 }, { drag: 0.8, cap: 15, dwell: 5, spend: 70, cost: 260, hours: [[8, 21], [8, 22], [9, 21], [9, 21]] }),
  kiosk: k('Kiosk', 'mat', { mat: 0.2, fika: 0.4, arende: 0.2 }, { drag: 1.1, cap: 14, dwell: 4, spend: 55, cost: 260, hours: [[6, 21], [6, 22], [8, 21], [9, 20]] }),
  kafe: k('Kafé', 'krog', { fika: 1, hang: 0.35, ata: 0.25 }, { drag: 1.8, cap: 45, dwell: 38, spend: 75, social: 0.7, cost: 520, hours: [[7, 19], [7, 19], [9, 18], [10, 18]] }),
  restaurang: k('Restaurang', 'krog', { ata: 1, hang: 0.2 }, { drag: 1.7, cap: 55, dwell: 55, spend: 190, social: 0.85, cost: 1000, hours: [[11, 21], [11, 22], [12, 22], [12, 21]] }),
  snabbmat: k('Snabbmat', 'krog', { ata: 0.8, fika: 0.2, hang: 0.15 }, { drag: 1.6, cap: 40, dwell: 20, spend: 105, social: 0.5, cost: 560, hours: [[10, 21], [10, 23], [11, 23], [11, 21]] }),
  pub: k('Pub', 'krog', { ata: 0.4, hang: 0.7 }, { drag: 1.3, cap: 60, dwell: 85, spend: 210, social: 0.95, cost: 800, hours: [[15, 23], [15, 25], [13, 25], [13, 22]] }),
  mode: k('Kläder & skor', 'handel', { prylar: 1 }, { drag: 1.2, cap: 40, dwell: 14, spend: 145, cost: 620 }),
  butik: k('Butik', 'handel', { prylar: 0.75, arende: 0.2 }, { drag: 1.0, cap: 25, dwell: 11, spend: 120, cost: 420 }),
  varuhus: k('Varuhus', 'handel', { prylar: 1, arende: 0.15 }, { drag: 3, cap: 160, dwell: 22, spend: 190, cost: 2600 }),
  bil: k('Bil & verkstad', 'service', { arende: 0.35 }, { drag: 0.3, cap: 10, dwell: 25, spend: 500, cost: 700, hours: [[7, 17], [7, 17], N, N] }),
  apotek: k('Apotek', 'service', { arende: 1, prylar: 0.2 }, { drag: 1.9, cap: 30, dwell: 9, spend: 160, cost: 560 }),
  frisor: k('Frisör & skönhet', 'service', { arende: 0.5 }, { drag: 0.45, cap: 6, dwell: 42, spend: 390, social: 0.5, cost: 330 }),
  tjanst: k('Tjänst', 'service', { arende: 0.7 }, { drag: 0.7, cap: 14, dwell: 14, spend: 140, cost: 380, hours: [[10, 18], [10, 18], [10, 15], N] }),
  vard: k('Vård', 'service', { arende: 0.9 }, { drag: 1.1, cap: 45, dwell: 38, spend: 0, social: 0.15, cost: 0, hours: [[8, 17], [8, 17], N, N] }),
  systembolag: k('Systembolag', 'mat', { arende: 0.5, mat: 0.4 }, { drag: 2.4, cap: 45, dwell: 9, spend: 270, cost: 900, hours: [[10, 19], [10, 19], [10, 15], N] }),
  bibliotek: k('Bibliotek', 'kultur', { kultur: 0.9, hang: 0.9, lek: 0.35, arende: 0.15 }, { drag: 2.6, cap: 130, dwell: 42, social: 0.45, cost: 1100, comfort: 0.15, hours: [[10, 19], [10, 17], [11, 16], [11, 16]] }),
  kultur: k('Kulturhus', 'kultur', { kultur: 1, hang: 0.4 }, { drag: 1.3, cap: 140, dwell: 80, spend: 60, social: 0.8, cost: 900, hours: [[12, 20], [12, 21], [11, 18], [11, 17]] }),
  bio: k('Bio', 'kultur', { kultur: 1.2, hang: 0.2 }, { drag: 1.7, cap: 320, dwell: 135, spend: 150, social: 0.6, cost: 1900, hours: [[16, 23], [15, 24], [11, 24], [11, 22]] }),
  tro: k('Församling', 'kultur', { hang: 0.35, kultur: 0.3 }, { drag: 0.6, cap: 90, dwell: 70, social: 0.9, cost: 0, hours: [[10, 15], [10, 15], N, [10, 14]] }),
  traning: k('Gym', 'rorelse', { rorelse: 1 }, { drag: 2.0, cap: 90, dwell: 62, spend: 45, social: 0.3, cost: 620, hours: [[6, 22], [6, 21], [8, 18], [9, 20]] }),
  bad: k('Sim- & idrottshall', 'rorelse', { rorelse: 1.1, lek: 0.7 }, { drag: 2.6, cap: 200, dwell: 80, spend: 60, social: 0.6, cost: 2400, hours: [[6.5, 21], [12, 20], [10, 16], [10, 16]] }),
  lekplats: k('Lekplats', 'plats', { lek: 1, hang: 0.3 }, { drag: 1.0, cap: 60, dwell: 45, social: 0.8, cost: 0, comfort: 0.1, hours: [[7, 21], [7, 21], [7, 21], [7, 21]] }),
  park: k('Park', 'plats', { hang: 0.6, rorelse: 0.4, lek: 0.3 }, { drag: 0.7, cap: 300, dwell: 30, social: 0.4, cost: 0, comfort: 0.2, hours: [[5, 24], [5, 24], [5, 24], [5, 24]] }),
  skola: k('Skola', 'skola', {}, { drag: 0, cap: 600, dwell: 360, social: 0.8, cost: 0, hours: [[8, 16], [8, 15], N, N] }),
  kontor: k('Kontor', 'skola', {}, { drag: 0, cap: 100, dwell: 480, cost: 0, hours: [[7, 18], [7, 17], N, N] }),
  station: k('Station', 'trafik', {}, { drag: 0, cap: 2000, dwell: 0, cost: 0, hours: [[5, 25], [5, 27], [5, 27], [5, 25]] }),
  buss: k('Busshållplats', 'trafik', {}, { drag: 0, cap: 200, dwell: 0, cost: 0, hours: [[5, 25], [5, 26], [6, 26], [6, 24]] }),
  parkering: k('Parkering', 'trafik', {}, { drag: 0, cap: 80, dwell: 0, cost: 0, price: 15, hours: [[0, 24], [0, 24], [0, 24], [0, 24]] }),

  // Det som inte finns på kartan än: moduler att koppla in
  marknad: k('Torgmarknad', 'event', { mat: 0.7, fika: 0.5, hang: 0.6, prylar: 0.3 }, { drag: 3.2, cap: 350, dwell: 32, spend: 110, social: 0.7, cost: 1500, comfort: 0.2, hours: [N, N, [10, 15], N], add: 'torg' }),
  scen: k('Öppen scen', 'event', { kultur: 1, hang: 0.9 }, { drag: 2.6, cap: 400, dwell: 55, social: 0.9, cost: 1800, comfort: 0.15, light: 0.4, hours: [N, [18, 21], [15, 19], N], add: 'torg' }),
  utebio: k('Utebio', 'event', { kultur: 1, hang: 1 }, { drag: 2.8, cap: 260, dwell: 115, social: 0.85, cost: 1700, light: 0.5, hours: [N, [20, 23], [20, 23], N], add: 'torg' }),
  ljusrum: k('Ljusinstallation', 'plats', { hang: 0.7, kultur: 0.5, lek: 0.4 }, { drag: 1.5, cap: 200, dwell: 18, social: 0.6, cost: 160, light: 1, comfort: 0.2, hours: [[16, 23], [16, 24], [16, 24], [16, 23]], add: 'torg' }),
  sittplats: k('Sittplatser & grönt', 'plats', { hang: 0.9, fika: 0.2 }, { drag: 1.2, cap: 80, dwell: 26, social: 0.6, cost: 25, comfort: 0.8, hours: [[6, 23], [6, 24], [6, 24], [6, 23]], add: 'torg' }),
  vardagsrum: k('Vardagsrum', 'plats', { hang: 1.2, fika: 0.4, lek: 0.4, kultur: 0.3 }, { drag: 1.9, cap: 70, dwell: 60, spend: 15, social: 0.9, cost: 330, comfort: 0.3, hours: [[10, 21], [10, 22], [10, 21], [10, 20]], add: 'lokal' }),
  verkstad: k('Fixarverkstad', 'kultur', { arende: 0.6, kultur: 0.6, hang: 0.4 }, { drag: 1.4, cap: 35, dwell: 65, spend: 60, social: 0.85, cost: 380, hours: [[12, 20], [12, 18], [10, 16], N], add: 'lokal' }),
  spel: k('Spelhall', 'kultur', { hang: 1, kultur: 0.6, lek: 0.3 }, { drag: 1.6, cap: 80, dwell: 90, spend: 70, social: 0.9, cost: 480, hours: [[14, 22], [14, 24], [12, 24], [12, 21]], add: 'lokal' }),
  matsal: k('Matsal med många kök', 'krog', { ata: 1.2, fika: 0.5, hang: 0.5 }, { drag: 3.0, cap: 180, dwell: 52, spend: 135, social: 0.9, cost: 2000, comfort: 0.1, hours: [[11, 21], [11, 23], [11, 23], [11, 20]], add: 'lokal' }),
  dansgolv: k('Dansgolv för alla', 'rorelse', { rorelse: 0.9, hang: 0.7, kultur: 0.5 }, { drag: 1.5, cap: 120, dwell: 70, spend: 30, social: 0.95, cost: 420, hours: [[17, 21], [17, 23], [14, 23], [14, 19]], add: 'lokal' }),
  klatter: k('Klätterrum', 'rorelse', { rorelse: 1, lek: 0.9 }, { drag: 1.8, cap: 70, dwell: 75, spend: 110, social: 0.7, cost: 620, hours: [[12, 22], [12, 21], [10, 19], [10, 19]], add: 'lokal' }),
  bastu: k('Torgbastu', 'rorelse', { rorelse: 0.6, hang: 1 }, { drag: 1.5, cap: 30, dwell: 75, spend: 95, social: 0.95, cost: 350, light: 0.3, hours: [[16, 22], [16, 23], [11, 22], [11, 21]], add: 'torg' }),
  jobbrum: k('Jobbrum', 'skola', { arende: 0.4, hang: 0.6, fika: 0.2 }, { drag: 1.2, cap: 60, dwell: 170, spend: 60, social: 0.4, cost: 300, hours: [[7, 19], [7, 17], N, N], add: 'lokal' }),
  paket: k('Paket & retur', 'service', { arende: 1 }, { drag: 1.8, cap: 20, dwell: 5, spend: 15, cost: 160, hours: [[7, 22], [7, 22], [8, 21], [8, 21]], add: 'lokal' }),
  skift: k('Skiftlokal', 'tid', {}, { drag: 1.6, cap: 50, dwell: 40, social: 0.6, cost: 420, hours: [[7, 23], [7, 24], [9, 24], [9, 21]], add: 'lokal', steps: ['kafe', 'jobbrum', 'verkstad', 'pub'] }),
  skymning: k('Skymning', 'tid', {}, { drag: 0, cap: 1, dwell: 0, cost: 0, hours: [N, N, N, N], clock: 'skymning' }),
};

// Vad ett skift kan vara, och när varje steg börjar
export const SHIFT_KINDS = ['kafe', 'jobbrum', 'verkstad', 'vardagsrum', 'restaurang', 'pub', 'spel', 'dansgolv', 'traning', 'paket', 'butik'];
export const SHIFT_AT = [0, 11, 15, 18.5, 30];

const by = (value, table) => table[value];
const SHOP = {
  supermarket: 'livs', convenience: 'narlivs', greengrocer: 'narlivs', deli: 'narlivs', butcher: 'narlivs', bakery: 'kafe', pastry: 'kafe', ice_cream: 'kafe', confectionery: 'kiosk', coffee: 'kafe',
  kiosk: 'kiosk', newsagent: 'kiosk', tobacco: 'kiosk', lottery: 'kiosk', clothes: 'mode', shoes: 'mode', fashion_accessories: 'mode', boutique: 'mode', bag: 'mode', jewelry: 'mode', watches: 'mode',
  department_store: 'varuhus', mall: null, chemist: 'butik', cosmetics: 'butik', perfumery: 'butik', alcohol: 'systembolag',
  hairdresser: 'frisor', beauty: 'frisor', massage: 'frisor', tattoo: 'frisor', car: 'bil', car_repair: 'bil', tyres: 'bil', car_parts: 'bil', storage_rental: null, energy_supplier: null, trade: 'bil', wholesale: 'bil',
  optician: 'tjanst', shoe_repair: 'tjanst', tailor: 'tjanst', dry_cleaning: 'tjanst', laundry: 'tjanst', locksmith: 'tjanst', travel_agency: 'tjanst', copyshop: 'tjanst', photo: 'tjanst', money_transfer: 'tjanst', funeral_directors: 'tjanst', estate_agent: 'tjanst',
  vacant: 'tom', charity: 'butik', second_hand: 'butik',
};
const AMENITY = {
  cafe: 'kafe', ice_cream: 'kafe', restaurant: 'restaurang', fast_food: 'snabbmat', food_court: 'matsal', pub: 'pub', bar: 'pub', nightclub: 'pub',
  pharmacy: 'apotek', clinic: 'vard', doctors: 'vard', dentist: 'vard', hospital: 'vard', veterinary: 'vard', childcare: null, bank: 'tjanst', bureau_de_change: 'tjanst', post_office: 'paket', car_rental: 'bil', car_wash: 'bil', fuel: 'bil',
  library: 'bibliotek', cinema: 'bio', theatre: 'kultur', arts_centre: 'kultur', community_centre: 'kultur', social_centre: 'kultur', music_school: 'kultur', place_of_worship: 'tro',
  school: 'skola', college: 'skola', university: 'skola', marketplace: 'marknad', coworking_space: 'jobbrum',
};
const LEISURE = { fitness_centre: 'traning', sports_centre: 'bad', swimming_pool: null, playground: 'lekplats', park: 'park', dance: 'dansgolv', amusement_arcade: 'spel', bowling_alley: 'spel', fitness_station: 'park', escape_game: 'spel' };

export function kindOf(t) {
  if (t.leisure === 'sports_centre' && !/sim|bad|idrottshall/i.test(t.name ?? '')) return /utegym|plaskdamm|bollplan/i.test(t.name ?? '') ? 'park' : 'traning';
  if (t['disused:shop'] || t['disused:amenity'] || t.shop === 'vacant') return 'tom';
  if (t.shop) return t.shop in SHOP ? by(t.shop, SHOP) : 'butik';
  if (t.amenity in AMENITY) return by(t.amenity, AMENITY);
  if (t.leisure in LEISURE) return by(t.leisure, LEISURE);
  if (t.tourism === 'museum' || t.tourism === 'gallery') return 'kultur';
  if (t.healthcare) return 'vard';
  if (t.office) return 'kontor';
  return null;
}

export const kr = (n) => `${Math.round(n).toLocaleString('sv-SE')} kr`;
export const clock = (h) => { const m = Math.round((((h % 24) + 24) % 24) * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
