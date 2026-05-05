#!/usr/bin/env node
/**
 * Pregeneration script: generates and permanently stores Ollama insights
 * for all places × all 7 preference tags.
 *
 * Run inside the Docker network where ollama:11434 and postgres are reachable:
 *   docker compose exec backend node scripts/pregenerate-insights.js
 *
 * Optional env vars:
 *   PREGEN_CITY_ID      - Only process places in this city UUID
 *   PREGEN_LIMIT        - Max number of places to process (0 = all)
 *   PREGEN_CONCURRENCY  - Parallel tasks (default: 2)
 *   PREGEN_OUTPUT_FILE  - If set, also write generated results to this JSON file
 *                         e.g. PREGEN_OUTPUT_FILE=./insights.json
 *   PREGEN_JSON_ONLY    - If 'true', write to JSON file only, skip DB writes
 *                         Requires PREGEN_OUTPUT_FILE to be set
 */

import { writeFileSync } from 'fs';
import pgClient from '../src/clients/pgClient.js';
import {
  generateLLMContent,
  cacheInsights,
  getNearbyPOIs,
  PREFERENCE_TAG_LABELS
} from '../src/services/aiInsightsService.js';

const ALL_PREFERENCE_TAGS = Object.keys(PREFERENCE_TAG_LABELS);
const CONCURRENCY = parseInt(process.env.PREGEN_CONCURRENCY || '2', 10);
const LIMIT = parseInt(process.env.PREGEN_LIMIT || '0', 10);
const CITY_ID = process.env.PREGEN_CITY_ID || null;
const OUTPUT_FILE = process.env.PREGEN_OUTPUT_FILE || null;
const JSON_ONLY = process.env.PREGEN_JSON_ONLY === 'true';

if (JSON_ONLY && !OUTPUT_FILE) {
  console.error('[ERROR] PREGEN_JSON_ONLY=true requires PREGEN_OUTPUT_FILE to be set');
  process.exit(1);
}

async function getAllPlaces(offset = 0) {
  const params = [];
  let query = `
    SELECT
      p.place_id, p.place_name as name, p.category, p.description,
      ST_Y(p.geom::geometry) AS lat, ST_X(p.geom::geometry) AS lon, p.city_id, p.popularity_score,
      COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
      COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine
    FROM places_of_interest p
    LEFT JOIN LATERAL (
      SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
      FROM poi_tags pt WHERE pt.place_id = p.place_id
    ) tags_agg ON TRUE
    LEFT JOIN LATERAL (
      SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
      FROM poi_cuisines pc WHERE pc.place_id = p.place_id
    ) cuisines_agg ON TRUE
  `;

  if (CITY_ID) {
    query += ` WHERE p.city_id = $${params.length + 1}`;
    params.push(CITY_ID);
  }

  query += ' ORDER BY p.place_id';

  if (LIMIT > 0) {
    query += ` LIMIT $${params.length + 1}`;
    params.push(LIMIT);
  }

  if (offset > 0) {
    query += ` OFFSET $${params.length + 1}`;
    params.push(offset);
  }

  const result = await pgClient.query(query, params);
  return result.rows;
}

async function findResumeOffset(pageSize) {
  if (JSON_ONLY || pageSize <= 0) return 0;

  let offset = 0;

  while (true) {
    const params = [ALL_PREFERENCE_TAGS, pageSize, offset];
    let cityClause = '';

    if (CITY_ID) {
      cityClause = ` WHERE p.city_id = $${params.length + 1}`;
      params.push(CITY_ID);
    }

    const result = await pgClient.query(
      `
      SELECT
        p.place_id,
        COUNT(DISTINCT a.preference_tag) FILTER (
          WHERE a.preference_tag = ANY($1::text[])
        ) AS cached_tags
      FROM places_of_interest p
      LEFT JOIN ai_insights_cache a ON a.place_id = p.place_id
      ${cityClause}
      GROUP BY p.place_id
      ORDER BY p.place_id
      LIMIT $2 OFFSET $3
      `,
      params
    );

    if (result.rows.length === 0) {
      return offset;
    }

    const firstIncompleteIndex = result.rows.findIndex(
      row => Number(row.cached_tags) < ALL_PREFERENCE_TAGS.length
    );

    if (firstIncompleteIndex !== -1) {
      return offset + firstIncompleteIndex;
    }

    offset += result.rows.length;

    if (result.rows.length < pageSize) {
      return offset;
    }
  }
}

async function isAlreadyStored(placeId, preferenceTag) {
  if (JSON_ONLY) return false;
  const result = await pgClient.query(
    `SELECT 1 FROM ai_insights_cache
     WHERE place_id = $1 AND preference_tag = $2
     LIMIT 1`,
    [placeId, preferenceTag]
  );
  return result.rows.length > 0;
}

async function processOnePlaceTag(place, preferenceTag, generated) {
  if (await isAlreadyStored(place.place_id, preferenceTag)) {
    process.stdout.write('.');
    return 'skipped';
  }

  try {
    const nearbyPOIs = await getNearbyPOIs(place.place_id, 500, 10);
    const insights = await generateLLMContent(place, preferenceTag, nearbyPOIs);

    const record = {
      place_id: place.place_id,
      preference_tag: preferenceTag,
      ...insights
    };

    if (!JSON_ONLY) {
      await cacheInsights(place.place_id, preferenceTag, insights);
    }

    if (OUTPUT_FILE) {
      generated.push(record);
    }

    process.stdout.write('+');
    return 'generated';
  } catch (err) {
    process.stderr.write(`\n[ERROR] place=${place.place_id} tag=${preferenceTag}: ${err.message}\n`);
    return 'error';
  }
}

async function runWithConcurrency(tasks, concurrency) {
  const counts = { generated: 0, skipped: 0, error: 0 };
  let index = 0;

  async function worker() {
    while (index < tasks.length) {
      const task = tasks[index++];
      const result = await task();
      counts[result] = (counts[result] || 0) + 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return counts;
}

async function main() {
  console.log('[pregenerate-insights] Starting...');
  console.log(`  OLLAMA_URL:   ${process.env.OLLAMA_URL || 'http://ollama:11434'}`);
  console.log(`  Concurrency:  ${CONCURRENCY}`);
  console.log(`  Limit:        ${LIMIT || 'all'}`);
  console.log(`  City ID:      ${CITY_ID || 'all'}`);
  console.log(`  Output file:  ${OUTPUT_FILE || 'none'}`);
  console.log(`  JSON only:    ${JSON_ONLY}`);
  console.log(`  Tags:         ${ALL_PREFERENCE_TAGS.join(', ')}\n`);

  const resumeOffset = LIMIT > 0 ? await findResumeOffset(LIMIT) : 0;
  if (LIMIT > 0) {
    console.log(`  Resume from:  ${resumeOffset}`);
  }

  const places = await getAllPlaces(resumeOffset);
  console.log(`Found ${places.length} places × ${ALL_PREFERENCE_TAGS.length} tags = ${places.length * ALL_PREFERENCE_TAGS.length} total tasks\n`);

  const generated = [];
  const tasks = [];
  for (const place of places) {
    for (const tag of ALL_PREFERENCE_TAGS) {
      tasks.push(() => processOnePlaceTag(place, tag, generated));
    }
  }

  const counts = await runWithConcurrency(tasks, CONCURRENCY);

  if (OUTPUT_FILE) {
    writeFileSync(OUTPUT_FILE, JSON.stringify(generated, null, 2));
    console.log(`\n\nWrote ${generated.length} records to ${OUTPUT_FILE}`);
  }

  console.log(`\nDone.`);
  console.log(`  Generated: ${counts.generated || 0}`);
  console.log(`  Skipped:   ${counts.skipped || 0}`);
  console.log(`  Errors:    ${counts.error || 0}`);

  process.exit(counts.error > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
