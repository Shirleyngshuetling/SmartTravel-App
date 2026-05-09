-- Seed minimal data for ML service startup in test environment

INSERT INTO cities (city_id, city_name, country, geom)
VALUES (
  'test_city_001',
  'Test City',
  'TT',
  ST_SetSRID(ST_MakePoint(0.0, 0.0), 4326)::geography
)
ON CONFLICT (city_id) DO NOTHING;

INSERT INTO places_of_interest (
  place_id,
  city_id,
  place_name,
  category,
  popularity_score,
  geom
)
VALUES
  (
    'test_place_cafe_001',
    'test_city_001',
    'Chill Cafe',
    'cafe',
    0.9,
    ST_SetSRID(ST_MakePoint(0.001, 0.001), 4326)::geography
  ),
  (
    'test_place_park_001',
    'test_city_001',
    'Sunny Park',
    'park',
    0.8,
    ST_SetSRID(ST_MakePoint(0.002, 0.002), 4326)::geography
  )
ON CONFLICT (place_id) DO NOTHING;

INSERT INTO poi_tags (place_id, tag_name)
VALUES
  ('test_place_cafe_001', 'cafe'),
  ('test_place_park_001', 'park')
ON CONFLICT (place_id, tag_name) DO NOTHING;
