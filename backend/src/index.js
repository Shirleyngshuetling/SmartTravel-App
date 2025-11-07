const express = require('express');
const app = express();

const { MongoClient } = require("mongodb");
const { Pool } = require("pg");

const mongo = new MongoClient("mongodb://mongo:27017");
const pg = new Pool({
  host: "postgres",
  user: "admin",
  password: "admin",
  database: "smarttravel",
  port: 5432,
});

app.get('/', (req, res) => res.send('Backend running!'));
app.listen(5000, () => console.log('Server running on port 5000'));
