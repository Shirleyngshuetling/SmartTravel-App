#!/usr/bin/env python3
"""Add Google Place IDs to merged POI dataset.

This script enriches the merged training dataset with Google Place IDs by
matching POIs based on name, latitude, and longitude. It uses the Google
Places (New) Text Search API with location bias to find the best match
for each POI.

The output is a cleaned dataset (``deepfm_training_dataset.csv``) containing
only successfully matched records with the following key columns:

- ``osm_id``: OpenStreetMap identifier
- ``name``: Place name
- ``latitude``, ``longitude``: Coordinates
- ``google_place_id``: Google Place ID (newly added)

Requirements
------------
- ``GOOGLE_PLACES_API_KEY`` must be set in the ``.env`` file at project root.
- Input file: ``data/processed/merged_data.csv``
- Output file: ``data/processed/deepfm_training_dataset.csv``

Usage
-----
Run from the command line::

    python add_google_place_id.py

Notes
-----
- Rate limiting: 0.1s delay between API requests.
- Records without successful Google Place ID matches are dropped from output.
"""

import pandas as pd
import requests
import time
import os
from typing import Optional
from dotenv import load_dotenv

# Load environment variables from .env file
script_dir = os.path.dirname(os.path.abspath(__file__))
env_path = os.path.join(script_dir, '../../../../.env')
load_dotenv(env_path)

# Google Places API configuration
GOOGLE_API_KEY = os.getenv('GOOGLE_PLACES_API_KEY', '')
PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"

# Rate limiting
REQUEST_DELAY = 0.1  # seconds between requests to avoid rate limits


def get_google_place_id(name: str, latitude: float, longitude: float, radius: int = 500) -> Optional[str]:
    """Retrieve Google Place ID for a POI via Text Search API.

    Uses the Google Places (New) API Text Search endpoint with a location
    bias circle to find the best match for the given POI name and coordinates.

    Parameters
    ----------
    name : str
        Name of the place to search for.
    latitude : float
        Latitude coordinate of the POI.
    longitude : float
        Longitude coordinate of the POI.
    radius : int, optional
        Search bias radius in meters (default: 500).

    Returns
    -------
    str or None
        Google Place ID of the best match, or ``None`` if no match found
        or if an error occurs.
    """
    if not GOOGLE_API_KEY:
        print("[WARNING] GOOGLE_PLACES_API_KEY not set")
        return None
    
    try:
        # Use Text Search to find the specific place (New API)
        headers = {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_API_KEY,
            'X-Goog-FieldMask': 'places.displayName,places.id,places.location'
        }
        
        payload = {
            "textQuery": name,
            "locationBias": {
                "circle": {
                    "center": {
                        "latitude": latitude,
                        "longitude": longitude
                    },
                    "radius": float(radius)
                }
            }
        }
        
        response = requests.post(PLACES_SEARCH_URL, json=payload, headers=headers, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        if 'error' in data:
            print(f"API Error for {name}: {data['error'].get('message', '')}")
            return None
        
        places = data.get('places', [])
        
        if not places:
            return None
        
        # Return the first result (Google's best match)
        return places[0].get('id')
        
    except requests.exceptions.RequestException as e:
        print(f"Request error for {name}: {str(e)}")
        return None
    except Exception as e:
        print(f"Unexpected error for {name}: {str(e)}")
        return None


def process_merged_data(input_file: str, output_file: str) -> None:
    """Process merged POI dataset and enrich with Google Place IDs.

    Reads the input CSV, queries the Google Places API for each record,
    adds the ``google_place_id`` column, and saves only successfully
    matched records to the output file.

    Parameters
    ----------
    input_file : str
        Path to the input CSV file (merged_data.csv).
    output_file : str
        Path to the output CSV file (deepfm_training_dataset.csv).

    Notes
    -----
    - Rows without a successful Google Place ID match are dropped.
    - Progress is logged every 10 records.
    """
    print(f"[INFO] Reading data from {input_file}...")
    df = pd.read_csv(input_file)
    
    print(f"[INFO] Found {len(df)} records to process")
    
    # Create output dataframe by copying input and adding new column
    output_df = df.copy()
    output_df['google_place_id'] = None
    
    # Process each row
    total = len(df)
    success_count = 0
    
    for idx, row in df.iterrows():
        if idx % 10 == 0:
            print(f"[INFO] Processing {idx + 1}/{total} ({(idx + 1) / total * 100:.1f}%)...")
        
        place_id = get_google_place_id(
            name=row['name'],
            latitude=row['latitude'],
            longitude=row['longitude']
        )
        
        output_df.at[idx, 'google_place_id'] = place_id
        
        if place_id:
            success_count += 1

        
    
    # Remove rows where google_place_id is missing
    output_df = output_df.dropna(subset=['google_place_id'])

    # Save results
    print(f"\n[INFO] Saving results to {output_file}...")
    output_df.to_csv(output_file, index=False)
    
    print(f"\n[SUCCESS] Complete!")
    print(f"[INFO] Total records processed: {total}")
    print(f"[SUCCESS] Successfully matched and saved: {len(output_df)}")
    print(f"[INFO] Removed (failed to match): {total - len(output_df)}")


def main() -> None:
    """Entry point for Google Place ID enrichment script.

    Validates input file existence and API key configuration before
    invoking the processing pipeline.
    """
    # Define file paths
    script_dir = os.path.dirname(os.path.abspath(__file__))
    input_file = os.path.join(script_dir, '../../processed/merged_data.csv')
    output_file = os.path.join(script_dir, '../../processed/deepfm_training_dataset.csv')
    
    # Check if input file exists
    if not os.path.exists(input_file):
        print(f"[ERROR] Input file not found: {input_file}")
        return
    
    # Check if API key is set
    if not GOOGLE_API_KEY:
        print("[ERROR] GOOGLE_PLACES_API_KEY not found in .env file")
        print(f"[INFO] Expected .env file at: {os.path.join(script_dir, '../../../../.env')}")
        return
    
    print(f"[INFO] Using Google Places API key: {GOOGLE_API_KEY[:10]}...")
    
    # Process the data
    process_merged_data(input_file, output_file)


if __name__ == "__main__":
    main()
