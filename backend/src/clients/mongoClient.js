import { MongoClient } from "mongodb";

const MONGO_URI = process.env.MONGO_URI || "mongodb://mongo:27017";
const MONGO_DB_NAME = process.env.MONGO_DB_NAME || "smarttravel";

const client = new MongoClient(MONGO_URI);

let dbInstance = null;

/**
 * Get a singleton MongoDB database instance.
 * @returns {Promise<Object>} The MongoDB database instance
 * @author Shirley Ng Shuet Ling (logic)
 */
export default async function getMongo() {
  if (!dbInstance) {
    await client.connect();
    dbInstance = client.db(MONGO_DB_NAME);
  }
  return dbInstance;
}
