import requests
import pandas as pd
import time
from pathlib import Path
from typing import Dict, List, Any, Optional
import json

"""fetch_overpass
=================

Utilities to fetch Points-Of-Interest (POIs) from OpenStreetMap using
the Overpass API and to enrich missing location data via Nominatim.

This module provides small helpers to:
- resolve city bounding boxes via Nominatim (`get_city_info`)
- build Overpass QL queries (`build_overpass_query`)
- execute queries and flatten the returned elements (`fetch_overpass_data`,
  `extract_poi_data`)
- optionally enrich POIs with reverse geocoding (`enrich_poi_with_nominatim`)
- save results incrementally (`save_progress`) and a `main()` runner

All top-level functions use NumPy-style docstrings. Print statements use
bracketed status tags such as `[SUCCESS]`, `[INFO]`, `[WARNING]`, and
`[ERROR]` to keep logs machine- and
human-readable.

Example
-------
Run as a script to fetch POIs for cities configured in `CITIES`::

    python fetch_overpass.py

"""

# ==========================================================
# Configuration
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
OUTPUT_DIR = BASE_DIR / "processed"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# API endpoints
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"

# Cities to fetch data for
CITIES = [
    {"name": "Nottingham", "country": "UK"},
    {"name": "London", "country": "UK"}
]

# Categories of points of interest to fetch
POI_CATEGORIES = {
    "tourism": [
        "hotel", "motel", "guest_house", "hostel", "apartment",
        "museum", "gallery", "attraction", "viewpoint",
        "zoo", "theme_park", "aquarium"
    ],
    "leisure": [
        "park", "garden", "playground", "sports_centre", "stadium",
        "swimming_pool", "fitness_centre", "golf_course",
        "marina", "beach_resort", "water_park", "ice_rink",
        "bowling_alley", "amusement_arcade", "escape_game"
    ],
    "amenity": [
        "restaurant", "cafe", "fast_food", "bar", "pub", "biergarten",
        "food_court", "ice_cream", "cinema", "theatre", "nightclub",
        "library",  "arts_centre", "casino",
        "marketplace"
    ],
    "shop": [
        "mall",
        "bakery", "cheese", "chocolate", "coffee",
        "confectionery", "deli", "seafood", "tea", "wine",
        "books", "gift", "art", "craft", "florist", "garden_centre"
    ],
    "historic": [
        "castle", "monument", "memorial", "archaeological_site",
        "ruins", "fort", "manor", "building", "church", "cathedral"
    ]
}

# Rate limiting
REQUEST_DELAY = 1.1  # seconds between requests


# ==========================================================
# Nominatim API - Get city boundaries and coordinates
# ==========================================================
def get_city_info(city_name: str, country: str = "UK") -> Optional[Dict[str, Any]]:
    """
    Fetch city bounding box and center coordinates from Nominatim API.
    
    Args:
        city_name: Name of the city
        country: Country code
        
    Returns:
        Dictionary with city information or None if not found
    """
    params = {
        "q": f"{city_name}, {country}",
        "format": "json",
        "limit": 1,
        "addressdetails": 1
    }
    
    headers = {
        "User-Agent": "Tourism POI Fetcher/1.0"
    }
    
    try:
        response = requests.get(NOMINATIM_URL, params=params, headers=headers, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        if not data:
            print(f"[WARNING] City not found: {city_name}")
            return None
        
        result = data[0]
        city_info = {
            "name": city_name,
            "display_name": result.get("display_name"),
            "lat": float(result["lat"]),
            "lon": float(result["lon"]),
            "boundingbox": result.get("boundingbox"),  # [min_lat, max_lat, min_lon, max_lon]
            "osm_id": result.get("osm_id"),
            "osm_type": result.get("osm_type")
        }
        
        print(f"[SUCCESS] Found {city_name}: {city_info['display_name']}")
        return city_info
        
    except Exception as e:
        print(f"[ERROR] Error fetching city info for {city_name}: {e}")
        return None


# ==========================================================
# Overpass API - Fetch POI data
# ==========================================================
def build_overpass_query(bbox: List[float], category: str, values: List[str]) -> str:
    """
    Build Overpass QL query for fetching POIs.
    
    Args:
        bbox: Bounding box [min_lat, max_lat, min_lon, max_lon]
        category: OSM category (e.g., 'tourism', 'amenity')
        values: List of values for the category
        
    Returns:
        Overpass QL query string
    """
    # Convert bbox to Overpass format (south, north, west, east)
    overpass_bbox = f"{bbox[0]},{bbox[2]},{bbox[1]},{bbox[3]}"
    
    # Build query for multiple values
    # Use word boundary matching to handle semicolon-separated values
    # e.g., "restaurant;cafe" will match both "restaurant" and "cafe"
    value_filters = "|".join(values)
    
    query = f"""
    [out:json][timeout:180];
    (
      node["{category}"~"({value_filters})"]({overpass_bbox});
      way["{category}"~"({value_filters})"]({overpass_bbox});
      relation["{category}"~"({value_filters})"]({overpass_bbox});
    );
    out center tags;
    """
    
    return query


def fetch_overpass_data(query: str) -> Optional[List[Dict[str, Any]]]:
    """
    Execute Overpass API query and return results.
    
    Args:
        query: Overpass QL query string
        
    Returns:
        List of POI elements or None on error
    """
    try:
        response = requests.post(
            OVERPASS_URL,
            data={"data": query},
            timeout=200
        )
        response.raise_for_status()
        data = response.json()
        
        return data.get("elements", [])
        
    except Exception as e:
        print(f"[ERROR] Overpass API error: {e}")
        return None


def extract_poi_data(element: Dict[str, Any], city_name: str, category: str) -> Dict[str, Any]:
    """
    Extract and flatten POI data from Overpass element.
    
    Args:
        element: Overpass API element (node/way/relation)
        city_name: Name of the city
        category: OSM category
        
    Returns:
        Flattened dictionary with POI data
    """
    tags = element.get("tags", {})
    
    # Get coordinates (center for ways/relations)
    if element["type"] == "node":
        lat = element.get("lat")
        lon = element.get("lon")
    else:
        center = element.get("center", {})
        lat = center.get("lat")
        lon = center.get("lon")
    
    # Base information
    poi_data = {
        "osm_id": element.get("id"),
        "osm_type": element.get("type"),
        "category": category,
        "city": city_name,
        "latitude": lat,
        "longitude": lon,
        "name": tags.get("name"),
        "name_en": tags.get("name:en"),
        "alt_name": tags.get("alt_name"),
        "official_name": tags.get("official_name"),
        
        # Specific category type (now captures all values, including semicolon-separated)
        "tourism": tags.get("tourism"),
        "leisure": tags.get("leisure"),
        "amenity": tags.get("amenity"),
        "shop": tags.get("shop"),
        "historic": tags.get("historic"),
        
        # Address information
        "addr_housenumber": tags.get("addr:housenumber"),
        "addr_street": tags.get("addr:street"),
        "addr_city": tags.get("addr:city"),
        "addr_postcode": tags.get("addr:postcode"),
        "addr_country": tags.get("addr:country"),
        
        # Contact information
        "phone": tags.get("phone"),
        "mobile": tags.get("mobile"),
        "email": tags.get("email"),
        "website": tags.get("website"),
        "contact_website": tags.get("contact:website"),
        "contact_phone": tags.get("contact:phone"),
        "contact_email": tags.get("contact:email"),
        "facebook": tags.get("contact:facebook"),
        "instagram": tags.get("contact:instagram"),
        "twitter": tags.get("contact:twitter"),
        
        # Operating information
        "opening_hours": tags.get("opening_hours"),
        "opening_hours_covid19": tags.get("opening_hours:covid19"),
        
        # Descriptive information
        "description": tags.get("description"),
        "description_en": tags.get("description:en"),
        "wheelchair": tags.get("wheelchair"),
        "internet_access": tags.get("internet_access"),
        "wifi": tags.get("wifi"),
        
        # Ratings and capacity
        "stars": tags.get("stars"),
        "rating": tags.get("rating"),
        "capacity": tags.get("capacity"),
        "rooms": tags.get("rooms"),
        "beds": tags.get("beds"),
        
        # Cuisine and dining
        "cuisine": tags.get("cuisine"),
        "diet_vegetarian": tags.get("diet:vegetarian"),
        "diet_vegan": tags.get("diet:vegan"),
        "diet_gluten_free": tags.get("diet:gluten_free"),
        "outdoor_seating": tags.get("outdoor_seating"),
        "takeaway": tags.get("takeaway"),
        "delivery": tags.get("delivery"),
        
        # Brand and operator
        "brand": tags.get("brand"),
        "brand_wikidata": tags.get("brand:wikidata"),
        "operator": tags.get("operator"),
        "operator_wikidata": tags.get("operator:wikidata"),
        
        # Wikipedia and Wikidata
        "wikidata": tags.get("wikidata"),
        "wikipedia": tags.get("wikipedia"),
        
        # Building information
        "building": tags.get("building"),
        "building_levels": tags.get("building:levels"),
        
        # Image
        "image": tags.get("image"),
        "wikimedia_commons": tags.get("wikimedia_commons"),
        
        # Fee and payment
        "fee": tags.get("fee"),
        "charge": tags.get("charge"),
        "payment_cash": tags.get("payment:cash"),
        "payment_cards": tags.get("payment:cards"),
        "payment_credit_cards": tags.get("payment:credit_cards"),
        
        # Access
        "access": tags.get("access"),
        
        # Additional attributes
        "tourism_information": tags.get("information"),
        "ref": tags.get("ref"),
        "source": tags.get("source"),
        "start_date": tags.get("start_date"),
        "heritage": tags.get("heritage"),
        "listed_status": tags.get("listed_status"),
    }


    # Add all remaining tags as JSON for completeness
    remaining_tags = {k: v for k, v in tags.items() if k not in [
        "name", "name:en", "alt_name", "official_name",
        "tourism", "leisure", "amenity", "shop", "historic",
        "addr:housenumber", "addr:street", "addr:city", "addr:postcode", "addr:country",
        "phone", "mobile", "email", "website",
        "contact:website", "contact:phone", "contact:email",
        "contact:facebook", "contact:instagram", "contact:twitter",
        "opening_hours", "opening_hours:covid19",
        "description", "description:en", "wheelchair", "internet_access", "wifi",
        "stars", "rating", "capacity", "rooms", "beds",
        "cuisine", "diet:vegetarian", "diet:vegan", "diet:gluten_free",
        "outdoor_seating", "takeaway", "delivery",
        "brand", "brand:wikidata", "operator", "operator:wikidata",
        "wikidata", "wikipedia",
        "building", "building:levels",
        "image", "wikimedia_commons",
        "fee", "charge", "payment:cash", "payment:cards", "payment:credit_cards",
        "access", "information", "ref", "source", "start_date", "heritage", "listed_status"
    ]}
    
    if remaining_tags:
        poi_data["other_tags"] = json.dumps(remaining_tags)
    else:
        poi_data["other_tags"] = None
    
    return poi_data


# ==========================================================
# Fill missing data with Nominatim
# ==========================================================
def enrich_poi_with_nominatim(poi: Dict[str, Any]) -> Dict[str, Any]:
    """
    Use Nominatim reverse geocoding to fill missing city names or coordinates.
    
    Args:
        poi: POI dictionary
        
    Returns:
        Enriched POI dictionary
    """
    # If we have coordinates but missing city, do reverse geocoding
    if poi["latitude"] and poi["longitude"] and not poi["addr_city"]:
        try:
            reverse_url = "https://nominatim.openstreetmap.org/reverse"
            params = {
                "lat": poi["latitude"],
                "lon": poi["longitude"],
                "format": "json",
                "addressdetails": 1
            }
            headers = {"User-Agent": "Tourism POI Fetcher/1.0"}
            
            response = requests.get(reverse_url, params=params, headers=headers, timeout=10)
            response.raise_for_status()
            data = response.json()
            
            address = data.get("address", {})
            if not poi["addr_city"]:
                poi["addr_city"] = address.get("city") or address.get("town") or address.get("village")
            if not poi["addr_postcode"]:
                poi["addr_postcode"] = address.get("postcode")
            if not poi["addr_country"]:
                poi["addr_country"] = address.get("country")
                
            time.sleep(1)  # Respect rate limits
            
        except Exception as e:
            print(f"[WARNING] Nominatim enrichment failed for POI {poi.get('name', 'unknown')}: {e}")
    
    return poi


# ==========================================================
# Main execution
# ==========================================================
def save_progress(new_pois: List[Dict[str, Any]], output_file: Path, is_first: bool = False):
    """
    Append new POIs to CSV file.
    
    Args:
        new_pois: List of new POI dictionaries to append
        output_file: Path to output CSV file
        is_first: Whether this is the first save (create new file)
    """
    if not new_pois:
        return
    
    df_new = pd.DataFrame(new_pois)
    
    # Remove duplicates within the new batch
    initial_count = len(df_new)
    df_new = df_new.drop_duplicates(subset=["osm_id"], keep="first")
    removed = initial_count - len(df_new)
    if removed > 0:
        print(f"      Removed {removed} duplicates within batch")
    
    # Append to existing CSV or create new one
    if is_first or not output_file.exists():
        df_new.to_csv(output_file, index=False, encoding="utf-8", mode="w")
    else:
        df_new.to_csv(output_file, index=False, encoding="utf-8", mode="a", header=False)
    
    print(f"      [SUCCESS] Saved {len(df_new)} new POIs to {output_file.name}")


def main():
    """Main execution function."""
    output_file = OUTPUT_DIR / "overpass_pois_raw2.csv"
    is_first_save = True
    total_pois_saved = 0
    
    print("=" * 60)
    print("[INFO] Fetching Points of Interest from OpenStreetMap")
    print("=" * 60)
    
    # Process each city
    for city_config in CITIES:
        city_name = city_config["name"]
        country = city_config["country"]
        
        print(f"\n[INFO] Processing: {city_name}")
        print("-" * 60)
        
        # Get city boundaries from Nominatim
        city_info = get_city_info(city_name, country)
        if not city_info or not city_info.get("boundingbox"):
            print(f"[WARNING] Skipping {city_name} - no bounding box found")
            continue
        
        bbox = [float(x) for x in city_info["boundingbox"]]
        
        # Fetch data for each category
        for category, values in POI_CATEGORIES.items():
            category_pois = []  # Buffer for this category only
            
            print(f"\n  [INFO] Fetching {category}...")
            
            query = build_overpass_query(bbox, category, values)
            elements = fetch_overpass_data(query)
            
            if elements is None:
                print(f"    [WARNING] Failed to fetch {category} data")
                continue
            
            print(f"    [SUCCESS] Found {len(elements)} {category} POIs")
            
            # Process each element into the category buffer
            for element in elements:
                poi_data = extract_poi_data(element, city_name, category)
                category_pois.append(poi_data)
            
            # Save progress after each category and clear buffer
            save_progress(category_pois, output_file, is_first=is_first_save)
            total_pois_saved += len(category_pois)
            is_first_save = False
            category_pois.clear()  # Clear the buffer
            
            # Rate limiting
            time.sleep(REQUEST_DELAY)
    
    # Final processing and summary
    print("\n" + "=" * 60)
    print(f"[INFO] Final Processing...")
    
    if total_pois_saved == 0:
        print("[ERROR] No POIs found!")
        return
    
    # Read the saved CSV for final cleanup
    df = pd.read_csv(output_file)
    
    # Remove duplicates one final time (in case same POI was in multiple categories)
    initial_count = len(df)
    df = df.drop_duplicates(subset=["osm_id"], keep="first")
    duplicates_removed = initial_count - len(df)
    if duplicates_removed > 0:
        print(f"   Removed {duplicates_removed} duplicates in final cleanup")
        # Re-save without duplicates
        df.to_csv(output_file, index=False, encoding="utf-8")
    
    # Enrich missing data (optional - can be slow)
    print("\n[INFO] Enriching POIs with missing city data...")
    missing_city = df["addr_city"].isna().sum()
    print(f"   Found {missing_city} POIs with missing city information")
    
    # Only enrich a subset to avoid rate limiting
    if missing_city > 0:
        print("   Enriching first 50 missing entries (to respect rate limits)...")
        missing_mask = df["addr_city"].isna()
        missing_indices = df[missing_mask].head(50).index
        
        for idx in missing_indices:
            df.loc[idx] = enrich_poi_with_nominatim(df.loc[idx].to_dict())
        
        # Save enriched data
        df.to_csv(output_file, index=False, encoding="utf-8")
    
    print("\n" + "=" * 60)
    print(f"[SUCCESS] SUCCESS!")
    print(f"   Total POIs: {len(df)}")
    print(f"   Output file: {output_file}")
    print(f"   Columns: {len(df.columns)}")
    print("=" * 60)
    
    # Summary statistics
    print("\n Summary by Category:")
    print(df["category"].value_counts().to_string())
    
    print("\n Summary by City:")
    print(df["city"].value_counts().to_string())
    
    print("\n Top POI Types:")
    poi_types = []
    for col in ["tourism", "leisure", "amenity", "shop", "historic"]:
        if col in df.columns:
            poi_types.extend(df[col].dropna().tolist())
    
    if poi_types:
        from collections import Counter
        top_types = Counter(poi_types).most_common(20)
        for poi_type, count in top_types:
            print(f"   {poi_type}: {count}")


if __name__ == "__main__":
    main()
