import pandas as pd

data = pd.DataFrame({
    "user_id": ["u1", "u2", "u3", "u1", "u2", "u3"],
    "destination": ["London", "Paris", "Rome", "Paris", "London", "Rome"],
    "weather": ["Clouds", "Clear", "Rain", "Rain", "Clear", "Clouds"],
    "temp": [16, 22, 18, 19, 24, 20],
    "budget": [1200, 1500, 900, 1300, 1100, 1000],
    "rating": [4.2, 4.5, 3.8, 4.1, 4.7, 4.0]
})
data.to_csv("smarttravel_sample.csv", index=False)
