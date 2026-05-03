# Pregenerate Insights Script

## Overview

The `pregenerate-insights.js` script is a utility that runs offline to pre-generate and cache AI-generated insights for all places × preference tag combinations in the database.

**Run command:**
```bash
docker compose exec backend node scripts/pregenerate-insights.js
```

## Why This Exists

### The Problem

The `getPlaceInsights()` function (in `aiInsightsService.js`) normally generates AI insights **on-demand** when a user views a place. This creates several issues:

1. **Slow Initial Load** - First-time users wait for LLM response (3-10 seconds)
2. **Rate Limiting** - Frequent usage exhausts Ollama API limits
3. **Cost** - If using cloud LLMs, every page view costs money
4. **User Experience** - Spinning loaders are frustrating

### The Solution

**Pregeneration** performs all AI work in advance, storing results in the database. When users view places, insights load instantly from cache.

## How It Works

### Data Flow

```
1. Get all places from PostgreSQL
   ↓
2. For each place, for each preference tag (7 total):
   - Check if cache exists
   - If not, call Ollama LLM with place data + preference
   - Store result in ai_insights_cache table
   ↓
3. Results cached permanently for instant future delivery
```

### The 7 Preference Tags

The script generates insights for all 7 user preference categories:

1. **chill_cafe** - Relaxing cafes and coffee shops
2. **culture** - Museums, art galleries, historical sites
3. **entertainment** - Attractions, cinemas, theme parks
4. **nature** - Parks, gardens, beaches, viewpoints
5. **nightlife** - Bars, pubs, clubs, restaurants
6. **shopping** - Malls, markets, specialty stores
7. **attractions** - General landmarks and tourist spots

Each place gets **7 different insights** because a café might be described differently for:
- A *chill_cafe* traveler (relaxing atmosphere)
- A *culture* traveler (history of the café building)
- A *shopping* traveler (nearby shopping options)

### Line-by-Line Process

#### Startup (Lines 19-38)
```javascript
const CONCURRENCY = parseInt(process.env.PREGEN_CONCURRENCY || '2', 10);
const LIMIT = parseInt(process.env.PREGEN_LIMIT || '0', 10);
const CITY_ID = process.env.PREGEN_CITY_ID || null;
const OUTPUT_FILE = process.env.PREGEN_OUTPUT_FILE || null;
const JSON_ONLY = process.env.PREGEN_JSON_ONLY === 'true';
```
- Configures parallel processing (default: 2 concurrent tasks)
- Optional filters: limit number of places, filter by city
- Optional JSON export for backup/analysis

#### Find Resume Offset (Lines 80-129)
```javascript
const resumeOffset = await findResumeOffset(LIMIT);
```

**Smart resume**: If script was interrupted (e.g., Ollama down), it finds the first place that wasn't fully cached and resumes from there.

How it works:
1. Queries places with their cache status
2. Counts how many of the 7 tags are already cached
3. Returns offset to first incomplete place
4. Prevents re-generating already-completed work

#### Get Places (Lines 40-78)
```javascript
const places = await getAllPlaces(resumeOffset);
```

Fetches places with:
- Basic info (name, category, description)
- Geolocation (lat/lon via PostGIS ST_Y/ST_X)
- Tags (array)
- Cuisines (array)
- Popularity score

**Example place object:**
```json
{
  "place_id": "705943623",
  "name": "The Black Horse",
  "category": ["pub", "bar"],
  "description": "A historic Victorian pub with craft beers...",
  "lat": 51.5128,
  "lon": -0.1325,
  "city_id": "chester",
  "popularity_score": 0.85,
  "tags": ["pub", "bar", "historic"],
  "cuisine": ["english", "pub_food"]
}
```

#### Generate Tasks (Lines 208-214)
```javascript
const tasks = [];
for (const place of places) {
  for (const tag of ALL_PREFERENCE_TAGS) {
    tasks.push(() => processOnePlaceTag(place, tag, generated));
  }
}
```

Creates **N places × 7 tags** tasks.

#### Execute Concurrently (Lines 174-188)
```javascript
const counts = await runWithConcurrency(tasks, CONCURRENCY);
```

Spawns multiple worker threads to process places in parallel:
- **Concurrency=2**: 2 places at a time
- **Concurrency=10**: 10 places at a time (faster but heavier on Ollama)

**Progress Indicators:**
- `.` = Skipped (already cached)
- `+` = Generated (new insight)

#### Process One Place Tag (Lines 142-172)
```javascript
async function processOnePlaceTag(place, preferenceTag, generated) {
  // 1. Check cache
  if (await isAlreadyStored(place.place_id, preferenceTag)) {
    process.stdout.write('.');
    return 'skipped';
  }

  // 2. Get nearby places for context (within 500m, up to 10)
  const nearbyPOIs = await getNearbyPOIs(place.place_id, 500, 10);

  // 3. Call LLM to generate insights
  const insights = await generateLLMContent(place, preferenceTag, nearbyPOIs);

  // 4. Cache in PostgreSQL
  await cacheInsights(place.place_id, preferenceTag, insights);

  // 5. Optionally write to JSON file
  if (OUTPUT_FILE) {
    generated.push(record);
  }

  process.stdout.write('+');
  return 'generated';
}
```

### LLM Generation (Lines 705-740)

The `generateLLMContent()` function constructs a prompt like this:

```
You are a travel assistant. Return ONLY valid JSON, no other text.

Place: The Black Horse
Type: Pub serving English cuisine
Tags: pub, bar, historic
About: A historic Victorian pub with craft beers...
Nearby: The Bridge Inn (Pub, 120m), Chester Cathedral (Culture, 450m)
Traveller interest: chill_cafe

Generate insights for someone interested in chill_cafe. Return this exact JSON:
{
  "dynamic_tags": ["Hidden Gem", "Local Favourite", "Rainy Day Escape"],
  "short_description": "Cozy pub perfect for unwinding after sightseeing",
  "pro_tips": ["Try the seasonal ale", "Sit by the fireplace"],
  "crowd_vibe_guess": "Relaxed locals and tourists mingling"
}
```

**Why nearby places matter:**
- Provides geospatial context
- Helps LLM understand the area's character
- Enables "completing the experience" tips (e.g., "visit this pub after the cathedral")

### Caching (Lines 491-506)

```javascript
async function cacheInsights(placeId, preferenceTag, insights) {
  await pgClient.query(
    `INSERT INTO ai_insights_cache
       (place_id, preference_tag, dynamic_tags, short_description, pro_tips, crowd_vibe_guess)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (place_id, preference_tag) DO UPDATE SET
       dynamic_tags = EXCLUDED.dynamic_tags,
       short_description = EXCLUDED.short_description,
       pro_tips = EXCLUDED.pro_tips,
       crowd_vibe_guess = EXCLUDED.crowd_vibe_guess,
       updated_at = NOW()`,
    [placeId, preferenceTag, ...insights]
  );
}
```

**Upsert (UPDATE ON CONFLICT)** ensures:
- First run: Inserts record
- Re-run: Updates existing record (e.g., if Ollama improved)
- Never duplicates

### Table Schema

```sql
CREATE TABLE ai_insights_cache (
    cache_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    place_id TEXT NOT NULL REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    preference_tag VARCHAR(50) NOT NULL,
    dynamic_tags TEXT[],          -- ["Hidden Gem", "Local Favourite"]
    short_description TEXT,       -- "Cozy pub perfect for..."
    pro_tips TEXT[],              -- ["Try the seasonal ale"]
    crowd_vibe_guess TEXT,        -- "Relaxed locals and tourists"
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(place_id, preference_tag)  -- constraint for upsert
);
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PREGEN_CITY_ID` | *(all cities)* | Only process places in this city UUID |
| `PREGEN_LIMIT` | `0` (all places) | Maximum number of places to process |
| `PREGEN_CONCURRENCY` | `2` | Parallel tasks (higher = faster but heavier on Ollama) |
| `PREGEN_OUTPUT_FILE` | *(none)* | Path to JSON file for export (e.g., `./insights.json`) |
| `PREGEN_JSON_ONLY` | `false` | If `true`, write JSON only, skip DB (requires OUTPUT_FILE) |

## Use Cases

### 1. Initial Deployment
```bash
docker compose exec backend node scripts/pregenerate-insights.js
```
Generates insights for **all places × 7 tags** once, then runs web server.

### 2. New City Added
```bash
PREGEN_CITY_ID=london docker compose exec backend node scripts/pregenerate-insights.js
```
Only generates insights for London places (skips existing cities).

### 3. Development Testing
```bash
PREGEN_LIMIT=10 docker compose exec backend node scripts/pregenerate-insights.js
```
Test with just 10 places × 7 = 70 insignt generation calls (faster feedback).

### 4. Debugging
```bash
PREGEN_CONCURRENCY=1 docker compose exec backend node scripts/pregenerate-insights.js
```
Process sequentially for easier debugging (one task at a time).

### 5. Export for Analysis
```bash
PREGEN_OUTPUT_FILE=./insights-export.json PREGEN_LIMIT=100 docker compose exec backend node scripts/pregenerate-insights.js
```
Generate 100 places and save to JSON for offline analysis.

### 6. Resume Interrupted Job
```bash
# Script stops at place #457 (Ollama down)
# Run again without any flags - it auto-resumes!
docker compose exec backend node scripts/pregenerate-insights.js
```

## Import Insights (Bulk Load)

The `import-insights.js` script loads pre-generated insights from a JSON file into the database. This is useful for seeding a fresh database without running Ollama, or migrating insights between environments.

**Run command:**
```bash
docker compose exec backend node scripts/import-insights.js insights.json
```

Or using environment variable:
```bash
IMPORT_FILE=insights.json docker compose exec backend node scripts/import-insights.js
```

### JSON Format

The import file must be a JSON array of insight records:

```json
[
  {
    "place_id": "705943623",
    "preference_tag": "chill_cafe",
    "dynamic_tags": ["Hidden Gem", "Local Favourite"],
    "short_description": "Cozy pub perfect for unwinding after sightseeing",
    "pro_tips": ["Try the seasonal ale", "Sit by the fireplace"],
    "crowd_vibe_guess": "Relaxed locals and tourists mingling"
  },
  {
    "place_id": "705943623",
    "preference_tag": "culture",
    "dynamic_tags": ["Historic Landmark", "Rainy Day Escape"],
    "short_description": "A Victorian pub with rich local history",
    "pro_tips": ["Ask about the original builders", "Visit during heritage week"],
    "crowd_vibe_guess": "History enthusiasts and casual diners"
  }
]
```

### Required Fields

| Field | Required | Description |
|-------|----------|-------------|
| `place_id` | Yes | UUID of the place in `places_of_interest` |
| `preference_tag` | Yes | One of 7 preference tags |
| `dynamic_tags` | No | Array of tag strings |
| `short_description` | No | Brief description text |
| `pro_tips` | No | Array of tip strings |
| `crowd_vibe_guess` | No | Atmosphere description |

Records missing `place_id` or `preference_tag` are skipped with a warning.

### Upsert Behavior

The import uses **upsert** (INSERT ... ON CONFLICT UPDATE):
- **New records**: Inserted into the database
- **Existing records**: Updated with new values
- This allows re-importing to update old insights

### Use Cases

#### 1. Seed Fresh Database
```bash
# Generate insights on a machine with Ollama
PREGEN_OUTPUT_FILE=./insights.json PREGEN_LIMIT=100 docker compose exec backend node scripts/pregenerate-insights.js

# Copy insights.json to new machine
# Import without needing Ollama
docker cp insights.json backend:/app/insights.json
docker compose exec backend node scripts/import-insights.js /app/insights.json
```
Useful for CI/CD pipelines or fresh environment setup.

#### 2. Migrate Between Environments
```bash
# Export from staging
docker compose exec backend node scripts/pregenerate-insights.js

# Import to production (no Ollama needed)
docker compose exec backend node scripts/import-insights.js ./insights.json
```

#### 3. Update Specific Insights
```bash
# Edit JSON file manually to fix typos or improve content
# Re-import - only updates the records in the JSON
docker compose exec backend node scripts/import-insights.js ./corrected-insights.json
```

### Output

```
Found 150 records to import

++..++.+....++........++

Done.
  Inserted: 45
  Updated:  102
  Errors:   3
```

- **Inserted**: New records added
- **Updated**: Existing records refreshed
- **Errors**: Failed imports (likely invalid place_id)

## Performance

### Estimating Runtime

| Metric | Value |
|--------|-------|
| Places in database | ~1,000-10,000 |
| Tags per place | 7 |
| Total LLM calls | 7,000-70,000 |
| Ollama latency | ~5-10 seconds per call |
| **Total time** | ~10-20 hours |

**Optimization strategies:**
- Run during off-hours (overnight)
- Use `PREGEN_LIMIT` for incremental updates
- Increase `PREGEN_CONCURRENCY` if Ollama server has capacity

### Memory/CPU Impact

- **Concurrency=2**: ~500MB RAM, 100% CPU on Ollama server
- **Concurrency=10**: ~2GB RAM, 100% CPU on Ollama server

**Recommendation**: Start with `CONCURRENCY=2`, increase if Ollama can handle it.

## Benefits

| Before Pregeneration | After Pregeneration |
|---------------------|---------------------|
| 3-10 second wait for insights | ⚡ Instant (database read) |
| API costs per view | 📉 Zero marginal cost |
| Rate limiting issues | ✅ Predictable usage |
| Poor UX with spinners | ✅ Smooth UI |

## Maintenance

### When to Re-run

1. **New places added** to database
2. **Ollama model updated** (better insights)
3. **Preference tags changed** (new categories)
4. **Periodic refresh** (e.g., weekly)

### Monitoring

The script outputs a summary:
```
Done.
  Generated: 6543
  Skipped:   14567
  Errors:    2
```

- **Skipped**: Already cached (resume working correctly)
- **Generated**: New insights created
- **Errors**: Failed calls (check Ollama logs if high)

### Error Recovery

If errors occur:
1. Check Ollama is running: `docker compose logs ollama`
2. Verify Ollama model is loaded: `curl http://ollama:11434/api/tags`
3. Re-run script (resumes automatically)

## Troubleshooting

### Ollama Connection Issues
```
[ERROR] place=12345 tag=culture: Ollama API error: ECONNREFUSED
```
- Ensure Ollama container is running
- Verify `OLLAMA_URL` env var points to correct host
- Check Docker network connectivity

### Out of Memory
```
FATAL: All attempts failed
```
- Reduce `PREGEN_CONCURRENCY` to 1
- Add `PREGEN_LIMIT` to process fewer places
- Restart Ollama with more memory

### Partial Results
```
Generated: 6543
Skipped:   14567
Errors:    2
```
- 2 errors is acceptable (retry will work)
- Re-run script to complete failed ones
- Check `/var/log/ollama` for details

## Related Files

- **Pregenerate Script**: `backend/scripts/pregenerate-insights.js`
- **Import Script**: `backend/scripts/import-insights.js`
- **Service**: `backend/src/services/aiInsightsService.js`
- **Database**: `database/init_postgres.sql` (ai_insights_cache table)
- **API Endpoint**: `backend/src/controllers/placeController.js` (uses cached insights)