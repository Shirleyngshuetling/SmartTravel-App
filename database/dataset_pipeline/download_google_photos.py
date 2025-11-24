import pandas as pd
import requests
from pathlib import Path
import os

API_KEY = os.getenv("GOOGLE_PLACES_API_KEY")

# Your processed folder
CSV_PATH = "../../ml_service2/data/processed/google_places_multilabel.csv"
IMG_DIR = Path("../../content_delivery/html/photos")
IMG_DIR.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(CSV_PATH)

def download_photo(photo_ref, out_path, image_url=None):
    """Download a Google Place photo by photoreference or direct lh3 link."""
    # If we have an lh3 link, use it directly
    if image_url and isinstance(image_url, str) and "lh3.googleusercontent.com" in image_url:
        url = image_url
        print("   Using direct lh3 link")
    elif photo_ref:
        # Fall back to photo reference API
        url = (
            f"https://maps.googleapis.com/maps/api/place/photo"
            f"?maxwidth=1600"
            f"&photoreference={photo_ref}"
            f"&key={API_KEY}"
        )
        print("   Using photo reference API")
    else:
        return False

    try:
        r = requests.get(url, stream=True, timeout=10)
        if r.status_code != 200:
            print("❌ Failed:", r.status_code, url)
            return False

        with open(out_path, "wb") as f:
            for chunk in r.iter_content(1024):
                f.write(chunk)

        return True

    except Exception as e:
        print("❌ Error downloading", e)
        return False


for idx, row in df.iterrows():
    photo_ref = row.get("photo_reference")
    place_id = row.get("place_id")
    image_url = row.get("image_url")

    # Skip if we have neither photo_ref nor image_url
    if not ((isinstance(photo_ref, str) and len(photo_ref) >= 5) or 
            (isinstance(image_url, str) and "lh3.googleusercontent.com" in image_url)):
        continue

    out_path = IMG_DIR / f"{place_id}.jpg"

    # Skip if downloaded already
    if out_path.exists():
        continue

    print("⬇️ Downloading:", place_id)
    success = download_photo(photo_ref, out_path, image_url)

    if success:
        print("   ✔ Saved:", out_path)
    else:
        print("   ❌ Failed")
