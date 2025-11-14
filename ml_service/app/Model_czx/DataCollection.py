# ...existing code...
import os
import sys
import time
import requests
import csv
import random
import uuid
from datetime import datetime

# ...existing code...

# 配置：优先使用环境变量 GOOGLE_API_KEY；若项目根目录存在 .env 文件（本地、不提交到版本库），则尝试从中加载
try:
    # 尝试使用 python-dotenv 加载位于仓库根（相对于此文件向上三层）的 .env
    from dotenv import load_dotenv
    env_path = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".env"))
    if os.path.exists(env_path):
        load_dotenv(env_path)
        print(f"Loaded environment from {env_path}")
except Exception:
    # 如果没有安装 python-dotenv 或加载失败，继续，后续会从系统环境变量读取
    pass

API_KEY = os.environ.get("GOOGLE_API_KEY")
if not API_KEY:
    raise RuntimeError("请先在终端中设置环境变量 GOOGLE_API_KEY，例如：export GOOGLE_API_KEY=\"YOUR_KEY\"，或在项目根目录创建 .env 并添加 GOOGLE_API_KEY=...")

# 输出目录（相对于工作区）
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "..", "Data_czx")
OUT_DIR = os.path.normpath(OUT_DIR)

os.makedirs(OUT_DIR, exist_ok=True)

# 英国若干城市（经纬度）
UK_CITIES = {
    "London": "51.5074,-0.1278",
    "Manchester": "53.4808,-2.2426",
    "Edinburgh": "55.9533,-3.1883",
    "Birmingham": "52.4862,-1.8904",
    "Glasgow": "55.8642,-4.2518",
    "Bristol": "51.4545,-2.5879",
    "Liverpool": "53.4084,-2.9916",
    "Leeds": "53.8008,-1.5491",
    "Cardiff": "51.4816,-3.1791"
}

PLACE_TYPES = {
    "attractions": "tourist_attraction",
    "restaurants": "restaurant",
    "hotels": "lodging"
}

# 限制：每个城市每类抓取最大数量（控制 API 调用）
MAX_PER_CITY_PER_TYPE = 8
RADIUS_METERS = 8000  # 搜索半径（米），覆盖城市范围时要适度增大

REQUEST_DELAY = 1.0  # 秒，避免短时间内过多请求

# Google Places endpoints
NEARBY_URL = "https://maps.googleapis.com/maps/api/place/nearbysearch/json"
DETAILS_URL = "https://maps.googleapis.com/maps/api/place/details/json"


def get_places_nearby(api_key, location, radius, place_type, max_results=20):
    results = []
    params = {
        "key": api_key,
        "location": location,
        "radius": radius,
        "type": place_type
    }
    while True:
        resp = requests.get(NEARBY_URL, params=params, timeout=10)
        data = resp.json()
        if data.get("status") not in ("OK", "ZERO_RESULTS"):
            # 简单重试/退避
            time.sleep(2)
            resp = requests.get(NEARBY_URL, params=params, timeout=10)
            data = resp.json()
        items = data.get("results", [])
        results.extend(items)
        if "next_page_token" in data and len(results) < max_results:
            token = data["next_page_token"]
            # next_page_token 需要短暂延迟后可用
            time.sleep(2)
            params = {"key": api_key, "pagetoken": token}
            continue
        break
        # 若已达到 max_results，截断（在外部处理）
    return results[:max_results]


def validate_api_key(api_key):
    """对 Google Places API 发起一次轻量请求以验证 API key 是否有效。
    返回 (True, message) 或 (False, error_message)
    """
    test_loc = list(UK_CITIES.values())[0] if UK_CITIES else "51.5074,-0.1278"
    params = {
        "key": api_key,
        "location": test_loc,
        "radius": 100,
        "type": "tourist_attraction"
    }
    try:
        resp = requests.get(NEARBY_URL, params=params, timeout=8)
        data = resp.json()
    except Exception as e:
        return False, f"网络请求失败: {e}"

    status = data.get("status")
    if status in ("OK", "ZERO_RESULTS"):
        # OK or ZERO_RESULTS 表示 key 有效且 API 可用
        return True, f"API key 验证成功 (status={status})"
    # 否则返回错误信息
    error_message = data.get("error_message") or data.get("status")
    return False, f"API key 验证失败: {error_message}"


def get_place_details(api_key, place_id):
    fields = ",".join([
        "place_id", "name", "formatted_address", "geometry", "formatted_phone_number",
        "international_phone_number", "website", "opening_hours", "rating",
        "user_ratings_total", "types", "price_level"
    ])
    params = {"key": api_key, "place_id": place_id, "fields": fields}
    resp = requests.get(DETAILS_URL, params=params, timeout=10)
    data = resp.json()
    if data.get("status") != "OK":
        return {}
    return data.get("result", {})


def normalize_place_detail(detail, category):
    return {
        "place_id": detail.get("place_id", ""),
        "name": detail.get("name", ""),
        "category": category,
        "types": "|".join(detail.get("types", [])),
        "address": detail.get("formatted_address", ""),
        "lat": detail.get("geometry", {}).get("location", {}).get("lat", ""),
        "lng": detail.get("geometry", {}).get("location", {}).get("lng", ""),
        "phone": detail.get("formatted_phone_number") or detail.get("international_phone_number") or "",
        "website": detail.get("website", ""),
        "rating": detail.get("rating", ""),
        "user_ratings_total": detail.get("user_ratings_total", ""),
        "price_level": detail.get("price_level", ""),
        "opening_hours": ";".join(detail.get("opening_hours", {}).get("weekday_text", [])) if detail.get("opening_hours") else ""
    }


def collect_places(api_key, cities=UK_CITIES, place_types=PLACE_TYPES, max_per_city_per_type=MAX_PER_CITY_PER_TYPE):
    collected = {"attractions": [], "restaurants": [], "hotels": []}
    for city, loc in cities.items():
        for out_name, ptype in place_types.items():
            print(f"抓取 {city} 的 {out_name}（类型 {ptype}）...")
            nearby = get_places_nearby(api_key, loc, RADIUS_METERS, ptype, max_results=max_per_city_per_type)
            for item in nearby:
                pid = item.get("place_id")
                time.sleep(REQUEST_DELAY)
                details = get_place_details(api_key, pid)
                record = normalize_place_detail(details, out_name)
                record["city_searched"] = city
                collected[out_name].append(record)
            time.sleep(REQUEST_DELAY)
    return collected


def save_csv(path, rows, fieldnames):
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for r in rows:
            writer.writerow({k: r.get(k, "") for k in fieldnames})


def generate_fake_users(n=50):
    first_names = ["Alex", "Sam", "Chris", "Taylor", "Jordan", "Casey", "Morgan", "Jamie", "Riley", "Avery"]
    last_names = ["Smith", "Jones", "Brown", "Wilson", "Taylor", "Davies", "Evans", "Thomas", "Roberts", "Johnson"]
    users = []
    cities = list(UK_CITIES.keys())
    prefs = ["sightseeing", "food", "hotel_comfort", "budget", "nightlife", "culture"]
    for i in range(n):
        uid = "u" + uuid.uuid4().hex[:8]
        users.append({
            "user_id": uid,
            "name": f"{random.choice(first_names)} {random.choice(last_names)}",
            "age": random.randint(18, 75),
            "home_city": random.choice(cities),
            "preference": random.choice(prefs)
        })
    return users


def simulate_feedback(users, places_by_category, interactions_per_user=6):
    # places_by_category: dict category -> list of place records
    all_places = []
    for lst in places_by_category.values():
        all_places.extend(lst)
    feedback = []
    comments = [
        "非常好，强烈推荐", "一般般，体验平平", "环境不错，适合拍照", "服务有待提升", "性价比高", "设施陈旧但位置优越",
        "食物美味", "房间干净整洁", "景点人很多但值得一去"
    ]
    for u in users:
        n = random.randint(max(1, interactions_per_user - 2), interactions_per_user + 2)
        sampled = random.sample(all_places, min(n, len(all_places)))
        for p in sampled:
            rating = random.randint(1, 5)
            fb = {
                "feedback_id": "f" + uuid.uuid4().hex[:8],
                "user_id": u["user_id"],
                "place_id": p.get("place_id", ""),
                "place_name": p.get("name", ""),
                "rating": rating,
                "comment": random.choice(comments),
                "timestamp": datetime.utcnow().isoformat() + "Z"
            }
            feedback.append(fb)
    return feedback


def main():
    print("开始抓取数据（限制在英国）。请确保已经设置 GOOGLE_API_KEY 环境变量。")
    # 在开始大量抓取前验证 API key
    ok, msg = validate_api_key(API_KEY)
    print(msg)
    if not ok:
        print("API key 无效或 Google Places API 未启用。请检查密钥、API 启用状态与计费，然后重试。")
        sys.exit(1)

    places = collect_places(API_KEY)
    # 去重（以 place_id 为准）
    for cat, lst in places.items():
        unique = {}
        for r in lst:
            pid = r.get("place_id")
            if pid and pid not in unique:
                unique[pid] = r
        places[cat] = list(unique.values())

    # 写入 CSV（景点/餐饮/酒店）
    for cat, lst in places.items():
        if not lst:
            print(f"警告：类别 {cat} 没有抓到数据")
        keys = ["place_id", "name", "category", "types", "address", "city_searched", "lat", "lng",
                "phone", "website", "rating", "user_ratings_total", "price_level", "opening_hours"]
        out_path = os.path.join(OUT_DIR, f"{cat}.csv")
        save_csv(out_path, lst, keys)
        print(f"已保存 {len(lst)} 条 {cat} 到 {out_path}")

    # 模拟用户与反馈
    users = generate_fake_users(n=60)
    users_path = os.path.join(OUT_DIR, "users.csv")
    save_csv(users_path, users, ["user_id", "name", "age", "home_city", "preference"])
    print(f"已保存 {len(users)} 模拟用户到 {users_path}")

    feedback = simulate_feedback(users, places, interactions_per_user=5)
    fb_path = os.path.join(OUT_DIR, "feedback.csv")
    save_csv(fb_path, feedback, ["feedback_id", "user_id", "place_id", "place_name", "rating", "comment", "timestamp"])
    print(f"已保存 {len(feedback)} 条模拟反馈到 {fb_path}")

    print("数据抓取与生成完成。目录：", OUT_DIR)


if __name__ == "__main__":
    main()
# ...existing code...