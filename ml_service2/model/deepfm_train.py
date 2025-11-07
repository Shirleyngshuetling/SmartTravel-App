import pandas as pd
import torch
from sklearn.model_selection import train_test_split
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
from model.utils import DATA_DIR, MODEL_DIR, seed_everything

CSV_PATH = DATA_DIR / "smarttravel_sample.csv"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"

def train():
    seed_everything(42)

    # 1️⃣ Load dataset
    df = pd.read_csv(CSV_PATH)
    sparse_features = ["user_id", "destination", "weather"]
    dense_features = ["temp", "budget"]
    target = ["rating"]

    # 2️⃣ Encode categorical features numerically
    for feat in sparse_features:
        df[feat] = df[feat].astype("category").cat.codes

    # 3️⃣ Split train/test
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)

    # 4️⃣ Define feature columns
    fixlen_feature_columns = [
        SparseFeat(feat, vocabulary_size=df[feat].nunique(), embedding_dim=8)
        for feat in sparse_features
    ] + [DenseFeat(feat, 1) for feat in dense_features]

    feature_names = get_feature_names(fixlen_feature_columns)

    # 5️⃣ Prepare model input dicts
    train_model_input = {name: train_df[name].values for name in feature_names}
    test_model_input = {name: test_df[name].values for name in feature_names}

    # 6️⃣ Create & compile DeepFM model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DeepFM(
        linear_feature_columns=fixlen_feature_columns,
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device,
    )
    model.compile("adam", "mse", metrics=["mae"])

    # 7️⃣ Train
    model.fit(
        train_model_input,
        train_df[target].values,
        batch_size=32,
        epochs=20,
        verbose=2,
        validation_split=0.1,
    )

    # 8️⃣ Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"✅ DeepFM model saved to {MODEL_PATH}")

if __name__ == "__main__":
    train()
