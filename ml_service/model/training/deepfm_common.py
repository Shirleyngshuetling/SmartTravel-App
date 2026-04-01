"""Shared utilities for DeepFM training and fine-tuning.

Extracted from ``deepfm_train.py`` and ``deepfm_finetune.py`` so that both
scripts use the same implementations.  Contains:
- VarLen parsing helpers
- Vocabularies
- Feature column builders
- Data preprocessing
- Model construction
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import torch
from deepctr_torch.inputs import SparseFeat, DenseFeat, VarLenSparseFeat, get_feature_names

from app.taxonomy import ALL_WANTS_TAGS, CUISINE_KEYWORDS

# ---------------------------------------------------------------------------
# Stable vocabularies (must match generate_users_with_swipes.py)
# ---------------------------------------------------------------------------
WANTS_VOCAB = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}
WANTS_VOCAB_SIZE = len(WANTS_VOCAB) + 1  # +1 for padding idx 0

CUISINE_VOCAB = {tag: idx + 1 for idx, tag in enumerate(sorted(CUISINE_KEYWORDS))}
CUISINE_VOCAB_SIZE = len(CUISINE_VOCAB) + 1  # +1 for padding idx 0


# ---------------------------------------------------------------------------
# VarLen parsing
# ---------------------------------------------------------------------------

def parse_varlen_column(series: pd.Series, vocab: dict, max_len: int) -> np.ndarray:
    """Parse pipe-separated tag strings into padded integer index arrays.

    Parameters
    ----------
    series : pd.Series
        Column of pipe-separated tag strings (e.g. ``"museum|cafe|park"``).
    vocab : dict
        Mapping of tag name → integer index (1-based, 0 = padding).
    max_len : int
        Fixed output length; sequences shorter than this are zero-padded,
        longer ones are truncated.

    Returns
    -------
    np.ndarray
        2-D array of shape ``(len(series), max_len)`` with integer indices.
    """
    result = np.zeros((len(series), max_len), dtype=np.int64)
    for i, val in enumerate(series.fillna("")):
        val = str(val)
        if not val or val == "nan":
            continue
        tags = val.split("|")
        for j, tag in enumerate(tags[:max_len]):
            tag = tag.strip()
            if tag in vocab:
                result[i, j] = vocab[tag]
    return result


def parse_weight_column(series: pd.Series, max_len: int) -> np.ndarray:
    """Parse pipe-separated weight strings into padded float arrays.

    Parameters
    ----------
    series : pd.Series
        Column of pipe-separated weight strings (e.g. ``"0.9|0.5|0.7"``).
    max_len : int
        Fixed output length; shorter sequences are zero-padded.

    Returns
    -------
    np.ndarray
        2-D array of shape ``(len(series), max_len)`` with float weights.
    """
    result = np.zeros((len(series), max_len), dtype=np.float32)
    for i, val in enumerate(series.fillna("")):
        val = str(val)
        if not val or val == "nan":
            continue
        parts = val.split("|")
        for j, w in enumerate(parts[:max_len]):
            w = w.strip()
            if w:
                try:
                    result[i, j] = float(w)
                except ValueError:
                    pass
    return result


# ---------------------------------------------------------------------------
# Feature column construction
# ---------------------------------------------------------------------------

# Engineered match features (heuristic leakage — dropped by default).
ENGINEERED_MATCH_FEATURES = [
    "tag_match_ratio",
    "weighted_match_score",
    "tag_overlap_count",
    "preference_alignment",
    "category_group_match",
    "is_preferred_category_group",
]

# Base dense features (user + context).
BASE_DENSE_FEATURES = [
    "age", "price_sensitivity",
    "hour", "temperature",
    # Tag matching features (dropped by default to avoid heuristic leakage).
    "tag_overlap_count", "tag_match_ratio",
    "weighted_match_score", "preference_alignment",
    "category_group_match", "is_preferred_category_group",
]


def select_dense_features(df: pd.DataFrame, drop_match: bool = True) -> list[str]:
    """Return the list of dense feature names present in *df*.

    Parameters
    ----------
    df : pd.DataFrame
        Training data.
    drop_match : bool, default=True
        If True, exclude engineered match features that leak the synthetic
        rating heuristic.

    Returns
    -------
    list[str]
        Dense feature names that exist in *df*.
    """
    dense = list(BASE_DENSE_FEATURES)
    if drop_match:
        dense = [f for f in dense if f not in ENGINEERED_MATCH_FEATURES]
    return [f for f in dense if f in df.columns]


def build_feature_columns(
    df: pd.DataFrame,
    label_encoders: dict,
    vocab_sizes: dict,
    embedding_dim: int,
    has_varlen: bool,
    varlen_feature_defs: list[tuple],
    binary_features: list[str],
    dense_features: list[str],
) -> tuple[list, list, list[str]]:
    """Build deepctr feature column definitions.

    Parameters
    ----------
    df : pd.DataFrame
        Training data (used to check column existence).
    label_encoders : dict
        Fitted label encoders for sparse features.
    vocab_sizes : dict
        Vocabulary sizes for sparse features.
    embedding_dim : int
        Embedding dimension for all features.
    has_varlen : bool
        Whether the data uses VarLen format.
    varlen_feature_defs : list[tuple]
        VarLen feature definitions from ``get_varlen_feature_defs``.
    binary_features : list[str]
        Binary feature names (legacy mode only).
    dense_features : list[str]
        Dense feature names.

    Returns
    -------
    tuple[list, list, list[str]]
        (all_feature_columns, varlen_feature_columns, feature_names)
    """
    fixlen_feature_columns: list = []
    varlen_feature_columns: list = []

    # Base sparse features
    for feat in label_encoders:
        if feat in vocab_sizes:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=embedding_dim)
            )

    if has_varlen:
        for field_name, _weight_name, _vocab, vsize, maxlen in varlen_feature_defs:
            varlen_feature_columns.append(
                VarLenSparseFeat(
                    SparseFeat(field_name, vocabulary_size=vsize, embedding_dim=embedding_dim),
                    maxlen=maxlen,
                    combiner="mean",
                )
            )
    else:
        for feat in binary_features:
            if feat in df.columns:
                fixlen_feature_columns.append(DenseFeat(feat, 1))

    for feat in dense_features:
        fixlen_feature_columns.append(DenseFeat(feat, 1))

    all_feature_columns = fixlen_feature_columns + varlen_feature_columns
    feature_names = get_feature_names(all_feature_columns)

    return all_feature_columns, varlen_feature_columns, feature_names


# ---------------------------------------------------------------------------
# VarLen feature definitions
# ---------------------------------------------------------------------------

def get_varlen_feature_defs(
    df: pd.DataFrame,
    max_len: int = 25,
) -> list[tuple[str, str | None, dict, int, int]]:
    """Return VarLen feature definitions for columns present in *df*.

    Each tuple: ``(field_name, weight_field_name, vocab, vocab_size, max_len)``.

    Parameters
    ----------
    df : pd.DataFrame
        Training data.
    max_len : int, default=25
        Maximum number of tokens per VarLen field.

    Returns
    -------
    list[tuple]
        VarLen feature definitions filtered to columns present in *df*.
    """
    all_defs = [
        ("travel_plan_onboarding_wants", None, WANTS_VOCAB, WANTS_VOCAB_SIZE, max_len),
        ("learned_general_wants", "learned_general_weights", WANTS_VOCAB, WANTS_VOCAB_SIZE, max_len),
        ("learned_plan_wants", "learned_plan_weights", WANTS_VOCAB, WANTS_VOCAB_SIZE, max_len),
        ("poi_tags", "poi_tag_weights", WANTS_VOCAB, WANTS_VOCAB_SIZE, max_len),
        ("poi_cuisines", "poi_cuisine_weights", CUISINE_VOCAB, CUISINE_VOCAB_SIZE, max_len),
    ]
    return [vd for vd in all_defs if vd[0] in df.columns]


# ---------------------------------------------------------------------------
# Model construction
# ---------------------------------------------------------------------------

def build_model(
    all_feature_columns: list,
    varlen_feature_defs: list[tuple],
    dnn_hidden_units: tuple[int, ...],
    dnn_dropout: float,
    l2_reg_embedding: float,
    l2_reg_dnn: float,
    device: str,
) -> torch.nn.Module:
    """Construct a DeepFM or WeightedDeepFM model.

    Parameters
    ----------
    all_feature_columns : list
        Feature column definitions from ``build_feature_columns``.
    varlen_feature_defs : list[tuple]
        VarLen feature definitions.
    dnn_hidden_units : tuple[int, ...]
        DNN hidden layer sizes.
    dnn_dropout : float
        Dropout rate for DNN layers.
    l2_reg_embedding : float
        L2 regularization for embeddings.
    l2_reg_dnn : float
        L2 regularization for DNN weights.
    device : str
        ``"cpu"`` or ``"cuda"``.

    Returns
    -------
    torch.nn.Module
        A DeepFM or WeightedDeepFM model.
    """
    from deepctr_torch.models import DeepFM
    from model.weighted_deepfm import WeightedDeepFM

    varlen_names = [vd[0] for vd in varlen_feature_defs]
    varlen_weight_map = {vd[0]: vd[1] for vd in varlen_feature_defs}

    if varlen_names:
        return WeightedDeepFM(
            linear_feature_columns=all_feature_columns,
            dnn_feature_columns=all_feature_columns,
            varlen_feature_names=varlen_names,
            varlen_weight_map=varlen_weight_map,
            task="regression",
            device=device,
            dnn_hidden_units=dnn_hidden_units,
            dnn_dropout=dnn_dropout,
            l2_reg_embedding=l2_reg_embedding,
            l2_reg_dnn=l2_reg_dnn,
        )
    else:
        return DeepFM(
            linear_feature_columns=all_feature_columns,
            dnn_feature_columns=all_feature_columns,
            task="regression",
            device=device,
            dnn_hidden_units=dnn_hidden_units,
            dnn_dropout=dnn_dropout,
            l2_reg_embedding=l2_reg_embedding,
            l2_reg_dnn=l2_reg_dnn,
        )


def select_device() -> str:
    """Return ``"cuda"`` if a capable GPU is available, else ``"cpu"``."""
    if not torch.cuda.is_available():
        return "cpu"
    major, _ = torch.cuda.get_device_capability(0)
    return "cuda" if major >= 7 else "cpu"
