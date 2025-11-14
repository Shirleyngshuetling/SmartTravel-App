import os
import pandas as pd
from sklearn.preprocessing import LabelEncoder
import joblib

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA_CZX = os.path.join(ROOT, 'Data_czx')
OUT_DIR = os.path.join(os.path.dirname(__file__), 'data')
MODEL_DIR = os.path.join(os.path.dirname(__file__), 'models')

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)


def load_places():
    # read attractions/restaurants/hotels and add category
    frames = []
    for cat in ['attractions', 'restaurants', 'hotels']:
        p = os.path.join(DATA_CZX, f"{cat}.csv")
        if os.path.exists(p):
            df = pd.read_csv(p)
            df['category'] = cat
            frames.append(df)
    if not frames:
        raise FileNotFoundError('没有找到任何 places CSV（Data_czx 下）')
    places = pd.concat(frames, ignore_index=True)
    # normalize columns
    if 'place_id' not in places.columns and 'id' in places.columns:
        places = places.rename(columns={'id': 'place_id'})
    return places


def prepare():
    users_p = os.path.join(DATA_CZX, 'users.csv')
    fb_p = os.path.join(DATA_CZX, 'feedback.csv')
    places = load_places()

    if not os.path.exists(users_p) or not os.path.exists(fb_p):
        raise FileNotFoundError('请先用 DataCollection 生成 users.csv 和 feedback.csv 到 Data_czx')

    users = pd.read_csv(users_p)
    fb = pd.read_csv(fb_p)

    # merge feedback with place info
    df = fb.merge(places[['place_id', 'name', 'category', 'city_searched', 'rating']], left_on='place_id', right_on='place_id', how='left')
    df = df.merge(users[['user_id', 'age', 'home_city', 'preference']], left_on='user_id', right_on='user_id', how='left')

    # target: rating (1-5), if not present fallback to feedback.rating column
    if 'rating' not in df.columns or df['rating'].isnull().all():
        # use feedback rating if exists
        df['target'] = df.get('rating_y') if 'rating_y' in df.columns else df.get('rating_x')
    else:
        df['target'] = df['rating']

    df['target'] = df['target'].fillna(3).astype(float)

    # Features: user_id, place_id, category, city_searched, preference, age
    features = ['user_id', 'place_id', 'category', 'city_searched', 'preference']

    encoders = {}
    for col in features:
        le = LabelEncoder()
        df[col] = le.fit_transform(df[col].astype(str))
        encoders[col] = le

    # normalize age to [0,1]
    df['age_norm'] = (df['age'].fillna(35) - 18) / (75 - 18)
    df['age_norm'] = df['age_norm'].clip(0, 1)

    out_cols = ['user_id', 'place_id', 'category', 'city_searched', 'preference', 'age_norm', 'target']
    train_p = os.path.join(OUT_DIR, 'deepfm_train.csv')
    df[out_cols].to_csv(train_p, index=False)
    enc_path = os.path.join(MODEL_DIR, 'encoders_deepfm.pkl')
    joblib.dump(encoders, enc_path)

    print('✅ deepfm_train.csv saved to', train_p)
    print('✅ encoders saved to', enc_path)


if __name__ == '__main__':
    prepare()
