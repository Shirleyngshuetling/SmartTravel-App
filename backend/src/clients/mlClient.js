import axios from "axios";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://10.249.84.179:8000";

const mlClient = axios.create({
  baseURL: ML_SERVICE_URL,
  timeout: 60000,
});

export async function mlGetRecommended({ user_id, city, travel_date }) {
  const res = await mlClient.get("/api/feed/recommended", {
    params: { user_id, city, travel_date },
  });
  return res.data;
}

export async function mlGetTrending({ city }) {
  const res = await mlClient.get("/api/feed/trending", { params: { city } });
  return res.data;
}

export async function mlGetNearby({ city }) {
  const res = await mlClient.get("/api/feed/nearby", { params: { city } });
  return res.data;
}

export async function mlGetDestinationDetails({ place_id }) {
  const res = await mlClient.get("/api/destination/details", { //
    params: { place_id },
  });
  return res.data;
}

export async function mlGetRecommendationScore({ user_id, place_id }) {
  const res = await mlClient.get("/api/destination/recommendation_score", { //
    params: { user_id, place_id },
  });
  return res.data;
}

export async function mlSearchDestination({ city, keyword }) {
  const res = await mlClient.get("/api/destination/search", {
    params: { city, keyword },
  });
  return res.data;
}

export async function mlUserOnboarding({ user_id, preferences }) {
  const res = await mlClient.post("/api/user/onboarding", {
    user_id,
    preferences,
  });
  return res.data;
}

export async function mlGetCurrentWeather({ city }) {
  const res = await mlClient.get("/api/weather/current", {
    params: { city },
  });
  return res.data;
}
