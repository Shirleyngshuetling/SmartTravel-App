# Dataset Pipeline

Scripts for preparing and seeding the PostgreSQL database with cities, users, and places of interest (POIs).

## Setup

Install dependencies:

```bash
pip install -r requirements.txt
```

## Usage

Run the scripts in this order:

### 1. Seed Cities

```bash
python seed_cities.py
```

Reads `cities.csv` and populates the `cities` table with city names, coordinates, and geometry data.

### 2. Prepare Places

```bash
python prepare_places_for_db.py
```

Combines Google Places and OSM data into a database-ready format. Outputs `places_for_db.csv`.

### 3. Insert Users

```bash
python insert_users.py
```

Reads `users.csv` and populates the `users` table with user profiles and preferences.

### 4. Insert POIs

```bash
python insert_pois.py
```

Reads `places_for_db.csv` and populates the `places_of_interest` table with place data, images, tags, and coordinates.

## Configuration

Database connection settings are defined in each script. Default values:

- **Host:** localhost
- **Port:** 5432
- **Database:** smarttravel
- **User:** admin
- **Password:** admin
