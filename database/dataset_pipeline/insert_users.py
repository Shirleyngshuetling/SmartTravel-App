import csv
import os
import psycopg2
from pathlib import Path
from typing import Optional

# -------------------------------------
# CONFIG
# -------------------------------------
CSV_PATH = Path("../../ml_service2/data/processed/users.csv")

DB_CONFIG = {
    "dbname": os.getenv("PG_DATABASE", "smarttravel"),
    "user": os.getenv("PG_USER", "admin"),
    "password": os.getenv("PG_PASSWORD", "admin"),
    "host": os.getenv("PG_HOST", "localhost"),
    "port": int(os.getenv("PG_PORT", 5432))
}

# -------------------------------------
# PERSONA TO PREFERENCE MAPPING
# -------------------------------------
PERSONA_MAPPING = {
    'family_traveler': 'entertainment',
    'foodie_explorer': 'foodie',
    'budget_tourist': 'nature_outdoor',
    'local_explorer': 'chill_relax',
    'culture_enthusiast': 'culture_history',
    'business_traveler': 'foodie',
}

# -------------------------------------
# SQL Insert Statement
# -------------------------------------
INSERT_USER_SQL = """
INSERT INTO users (
    user_id,
    username,
    full_name,
    email,
    password_hash,
    age,
    preference,
    price_sensitivity,
    home_city,
    preferred_city_id,
    profile_image_url,
    is_active
) VALUES (
    %(user_id)s,
    %(username)s,
    %(full_name)s,
    %(email)s,
    %(password_hash)s,
    %(age)s,
    %(preference)s,
    %(price_sensitivity)s,
    %(home_city)s,
    %(preferred_city_id)s,
    %(profile_image_url)s,
    %(is_active)s
)
ON CONFLICT (user_id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    age = EXCLUDED.age,
    preference = EXCLUDED.preference,
    price_sensitivity = EXCLUDED.price_sensitivity,
    home_city = EXCLUDED.home_city,
    preferred_city_id = EXCLUDED.preferred_city_id,
    updated_at = CURRENT_TIMESTAMP;
"""

# -------------------------------------
# HELPER FUNCTIONS
# -------------------------------------
def map_persona_to_preference(persona: str) -> str:
    """Map persona to preference category."""
    return PERSONA_MAPPING.get(persona, 'chill_relax')


def generate_email(user_id: str) -> str:
    """Generate a test email based on user_id."""
    return f"{user_id}@smarttravel.test"


def generate_password_hash(user_id: str) -> str:
    """Generate a mock password hash (in production, use bcrypt)."""
    return f"$2a$10$hashedpasswordfor{user_id}"


def get_or_create_city(cursor, city_name: str) -> Optional[int]:
    """Get city_id for a city name, create if doesn't exist."""
    if not city_name or city_name.strip() == '':
        return None
    
    city_name = city_name.strip()
    
    # Check if city exists
    cursor.execute(
        "SELECT city_id FROM cities WHERE city_name = %s LIMIT 1",
        (city_name,)
    )
    result = cursor.fetchone()
    
    if result:
        return result[0]
    
    # Create new city
    cursor.execute(
        "INSERT INTO cities (city_name, country) VALUES (%s, %s) RETURNING city_id",
        (city_name, 'Unknown')
    )
    return cursor.fetchone()[0]


def parse_user_record(row: dict, cursor) -> dict:
    """Parse a CSV row into a user record for database insertion."""
    # Get or create city
    preferred_city_id = None
    home_city_name = row.get('home_city', '').strip()
    if home_city_name:
        preferred_city_id = get_or_create_city(cursor, home_city_name)
    
    user_id = row['user_id']
    
    return {
        'user_id': user_id,
        'username': user_id,  # username same as user_id
        'full_name': user_id.replace('u', 'User '),  # e.g., "u001" -> "User 001"
        'email': generate_email(user_id),
        'password_hash': generate_password_hash(user_id),
        'age': int(row.get('age', 30)),
        'preference': map_persona_to_preference(row.get('persona', '')),
        'price_sensitivity': int(row.get('price_sensitivity', 3)),
        'home_city': home_city_name or 'London',
        'preferred_city_id': preferred_city_id,
        'profile_image_url': 'empty',
        'is_active': True
    }


# -------------------------------------
# MAIN LOGIC
# -------------------------------------
def insert_users_from_csv():
    """Read users.csv and insert into PostgreSQL database."""
    
    # Check if CSV exists
    if not CSV_PATH.exists():
        # Try alternative paths
        alternative_paths = [
            Path("../../ml_service2/data/users.csv"),
            Path("../users.csv"),
            Path("./users.csv")
        ]
        
        csv_path = None
        for alt_path in alternative_paths:
            if alt_path.exists():
                csv_path = alt_path
                break
        
        if not csv_path:
            raise FileNotFoundError(
                f"users.csv not found at {CSV_PATH} or alternative locations"
            )
    else:
        csv_path = CSV_PATH
    
    print(f"📄 Reading users from: {csv_path.absolute()}")
    
    # Connect to database
    print(f"🔌 Connecting to PostgreSQL at {DB_CONFIG['host']}:{DB_CONFIG['port']}...")
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    try:
        # Read CSV file
        with open(csv_path, 'r', encoding='utf-8') as csvfile:
            reader = csv.DictReader(csvfile)
            users = list(reader)
        
        print(f"✅ Found {len(users)} users in CSV")
        
        # Insert users
        print("👥 Inserting users into database...")
        inserted_count = 0
        updated_count = 0
        error_count = 0
        
        for idx, row in enumerate(users, 1):
            try:
                user_data = parse_user_record(row, cursor)
                
                # Check if user already exists
                cursor.execute(
                    "SELECT user_id FROM users WHERE user_id = %s",
                    (user_data['user_id'],)
                )
                exists = cursor.fetchone() is not None
                
                # Insert or update user
                cursor.execute(INSERT_USER_SQL, user_data)
                
                if exists:
                    updated_count += 1
                else:
                    inserted_count += 1
                
                # Progress indicator
                if idx % 10 == 0:
                    print(f"   Processed {idx}/{len(users)} users...", end='\r')
                
            except Exception as e:
                error_count += 1
                print(f"\n❌ Error processing user {row.get('user_id', 'unknown')}: {e}")
                continue
        
        # Commit all changes
        conn.commit()
        
        print(f"\n✅ Successfully inserted {inserted_count} new users")
        print(f"🔄 Successfully updated {updated_count} existing users")
        if error_count > 0:
            print(f"⚠️  Failed to process {error_count} users")
        
        # Verify the data
        print("\n🔍 Verifying inserted data...")
        cursor.execute("SELECT COUNT(*) FROM users")
        total_count = cursor.fetchone()[0]
        print(f"   Total users in database: {total_count}")
        
        # Show sample data
        cursor.execute("""
            SELECT user_id, username, email, age, home_city, preference 
            FROM users 
            LIMIT 5
        """)
        print("\n📊 Sample users:")
        print("+-----------+-------------+-------------------------+-----+-------------+------------------+")
        print("| user_id   | username    | email                   | age | home_city   | preference       |")
        print("+-----------+-------------+-------------------------+-----+-------------+------------------+")
        for row in cursor.fetchall():
            print(f"| {row[0]:<9} | {row[1]:<11} | {row[2]:<23} | {row[3]:<3} | {row[4]:<11} | {row[5]:<16} |")
        print("+-----------+-------------+-------------------------+-----+-------------+------------------+")
        
        print("\n✨ User insertion completed successfully!")
        
    except Exception as e:
        conn.rollback()
        print(f"\n💥 Error during user insertion: {e}")
        raise
    
    finally:
        cursor.close()
        conn.close()
        print("🔌 Database connection closed")


# -------------------------------------
# ENTRY POINT
# -------------------------------------
if __name__ == "__main__":
    try:
        insert_users_from_csv()
        print("\n🎉 All done!")
    except Exception as e:
        print(f"\n💥 Fatal error: {e}")
        exit(1)
