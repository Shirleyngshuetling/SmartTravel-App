import pandas as pd
import torch
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error
from sklearn.preprocessing import LabelEncoder
import pickle
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
from model.utils import DATA_DIR, MODEL_DIR, seed_everything
import seaborn as sns, matplotlib.pyplot as plt

CSV_PATH = DATA_DIR / "processed" / "user_place_context.csv"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"

def train():
    seed_everything(42)

    # 1️⃣ Load dataset
    df = pd.read_csv(CSV_PATH)
    print(f"✅ Loaded dataset: {df.shape[0]} rows")

    # Fill in missing value
    df["price_level"] = df["price_level"].fillna(df["price_level"].median())
    df.to_csv("data/processed/user_place_context.csv", index=False)
    print("✅ Filled missing price_level values.")

    df = pd.read_csv(CSV_PATH)
    print(f"✅ Loaded dataset: {df.shape[0]} rows")

    # 2️⃣ Define feature types
    sparse_features = ["user_id", "home_city", "preference", "place_id", "category", "city", "weather"]
    dense_features = ["age", "place_rating", "price_level", "temp", "event_count", "avg_rank"]
    target = ["feedback_rating"]

    # 3️⃣ Encode categorical features
    label_encoders = {}

    for feat in sparse_features:
        df[feat] = df[feat].astype(str)  # ensure string before encoding
        le = LabelEncoder()
        df[feat] = le.fit_transform(df[feat])
        label_encoders[feat] = le

    # Save encoders for inference
    ENCODER_PATH = MODEL_DIR / "label_encoders.pkl"
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"✅ Saved label encoders to {ENCODER_PATH}")

    # 4️⃣ Split data
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)

    # 5️⃣ Define feature columns
    fixlen_feature_columns = [
        SparseFeat(feat, vocabulary_size=df[feat].nunique(), embedding_dim=8)
        for feat in sparse_features
    ] + [DenseFeat(feat, 1) for feat in dense_features]

    feature_names = get_feature_names(fixlen_feature_columns)

    # 6️⃣ Prepare model input
    train_model_input = {name: train_df[name].values for name in feature_names}
    test_model_input = {name: test_df[name].values for name in feature_names}

    # 7️⃣ Build model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DeepFM(
        linear_feature_columns=fixlen_feature_columns,
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device,
    )
    model.compile("adam", "mse", metrics=["mae"])

    # 8️⃣ Train model
    model.fit(
        train_model_input,
        train_df[target].values,
        batch_size=64,
        epochs=15,
        verbose=1,              # <— show full epoch logs
        validation_split=0.1,
    )

    # 9️⃣ Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"✅ Model saved to {MODEL_PATH}")
    preds = model.predict(test_model_input)
    mse = mean_squared_error(test_df["feedback_rating"], preds)
    mae = mean_absolute_error(test_df["feedback_rating"], preds)
    print(f"Training MSE: {mse:.4f}, MAE: {mae:.4f}")
    val_mse = mean_squared_error(test_df[target].values, preds)
    print(f"Validation MSE: {val_mse:.4f}")
    sns.countplot(x="feedback_rating", data=df)
    plt.title("Distribution of User Feedback Ratings")
    plt.show()


if __name__ == "__main__":
    train()
    
    
