import { MongoClient } from 'mongodb';
import pkg from 'pg';
const { Client } = pkg;
import Redis from 'ioredis';
import { jest } from '@jest/globals';

jest.setTimeout(30000);

let mongoClient;
let mongoDb;
let pgClient;
let redisClient;

async function connectPgWithRetry(retries = 5, delay = 5000) {
  for (let i = 0; i < retries; i++) {
    try {
      const client = new Client({ connectionString: process.env.PG_URI });
      await client.connect();
      console.log('Postgres Connected');
      return client;
    } catch (err) {
      console.log(`Waiting for Postgres DB to be ready... (Attempt ${i + 1}/${retries})`);
      await new Promise(res => setTimeout(res, delay));
    }
  }
  throw new Error('Could not connect to Postgres after multiple attempts');
}

beforeAll(async () => {
  try {
    mongoClient = new MongoClient(process.env.MONGO_URI);
    await mongoClient.connect();
    mongoDb = mongoClient.db();
    console.log('Mongo Connected');
  } catch (e) {
    console.error('Mongo Connection Failed', e);
    throw e;
  }

  pgClient = await connectPgWithRetry();

  try {
    redisClient = new Redis({
      host: process.env.REDIS_HOST,
      port: process.env.REDIS_PORT
    });
    console.log('✅ Redis Connected');
  } catch (e) {
    console.error('Redis Connection Failed', e);
    throw e;
  }
});

afterEach(async () => {
  // 1. Clean Mongo (Safe Check)
  if (mongoDb) {
    const collections = await mongoDb.listCollections().toArray();
    for (const collection of collections) {
      if (collection.name !== 'system.indexes') {
        await mongoDb.collection(collection.name).deleteMany({});
      }
    }
  }

  // 2. Clean Postgres (Safe Check)
  if (pgClient) {
    // Truncate main tables - CASCADE will handle dependent tables
    await pgClient.query(`
      TRUNCATE TABLE 
        users, 
        cities,
        places_of_interest,
        travel_plans,
        trip_days,
        tripbag_items,
        schedule_entries,
        schedule_links,
        search_history,
        weather_context,
        recommendations,
        recommendation_places,
        local_events
      RESTART IDENTITY CASCADE
    `);
  }

  // 3. Clean Redis (Safe Check)
  if (redisClient) {
    await redisClient.flushall();
  }
});

afterAll(async () => {
  if (mongoClient) await mongoClient.close();
  if (pgClient) await pgClient.end();
  if (redisClient) await redisClient.quit();
});