#!/usr/bin/env node
/**
 * Import script: loads a pre-generated insights JSON file into the database.
 * Use this to seed a fresh database without needing Ollama.
 *
 * Usage:
 *   docker compose exec backend node scripts/import-insights.js insights.json
 *   IMPORT_FILE=insights.json docker compose exec backend node scripts/import-insights.js
 */

import { readFileSync } from 'fs';
import pgClient from '../src/clients/pgClient.js';

const filePath = process.argv[2] || process.env.IMPORT_FILE;

if (!filePath) {
  console.error('Usage: node scripts/import-insights.js <path-to-insights.json>');
  process.exit(1);
}

async function importRecords(records) {
  let inserted = 0;
  let updated = 0;
  let errors = 0;

  for (const record of records) {
    const { place_id, preference_tag, dynamic_tags, short_description, pro_tips, crowd_vibe_guess } = record;

    if (!place_id || !preference_tag) {
      process.stderr.write(`\n[SKIP] Missing place_id or preference_tag: ${JSON.stringify(record).substring(0, 80)}\n`);
      errors++;
      continue;
    }

    try {
      const result = await pgClient.query(
        `INSERT INTO ai_insights_cache
           (place_id, preference_tag, dynamic_tags, short_description, pro_tips, crowd_vibe_guess)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (place_id, preference_tag) DO UPDATE SET
           dynamic_tags = EXCLUDED.dynamic_tags,
           short_description = EXCLUDED.short_description,
           pro_tips = EXCLUDED.pro_tips,
           crowd_vibe_guess = EXCLUDED.crowd_vibe_guess,
           updated_at = NOW()
         RETURNING (xmax = 0) AS inserted`,
        [place_id, preference_tag, dynamic_tags, short_description, pro_tips, crowd_vibe_guess]
      );

      if (result.rows[0]?.inserted) {
        inserted++;
      } else {
        updated++;
      }
      process.stdout.write('+');
    } catch (err) {
      process.stderr.write(`\n[ERROR] place=${place_id} tag=${preference_tag}: ${err.message}\n`);
      errors++;
    }
  }

  return { inserted, updated, errors };
}

async function main() {
  console.log(`[import-insights] Reading ${filePath}...`);

  let records;
  try {
    records = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`[ERROR] Failed to read/parse file: ${err.message}`);
    process.exit(1);
  }

  if (!Array.isArray(records)) {
    console.error('[ERROR] JSON file must contain an array of records');
    process.exit(1);
  }

  console.log(`Found ${records.length} records to import\n`);

  const { inserted, updated, errors } = await importRecords(records);

  console.log(`\n\nDone.`);
  console.log(`  Inserted: ${inserted}`);
  console.log(`  Updated:  ${updated}`);
  console.log(`  Errors:   ${errors}`);

  process.exit(errors > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
