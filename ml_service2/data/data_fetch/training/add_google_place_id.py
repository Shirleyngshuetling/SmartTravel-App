#!/usr/bin/env python3
"""
Script to add Google Place IDs to merged data.
Matches on latitude, longitude, and name.
Outputs to deepfm_training_dataset.csv with osm_id, name, and google_place_id columns.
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
PLACES_NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby"

# Rate limiting
REQUEST_DELAY = 0.1  # seconds between requests to avoid rate limits


def get_google_place_id(name: str, latitude: float, longitude: float, radius: int = 500) -> Optional[str]:
    """
    Get Google Place ID for a location using name and coordinates.
    
    Args:
        name: Name of the place
        latitude: Latitude coordinate
        longitude: Longitude coordinate
        radius: Search radius in meters (default 50m)
    
    Returns:
        Google Place ID if found, None otherwise
    """
    if not GOOGLE_API_KEY:
        print("Warning: GOOGLE_PLACES_API_KEY not set")
        return None
    
    try:
        # Use nearby search to find places (New API)
        headers = {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_API_KEY,
            'X-Goog-FieldMask': 'places.displayName,places.id,places.location'
        }
        
        payload = {
            "locationRestriction": {
                "circle": {
                    "center": {
                        "latitude": latitude,
                        "longitude": longitude
                    },
                    "radius": float(radius)
                }
            }
        }
        
        response = requests.post(PLACES_NEARBY_URL, json=payload, headers=headers, timeout=10)
        response.raise_for_status()
        data = response.json()
        
        if 'error' in data:
            print(f"API Error for {name}: {data['error'].get('message', '')}")
            return None
        
        places = data.get('places', [])
        
        if not places:
            return None
        
        # Try to find exact name match first
        name_lower = name.lower().strip()
        for place in places:
            place_name = place.get('displayName', {}).get('text', '').lower().strip()
            if place_name == name_lower:
                return place.get('id')
        
        # Try partial match
        for place in places:
            place_name = place.get('displayName', {}).get('text', '').lower().strip()
            if name_lower in place_name or place_name in name_lower:
                return place.get('id')
        
        # If no good match, return the closest one (first result)
        return places[0].get('id')
        
    except requests.exceptions.RequestException as e:
        print(f"Request error for {name}: {str(e)}")
        return None
    except Exception as e:
        print(f"Unexpected error for {name}: {str(e)}")
        return None


def process_merged_data(input_file: str, output_file: str):
    """
    Process merged data and add Google Place IDs.
    
    Args:
        input_file: Path to merged_data.csv
        output_file: Path to output CSV file
    """
    print(f"Reading data from {input_file}...")
    df = pd.read_csv(input_file)
    
    print(f"Found {len(df)} records to process")
    
    # Create output dataframe by copying input and adding new column
    output_df = df.copy()
    output_df['google_place_id'] = None
    
    # Process each row
    total = len(df)
    success_count = 0
    
    for idx, row in df.iterrows():
        if idx % 10 == 0:
            print(f"Processing {idx + 1}/{total} ({(idx + 1) / total * 100:.1f}%)...")
        
        place_id = get_google_place_id(
            name=row['name'],
            latitude=row['latitude'],
            longitude=row['longitude']
        )
        
        output_df.at[idx, 'google_place_id'] = place_id
        
        if place_id:
            success_count += 1

        
        # Rate limiting
        time.sleep(REQUEST_DELAY)
    
    # Remove rows where google_place_id is missing
    output_df = output_df.dropna(subset=['google_place_id'])

    # Save results
    print(f"\nSaving results to {output_file}...")
    output_df.to_csv(output_file, index=False)
    
    print(f"\nComplete!")
    print(f"Total records processed: {total}")
    print(f"Successfully matched and saved: {len(output_df)}")
    print(f"Removed (failed to match): {total - len(output_df)}")


def main():
    """Main function"""
    # Define file paths
    script_dir = os.path.dirname(os.path.abspath(__file__))
    input_file = os.path.join(script_dir, '../../processed/merged_data.csv')
    output_file = os.path.join(script_dir, '../../processed/deepfm_training_dataset.csv')
    
    # Check if input file exists
    if not os.path.exists(input_file):
        print(f"Error: Input file not found: {input_file}")
        return
    
    # Check if API key is set
    if not GOOGLE_API_KEY:
        print("Error: GOOGLE_PLACES_API_KEY not found in .env file")
        print(f"Expected .env file at: {os.path.join(script_dir, '../../../../.env')}")
        return
    
    print(f"Using Google Places API key: {GOOGLE_API_KEY[:10]}...")
    
    # Process the data
    process_merged_data(input_file, output_file)


if __name__ == "__main__":
    main()
