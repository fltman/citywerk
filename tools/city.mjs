// node tools/city.mjs "Vällingby" [lat lon] [radie]: hämtar stadsdelen från OpenStreetMap och sparar den i data/districts
import { fetchCity } from '../src/city/fetch.mjs';
const [name, lat, lon, r] = process.argv.slice(2);
if (!name) { console.error('Ange en stadsdel, t.ex. npm run city -- "Skärholmen, Stockholm"'); process.exit(1); }
const city = await fetchCity(name, { lat: +lat || undefined, lon: +lon || undefined, r: +r || undefined, fresh: true });
console.log(`${city.name}: ${city.buildings.length} hus, ${city.modules.length} moduler, ${city.nodes.length} noder, ${city.trees.length} träd → data/districts/${city.slug}/city.json`);
