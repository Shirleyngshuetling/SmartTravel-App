/**
 * Supported cities for the Explore screen city selector.
 *
 * Each entry carries:
 *   - `name`  : the canonical English name (used as API / context identifier)
 *   - `key`   : the i18n translation key (defined in utils/i18n.js)
 *   - `country`: ISO-style short label, for future grouping / display
 */
const CITIES = [
  { name: 'Nottingham', key: 'city_Nottingham', country: 'UK' },
  { name: 'London', key: 'city_London', country: 'UK' },
  { name: 'Manchester', key: 'city_Manchester', country: 'UK' },
  { name: 'Birmingham', key: 'city_Birmingham', country: 'UK' },
  { name: 'Edinburgh', key: 'city_Edinburgh', country: 'UK' },
  { name: 'Bristol', key: 'city_Bristol', country: 'UK' },
  { name: 'Glasgow', key: 'city_Glasgow', country: 'UK' },
  { name: 'Liverpool', key: 'city_Liverpool', country: 'UK' },
  { name: 'Leeds', key: 'city_Leeds', country: 'UK' },
  { name: 'Cardiff', key: 'city_Cardiff', country: 'UK' },
];

export default CITIES;
