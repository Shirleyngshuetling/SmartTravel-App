"""DeepFM implementation for travel recommendation.

Usage:
  - Place CSV files in the workspace `Data_czx/` (users.csv, feedback.csv, attractions.csv, restaurants.csv, hotels.csv).
  - Run as a script to train a small model and save artifacts:
      python3 Model.py --data_dir ../../../Data_czx --epochs 3 --test

Provides functions:
  - train_and_save(...)
  - recommend_for_user(user_id, k=10, model_dir=.)

This is a lightweight, self-contained implementation using PyTorch.
"""
import os
import argparse
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
import joblib

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader


class InteractionDataset(Dataset):
    def __init__(self, df, cat_cols, num_cols=None):
        self.df = df.reset_index(drop=True)
        self.cat_cols = cat_cols
        self.num_cols = num_cols or []

    def __len__(self):
        return len(self.df)

    def __getitem__(self, idx):
        row = self.df.iloc[idx]
        cat_feats = [int(row[c]) for c in self.cat_cols]
        num_feats = [float(row[c]) for c in self.num_cols] if self.num_cols else []
        # 柔性获取 rating：如果不存在，则当作正交互 (1.0)
        if "rating" in row.index:
            try:
                y = float(row["rating"])
            except Exception:
                y = 1.0
        else:
            y = 1.0
        return {
            "cat": torch.tensor(cat_feats, dtype=torch.long),
            "num": torch.tensor(num_feats, dtype=torch.float) if num_feats else torch.tensor([], dtype=torch.float),
            "y": torch.tensor([y], dtype=torch.float),
        }


class DeepFM(nn.Module):
    def __init__(self, field_dims, embed_dim=8, mlp_dims=[64, 32], dropout=0.2, num_numeric=0):
        """field_dims: list of cardinalities for each categorical field"""
        super().__init__()
        self.num_fields = len(field_dims)
        self.embed_dim = embed_dim
        # embeddings for second-order (factorized)
        self.embedding = nn.ModuleList([nn.Embedding(dim, embed_dim) for dim in field_dims])
        # first-order linear term
        self.linear = nn.ModuleList([nn.Embedding(dim, 1) for dim in field_dims])

        # deep part
        input_dim = self.num_fields * embed_dim + num_numeric
        layers = []
        for d in mlp_dims:
            layers.append(nn.Linear(input_dim, d))
            layers.append(nn.ReLU())
            layers.append(nn.Dropout(p=dropout))
            input_dim = d
        self.mlp = nn.Sequential(*layers)
        self.mlp_last = nn.Linear(input_dim, 1)

    def forward(self, x_cat, x_num=None):
        # x_cat: (batch, num_fields)
        batch_size = x_cat.size(0)
        # linear term
        linear_terms = [emb(x_cat[:, i]).view(batch_size, -1) for i, emb in enumerate(self.linear)]
        linear = torch.sum(torch.cat(linear_terms, dim=1), dim=1, keepdim=True)

        # embeddings for FM second order
        embeds = [emb(x_cat[:, i]) for i, emb in enumerate(self.embedding)]  # list of (b, d)
        stacked = torch.stack(embeds, dim=1)  # (b, num_fields, d)
        sum_square = torch.sum(stacked, dim=1) ** 2  # (b, d)
        square_sum = torch.sum(stacked ** 2, dim=1)  # (b, d)
        fm = 0.5 * torch.sum(sum_square - square_sum, dim=1, keepdim=True)  # (b,1)

        # deep part
        deep_in = stacked.view(batch_size, -1)
        if x_num is not None and x_num.numel() > 0:
            deep_in = torch.cat([deep_in, x_num], dim=1)
        deep = self.mlp(deep_in)
        deep = self.mlp_last(deep)

        out = linear + fm + deep
        return out.squeeze(1)


def load_and_prepare(data_dir):
    # Read CSVs
    users = pd.read_csv(os.path.join(data_dir, "users.csv"))
    feedback = pd.read_csv(os.path.join(data_dir, "feedback.csv"))
    # items: combine categories
    items = []
    for name in ["attractions.csv", "restaurants.csv", "hotels.csv"]:
        p = os.path.join(data_dir, name)
        if os.path.exists(p):
            df = pd.read_csv(p)
            # ensure place_id and category
            if "place_id" in df.columns:
                df = df[[c for c in df.columns if c in df.columns]]
            df = df.rename(columns={c: c for c in df.columns})
            items.append(df)
    if items:
        items_df = pd.concat(items, ignore_index=True, sort=False)
    else:
        items_df = pd.DataFrame(columns=["place_id", "name", "category"])

    # feedback expected columns: user_id, place_id, rating (or score)
    df = feedback.copy()
    # ensure we have a numeric 'rating' column; try common alternatives
    if "rating" in df.columns:
        # coerce to numeric where possible
        df["rating"] = pd.to_numeric(df["rating"], errors="coerce")
        # if all ratings are NaN, we'll fallback
        if df["rating"].isna().all():
            df["rating"] = 1.0
        else:
            # drop rows where rating is missing
            df = df.dropna(subset=["rating"]) 
    elif "score" in df.columns:
        df["rating"] = pd.to_numeric(df["score"], errors="coerce").fillna(1.0)
    else:
        # 没有显式评分时，使用二元反馈：存在即为 1.0
        df["rating"] = 1.0

    # Merge user attributes and item attributes
    if "user_id" in df.columns:
        df = df.merge(users, on="user_id", how="left")
    if "place_id" in df.columns:
        df = df.merge(items_df, on="place_id", how="left")

    # ensure important columns
    # fill missing category
    if "category" not in df.columns:
        df["category"] = df.get("category", "unknown")

    # Simple preprocessing: label encode user_id, place_id, home_city, preference, category
    encoders = {}
    cat_cols = []
    for col in ["user_id", "place_id", "home_city", "preference", "category"]:
        if col in df.columns:
            le = LabelEncoder()
            df[col] = df[col].fillna("NA")
            df[col] = le.fit_transform(df[col].astype(str))
            encoders[col] = le
            cat_cols.append(col)

    # numeric features - none by default but keep stub
    num_cols = []

    return df, cat_cols, num_cols, encoders


def train_and_save(data_dir, model_dir, epochs=500, batch_size=128, lr=1e-3, test=False):
    os.makedirs(model_dir, exist_ok=True)
    df, cat_cols, num_cols, encoders = load_and_prepare(data_dir)

    if df.empty:
        print("No interaction data found in", data_dir)
        return

    # field dimensions
    field_dims = [int(df[c].nunique()) + 1 for c in cat_cols]

    # split
    train_df, val_df = train_test_split(df, test_size=0.15, random_state=42)
    if test:
        # reduce size for quick run
        train_df = train_df.sample(n=min(256, len(train_df)), random_state=1)
        val_df = val_df.sample(n=min(64, len(val_df)), random_state=1)

    train_ds = InteractionDataset(train_df, cat_cols, num_cols)
    val_ds = InteractionDataset(val_df, cat_cols, num_cols)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = DeepFM(field_dims, embed_dim=16, mlp_dims=[128, 64], dropout=0.2, num_numeric=len(num_cols))
    model.to(device)

    optimizer = torch.optim.Adam(model.parameters(), lr=lr)
    criterion = nn.MSELoss()

    for epoch in range(1, epochs + 1):
        model.train()
        total_loss = 0.0
        for batch in train_loader:
            x_cat = batch["cat"].to(device)
            x_num = batch["num"].to(device) if batch["num"].numel() else None
            y = batch["y"].to(device).view(-1)
            optimizer.zero_grad()
            preds = model(x_cat, x_num)
            loss = criterion(preds, y)
            loss.backward()
            optimizer.step()
            total_loss += loss.item() * len(y)
        avg_train_loss = total_loss / len(train_ds)

        # validation
        model.eval()
        val_loss = 0.0
        with torch.no_grad():
            for batch in val_loader:
                x_cat = batch["cat"].to(device)
                x_num = batch["num"].to(device) if batch["num"].numel() else None
                y = batch["y"].to(device).view(-1)
                preds = model(x_cat, x_num)
                val_loss += nn.functional.mse_loss(preds, y, reduction="sum").item()
        val_loss = val_loss / len(val_ds) if len(val_ds) > 0 else 0.0

        print(f"Epoch {epoch}/{epochs} - train_loss: {avg_train_loss:.4f} - val_loss: {val_loss:.4f}")

    # save model and encoders
    model_path = os.path.join(model_dir, "deepfm_model.pth")
    torch.save({"model_state_dict": model.state_dict(), "field_dims": field_dims, "cat_cols": cat_cols}, model_path)
    enc_path = os.path.join(model_dir, "encoders.joblib")
    joblib.dump(encoders, enc_path)
    print("Saved model to", model_path)


def recommend_for_user(user_id, k=10, data_dir="/Users/chenzixin/Desktop/group_project/team12_project/ml_service/Data_czx", model_dir="."):
    # load encoders and model
    enc_path = os.path.join(model_dir, "encoders.joblib")
    model_path = os.path.join(model_dir, "deepfm_model.pth")
    if not os.path.exists(enc_path) or not os.path.exists(model_path):
        raise FileNotFoundError("Model artifacts not found. Run training first.")
    encoders = joblib.load(enc_path)
    checkpoint = torch.load(model_path, map_location=torch.device("cpu"))
    cat_cols = checkpoint.get("cat_cols")
    field_dims = checkpoint.get("field_dims")

    # load items
    items = []
    for name in ["attractions.csv", "restaurants.csv", "hotels.csv"]:
        p = os.path.join(data_dir, name)
        if os.path.exists(p):
            items.append(pd.read_csv(p))
    items_df = pd.concat(items, ignore_index=True, sort=False)
    # unique items
    items_df = items_df.drop_duplicates(subset=["place_id"]).reset_index(drop=True)

    # prepare user context: find user row from users.csv
    users = pd.read_csv(os.path.join(data_dir, "users.csv"))
    user_row = users[users["user_id"] == user_id]
    if user_row.empty:
        raise ValueError("user_id not found in users.csv")

    # build candidate dataframe
    cand = items_df.copy()
    cand["user_id"] = user_id
    # merge with user to get home_city and preference
    cand = cand.merge(user_row, how="left", on=None)

    # apply encoders
    for col in cat_cols:
        if col == "place_id":
            # place_id exists in items
            cand[col] = cand[col].fillna("NA").astype(str)
            le = encoders.get(col)
            if le is None:
                cand[col] = 0
            else:
                # unseen labels -> map to new index via transform with fallback
                cand[col] = cand[col].map(lambda x: int(le.transform([x])[0]) if x in le.classes_ else len(le.classes_))
        else:
            # user_id/home_city/preference/category
            if col in cand.columns:
                cand[col] = cand[col].fillna("NA").astype(str)
                le = encoders.get(col)
                if le is None:
                    cand[col] = 0
                else:
                    cand[col] = cand[col].map(lambda x: int(le.transform([x])[0]) if x in le.classes_ else len(le.classes_))
            else:
                cand[col] = 0

    # construct input tensors
    cat_input = torch.tensor(cand[cat_cols].values.astype(np.int64), dtype=torch.long)

    device = torch.device("cpu")
    model = DeepFM(field_dims, embed_dim=16, mlp_dims=[128, 64], dropout=0.2, num_numeric=0)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.to(device)
    model.eval()

    with torch.no_grad():
        preds = model(cat_input, None).numpy()

    cand["score"] = preds
    # sort and return top-k
    topk = cand.sort_values("score", ascending=False).head(k)
    return topk[["place_id", "name", "category", "score"]]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data_dir", default="/Users/chenzixin/Desktop/group_project/team12_project/ml_service/Data_czx", help="path to Data_czx folder")
    parser.add_argument("--model_dir", default=".")
    parser.add_argument("--epochs", type=int, default=500)
    parser.add_argument("--batch_size", type=int, default=128)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--test", action="store_true", help="run a small quick training for smoke test")
    args = parser.parse_args()

    train_and_save(args.data_dir, args.model_dir, epochs=args.epochs, batch_size=args.batch_size, lr=args.lr, test=args.test)


if __name__ == "__main__":
    main()
