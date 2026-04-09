import { getRecommendedFeed } from "../../src/services/feedService.js";
import { mlGetRecommended } from "../../src/clients/mlClient.js";
import pool from "../../src/clients/pgClient.js";
import getMongo from "../../src/clients/mongoClient.js";
import logger from "../../src/utils/logger.js";

jest.mock("../../src/clients/mlClient.js", () => ({
  mlGetRecommended: jest.fn(),
}));

jest.mock("../../src/clients/pgClient.js", () => ({
  __esModule: true,
  default: {
    query: jest.fn(),
  },
}));

jest.mock("../../src/clients/mongoClient.js", () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock("../../src/utils/logger.js", () => ({
  __esModule: true,
  default: {
    warn: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}));

function setupMongoMocks() {
  const featureStoreFindOne = jest.fn().mockResolvedValue(null);
  const poiStatsToArray = jest.fn().mockResolvedValue([]);
  const poiStatsFind = jest.fn().mockReturnValue({ toArray: poiStatsToArray });
  const recommendationLogsInsertOne = jest.fn().mockResolvedValue({ insertedId: "doc-1" });

  const mongo = {
    collection: jest.fn((name) => {
      if (name === "feature_store") {
        return { findOne: featureStoreFindOne };
      }
      if (name === "poi_behavioral_stats") {
        return { find: poiStatsFind };
      }
      if (name === "recommendation_logs") {
        return { insertOne: recommendationLogsInsertOne };
      }
      return {};
    }),
  };

  getMongo.mockResolvedValue(mongo);

  return {
    featureStoreFindOne,
    poiStatsFind,
    recommendationLogsInsertOne,
  };
}

describe("getRecommendedFeed popularity fallback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupMongoMocks();
  });

  test("falls back to popularity when ML errors and applies city/exclude filters", async () => {
    mlGetRecommended.mockRejectedValue(new Error("ML service unavailable"));

    pool.query
      .mockResolvedValueOnce({
        rows: [
          { place_id: "poi-1", popularity_score: "0.91" },
          { place_id: "poi-4", popularity_score: "0.76" },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            place_id: "poi-1",
            google_id: "g-1",
            place_name: "National Gallery",
            category: "museum",
            popularity_score: "0.91",
            image_urls: "https://example.com/1.jpg",
            lat: -33.0,
            lon: 151.0,
            tags: ["Art"],
            cuisine: [],
          },
          {
            place_id: "poi-4",
            google_id: "g-4",
            place_name: "Central Park",
            category: "park",
            popularity_score: "0.76",
            image_urls: "https://example.com/4.jpg",
            lat: -33.1,
            lon: 151.1,
            tags: ["Nature"],
            cuisine: [],
          },
        ],
      });

    const result = await getRecommendedFeed({
      user_id: "user-1",
      city: "Sydney",
      travel_date: "2026-04-09",
      travel_end_date: null,
      plan_id: null,
      exclude_ids: "poi-2,poi-3",
      page_size: 2,
    });

    expect(result.source).toBe("popularity_fallback");
    expect(result.recommendations.map((item) => item.place_id)).toEqual(["poi-1", "poi-4"]);
    expect(mlGetRecommended).toHaveBeenCalledWith(
      expect.objectContaining({
        city: "Sydney",
        exclude_ids: "poi-2,poi-3",
        limit: 2,
      })
    );

    const [fallbackSql, fallbackParams] = pool.query.mock.calls[0];
    expect(fallbackSql).toContain("LOWER(c.city_name) = LOWER($1)");
    expect(fallbackSql).toContain("poi.place_id <> ALL($2::text[])");
    expect(fallbackSql).toContain("ORDER BY poi.popularity_score DESC NULLS LAST");
    expect(fallbackParams).toEqual(["Sydney", ["poi-2", "poi-3"], 2]);
  });

  test("falls back to popularity when ML returns no recommendations", async () => {
    mlGetRecommended.mockResolvedValue({
      recommendations: [],
      user_features: { age: 29 },
      timestamp: "2026-04-09T00:00:00.000Z",
    });

    pool.query
      .mockResolvedValueOnce({
        rows: [{ place_id: "poi-9", popularity_score: "0.66" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            place_id: "poi-9",
            google_id: "g-9",
            place_name: "Sky Tower",
            category: "attraction",
            popularity_score: "0.66",
            image_urls: "https://example.com/9.jpg",
            lat: -36.8,
            lon: 174.7,
            tags: ["Landmark"],
            cuisine: [],
          },
        ],
      });

    const result = await getRecommendedFeed({
      user_id: "user-2",
      city: "Auckland",
      travel_date: "2026-04-10",
      travel_end_date: null,
      plan_id: null,
      exclude_ids: ["poi-3", "poi-4"],
      page_size: 5,
    });

    expect(result.source).toBe("popularity_fallback");
    expect(result.recommendations).toHaveLength(1);
    expect(result.recommendations[0].place_id).toBe("poi-9");
    expect(logger.warn).toHaveBeenCalledWith(
      "ML returned no recommendations, falling back to popularity recommendations",
      expect.objectContaining({ city: "Auckland", user_id: "user-2" })
    );

    const [, fallbackParams] = pool.query.mock.calls[0];
    expect(fallbackParams).toEqual(["Auckland", ["poi-3", "poi-4"], 5]);
  });

  test("returns empty recommendations when fallback also has no rows", async () => {
    mlGetRecommended.mockRejectedValue(new Error("timeout"));

    pool.query.mockResolvedValueOnce({ rows: [] });

    const result = await getRecommendedFeed({
      user_id: "user-3",
      city: "Melbourne",
      travel_date: "2026-04-11",
      travel_end_date: null,
      plan_id: null,
      exclude_ids: "poi-1,poi-2",
      page_size: 3,
    });

    expect(result.source).toBe("popularity_fallback");
    expect(result.recommendations).toEqual([]);
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(getMongo).not.toHaveBeenCalled();
  });
});