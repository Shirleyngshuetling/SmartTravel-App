"""model.deepfm.feature_encoder - encode features for DeepFM inference.

Handles all feature preparation shared between ``predict_score`` and
``rank_candidates``:
- Encode categorical features via label encoders
- Fill missing columns with defaults
- Scale dense features
- Parse VarLen fields into index/weight arrays
- Apply match feature weight scaling

Designed to work with both single-row (dict) and batch (DataFrame) inputs.
"""

import numpy as np
import pandas as pd

from model.deepfm.model_loader import ModelLoader


class FeatureEncoder:
    """Encode raw user/POI data into DeepFM model input format."""

    def __init__(self, loader: ModelLoader):
        self.loader = loader

    # ------------------------------------------------------------------
    # Single-row encoding (for predict_score)
    # ------------------------------------------------------------------

    def encode_single(self, row_dict: dict) -> dict:
        """Encode a single (user, place) dict into model_input.

        Parameters
        ----------
        row_dict : dict
            Raw feature dict with user attributes, POI attributes, context.

        Returns
        -------
        dict
            Model input ready for ``model.predict()``.
        """
        data = pd.DataFrame([row_dict])
        data = self._encode_sparse(data)
        data = self._handle_binary(data)
        data = self._fill_missing_dense(data)
        data = self._ensure_numeric(data)
        data = self._scale_dense(data)
        data = self._apply_match_weight(data)
        return self._build_model_input(data, row_dict, n_samples=1)

    # ------------------------------------------------------------------
    # Batch encoding (for rank_candidates)
    # ------------------------------------------------------------------

    def encode_batch(self, model_features_df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
        """Encode a DataFrame of candidate rows into model_input.

        Parameters
        ----------
        model_features_df : pd.DataFrame
            DataFrame with user info + candidate POI columns.

        Returns
        -------
        tuple[pd.DataFrame, dict]
            (encoded DataFrame, model_input dict for ``model.predict()``)
        """
        model_features_df = self._encode_sparse(model_features_df)
        model_features_df = self._handle_binary(model_features_df)
        model_features_df = self._fill_missing_dense(model_features_df)
        model_features_df = self._ensure_numeric(model_features_df)
        model_features_df = self._scale_dense(model_features_df)
        model_features_df = self._apply_match_weight(model_features_df)
        model_input = self._build_model_input(model_features_df, {}, n_samples=len(model_features_df))
        return model_features_df, model_input

    # ------------------------------------------------------------------
    # Shared encoding steps
    # ------------------------------------------------------------------

    def _encode_sparse(self, data: pd.DataFrame) -> pd.DataFrame:
        """Encode categorical features via label encoders."""
        for feat in self.loader.base_sparse_features:
            if feat in self.loader.label_encoders:
                le = self.loader.label_encoders[feat]
                if feat in data.columns:
                    feat_values = data[feat].astype(str)
                    class_to_idx = {cls: idx for idx, cls in enumerate(le.classes_)}
                    data[feat] = feat_values.map(class_to_idx).fillna(0).astype(np.int64)
                else:
                    data[feat] = 0
        return data

    def _handle_binary(self, data: pd.DataFrame) -> pd.DataFrame:
        """Handle binary features (legacy non-VarLen mode)."""
        if self.loader.has_varlen:
            return data
        missing_binary = [f for f in self.loader.binary_features if f not in data.columns]
        if missing_binary:
            data[missing_binary] = 0
        if self.loader.binary_features:
            data[self.loader.binary_features] = (
                data[self.loader.binary_features]
                .fillna(0)
                .astype(np.int32)
                .clip(0, 1)
                .astype(np.float32)
            )
        return data

    def _fill_missing_dense(self, data: pd.DataFrame) -> pd.DataFrame:
        """Fill missing dense feature columns with defaults."""
        dense_defaults = {
            "hour": 14.0,
            "temperature": 12.0,
            "poi_popularity_score": 0.5,
        }
        missing_dense = [f for f in self.loader.dense_features if f not in data.columns]
        for feat in missing_dense:
            default_val = dense_defaults.get(feat, 0.0)
            data[feat] = default_val
        return data

    def _ensure_numeric(self, data: pd.DataFrame) -> pd.DataFrame:
        """Ensure all dense features are numeric float32."""
        if self.loader.dense_features:
            data[self.loader.dense_features] = (
                data[self.loader.dense_features]
                .apply(pd.to_numeric, errors="coerce")
                .fillna(0)
                .astype(np.float32)
            )
        return data

    def _scale_dense(self, data: pd.DataFrame) -> pd.DataFrame:
        """Apply the trained scaler to dense features."""
        if self.loader.dense_features:
            data[self.loader.dense_features] = self.loader.scaler.transform(
                data[self.loader.dense_features]
            )
        return data

    def _apply_match_weight(self, data: pd.DataFrame) -> pd.DataFrame:
        """Apply match feature weight scaling (must mirror training)."""
        if self.loader.match_feature_weight != 1.0 and self.loader.engineered_match_features:
            for feat in self.loader.engineered_match_features:
                if feat in data.columns:
                    data[feat] = data[feat] * self.loader.match_feature_weight
        return data

    # ------------------------------------------------------------------
    # Model input construction
    # ------------------------------------------------------------------

    def _build_model_input(self, data: pd.DataFrame, row_dict: dict, n_samples: int) -> dict:
        """Build the model_input dict expected by DeepFM.predict().

        For VarLen fields, parses pipe-separated strings into index/weight arrays.
        For regular fields, extracts numpy arrays from the DataFrame.
        """
        model_input = {}
        sparse_features_set = set(self.loader.base_sparse_features)
        varlen_fields = {vd["field"] for vd in self.loader.varlen_feature_defs} if self.loader.has_varlen else set()

        for name in self.loader.feature_names:
            if self.loader.has_varlen and name in varlen_fields:
                idx_arr, wt_arr = self._parse_varlen_field(data, row_dict, name, n_samples)
                model_input[name] = idx_arr
                vd = next(v for v in self.loader.varlen_feature_defs if v["field"] == name)
                weight_key = vd["weight_field"] if vd["weight_field"] is not None else f"{name}_weights"
                model_input[weight_key] = wt_arr
            elif self.loader.has_varlen and any(
                name == vd["weight_field"] for vd in self.loader.varlen_feature_defs if vd["weight_field"] is not None
            ):
                continue  # weight fields handled with their parent varlen field
            elif name in data.columns:
                dtype = np.int64 if name in sparse_features_set else np.float32
                model_input[name] = data[name].values.astype(dtype)
            else:
                dtype = np.int64 if name in sparse_features_set else np.float32
                model_input[name] = np.zeros(n_samples, dtype=dtype)

        return model_input

    def _parse_varlen_field(self, data: pd.DataFrame, row_dict: dict, field_name: str, n_samples: int):
        """Parse a VarLen field into index and weight arrays.

        Works for both single-row (row_dict provided) and batch (data DataFrame).
        """
        vd = next(v for v in self.loader.varlen_feature_defs if v["field"] == field_name)
        maxlen = vd["max_len"]
        vocab = self.loader.get_varlen_vocab(field_name)

        idx_arr = np.zeros((n_samples, maxlen), dtype=np.int64)
        wt_arr = np.zeros((n_samples, maxlen), dtype=np.float32)

        if n_samples == 1 and row_dict:
            # Single-row mode
            val = str(row_dict.get(field_name, ""))
            if val and val != "nan":
                tags = val.split("|")
                if vd["weight_field"] is not None:
                    wt_str = str(row_dict.get(vd["weight_field"], ""))
                    weights = wt_str.split("|") if wt_str and wt_str != "nan" else []
                else:
                    weights = []
                for j, tag in enumerate(tags[:maxlen]):
                    tag = tag.strip()
                    if tag in vocab:
                        idx_arr[0, j] = vocab[tag]
                        wt_arr[0, j] = float(weights[j]) if j < len(weights) and weights[j].strip() else 1.0
        else:
            # Batch mode
            tags_series = data[field_name].fillna("").astype(str) if field_name in data.columns else pd.Series([""] * n_samples)
            if vd["weight_field"] is not None and vd["weight_field"] in data.columns:
                wt_series = data[vd["weight_field"]].fillna("").astype(str)
            else:
                wt_series = pd.Series([""] * n_samples)

            for i, (tags_str, wt_str) in enumerate(zip(tags_series, wt_series)):
                if not tags_str or tags_str == "nan":
                    continue
                tags = tags_str.split("|")
                weights = wt_str.split("|") if wt_str and wt_str != "nan" else []
                for j, tag in enumerate(tags[:maxlen]):
                    tag = tag.strip()
                    if tag in vocab:
                        idx_arr[i, j] = vocab[tag]
                        wt_arr[i, j] = float(weights[j]) if j < len(weights) and weights[j].strip() else 1.0

        return idx_arr, wt_arr
