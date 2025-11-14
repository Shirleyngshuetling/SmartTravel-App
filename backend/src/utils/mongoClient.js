import { MongoClient } from "mongodb";

const client = new MongoClient("mongodb://mongo:27017");

let dbInstance = null;

export default async function getMongo() {
  if (!dbInstance) {
    await client.connect();
    dbInstance = client.db("smarttravel");
  }
  return dbInstance;
}
