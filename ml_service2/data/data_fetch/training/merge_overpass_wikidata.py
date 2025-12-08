import pandas as pd
import numpy as np
from pathlib import Path
from typing import Dict, List, Set, Tuple
from sklearn.neighbors import BallTree
from math import radians, sin, cos, sqrt, atan2
import json

# ==========================================================
# 0️⃣ Configuration
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "processed"
INPUT_WIKIDATA = PROCESSED_DIR / "overpass_wikidata_pois.csv"
INPUT_RAW = PROCESSED_DIR / "overpass_pois_raw.csv"
OUTPUT_FILE = PROCESSED_DIR / "deepfm_training_dataset.csv"

# City centers (from Nominatim API data)
CITY_CENTERS = {
    "Nottingham": {"lat": 52.9547832, "lon": -1.1581086},
    "London": {"lat": 51.5074456, "lon": -0.1277653}
}

# OSM Semantic Mapping
OSM_SEMANTIC_MAPPING = {
    # Amenities → Semantic tags
    "restaurant": ["food", "dining"],
    "cafe": ["food", "casual_dining"],
    "bar": ["nightlife", "social"],
    "pub": ["nightlife", "social", "food"],
    "fast_food": ["food", "quick_service"],
    "museum": ["museum", "cultural", "historic"],
    "hotel": ["accommodation"],
    "park": ["nature", "outdoor", "recreation"],
    
    # Tourism tags
    "attraction": ["attraction"],
    "artwork": ["art", "cultural"],
    "gallery": ["gallery", "art", "cultural"],
    "viewpoint": ["scenic", "outdoor"],
    "zoo": ["nature", "family", "recreation"],
    "aquarium": ["nature", "family", "recreation"],
    "castle": ["historic", "cultural", "attraction"],
    "monument": ["historic", "cultural", "attraction"],
    "memorial": ["historic", "cultural"],
    "archaeological_site": ["historic", "cultural"],
    
    # Cuisine types → food subtags
    "italian": ["food", "dining"],
    "chinese": ["food", "dining"],
    "indian": ["food", "dining"],
    "japanese": ["food", "dining"],
    "mexican": ["food", "dining"],
    "french": ["food", "dining"],
    "pizza": ["food", "dining"],
    "burger": ["food", "quick_service"],
    "asian": ["food", "dining"],
    "thai": ["food", "dining"],
    
    # Leisure
    "sports_centre": ["sports", "recreation"],
    "swimming_pool": ["sports", "recreation"],
    "playground": ["family", "outdoor", "recreation"],
    "garden": ["nature", "outdoor", "recreation"],
    "stadium": ["sports", "recreation"],
    "fitness_centre": ["sports", "recreation"],
    
    # Shopping
    "mall": ["shopping"],
    "marketplace": ["shopping", "cultural"],
    
    # Entertainment
    "cinema": ["entertainment", "indoor"],
    "theatre": ["entertainment", "cultural"],
    "nightclub": ["nightlife", "entertainment"],
}

# Cuisine types to extract as binary features
CUISINE_TYPES = [
    "italian", "chinese", "indian", "japanese", "mexican", "french",
    "pizza", "burger", "asian", "thai", "greek", "spanish", "turkish",
    "vietnamese", "korean", "american", "british", "mediterranean",
    "vegan", "vegetarian", "seafood", "steakhouse", "sushi"
]

# Categories that indicate "destination" attractions
# These are places worth traveling to despite being in quieter/less dense areas
DESTINATION_CATEGORIES = {
    # Tourism attractions
    "tourism": ["museum", "gallery", "attraction", "zoo", "aquarium", "theme_park", "viewpoint"],
    # Historic sites
    "historic": ["castle", "monument", "memorial", "archaeological_site", "manor", "ruins"],
    # Leisure destinations
    "leisure": ["park", "garden", "nature_reserve", "beach_resort", "water_park", "golf_course", "marina"],
}


# ==========================================================
# 1️⃣ Distance Calculation
# ==========================================================
def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate the great circle distance between two points on Earth (in kilometers).
    
    Args:
        lat1, lon1: Coordinates of first point
        lat2, lon2: Coordinates of second point
        
    Returns:
        Distance in kilometers
    """
    R = 6371  # Earth's radius in kilometers
    
    lat1_rad, lon1_rad = radians(lat1), radians(lon1)
    lat2_rad, lon2_rad = radians(lat2), radians(lon2)
    
    dlat = lat2_rad - lat1_rad
    dlon = lon2_rad - lon1_rad
    
    a = sin(dlat / 2)**2 + cos(lat1_rad) * cos(lat2_rad) * sin(dlon / 2)**2
    c = 2 * atan2(sqrt(a), sqrt(1 - a))
    
    return R * c


def calculate_distance_to_city_center(row: pd.Series) -> float:
    """Calculate distance from POI to city center."""
    city = row['city']
    if city not in CITY_CENTERS:
        return np.nan
    
    center = CITY_CENTERS[city]
    return haversine_distance(
        row['latitude'], row['longitude'],
        center['lat'], center['lon']
    )


# ==========================================================
# 2️⃣ POI Density Calculation (using BallTree)
# ==========================================================
def calculate_poi_density(df: pd.DataFrame, k_neighbors: int = 10) -> pd.Series:
    """
    Calculate POI density using BallTree nearest neighbor search with haversine metric.
    
    Args:
        df: DataFrame with latitude and longitude columns
        k_neighbors: Number of nearest neighbors to consider
        
    Returns:
        Series with density scores (average distance to k nearest neighbors)
    """
    # Filter out rows with missing coordinates
    valid_coords = df[['latitude', 'longitude']].dropna()
    
    if len(valid_coords) < k_neighbors:
        return pd.Series(np.nan, index=df.index)
    
    # Convert to radians for BallTree (note: BallTree expects [lat, lon] order)
    coords_rad = np.radians(valid_coords.values)
    
    # Build BallTree with haversine metric
    tree = BallTree(coords_rad, metric='haversine')
    
    # Query for k+1 neighbors (including the point itself)
    distances, indices = tree.query(coords_rad, k=k_neighbors + 1)
    
    # Skip the first neighbor (the point itself) and calculate mean distance
    # Convert from radians to km
    mean_distances = distances[:, 1:].mean(axis=1) * 6371
    
    # Density score: inverse of mean distance (higher = denser)
    density_scores = 1 / (mean_distances + 0.1)  # Add small epsilon to avoid division by zero
    
    # Map back to original dataframe index
    result = pd.Series(np.nan, index=df.index)
    result.loc[valid_coords.index] = density_scores
    
    return result


# ==========================================================
# 3️⃣ OSM Data Completeness Score
# ==========================================================
def calculate_osm_completeness(row: pd.Series) -> float:
    """
    Calculate OSM data completeness score based on available fields.
    
    Args:
        row: DataFrame row
        
    Returns:
        Completeness score (0-1)
    """
    # Important fields to check
    fields = [
        'name', 'name_en', 'phone', 'website', 'email',
        'opening_hours', 'addr_street', 'addr_city', 'addr_postcode',
        'description', 'wheelchair', 'cuisine', 'stars', 'rating',
        'image', 'wikidata', 'wikipedia'
    ]
    
    filled_count = sum(1 for field in fields if pd.notna(row.get(field)) and row.get(field) != '')
    total_count = len(fields)
    
    return filled_count / total_count


# ==========================================================
# 4️⃣ Semantic Tag Extraction
# ==========================================================
def extract_semantic_tags(row: pd.Series) -> Set[str]:
    """
    Extract semantic tags from OSM data based on semantic mapping.
    
    Args:
        row: DataFrame row
        
    Returns:
        Set of semantic tags
    """
    tags = set()

    # Primary category information now stored in 'category_type'
    cat_field = row.get('category_type')
    if pd.notna(cat_field) and str(cat_field).strip() != '':
        items = [s.strip() for s in str(cat_field).split(';') if s.strip()]
        for value in items:
            if value in OSM_SEMANTIC_MAPPING:
                tags.update(OSM_SEMANTIC_MAPPING[value])

    # Backwards-compatible: also check legacy individual fields if present
    osm_fields = ['tourism', 'leisure', 'amenity', 'shop', 'historic']
    for field in osm_fields:
        value = row.get(field)
        if pd.notna(value) and str(value).strip() in OSM_SEMANTIC_MAPPING:
            tags.update(OSM_SEMANTIC_MAPPING[str(value).strip()])

    # Check cuisine field (unchanged)
    cuisine = row.get('cuisine')
    if pd.notna(cuisine):
        # Cuisine can be semicolon-separated
        cuisine_items = str(cuisine).lower().split(';')
        for item in cuisine_items:
            item = item.strip()
            if item in OSM_SEMANTIC_MAPPING:
                tags.update(OSM_SEMANTIC_MAPPING[item])

    return tags


def create_semantic_tag_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Create binary features for all semantic tags.
    
    Args:
        df: DataFrame with semantic_tags column
        
    Returns:
        DataFrame with binary tag features
    """
    # Get all unique tags
    all_tags = set()
    for tags in df['semantic_tags']:
        if isinstance(tags, set):
            all_tags.update(tags)
    
    # Create binary features
    tag_features = pd.DataFrame(index=df.index)
    for tag in sorted(all_tags):
        tag_features[f'tag_{tag}'] = df['semantic_tags'].apply(
            lambda x: 1 if isinstance(x, set) and tag in x else 0
        )
    
    return tag_features


# ==========================================================
# 5️⃣ Cuisine Type Features
# ==========================================================
def create_cuisine_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Create binary features for cuisine types.
    
    Args:
        df: DataFrame with cuisine column
        
    Returns:
        DataFrame with binary cuisine features
    """
    cuisine_features = pd.DataFrame(index=df.index)
    
    for cuisine_type in CUISINE_TYPES:
        cuisine_features[f'cuisine_{cuisine_type}'] = df['cuisine'].apply(
            lambda x: 1 if pd.notna(x) and cuisine_type.lower() in str(x).lower() else 0
        )
    
    return cuisine_features


# ==========================================================
# 6️⃣ OSM Category Tag Features
# ==========================================================
def create_osm_category_tag_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Create binary features for OSM category tags (tourism, leisure, amenity, shop, historic).
    
    This extracts the actual values from these columns as individual binary features.
    For example, if a POI has amenity='cafe', it gets a 'osm_cafe' feature set to 1.
    
    Args:
        df: DataFrame with OSM category columns
        
    Returns:
        DataFrame with binary OSM category tag features
    """
    osm_tag_features = pd.DataFrame(index=df.index)

    # Build tag set from 'category_type' (semicolon-separated values)
    all_osm_tags = set()
    if 'category_type' in df.columns:
        for ct in df['category_type'].dropna().unique():
            if not ct:
                continue
            parts = [s.strip() for s in str(ct).split(';') if s.strip()]
            all_osm_tags.update(parts)

    # Backwards-compatible: also inspect legacy fields if present
    for field in ['tourism', 'leisure', 'amenity', 'shop', 'historic']:
        if field in df.columns:
            all_osm_tags.update([v for v in df[field].dropna().unique() if str(v).strip() != ''])

    # Create binary features for each unique OSM tag
    for tag in sorted(all_osm_tags):
        tag_clean = str(tag).replace(' ', '_').replace('-', '_')
        feature_name = f'tag_{tag_clean}'
        # Check presence in category_type
        osm_tag_features[feature_name] = df['category_type'].apply(
            lambda x: 1 if (pd.notna(x) and tag in [s.strip() for s in str(x).split(';')]) else 0
        )

    return osm_tag_features


# ==========================================================
# 7️⃣ Destination Attraction Features
# ==========================================================
def is_destination_attraction(row: pd.Series) -> bool:
    """
    Determine if a POI is a destination attraction.
    
    Destination attractions are places worth traveling to despite being
    in quieter/less dense areas (e.g., Wollaton Hall, parks, museums).
    
    Args:
        row: DataFrame row
        
    Returns:
        True if POI is a destination attraction
    """
    # Check category-based destinations using 'category_type'
    cat_types = []
    ct = row.get('category_type')
    if pd.notna(ct) and str(ct).strip() != '':
        cat_types = [s.strip() for s in str(ct).split(';') if s.strip()]
    # Also allow legacy single-field checks if present
    for category_field, values in DESTINATION_CATEGORIES.items():
        # check combined category_type values
        for v in cat_types:
            if v in values:
                return True
        # legacy fallback
        field_value = row.get(category_field)
        if pd.notna(field_value) and str(field_value) in values:
            return True
    
    # Additional heuristics for destinations:
    # 1. Has significant Wikipedia presence (pageviews > 50 OR sitelinks > 5)
    pageviews = row.get('wikipedia_pageviews_avg', 0)
    sitelinks = row.get('sitelinks_count', 0)
    if (pd.notna(pageviews) and pageviews > 50) or (pd.notna(sitelinks) and sitelinks > 5):
        return True
    
    # 2. Named historic buildings
    historic = row.get('historic')
    building = row.get('building')
    if pd.notna(historic) or (pd.notna(building) and 'castle' in str(building).lower()):
        return True
    
    # 3. Large parks or gardens with names
    leisure = row.get('leisure')
    name = row.get('name', '')
    if pd.notna(leisure) and leisure in ['park', 'garden'] and 'park' in str(name).lower():
        return True
    
    return False


def calculate_destination_quality(row: pd.Series) -> float:
    """
    Calculate quality score for destination attractions.
    
    This helps boost POIs that are significant destinations even if
    they're in quieter areas with lower density.
    
    Args:
        row: DataFrame row
        
    Returns:
        Destination quality score (0-1)
    """
    if not row.get('is_destination_attraction', False):
        return 0.0
    
    score = 0.0
    
    # Factor 1: Wikipedia engagement (40%)
    pageviews = row.get('wikipedia_pageviews_avg', 0)
    sitelinks = row.get('sitelinks_count', 0)
    
    if pd.notna(pageviews) and pageviews > 0:
        # Log scale for pageviews
        pageview_score = min(1, np.log1p(pageviews) / np.log1p(500))
        score += pageview_score * 0.25
    
    if pd.notna(sitelinks) and sitelinks > 0:
        sitelink_score = min(1, sitelinks / 50)
        score += sitelink_score * 0.15
    
    # Factor 2: OSM data quality (30%)
    completeness = row.get('osm_completeness', 0)
    if pd.notna(completeness):
        score += completeness * 0.30
    
    # Factor 3: Category importance (30%)
    category_weights = {
        'castle': 1.0, 'museum': 0.9, 'gallery': 0.8,
        'monument': 0.8, 'park': 0.7, 'zoo': 0.9,
        'attraction': 0.8, 'archaeological_site': 0.9
    }
    
    # Determine max category weight from 'category_type' values or legacy fields
    max_category_score = 0.0
    cat_types = []
    ct = row.get('category_type')
    if pd.notna(ct) and str(ct).strip() != '':
        cat_types = [s.strip() for s in str(ct).split(';') if s.strip()]
    for v in cat_types:
        if v in category_weights:
            max_category_score = max(max_category_score, category_weights[v])
    # fallback to legacy fields
    for field in ['tourism', 'historic', 'leisure']:
        value = row.get(field)
        if pd.notna(value) and value in category_weights:
            max_category_score = max(max_category_score, category_weights[value])
    
    score += max_category_score * 0.30
    
    return min(1.0, score)


# ==========================================================
# 8️⃣ Popularity Score Calculation
# ==========================================================
def calculate_popularity_score(row: pd.Series) -> float:
    """
    Calculate overall popularity score combining multiple heuristics.
    
    Base score composition depends on POI type:
    
    For regular POIs (restaurants, bars, etc.):
    - Distance to city center (closer = better) - 25%
    - POI density (higher = better) - 40%
    - OSM completeness (higher = better) - 35%
    
    For destination attractions (museums, parks, castles):
    - Distance penalty reduced (10% weight instead of 25%)
    - Destination quality score - 30%
    - POI density - 25%
    - OSM completeness - 35%
    
    Bonus multipliers (all POIs):
    - Wikipedia page existence - 1.1x multiplier
    - Wikipedia pageviews (scaled) - up to 1.15x multiplier
    - Sitelinks count (scaled) - up to 1.1x multiplier
    
    Args:
        row: DataFrame row
        
    Returns:
        Popularity score (normalized 0-1 base, with potential bonuses up to ~1.4)
    """
    base_score = 0.0
    is_destination = row.get('is_destination_attraction', False)
    
    # ========== BASE SCORE (0-1 range) ==========
    
    # 1. Distance to city center (inverse, normalized)
    # Reduced penalty for destination attractions since they're worth traveling to
    dist = row.get('distance_to_center_km')
    if pd.notna(dist):
        # Normalize: max distance ~10km, inverse scoring
        dist_score = max(0, 1 - (dist / 10))
        # Destinations get lower distance weight (they're worth traveling to)
        dist_weight = 0.10 if is_destination else 0.25
        base_score += dist_score * dist_weight
    
    # 2. POI density (normalized)
    # Less important for destinations (parks/museums can be in quiet areas)
    density = row.get('poi_density')
    if pd.notna(density):
        # Normalize density to 0-1 range (assume max density ~5)
        density_score = min(1, density / 5)
        density_weight = 0.25 if is_destination else 0.40
        base_score += density_score * density_weight
    
    # 3. OSM completeness - same weight for all
    # More complete data suggests better maintained/more important POIs
    completeness = row.get('osm_completeness')
    if pd.notna(completeness):
        base_score += completeness * 0.35
    
    # 4. Destination quality (only for destination attractions)
    if is_destination:
        dest_quality = row.get('destination_quality', 0)
        if pd.notna(dest_quality):
            base_score += dest_quality * 0.30
    
    # ========== BONUS MULTIPLIERS ==========
    # These provide modest boosts for POIs with Wikipedia presence
    # but don't dominate the score
    
    multiplier = 1.0
    
    # 4. Wikipedia page existence - 10% bonus
    has_wikipedia = pd.notna(row.get('wikipedia'))
    if has_wikipedia:
        multiplier *= 1.10
    
    # 5. Wikipedia pageviews (normalized) - up to 15% bonus
    pageviews = row.get('wikipedia_pageviews_avg')
    if pd.notna(pageviews) and pageviews > 0:
        # Log scale for pageviews (assume max ~10000)
        pageview_score = min(1, np.log1p(pageviews) / np.log1p(10000))
        # Convert to multiplier: 0 views = 1.0x, max views = 1.15x
        multiplier *= (1.0 + pageview_score * 0.15)
    
    # 6. Sitelinks count (normalized) - up to 10% bonus
    sitelinks = row.get('sitelinks_count')
    if pd.notna(sitelinks) and sitelinks > 0:
        # Normalize (assume max ~100 sitelinks)
        sitelink_score = min(1, sitelinks / 100)
        # Convert to multiplier: 0 links = 1.0x, max links = 1.10x
        multiplier *= (1.0 + sitelink_score * 0.10)
    
    # Apply multiplier to base score
    final_score = base_score * multiplier
    
    return final_score


# ==========================================================
# 9️⃣ Main Merge Function
# ==========================================================
def merge_datasets() -> pd.DataFrame:
    """
    Merge overpass_wikidata_pois and overpass_pois_raw datasets.
    
    Returns:
        Merged DataFrame with calculated features
    """
    print("=" * 70)
    print("📊 MERGING DATASETS FOR DEEPFM TRAINING")
    print("=" * 70)
    
    # Load datasets
    print("\n1️⃣ Loading datasets...")
    df_wikidata = pd.read_csv(INPUT_WIKIDATA)
    df_raw = pd.read_csv(INPUT_RAW)
    
    print(f"   Wikidata POIs: {len(df_wikidata)} rows")
    print(f"   Raw POIs: {len(df_raw)} rows")
    
    # Merge on osm_id
    print("\n2️⃣ Merging on osm_id...")
    df_merged = pd.merge(
        df_wikidata,
        df_raw,
        on='osm_id',
        how='left',
        suffixes=('', '_raw')
    )
    print(f"   Merged: {len(df_merged)} rows")
    # Extract first image from image_rows column
    print("\n   Extracting first image from image_rows...")
    if 'image_rows' in df_merged.columns:
        def extract_first_image(images):
            """Extract the first image URL from image_rows JSON string."""
            if pd.isna(images) or images == '':
                return None
            try:
                # Parse JSON string to list
                images = json.loads(images)
                # Return first image if list is not empty
                return images[0] if images and len(images) > 0 else None
            except (json.JSONDecodeError, TypeError, IndexError):
                return None
        
        # Create image column with first image
        df_merged['image'] = df_merged['images'].apply(extract_first_image)
        
        # Drop image_rows column
        df_merged = df_merged.drop(columns=['images'])
        
        images_extracted = df_merged['image'].notna().sum()
        print(f"   Extracted {images_extracted} images ({images_extracted/len(df_merged)*100:.1f}%)")
    else:
        print("   No image_rows column found")
    
    # Resolve column conflicts (prefer wikidata version for duplicates)
    print("\n3️⃣ Resolving column conflicts...")
    # For columns that exist in both, prefer the wikidata version
    for col in ['category', 'city', 'latitude', 'longitude', 'name']:
        if f'{col}_raw' in df_merged.columns:
            # Fill missing values from raw dataset
            df_merged[col] = df_merged[col].fillna(df_merged[f'{col}_raw'])
            # Drop the raw version
            df_merged = df_merged.drop(columns=[f'{col}_raw'])

    # ==========================================================
    # Create combined category_type column
    # Combine any values present in the OSM category fields into a
    # single semicolon-separated string. This replaces keeping the
    # separate 'tourism','leisure','amenity','shop','historic' columns.
    osm_fields = ['tourism', 'leisure', 'amenity', 'shop', 'historic']

    def _combine_category_type(r: pd.Series) -> str:
        vals = []
        for f in osm_fields:
            v = r.get(f)
            if pd.notna(v) and str(v).strip() != '':
                vals.append(str(v).strip())
        # preserve order, unique
        seen = []
        for v in vals:
            if v not in seen:
                seen.append(v)
        return ';'.join(seen) if seen else ''

    df_merged['category_type'] = df_merged.apply(_combine_category_type, axis=1)
    
    # Calculate features
    print("\n4️⃣ Calculating distance to city center...")
    df_merged['distance_to_center_km'] = df_merged.apply(calculate_distance_to_city_center, axis=1)
    
    print("\n5️⃣ Calculating POI density (using KD-tree)...")
    df_merged['poi_density'] = calculate_poi_density(df_merged, k_neighbors=10)
    
    print("\n6️⃣ Calculating OSM data completeness...")
    df_merged['osm_completeness'] = df_merged.apply(calculate_osm_completeness, axis=1)
    
    print("\n7️⃣ Extracting semantic tags...")
    df_merged['semantic_tags'] = df_merged.apply(extract_semantic_tags, axis=1)
    df_merged['semantic_tags_str'] = df_merged['semantic_tags'].apply(
        lambda x: ';'.join(sorted(x)) if isinstance(x, set) else ''
    )
    
    print("\n8️⃣ Creating semantic tag binary features...")
    tag_features = create_semantic_tag_features(df_merged)
    df_merged = pd.concat([df_merged, tag_features], axis=1)
    print(f"   Created {len(tag_features.columns)} tag features")
    
    print("\n9️⃣ Creating cuisine binary features...")
    cuisine_features = create_cuisine_features(df_merged)
    df_merged = pd.concat([df_merged, cuisine_features], axis=1)
    print(f"   Created {len(cuisine_features.columns)} cuisine features")
    
    print("\n🔟 Creating OSM category tag features...")
    osm_tag_features = create_osm_category_tag_features(df_merged)
    df_merged = pd.concat([df_merged, osm_tag_features], axis=1)
    print(f"   Created {len(osm_tag_features.columns)} OSM category tag features")
    # Drop legacy individual OSM category columns now that we have 'category_type'
    try:
        df_merged = df_merged.drop(columns=osm_fields)
        print(f"   Dropped legacy OSM fields: {', '.join(osm_fields)}")
    except Exception:
        # If some fields weren't present, ignore
        pass
    
    print("\n1️⃣1️⃣ Creating Wikipedia-based features...")
    # Binary feature: has Wikipedia page
    df_merged['has_wikipedia'] = df_merged['wikipedia'].notna().astype(int)
    
    # Binary feature: has Wikidata entry
    df_merged['has_wikidata'] = df_merged['wikidata_id'].notna().astype(int)
    
    # Normalize pageviews (log scale)
    df_merged['wikipedia_pageviews_log'] = np.log1p(
        df_merged['wikipedia_pageviews_avg'].fillna(0)
    )
    
    print("\n1️⃣2️⃣ Detecting destination attractions...")
    df_merged['is_destination_attraction'] = df_merged.apply(is_destination_attraction, axis=1).astype(int)
    df_merged['destination_quality'] = df_merged.apply(calculate_destination_quality, axis=1)
    print(f"   Found {df_merged['is_destination_attraction'].sum()} destination attractions")
    
    print("\n1️⃣3️⃣ Calculating overall popularity score...")
    df_merged['popularity_score'] = df_merged.apply(calculate_popularity_score, axis=1)
    
    # Drop temporary columns
    df_merged = df_merged.drop(columns=['semantic_tags'])

    # Remove POIs without a valid name (empty string or missing)
    print("\n1️⃣4️⃣ Removing POIs without a name...")
    if 'name' in df_merged.columns:
        before_count = len(df_merged)
        name_mask = df_merged['name'].notna() & (df_merged['name'].astype(str).str.strip() != '')
        df_merged = df_merged[name_mask].copy()
        removed = before_count - len(df_merged)
        if before_count > 0:
            print(f"   Removed {removed} unnamed POIs ({removed/before_count*100:.2f}%)")
        else:
            print("   No POIs to process.")
    else:
        print("   Column 'name' not found; skipping removal of unnamed POIs.")

    return df_merged


# ==========================================================
# 🔟 Summary Statistics
# ==========================================================
def print_summary_statistics(df: pd.DataFrame):
    """Print summary statistics of the merged dataset."""
    print("\n" + "=" * 70)
    print("📈 DATASET SUMMARY STATISTICS")
    print("=" * 70)
    
    print(f"\n📍 Total POIs: {len(df)}")
    print(f"🏙️  Cities: {df['city'].unique().tolist()}")
    print(f"📂 Categories: {df['category'].nunique()}")
    
    print("\n🌟 Popularity Metrics:")
    print(f"   Distance to center (km): {df['distance_to_center_km'].describe()[['mean', 'std', 'min', 'max']].to_dict()}")
    print(f"   POI density: {df['poi_density'].describe()[['mean', 'std', 'min', 'max']].to_dict()}")
    print(f"   OSM completeness: {df['osm_completeness'].describe()[['mean', 'std', 'min', 'max']].to_dict()}")
    print(f"   Popularity score: {df['popularity_score'].describe()[['mean', 'std', 'min', 'max']].to_dict()}")
    
    print("\n📊 Wikipedia Coverage:")
    print(f"   Has Wikipedia page: {df['has_wikipedia'].sum()} ({df['has_wikipedia'].mean()*100:.1f}%)")
    print(f"   Has Wikidata ID: {df['has_wikidata'].sum()} ({df['has_wikidata'].mean()*100:.1f}%)")
    print(f"   Avg pageviews (with data): {df[df['wikipedia_pageviews_avg'] > 0]['wikipedia_pageviews_avg'].mean():.0f}")
    
    print("\n🏷️  Semantic Tags:")
    tag_cols = [col for col in df.columns if col.startswith('tag_')]
    tag_counts = df[tag_cols].sum().sort_values(ascending=False)
    print(f"   Total unique tags: {len(tag_cols)}")
    print(f"   Top 10 tags:")
    for tag, count in tag_counts.head(10).items():
        tag_name = tag.replace('tag_', '')
        print(f"      {tag_name}: {count} ({count/len(df)*100:.1f}%)")
    
    print("\n🍽️  Cuisine Types:")
    cuisine_cols = [col for col in df.columns if col.startswith('cuisine_')]
    cuisine_counts = df[cuisine_cols].sum().sort_values(ascending=False)
    print(f"   Total cuisine types tracked: {len(cuisine_cols)}")
    print(f"   Top 10 cuisines:")
    for cuisine, count in cuisine_counts.head(10).items():
        cuisine_name = cuisine.replace('cuisine_', '')
        print(f"      {cuisine_name}: {count} ({count/len(df)*100:.1f}%)")
    
    print("\n🗺️  OSM Category Tags (from tourism/leisure/amenity/shop/historic):")
    # Note: OSM category tags now use tag_ prefix, need to distinguish from semantic tags
    # For display purposes, we'll show the total tag features which includes both
    tag_cols = [col for col in df.columns if col.startswith('tag_')]
    if tag_cols:
        # Ensure we only work with numeric columns
        tag_numeric_cols = [col for col in tag_cols if pd.api.types.is_numeric_dtype(df[col])]
        if tag_numeric_cols:
            tag_counts = df[tag_numeric_cols].sum().sort_values(ascending=False)
            print(f"   Total tag features (semantic + OSM categories): {len(tag_numeric_cols)}")
            print(f"   Top 10 tags:")
            for tag, count in tag_counts.head(10).items():
                tag_name = tag.replace('tag_', '')
                print(f"      {tag_name}: {count} ({count/len(df)*100:.1f}%)")
        else:
            print(f"   No numeric tag features found")
    else:
        print(f"   No tag features found")
    
    print("\n💾 Data Completeness:")
    key_fields = ['name', 'latitude', 'longitude', 'category', 'city', 'website', 'phone', 'opening_hours']
    for field in key_fields:
        if field in df.columns:
            completeness = df[field].notna().sum() / len(df) * 100
            print(f"   {field}: {completeness:.1f}%")


# ==========================================================
# 1️⃣1️⃣ Main Execution
# ==========================================================
def main():
    """Main execution function."""
    try:
        # Merge datasets and calculate features
        df_final = merge_datasets()
        
        # Print statistics
        print_summary_statistics(df_final)
        
        # Save to CSV
        print(f"\n💾 Saving to: {OUTPUT_FILE}")
        df_final.to_csv(OUTPUT_FILE, index=False)
        print(f"✅ Saved {len(df_final)} rows with {len(df_final.columns)} columns")
        
        # Print column names for reference
        print("\n📋 Generated Features:")
        print("   Core features:")
        core_features = ['osm_id', 'name', 'category', 'city', 'latitude', 'longitude',
                        'distance_to_center_km', 'poi_density', 'osm_completeness',
                        'popularity_score', 'has_wikipedia', 'has_wikidata',
                        'wikipedia_pageviews_avg', 'wikipedia_pageviews_log', 'sitelinks_count']
        for feat in core_features:
            if feat in df_final.columns:
                print(f"      ✓ {feat}")
        
        tag_features = [col for col in df_final.columns if col.startswith('tag_')]
        print(f"   Tag features (semantic + OSM categories): {len(tag_features)} features")
        
        cuisine_features = [col for col in df_final.columns if col.startswith('cuisine_')]
        print(f"   Cuisine types: {len(cuisine_features)} features")
        
        print("\n" + "=" * 70)
        print("✅ MERGE COMPLETE!")
        print("=" * 70)
        
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()
