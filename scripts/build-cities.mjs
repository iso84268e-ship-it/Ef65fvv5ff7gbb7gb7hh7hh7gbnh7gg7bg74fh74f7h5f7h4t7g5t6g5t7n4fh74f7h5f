#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ct = require('city-timezones');

function inferMethod(iso2, tz) {
  if (iso2 === 'EG' || iso2 === 'SD' || iso2 === 'LY') return 'Egyptian';
  if (iso2 === 'SA' || iso2 === 'YE' || iso2 === 'OM') return 'UmmAlQura';
  if (iso2 === 'AE') return 'Dubai';
  if (iso2 === 'KW') return 'Kuwait';
  if (iso2 === 'QA' || iso2 === 'BH') return 'Qatar';
  if (iso2 === 'PK' || iso2 === 'IN' || iso2 === 'BD' || iso2 === 'AF') return 'Karachi';
  if (tz?.startsWith('America/')) return 'NorthAmerica';
  return 'MuslimWorldLeague';
}

const sorted = [...ct.cityMapping]
  .filter((c) => c.city && c.timezone && Number.isFinite(c.lat) && Number.isFinite(c.lng))
  .sort((a, b) => (b.pop || 0) - (a.pop || 0))
  .slice(0, 5000);

const tuples = sorted.map((c) => [
  c.city,
  c.country || c.iso2 || '',
  Number(c.lat.toFixed(4)),
  Number(c.lng.toFixed(4)),
  inferMethod(c.iso2, c.timezone),
  c.timezone,
]);

const outPath = path.resolve(process.cwd(), 'src/data/worldCities.json');
fs.writeFileSync(outPath, JSON.stringify(tuples), 'utf8');
const kb = (fs.statSync(outPath).size / 1024).toFixed(2);
console.log(JSON.stringify({ citiesWritten: tuples.length, fileSizeKb: Number(kb) }));
