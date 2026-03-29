import requests
from requests.utils import quote
import pandas as pd
import time
from pathlib import Path
from typing import Dict, List, Any, Optional
import json

"""Wikidata enrichment utilities
================================

This module enriches OpenStreetMap POIs with Wikidata information by:

- extracting Wikidata identifiers from OSM tags
- fetching entity data from the Wikidata API
- extracting common properties (instance_of, images, sitelinks, labels)
- optional pageview lookups via the Wikimedia Pageviews API

The functions are documented with NumPy-style docstrings. Logging
statements use bracketed status tags like ``[INFO]``, ``[SUCCESS]``,
``[WARNING]``, and ``[ERROR]`` to keep
console output machine- and human-friendly.

Typical usage::

    python fetch_wikidata.py

"""

# ==========================================================
# 0. Configuration
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "processed"
INPUT_FILE = PROCESSED_DIR / "overpass_pois_raw.csv"
OUTPUT_FILE = PROCESSED_DIR / "overpass_wikidata_pois.csv"

# API endpoints
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
PAGEVIEWS_API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article"

# Rate limiting
REQUEST_DELAY = 2  # seconds between requests


# ==========================================================
# 1. Wikidata API - Fetch entity data
# ==========================================================
def extract_wikidata_id(wikidata_value: str) -> Optional[str]:
    """
    Extract Wikidata ID from various formats.
    
    Args:
        wikidata_value: Wikidata value (could be Q123, URL, etc.)
        
    Returns:
        Cleaned Wikidata ID (e.g., 'Q123') or None
    """
    if pd.isna(wikidata_value) or not wikidata_value:
        return None
    
    wikidata_value = str(wikidata_value).strip()
    
    # If it's a URL, extract the ID
    if "wikidata.org" in wikidata_value:
        parts = wikidata_value.rstrip('/').split('/')
        wikidata_id = parts[-1]
    else:
        wikidata_id = wikidata_value
    
    # Validate format (should start with Q followed by digits)
    if wikidata_id and wikidata_id[0] == 'Q' and wikidata_id[1:].isdigit():
        return wikidata_id
    
    return None


def fetch_wikidata_entity(wikidata_id: str, max_retries: int = 15) -> Optional[Dict[str, Any]]:
    """
    Fetch Wikidata entity data using the MediaWiki API with exponential backoff on 429 errors.

    Args:
        wikidata_id: Wikidata ID (e.g., 'Q123')
        max_retries: Maximum number of retry attempts on 429 errors

    Returns:
        Entity data dictionary or None on error
    """
    params = {
        "action": "wbgetentities",
        "ids": wikidata_id,
        "format": "json",
        "props": "claims|sitelinks|labels|descriptions"
    }

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.127 Safari/537.36"
    }

    for attempt in range(max_retries):
        try:
            response = requests.get(WIKIDATA_API, params=params, headers=headers, timeout=15)

            if response.status_code == 429:
                retry_after = response.headers.get("Retry-After")
                if retry_after is not None:
                    try:
                        wait_time = float(retry_after)
                    except ValueError:
                        wait_time = 2 ** attempt
                    print(f"  [WARNING] Rate limited (429) for {wikidata_id}, Retry-After: {retry_after}s (attempt {attempt + 1}/{max_retries})")
                else:
                    wait_time = 2 ** attempt
                    print(f"  [WARNING] Rate limited (429) for {wikidata_id}, no Retry-After header, waiting {wait_time}s (attempt {attempt + 1}/{max_retries})")

                if attempt < max_retries - 1:
                    time.sleep(wait_time)
                    continue
                else:
                    print(f"  [WARNING] Rate limited (429) for {wikidata_id} after {max_retries} retries")
                    return None

            response.raise_for_status()
            data = response.json()

            entities = data.get("entities", {})
            if wikidata_id in entities:
                return entities[wikidata_id]

            return None

        except Exception as e:
            print(f"  [WARNING] Error fetching Wikidata for {wikidata_id}: {e}")
            return None


def extract_instance_of(entity: Dict[str, Any]) -> List[str]:
    """
    Extract 'instance of' (P31) claims from Wikidata entity.
    
    Args:
        entity: Wikidata entity dictionary
        
    Returns:
        List of instance IDs
    """
    claims = entity.get("claims", {})
    p31_claims = claims.get("P31", [])
    
    instances = []
    for claim in p31_claims:
        try:
            mainsnak = claim.get("mainsnak", {})
            datavalue = mainsnak.get("datavalue", {})
            value = datavalue.get("value", {})
            
            if isinstance(value, dict) and "id" in value:
                instances.append(value["id"])
        except:
            continue
    
    return instances


def extract_images(entity: Dict[str, Any]) -> List[str]:
    """
    Extract image (P18) claims from Wikidata entity.
    
    Args:
        entity: Wikidata entity dictionary
        
    Returns:
        List of image filenames
    """
    claims = entity.get("claims", {})
    p18_claims = claims.get("P18", [])
    
    images = []
    for claim in p18_claims:
        try:
            mainsnak = claim.get("mainsnak", {})
            datavalue = mainsnak.get("datavalue", {})
            value = datavalue.get("value")
            
            if value:
                images.append(value)
        except:
            continue
    
    return images


def extract_sitelinks_count(entity: Dict[str, Any]) -> int:
    """
    Count number of sitelinks (Wikipedia articles in different languages).
    
    Args:
        entity: Wikidata entity dictionary
        
    Returns:
        Number of sitelinks
    """
    sitelinks = entity.get("sitelinks", {})
    return len(sitelinks)


def extract_keywords(entity: Dict[str, Any]) -> List[str]:
    """
    Extract labels and descriptions as keywords.
    
    Args:
        entity: Wikidata entity dictionary
        
    Returns:
        List of keywords
    """
    keywords = []
    
    # Get labels in different languages
    labels = entity.get("labels", {})
    for lang, label_data in labels.items():
        value = label_data.get("value")
        if value and value not in keywords:
            keywords.append(value)
    
    # Get descriptions as additional keywords
    descriptions = entity.get("descriptions", {})
    for lang, desc_data in descriptions.items():
        value = desc_data.get("value")
        if value and value not in keywords:
            keywords.append(value)
    
    return keywords[:10]  # Limit to top 10

def extract_ticket_price(entity: Dict[str, Any]) -> Optional[str]:
    """
    Extract ticket/entrance fee price (P2555) from Wikidata entity.
    
    Args:
        entity: Wikidata entity dictionary
        
    Returns:
        Price string with currency or None
    """
    claims = entity.get("claims", {})
    
    # P2555 is the property for entrance fee
    price_claims = claims.get("P2555", [])
    
    if not price_claims:
        return None
    
    prices = []
    for claim in price_claims:
        try:
            mainsnak = claim.get("mainsnak", {})
            datavalue = mainsnak.get("datavalue", {})
            value = datavalue.get("value", {})
            
            if isinstance(value, dict):
                amount = value.get("amount")
                currency = value.get("unit", "")
                
                # Extract currency code from unit URL
                if currency and "/" in currency:
                    currency_code = currency.split("/")[-1]
                else:
                    currency_code = currency
                
                if amount:
                    # Remove leading + from amount
                    amount = amount.lstrip("+")
                    prices.append(f"{amount} {currency_code}")
        except:
            continue
    
    return "; ".join(prices) if prices else None

def get_wikipedia_pageviews(wikipedia_url: str) -> Optional[int]:
    """
    Fetch Wikipedia page views for the last 30 days.
    
    Args:
        wikipedia_url: Wikipedia article URL
        
    Returns:
        Average daily pageviews or None
    """
    if pd.isna(wikipedia_url) or not wikipedia_url:
        return None
    
    try:
        # Parse Wikipedia URL to get language and article title
        # Format: https://en.wikipedia.org/wiki/Article_Name
        parts = wikipedia_url.split('/')
        
        # Find wiki domain
        wiki_domain = None
        article_title = None
        
        for i, part in enumerate(parts):
            if 'wikipedia.org' in part:
                wiki_domain = part.replace('wikipedia.org', '')
                if i + 2 < len(parts):
                    article_title = parts[i + 2]
                break
        
        if not wiki_domain or not article_title:
            # Try alternative format: en:Article_Name
            if ':' in wikipedia_url:
                lang, article_title = wikipedia_url.split(':', 1)
                wiki_domain = f"{lang}."
            else:
                return None
        
        # Default to English if no language specified
        if not wiki_domain:
            wiki_domain = "en."
        
        wiki_domain = wiki_domain.strip('.')
        
        # Build API URL
        # Get pageviews for last 30 days
        from datetime import datetime, timedelta
        end_date = datetime.now()
        start_date = end_date - timedelta(days=30)
        
        url = f"{PAGEVIEWS_API}/{wiki_domain}.wikipedia/all-access/user/{article_title}/daily/{start_date.strftime('%Y%m%d')}/{end_date.strftime('%Y%m%d')}"
        
        headers = {
            "User-Agent": "CoolBot/0.0 (https://example.org/coolbot/; ethan.williamson.2006@gmial.com) generic-library/0.0"
        }
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        items = data.get("items", [])
        
        if items:
            total_views = sum(item.get("views", 0) for item in items)
            avg_views = total_views // len(items)
            return avg_views
        
        return None
        
    except Exception as e:
        # Pageviews API can be flaky, so we don't print errors
        return None


# ==========================================================
# 2. Process POIs
# ==========================================================
def enrich_poi_with_wikidata(poi_row: pd.Series) -> Dict[str, Any]:
    """
    Enrich a single POI with Wikidata information.
    
    Args:
        poi_row: DataFrame row containing POI data
        
    Returns:
        Dictionary with enriched data
    """
    wikidata_id = extract_wikidata_id(poi_row.get("wikidata"))
    
    if not wikidata_id:
        return {
            "osm_id": poi_row.get("osm_id"),
            "name": poi_row.get("name"),
            "wikidata_id": None,
            "instance_of": None,
            "images": None,
            "sitelinks_count": None,
            "wikipedia_pageviews_avg": None,
            "keywords": None,
            "ticket_price": None
        }
    
    
    # Fetch Wikidata entity
    entity = fetch_wikidata_entity(wikidata_id)
    
    if not entity:
        return {
            "osm_id": poi_row.get("osm_id"),
            "name": poi_row.get("name"),
            "wikidata_id": wikidata_id,
            "instance_of": None,
            "images": None,
            "sitelinks_count": None,
            "wikipedia_pageviews_avg": None,
            "keywords": None,
            "ticket_price":None
        }
    
    # Extract data
    instance_of = extract_instance_of(entity)
    images = extract_images(entity)
    sitelinks_count = extract_sitelinks_count(entity)
    keywords = extract_keywords(entity)
    ticket_price = extract_ticket_price(entity)
    
    # Get Wikipedia pageviews if available
    pageviews = None
    if poi_row.get("wikipedia"):
        pageviews = get_wikipedia_pageviews(poi_row.get("wikipedia"))
    
    return {
        "osm_id": poi_row.get("osm_id"),
        "name": poi_row.get("name"),
        "category": poi_row.get("category"),
        "city": poi_row.get("city"),
        "latitude": poi_row.get("latitude"),
        "longitude": poi_row.get("longitude"),
        "wikidata_id": wikidata_id,
        "instance_of": json.dumps(instance_of) if instance_of else None,
        "images": json.dumps(images) if images else None,
        "sitelinks_count": sitelinks_count,
        "wikipedia_pageviews_avg": pageviews,
        "keywords": json.dumps(keywords) if keywords else None,
        "ticket_price": ticket_price
    }


# ==========================================================
# 3. Main execution
# ==========================================================
def main():
    """Main execution function."""
    print("=" * 60)
    print("[INFO] Fetching Wikidata for POIs")
    print("=" * 60)
    
    # Load input CSV
    if not INPUT_FILE.exists():
        print(f"[ERROR] Input file not found: {INPUT_FILE}")
        return
    
    print(f"\n[INFO] Loading POIs from: {INPUT_FILE.name}")
    df = pd.read_csv(INPUT_FILE)
    print(f"   Total POIs: {len(df)}")
    
    # Filter POIs that have wikidata
    df_with_wikidata = df[df["wikidata"].notna()].copy()
    print(f"   POIs with Wikidata: {len(df_with_wikidata)}")
    
    if len(df_with_wikidata) == 0:
        print("[ERROR] No POIs with Wikidata found!")
        return
    
    # Process each POI
    print(f"\n[INFO] Fetching Wikidata information...")
    enriched_data = []
    
    total = len(df_with_wikidata)
    for idx, (_, poi_row) in enumerate(df_with_wikidata.iterrows(), 1):
        if idx % 10 == 0 or idx == 1:
            print(f"   Processing {idx}/{total}...")
        
        enriched = enrich_poi_with_wikidata(poi_row)
        enriched_data.append(enriched)
        
        # Rate limiting
        time.sleep(REQUEST_DELAY)
    
    # Convert to DataFrame
    df_enriched = pd.DataFrame(enriched_data)
    
    # Save to CSV
    df_enriched.to_csv(OUTPUT_FILE, index=False, encoding="utf-8")

    print("\n" + "=" * 60)
    print(f"[SUCCESS] SUCCESS!")
    print(f"   Total enriched POIs: {len(df_enriched)}")
    print(f"   Output file: {OUTPUT_FILE}")
    print("=" * 60)
    
    # Summary statistics
    print("\n Summary:")
    print(f"   POIs with instance_of: {df_enriched['instance_of'].notna().sum()}")
    print(f"   POIs with images: {df_enriched['images'].notna().sum()}")
    print(f"   POIs with sitelinks: {df_enriched['sitelinks_count'].notna().sum()}")
    print(f"   POIs with pageview data: {df_enriched['wikipedia_pageviews_avg'].notna().sum()}")
    print(f"   POIs with keywords: {df_enriched['keywords'].notna().sum()}")
    print(f"   POIs with ticket price: {df_enriched['ticket_price'].notna().sum()}")
    
    # Top categories by sitelinks
    if df_enriched['sitelinks_count'].notna().sum() > 0:
        print("\n[INFO] POIs with most Wikipedia language versions:")
        top_sitelinks = df_enriched.nlargest(10, 'sitelinks_count')[['name', 'city', 'sitelinks_count', 'category']]
        for _, row in top_sitelinks.iterrows():
            print(f"   {row['name']} ({row['city']}) - {row['sitelinks_count']} languages [{row['category']}]")
    
    # Top pageviews
    if df_enriched['wikipedia_pageviews_avg'].notna().sum() > 0:
        print("\n[INFO] POIs with highest Wikipedia pageviews:")
        top_pageviews = df_enriched.nlargest(10, 'wikipedia_pageviews_avg')[['name', 'city', 'wikipedia_pageviews_avg', 'category']]
        for _, row in top_pageviews.iterrows():
            print(f"   {row['name']} ({row['city']}) - {int(row['wikipedia_pageviews_avg'])} avg daily views [{row['category']}]")
    
    # Show some ticket prices
    if df_enriched['ticket_price'].notna().sum() > 0:
        print("\n[INFO] Sample POIs with ticket prices:")
        with_prices = df_enriched[df_enriched['ticket_price'].notna()][['name', 'city', 'ticket_price', 'category']].head(10)
        for _, row in with_prices.iterrows():
            print(f"   {row['name']} ({row['city']}) - {row['ticket_price']} [{row['category']}]")


if __name__ == "__main__":
    main()
