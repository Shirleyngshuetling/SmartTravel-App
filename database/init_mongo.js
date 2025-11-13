db = db.getSiblingDB("smarttravel");

db.createCollection("user_behavior");
db.user_behavior.insertOne({
  user_id: "demo_user",
  action: "app_start",
  timestamp: new Date()
});
