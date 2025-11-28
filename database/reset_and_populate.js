const { Client } = require('pg');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

// Database connection configuration
const dbConfig = {
  host: process.env.PG_HOST || 'localhost',
  port: process.env.PG_PORT || 5432,
  database: process.env.PG_DATABASE || 'smarttravel',
  user: process.env.PG_USER || 'admin',
  password: process.env.PG_PASSWORD || 'admin',
};

// Function to map persona to preference
function mapPersonaToPreference(persona) {
  const mapping = {
    'family_traveler': 'entertainment',
    'foodie_explorer': 'foodie',
    'budget_tourist': 'nature_outdoor',
    'local_explorer': 'chill_relax',
    'culture_enthusiast': 'culture_history',
    'business_traveler': 'foodie',
  };
  return mapping[persona] || 'chill_relax';
}

// Generate a random email based on user_id
function generateEmail(userId) {
  return `${userId}@smarttravel.test`;
}

// Generate a hash-like password (in real scenario use bcrypt)
function generatePasswordHash(userId) {
  return `$2a$10$hashedpasswordfor${userId}`;
}

async function resetAndPopulateDatabase() {
  const client = new Client(dbConfig);

  try {
    console.log('Connecting to PostgreSQL database...');
    await client.connect();
    console.log('Connected successfully!');

    // Drop all tables in correct order (respecting foreign key constraints)
    console.log('\n📦 Dropping existing tables...');
    const dropTablesSQL = `
      DROP TABLE IF EXISTS recommendation_places CASCADE;
      DROP TABLE IF EXISTS recommendations CASCADE;
      DROP TABLE IF EXISTS schedule_links CASCADE;
      DROP TABLE IF EXISTS search_history CASCADE;
      DROP TABLE IF EXISTS schedule_entries CASCADE;
      DROP TABLE IF EXISTS trip_days CASCADE;
      DROP TABLE IF EXISTS tripbag_items CASCADE;
      DROP TABLE IF EXISTS user_place_feedback CASCADE;
      DROP TABLE IF EXISTS travel_plans CASCADE;
      DROP TABLE IF EXISTS places_of_interest CASCADE;
      DROP TABLE IF EXISTS local_events CASCADE;
      DROP TABLE IF EXISTS weather_context CASCADE;
      DROP TABLE IF EXISTS users CASCADE;
      DROP TABLE IF EXISTS cities CASCADE;
      
      -- Drop functions and triggers
      DROP TRIGGER IF EXISTS update_users_t ON users;
      DROP TRIGGER IF EXISTS update_poi_t ON places_of_interest;
      DROP TRIGGER IF EXISTS update_plan_t ON travel_plans;
      DROP TRIGGER IF EXISTS update_schedule_t ON schedule_entries;
      DROP FUNCTION IF EXISTS update_timestamp() CASCADE;
    `;
    await client.query(dropTablesSQL);
    console.log('✅ All tables dropped successfully');

    // Read and execute init_postgres.sql to recreate tables
    console.log('\n🏗️  Recreating database schema...');
    const schemaPath = path.join(__dirname, 'init_postgres.sql');
    const schemaSQL = fs.readFileSync(schemaPath, 'utf8');
    await client.query(schemaSQL);
    console.log('✅ Database schema created successfully');

    // Read users CSV file (try multiple likely locations)
    console.log('\n📄 Locating users.csv file...');
    const possibleCsvPaths = [
      path.join(__dirname, '../ml_service2/data/processed/users.csv'),
      path.join(__dirname, '../ml_service2/data/users.csv'),
      path.join(__dirname, '../data/users.csv'),
      path.join(__dirname, './users.csv')
    ];

    let csvContent = null;
    let csvPath = null;
    for (const p of possibleCsvPaths) {
      if (fs.existsSync(p)) {
        csvPath = p;
        csvContent = fs.readFileSync(p, 'utf8');
        break;
      }
    }

    if (!csvContent) {
      throw new Error('users.csv not found in expected locations: ' + possibleCsvPaths.join(', '));
    }
    console.log(`✅ Found users CSV at ${csvPath}`);

    // Parse CSV
    const records = parse(csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
    console.log(`✅ Found ${records.length} users in CSV`);

    // Insert users into database
    console.log('\n👥 Inserting users into database...');
    let insertedCount = 0;
    
    for (const record of records) {
      try {
        // Resolve or create a city for preferred_city_id if home_city is present
        let preferredCityId = null;
        const homeCityName = record.home_city && record.home_city.trim();
        if (homeCityName) {
          const cityRes = await client.query('SELECT city_id FROM cities WHERE city_name = $1 LIMIT 1', [homeCityName]);
          if (cityRes.rows.length > 0) {
            preferredCityId = cityRes.rows[0].city_id;
          } else {
            const insertCityRes = await client.query(
              'INSERT INTO cities (city_name, country) VALUES ($1, $2) RETURNING city_id',
              [homeCityName, 'Unknown']
            );
            preferredCityId = insertCityRes.rows[0].city_id;
          }
        }

        const insertUserSQL = `
          INSERT INTO users (
            user_id, username, full_name, email, password_hash,
            age, preference, price_sensitivity, home_city, preferred_city_id,
            profile_image_url, is_active
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
          )
        `;

        const values = [
          record.user_id,
          record.user_id, // username same as user_id
          record.user_id.replace('u', 'User '), // full_name
          generateEmail(record.user_id),
          generatePasswordHash(record.user_id),
          parseInt(record.age) || 30,
          mapPersonaToPreference(record.persona),
          parseInt(record.price_sensitivity) || 3,
          record.home_city || 'London',
          preferredCityId, // preferred_city_id (may be null)
          'empty', // profile_image_url
          true, // is_active
        ];

        await client.query(insertUserSQL, values);
        insertedCount++;
        
        if (insertedCount % 10 === 0) {
          process.stdout.write(`\r   Inserted ${insertedCount}/${records.length} users...`);
        }
      } catch (err) {
        console.error(`\n❌ Error inserting user ${record.user_id}:`, err.message);
      }
    }
    
    console.log(`\n✅ Successfully inserted ${insertedCount} users`);

    // Verify the data
    console.log('\n🔍 Verifying inserted data...');
    const countResult = await client.query('SELECT COUNT(*) FROM users');
    console.log(`   Total users in database: ${countResult.rows[0].count}`);

    // Show sample data
    const sampleResult = await client.query('SELECT user_id, username, email, age, home_city, preference FROM users LIMIT 5');
    console.log('\n📊 Sample users:');
    console.table(sampleResult.rows);

    console.log('\n✨ Database reset and population completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Error during database reset and population:', error);
    throw error;
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

// Run the script
if (require.main === module) {
  resetAndPopulateDatabase()
    .then(() => {
      console.log('\n🎉 All done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n💥 Fatal error:', error);
      process.exit(1);
    });
}

module.exports = { resetAndPopulateDatabase };
