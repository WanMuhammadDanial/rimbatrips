/** Made-up tours for a made-up company. Dates are always in the future, counted from today. */
import { key, listing } from '../services/src/lib/db.ts';
import { today } from '../services/src/lib/validate.ts';

const tours = [
  { id: 'kinabalu', name: 'Mount Kinabalu climb', summary: 'Two days, one night, sunrise at the summit.', price: 1200, capacity: 8 },
  { id: 'sipadan', name: 'Sipadan dive day', summary: 'Three dives with turtles and barracuda.', price: 850, capacity: 3 },
  { id: 'kinabatangan', name: 'Kinabatangan river cruise', summary: 'Look for pygmy elephants from the boat.', price: 420, capacity: 12 },
  { id: 'kundasang', name: 'Kundasang farm day', summary: 'Cool air, cows and the mountain view.', price: 180, capacity: 20 },
];
export const dayFromNow = (days: number) => new Date(Date.parse(today()) + days * 86_400_000).toISOString().slice(0, 10);

export const seedItems = () => tours.flatMap(({ capacity, ...t }) => [
  { ...key.tour(t.id), type: 'TOUR', ...t, listPk: listing.tours, listSk: t.name },
  ...[7, 14, 21, 28].map((d) => ({ ...key.date(t.id, dayFromNow(d)), type: 'DATE', date: dayFromNow(d), left: capacity, capacity })),
]);
