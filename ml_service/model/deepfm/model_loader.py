"""model.deepfm.model_loader — load config, artifacts, and construct the DeepFM model.

Extracted from the 195-line ``DeepFMPredictor.__init__``.  The
``ModelLoader`` class encapsulates all file I/O, checkpoint reconciliation,
and model construction so that the predictor itself only handles inference.
"""

import pickle
import torch
from pathlib import Path
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, VarLenSparseFeat

from model.utils import MODEL_DIR
from model.weighted_deepfm import WeightedDeepFM
from app.taxonomy import ALL_WANTS_TAGS, CUISINE_KEYWORDS

MODEL_DIR_SAVED = MODEL_DIR / "saved_models"
ENCODER_PATH = MODEL_DIR_SAVED / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR_SAVED / "dense_scaler_multilabel.pkl"
MODEL_PATH = MODEL_DIR_SAVED / "deepfm_smarttravel_multilabel.pth"
CONFIG_PATH = MODEL_DIR_SAVED / "model_config_multilabel.pkl"


class ModelLoader:
    """Load all model artifacts and construct a ready-to-use DeepFM model."""

    def __init__(self):
        print("\n" + "=" * 70)
        print("Initializing DeepFM Predictor (Enhanced)")
        print("=" * 70)

        # ---- Load configuration ----
        if not CONFIG_PATH.exists():
            raise FileNotFoundError(
                f"[ERROR] Model configuration not found at {CONFIG_PATH}\n"
                f"        Please train the model first:\n"
                f"        python deepfm_train_CORRECTED.py"
            )

        with open(CONFIG_PATH, "rb") as f:
            config = pickle.load(f)

        # Extract configuration into instance attributes
        self.embedding_dim = config["embedding_dim"]
        self.base_sparse_features = config["base_sparse_features"]
        self.wants_features = config.get("wants_features", [])
        self.tag_features = config.get("tag_features", [])
        self.cuisine_features = config.get("cuisine_features", [])
        self.binary_features = config.get("binary_features", [])
        self.dense_features = config["dense_features"]
        self.engineered_match_features = config.get("engineered_match_features", [])
        self.match_feature_weight = config.get("match_feature_weight", 1.0)
        self.drop_match_features = config.get("drop_match_features", False)
        self.vocab_sizes = config["vocab_sizes"]
        self.feature_names = config["feature_names"]
        self.target = config["target"]

        # VarLen configuration
        self.has_varlen = config.get("has_varlen", False)
        self.varlen_feature_defs = config.get("varlen_feature_defs", [])
        self.wants_vocab = config.get("wants_vocab", {}) or {
            tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))
        }
        self.cuisine_vocab = config.get("cuisine_vocab", {}) or {
            tag: idx + 1 for idx, tag in enumerate(sorted(CUISINE_KEYWORDS))
        }

        print(f"[INFO] Loaded model configuration:")
        print(f"       Embedding dimension: {self.embedding_dim}")
        print(f"       Base sparse features: {len(self.base_sparse_features)}")
        if self.has_varlen:
            print(f"       VarLen features: {len(self.varlen_feature_defs)}")
            for vd in self.varlen_feature_defs:
                print(f"         {vd['field']} (weight: {vd['weight_field']}, vocab_size={vd['vocab_size']})")
        else:
            print(f"       User preferences (wants_*): {len(self.wants_features)}")
            print(f"       OSM category tags (tag_*): {len(self.tag_features)}")
            print(f"       Cuisine features (cuisine_*): {len(self.cuisine_features)}")
            print(f"       Binary features total: {len(self.binary_features)}")
        print(f"       Dense features: {len(self.dense_features)}")
        print(f"       Total features: {len(self.feature_names)}")
        if self.match_feature_weight != 1.0 and self.engineered_match_features:
            print(f"       Match feature weight: {self.match_feature_weight}")

        # ---- Load label encoders ----
        if not ENCODER_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Missing label encoders at {ENCODER_PATH}")
        with open(ENCODER_PATH, "rb") as f:
            self.label_encoders = pickle.load(f)
        print(f"\n[INFO] Loaded {len(self.label_encoders)} label encoders")

        # ---- Load dense feature scaler ----
        if not SCALER_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Missing dense scaler at {SCALER_PATH}")
        with open(SCALER_PATH, "rb") as f:
            self.scaler = pickle.load(f)
        print(f"[INFO] Loaded dense feature scaler")

        # ---- Reconcile vocab_sizes against checkpoint ----
        self._reconcile_vocab_sizes()

        # ---- Build feature column definitions ----
        self.all_feature_columns, self.fixlen_feature_columns, self.varlen_feature_columns = self._build_feature_columns()

        # ---- Load trained PyTorch model ----
        self.device = "cuda:0" if torch.cuda.is_available() else "cpu"
        self.model = self._load_model()

        print("=" * 70)
        print("Predictor ready!")
        print("=" * 70 + "\n")

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _reconcile_vocab_sizes(self) -> None:
        """Adjust vocab_sizes to match the actual checkpoint tensor shapes."""
        self.dnn_hidden_units = (256, 128)  # default; overridden below if checkpoint exists
        if not MODEL_PATH.exists():
            return
        try:
            ckpt = torch.load(MODEL_PATH, map_location="cpu")
            for f in self.base_sparse_features:
                emb_key = f"embedding_dict.{f}.weight"
                if emb_key in ckpt:
                    actual_size = ckpt[emb_key].shape[0]
                    if f in self.vocab_sizes and self.vocab_sizes[f] != actual_size:
                        print(
                            f"[WARNING] vocab_size mismatch for '{f}': "
                            f"config={self.vocab_sizes[f]}, checkpoint={actual_size}. "
                            f"Using checkpoint size."
                        )
                        self.vocab_sizes[f] = actual_size

            # Infer DNN hidden units from checkpoint to avoid architecture mismatch
            hidden_units = []
            i = 0
            while f"dnn.linears.{i}.weight" in ckpt:
                hidden_units.append(ckpt[f"dnn.linears.{i}.weight"].shape[0])
                i += 1
            if hidden_units:
                self.dnn_hidden_units = tuple(hidden_units)
                print(f"[INFO] Inferred DNN hidden units from checkpoint: {self.dnn_hidden_units}")

            del ckpt
        except Exception as e:
            print(f"[WARNING] Could not pre-read checkpoint for vocab reconciliation: {e}")

    def _build_feature_columns(self):
        """Build deepctr feature column definitions matching the training pipeline."""
        fixlen_feature_columns = []
        varlen_feature_columns = []

        # Base sparse features
        for f in self.base_sparse_features:
            if f in self.vocab_sizes:
                fixlen_feature_columns.append(
                    SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=self.embedding_dim)
                )

        if self.has_varlen:
            for vd in self.varlen_feature_defs:
                varlen_feature_columns.append(
                    VarLenSparseFeat(
                        SparseFeat(vd["field"], vocabulary_size=vd["vocab_size"], embedding_dim=self.embedding_dim),
                        maxlen=vd["max_len"],
                        combiner="mean",
                    )
                )
        else:
            for f in self.binary_features:
                fixlen_feature_columns.append(DenseFeat(f, 1))

        for f in self.dense_features:
            fixlen_feature_columns.append(DenseFeat(f, 1))

        all_feature_columns = fixlen_feature_columns + varlen_feature_columns

        print(f"\nModel Architecture:")
        print(f"  Sparse features: {len([f for f in all_feature_columns if isinstance(f, SparseFeat)])}")
        print(f"  VarLen features: {len(varlen_feature_columns)}")
        print(f"  Dense features: {len([f for f in all_feature_columns if isinstance(f, DenseFeat)])}")

        return all_feature_columns, fixlen_feature_columns, varlen_feature_columns

    def _load_model(self):
        """Load the trained PyTorch model from checkpoint."""
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Model not found at {MODEL_PATH}")

        try:
            varlen_names = [v.name for v in self.varlen_feature_columns] if self.has_varlen else []
            varlen_weight_map = {
                vd["field"]: vd["weight_field"] for vd in self.varlen_feature_defs
            } if self.has_varlen else {}

            if self.has_varlen and varlen_names:
                print(f"[INFO] Using WeightedDeepFM with weighted pooling")
                print(f"       Weight field mapping: {varlen_weight_map}")
                model = WeightedDeepFM(
                    linear_feature_columns=self.all_feature_columns,
                    dnn_feature_columns=self.all_feature_columns,
                    varlen_feature_names=varlen_names,
                    varlen_weight_map=varlen_weight_map,
                    task="regression",
                    device=self.device,
                    dnn_hidden_units=self.dnn_hidden_units,
                    dnn_dropout=0.1,
                    l2_reg_embedding=1e-5,
                    l2_reg_dnn=0.0,
                )
            else:
                print(f"[INFO] Using standard DeepFM")
                model = DeepFM(
                    linear_feature_columns=self.all_feature_columns,
                    dnn_feature_columns=self.all_feature_columns,
                    task="regression",
                    device=self.device,
                    dnn_hidden_units=self.dnn_hidden_units,
                    dnn_dropout=0.1,
                    l2_reg_embedding=1e-5,
                    l2_reg_dnn=0.0,
                )

            model.load_state_dict(torch.load(MODEL_PATH, map_location=self.device))
            model.eval()
            print(f"[INFO] DeepFM model loaded successfully from {MODEL_PATH}")
            return model

        except Exception as e:
            raise RuntimeError(
                f"[ERROR] Failed to load model:\n{e}\n"
                f"        Model file may be corrupted. Please retrain."
            )

    # ------------------------------------------------------------------
    # Public helpers used by the predictor
    # ------------------------------------------------------------------

    def get_varlen_vocab(self, field_name: str) -> dict:
        """Return the correct vocab mapping for a VarLen field."""
        if field_name == "poi_cuisines":
            return self.cuisine_vocab
        return self.wants_vocab
