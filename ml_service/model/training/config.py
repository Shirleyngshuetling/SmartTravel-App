"""DeepFM training configuration.

Centralises all tunable hyperparameters and feature definitions for
DeepFM training and fine-tuning.  The defaults match the original
``deepfm_train.py`` CLI arguments so behaviour is unchanged.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Tuple


@dataclass
class DeepFMConfig:
    """Hyperparameters for DeepFM training and fine-tuning.

    All defaults match the original ``deepfm_train.py`` CLI arguments.
    """

    # ---- Architecture ----
    embedding_dim: int = 8
    n_layers: int = 2
    n_units_l0: int = 64
    n_units_l1: int = 32
    n_units_l2: int = 16

    # ---- Regularisation ----
    lr: float = 0.000357
    dnn_dropout: float = 0.0596
    l2_reg_embedding: float = 0.000058
    l2_reg_dnn: float = 0.001048

    # ---- Training ----
    batch_size: int = 128
    max_epochs: int = 500
    patience: int = 10
    lr_reduce_factor: float = 0.5
    lr_reduce_patience: int = 10

    # ---- Feature engineering ----
    drop_match_features: bool = True
    match_feature_weight: float = 0.35

    # ---- VarLen (set automatically from data) ----
    varlen_max_len: int = 25

    # ---- Data paths (set by caller) ----
    data_path: str | None = None

    @property
    def dnn_hidden_units(self) -> Tuple[int, ...]:
        """Build the hidden-units tuple from per-layer settings."""
        units: list[int] = []
        if self.n_layers > 0 and self.n_units_l0:
            units.append(self.n_units_l0)
        if self.n_layers > 1 and self.n_units_l1:
            units.append(self.n_units_l1)
        if self.n_layers > 2 and self.n_units_l2:
            units.append(self.n_units_l2)
        return tuple(units)


@dataclass
class FineTuneConfig:
    """Hyperparameters specific to fine-tuning (frozen embeddings).

    Defaults match the values used in ``pipeline_runner.py`` step 2.
    """

    lr: float = 5e-5
    weight_decay: float = 1e-4
    dnn_dropout: float = 0.15
    l2_reg_embedding: float = 1e-4
    l2_reg_dnn: float = 5e-3
    batch_size: int = 32
    max_epochs: int = 100
    patience: int = 15
    n_layers: int = 2
    n_units_l0: int = 64
    n_units_l1: int = 32
    n_units_l2: int = 16
    embedding_dim: int = 8
    drop_match_features: bool = True
    match_feature_weight: float = 0.35
    varlen_max_len: int = 25
    data_path: str | None = None

    @property
    def dnn_hidden_units(self) -> Tuple[int, ...]:
        units: list[int] = []
        if self.n_layers > 0 and self.n_units_l0:
            units.append(self.n_units_l0)
        if self.n_layers > 1 and self.n_units_l1:
            units.append(self.n_units_l1)
        if self.n_layers > 2 and self.n_units_l2:
            units.append(self.n_units_l2)
        return tuple(units)
