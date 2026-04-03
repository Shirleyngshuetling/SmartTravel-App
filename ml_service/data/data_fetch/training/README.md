# Training Data Fetching & Processing

This module handles **offline data preparation** for DeepFM model training. It fetches, enriches, and merges geospatial POI (Point of Interest) data from multiple sources to create a comprehensive training dataset.

## Overview

The training pipeline follows this workflow:

1. **Fetch POI data** → OpenStreetMap via Overpass API
2. **Enrich with metadata** → Wikidata attributes and Wikipedia metadata
3. **Merge & compute features** → Combine datasets, add derived features
4. **Geocode & augment** → Add Google Place IDs and address data

All scripts are designed to run offline/batch, with recovery from API failures via retry logic and checkpointing.

## Module Structure

### Step 1: Fetch OpenStreetMap POIs

**File:** `fetch_overpass.py`

Fetches Points of Interest (attractions, restaurants, hotels, etc.) from OpenStreetMap using the Overpass API.

**Key Functions:**
- `get_city_info(city_name)` — Fetch city bounding box from Nominatim
- `build_overpass_query(bbox, category, values)` — Build Overpass QL query
- `fetch_overpass_data(query)` — Execute query with retry/failover logic
- `extract_poi_data(element)` — Flatten OSM element to POI record
- `main()` — Orchestrates full fetch for all configured cities

**Features Extracted:**
- Identity: osm_id, osm_type, name (multiple languages)
- Location: latitude, longitude, address (street, city, postcode)
- Category: tourism, leisure, amenity, shop, historic
- Contact: phone, email, website, social media
- Metadata: opening_hours, wheelchair, cuisine, brand, wikidata, wikipedia
- Business info: capacity, rooms, beds, fee, payment methods
- Completeness: other_tags (JSON) for unmapped attributes

**Configuration:**
```python
CITIES = [dict(city) for city in UK_CITY_CONFIGS]  # From app.taxonomy
POI_CATEGORIES = {
    "tourism": ["hotel", "museum", "attraction", ...],
    "leisure": ["park", "sports_centre", ...],
    "amenity": ["restaurant", "cafe", ...],
    "shop": ["mall", "bakery", ...],
    "historic": ["castle", "monument", ...]
}
```

**Output:** `processed/overpass_pois_raw.csv`

**Resilience Features:**
- Multiple Overpass server mirrors with automatic failover
- Exponential backoff with jitter for rate limiting
- Server health tracking (disable non-responsive mirrors)
- Incremental CSV writing with deduplication
- Batch sampling for large cities (fetch values individually)

### Step 2: Enrich with Wikidata

**File:** `fetch_wikidata.py`

Enriches POIs that have Wikidata identifiers with additional semantic attributes.

**Key Functions:**
- `extract_wikidata_id(value)` — Parse Wikidata ID from OSM tag
- `fetch_wikidata_entity(wikidata_id)` — Query Wikidata API with retry
- `extract_instance_of(entity)` — Get semantic types (P31)
- `extract_images(entity)` — Get image filenames (P18)
- `extract_sitelinks_count(entity)` — Count Wikipedia language versions
- `extract_keywords(entity)` — Extract labels and descriptions
- `extract_ticket_price(entity)` — Extract entrance fee (P2555)
- `get_wikipedia_pageviews(url)` — Fetch 30-day page view averages

**Features Enriched:**
- wikidata_id, instance_of (JSON list), images (JSON list)
- sitelinks_count (Wikipedia breadth)
- wikipedia_pageviews_avg (popularity metric)
- keywords (JSON list), ticket_price

**Output:** `processed/overpass_wikidata_pois.csv`

**Only processes POIs that have a wikidata tag; skips others.**

### Step 3: Merge & Compute Features

**File:** `merge_overpass_wikidata.py`

Combines Overpass and Wikidata datasets, enriches addresses, and computes ML-ready features.

**Key Operations:**

1. **Address Enrichment** — Nominatim reverse geocoding for missing city/address data
   - Respects rate limits (1 request/second)
   - Caches results to avoid duplicate lookups

2. **Data Merging** — Joins Overpass and Wikidata on osm_id
   - Keeps all Overpass POIs (left join)
   - Wikidata enrichment is optional

3. **Feature Engineering:**
   - `distance_to_center` — Distance from POI to city center (km)
   - `poi_density` — Count of POIs within 1km radius
   - `osm_completeness` — Proportion of OSM fields filled
   - `tag_*` (binary) — Cuisine types and amenities (e.g., tag_italian, tag_vegetarian)
   - `is_destination` — Binary flag for popular attractions
   - `popularity_score` — Composite score from Wikidata metrics

**Configuration:**
```python
DESTINATION_CATEGORIES = {
    "tourism": ["museum", "gallery", "zoo", ...],
    "historic": ["castle", "monument", ...],
    "leisure": ["park", "garden", ...]
}

CUISINE_TYPES = [
    "italian", "chinese", "indian", "japanese", ...
]
```

**Output:** `processed/merged_data.csv`

### Step 4: Add Google Place IDs

**File:** `add_google_place_id.py`

Augments POIs with Google Place IDs for integration with Google Places API and Maps.

**Typical workflow:**
- Match POIs to Google Places by name and location
- Cache lookups to avoid duplicate queries
- Add place_id, place_url columns

**Output:** Merged CSV with additional place ID columns

## Data Flow Diagram

```
Overpass API           Wikidata API          Google Places API
    ↓                       ↓                        ↓
[1] fetch_overpass.py    (optional)            (optional)
    ↓
overpass_pois_raw.csv
    ↓
[2] fetch_wikidata.py ← (only for POIs with wikidata tag)
    ↓
overpass_wikidata_pois.csv
    ↓
[3] merge_overpass_wikidata.py
    ↓                ↓
Nominatim API    Feature computation
    ↓
merged_data.csv
    ↓
[4] add_google_place_id.py (optional)
    ↓
final_training_data.csv
```

## Running the Pipeline

### Full Pipeline
```bash
# From ml_service/data/data_fetch/training/
python fetch_overpass.py          # ~20-30 min
python fetch_wikidata.py          # ~10-15 min
python merge_overpass_wikidata.py # ~5 min
python add_google_place_id.py     # ~10 min (optional)
```

### Individual Steps
Each script can run independently if intermediate CSV files exist:
```bash
python fetch_wikidata.py          # Requires overpass_pois_raw.csv
python merge_overpass_wikidata.py # Requires both raw and wikidata files
python add_google_place_id.py     # Requires merged_data.csv
```

### Resume from Checkpoints
- Overpass fetching saves incrementally (by category) — can resume on network failure
- Wikidata fetching reads/writes single CSV (full re-run recommended on failure)
- Merge is idempotent
- Google Places can skip already-matched POIs

## Output Format

### `merged_data.csv` Structure

Columns from Overpass:
- Identity: osm_id, osm_type, name, category, city
- Location: latitude, longitude, addr_housenumber, addr_street, addr_city, addr_postcode
- Contact: phone, email, website, contact_phone, etc.
- Business: opening_hours, wheelchair, internet_access, capacity, rooms, beds
- Category-specific: tourism, leisure, amenity, shop, historic

Columns from Wikidata (if matched):
- wikidata_id, instance_of, images, sitelinks_count, keywords, ticket_price
- wikipedia_pageviews_avg

Computed Features:
- distance_to_center, poi_density, osm_completeness
- tag_italian, tag_chinese, tag_museum, ... (binary)
- is_destination, popularity_score

## Error Handling & Logging

All scripts use bracketed status tags for console output:
```
[INFO]    Informational messages
[SUCCESS] Operation completed
[WARNING] Non-fatal issues (API errors, timeouts)
[ERROR]   Fatal issues (missing config, bad file paths)
```

Example:
```
[INFO] Processing: London
[INFO] Fetching tourism...
  [SUCCESS] Found 1250 tourism POIs
[WARNING] Failed to fetch 3 groups
[SUCCESS] Saved 1250 new POIs
```

Exceptions are caught at API boundaries; missing data doesn't halt the pipeline.

## API Limits & Rate Limiting

- **Overpass** (5 mirrors): 1 request/second, exponential backoff (up to 600s)
- **Wikidata**: ~1 request/second, 429 retry with Retry-After header
- **Nominatim**: 1 request/second (built-in delay)
- **Google Places**: Configurable per API key (usually higher for paid tier)

**Estimated Runtime:** 1-2 hours for full UK city dataset

## Testing

Run individual scripts on a small test city:
```python
# In fetch_overpass.py, modify CITIES:
CITIES = [{"name": "Oxford", "country": "UK"}]

# Then run:
python fetch_overpass.py
```

## Dependencies

- `pandas`, `numpy` — Data manipulation
- `requests` — HTTP API calls
- `scikit-learn` — BallTree for spatial queries (poi_density)
- Standard library: `json`, `time`, `pathlib`, `typing`

## Integration with DeepFM

The `merged_data.csv` is used by the DeepFM training pipeline:
- Dense features: distance_to_center, poi_density, osm_completeness, popularity_score
- Sparse features: category, city, tag_* (binary cuisine/amenity)
- Target variable: user engagement (from booking history)

See [ml_service/models/deepfm/](../../models/deepfm/) for training code.
