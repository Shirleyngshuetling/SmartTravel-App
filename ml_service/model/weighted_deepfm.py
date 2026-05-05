"""Custom WeightedDeepFM Model.

Extends deepctr-torch's DeepFM to support dynamically weighted VarLen embeddings.

This architecture explicitly multiplies multi-hot sequence embeddings by their 
corresponding continuous preference strengths (0.0-1.0) before pooling:
    e.g., learned_general_wants = ["museum", "cafe"] with weights [0.95, 0.15]
    Result: (museum_emb * 0.95 + cafe_emb * 0.15) / (0.95 + 0.15)

Note: ``travel_plan_onboarding_wants`` uses uniform weights (all 1.0), not variable weights.

Why weighted pooling?
---------------------
Standard DeepFM treats all tags in a VarLen field equally (mean pooling).
But a user's learned preferences have different strengths - "museum" at 0.95
should influence the embedding much more than "cafe" at 0.15.  Weighted
pooling preserves this signal.

Implementation mechanics
------------------------
1. **Tensor Slicing Extraction**:
   During ``fit()``, deepctr-torch flattens the input dictionary into a
   single 2D tensor (X).  This model uses ``self.feature_index`` to slice
   both the token indices and the preference weights back out of X dynamically.

2. **FM Compatibility (No Custom Forward)**:
   The model overrides ``input_from_feature_columns()`` but intentionally does
   NOT override ``forward()``.  It returns separate lists of tensors shaped
   (Batch, 1, Dim).  The parent DeepFM.forward() takes these lists and routes
   them perfectly to the Factorization Machine for pairwise interactions.

3. **Automatic Weight Resolution**:
   Weights are extracted from the flattened tensor by matching column names.
   It checks ``varlen_weight_map``, exact ``"{feat}_weights"`` suffixes, and
   semantic patterns, falling back to unweighted mean pooling if no weights exist.

Usage
-----
::

    model = WeightedDeepFM(
        linear_feature_columns=all_columns,
        dnn_feature_columns=all_columns,
        varlen_feature_names=[
            'travel_plan_onboarding_wants',
            'learned_general_wants',
            'learned_plan_wants',
        ],
        varlen_weight_map={
            'learned_general_wants': 'learned_general_weights',
            'learned_plan_wants': 'learned_plan_weights',
        },  # travel_plan_onboarding_wants has uniform weights (all 1.0)
    )

    # Weights are placed directly into the standard input dictionary
    model_input = {
        'travel_plan_onboarding_wants': tag_indices_array,      # Uniform weights (all 1.0)
        'travel_plan_onboarding_wants_weights': uniform_weights_array,
        'learned_general_wants': learned_general_indices_array,
        'learned_general_weights': general_weights_array,
        'learned_plan_wants': learned_plan_indices_array,
        'learned_plan_weights': plan_weights_array,
    }
    model.fit(model_input, y_labels)
"""

import torch
import torch.nn as nn
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, VarLenSparseFeat

from .weighted_embedding import WeightedSequencePoolingLayer, unweighted_mean_pool


class WeightedDeepFM(DeepFM):
    """DeepFM with weighted VarLen sequence pooling.

    Extends the standard DeepFM to multiply VarLen embeddings by their
    corresponding preference weights before pooling.  This allows the model
    to distinguish between strong preferences (e.g. "museum" at 0.95) and
    weak ones (e.g. "cafe" at 0.15) when computing the user embedding.

    The model intentionally does NOT override ``forward()`` - it only
    overrides ``input_from_feature_columns()`` to return weighted pooled
    embeddings as (Batch, 1, Dim) tensors, which the parent DeepFM
    correctly routes to the Factorization Machine for pairwise interactions.

    Parameters
    ----------
    linear_feature_columns : list
        Feature columns for the linear part of DeepFM.
    dnn_feature_columns : list
        Feature columns for the DNN part of DeepFM.
    varlen_feature_names : list of str, optional
        Names of VarLen features that need weighted pooling
        (e.g. ``['learned_general_wants', 'learned_plan_wants']``).
        Features not in this list use standard mean pooling.
    varlen_weight_map : dict, optional
        Maps feature names to their weight field names::

            {"learned_general_wants": "learned_general_weights"}

        Features not in this map fall back to ``"{feat}_weights"`` naming.
    use_fm : bool, default=True
        Whether to use the Factorization Machine component.
    dnn_hidden_units : tuple, default=(256, 128)
        Hidden layer sizes for the DNN.
    l2_reg_linear : float, default=1e-5
        L2 regularization for the linear part.
    l2_reg_embedding : float, default=1e-5
        L2 regularization for embedding layers.
    l2_reg_dnn : float, default=0
        L2 regularization for DNN weights.
    init_std : float, default=0.0001
        Standard deviation for weight initialization.
    seed : int, default=1024
        Random seed for reproducibility.
    dnn_dropout : float, default=0
        Dropout rate for DNN layers.
    dnn_activation : str, default='relu'
        Activation function for DNN layers.
    task : str, default='binary'
        Task type: ``'binary'``, ``'regression'``, or ``'multiclass'``.
    device : str, default='cpu'
        Device to run the model on (``'cpu'`` or ``'cuda:0'``).
    gpus : list, optional
        List of GPU IDs for multi-GPU training.

    Attributes
    ----------
    varlen_feature_names : set[str]
        Set of VarLen feature names requiring weighted pooling.
    varlen_weight_map : dict[str, str]
        Mapping from feature name to weight field name.
    weighted_pooling : WeightedSequencePoolingLayer
        Custom pooling layer that applies preference weights.
    """

    def __init__(
        self,
        linear_feature_columns,
        dnn_feature_columns,
        varlen_feature_names=None,
        varlen_weight_map=None,
        use_fm=True,
        dnn_hidden_units=(256, 128),
        l2_reg_linear=1e-5,
        l2_reg_embedding=1e-5,
        l2_reg_dnn=0,
        init_std=0.0001,
        seed=1024,
        dnn_dropout=0,
        dnn_activation='relu',
        task='binary',
        device='cpu',
        gpus=None,
    ):
        # Initialize parent DeepFM with all standard parameters
        super().__init__(
            linear_feature_columns=linear_feature_columns,
            dnn_feature_columns=dnn_feature_columns,
            use_fm=use_fm,
            dnn_hidden_units=dnn_hidden_units,
            l2_reg_linear=l2_reg_linear,
            l2_reg_embedding=l2_reg_embedding,
            l2_reg_dnn=l2_reg_dnn,
            init_std=init_std,
            seed=seed,
            dnn_dropout=dnn_dropout,
            dnn_activation=dnn_activation,
            task=task,
            device=device,
            gpus=gpus,
        )

        # VarLen features that need weighted pooling
        self.varlen_feature_names = set(varlen_feature_names or [])

        # Mapping from feature name to weight field name
        # e.g. {"learned_general_wants": "learned_general_weights"}
        # Features not in this map use the default "{feat}_weights" pattern.
        # Note: travel_plan_onboarding_wants has uniform weights (all 1.0)
        # so it may not need an entry here.
        self.varlen_weight_map = varlen_weight_map or {}

        # Weighted pooling layer (mean mode for normalized preference scores)
        self.weighted_pooling = WeightedSequencePoolingLayer(mode='mean')

    # ------------------------------------------------------------------
    # Weight resolution
    # ------------------------------------------------------------------

    def _resolve_weights(self, feat_name: str, X: torch.Tensor) -> torch.Tensor | None:
        """Extract weight tensor for a VarLen feature from the concatenated input.

        Searches for weights using multiple naming patterns:
        1. ``varlen_weight_map[feat_name]`` (explicit mapping)
        2. ``"{feat_name}_weights"`` (default pattern)
        3. Semantic patterns (``_wants`` → ``_weights``, etc.)

        Parameters
        ----------
        feat_name : str
            The VarLen feature name.
        X : torch.Tensor
            Full concatenated input tensor (2D: batch × features).

        Returns
        -------
        torch.Tensor or None
            Weight tensor of shape ``(batch, max_len)``, or None if not found.
        """
        # Build candidate weight field names in priority order
        weight_key = self.varlen_weight_map.get(feat_name, f"{feat_name}_weights")
        possible_keys = [
            weight_key,
            f"{feat_name}_weights",
            feat_name.replace("_wants", "_weights")
                      .replace("_tags", "_tag_weights")
                      .replace("_cuisines", "_cuisine_weights"),
        ]

        for key in possible_keys:
            if key in self.feature_index:
                # Extract weights from the concatenated tensor using slicing
                feat_idx = self.feature_index[key]
                return X[:, feat_idx[0]:feat_idx[1]]

        return None

    # ------------------------------------------------------------------
    # Weighted pooling
    # ------------------------------------------------------------------

    def _apply_weighted_pooling(
        self,
        emb_tensor: torch.Tensor,
        feat_name: str,
        seq_input: torch.Tensor,
        X: torch.Tensor,
    ) -> torch.Tensor:
        """Apply weighted pooling to a VarLen embedding.

        Attempts to find preference weights for the feature.  If found,
        uses ``WeightedSequencePoolingLayer`` to compute a weighted mean.
        If no weights are available, falls back to standard mean pooling.

        Parameters
        ----------
        emb_tensor : torch.Tensor
            Shape ``(batch, max_len, emb_dim)`` - raw embeddings.
        feat_name : str
            Feature name (used to look up weight field).
        seq_input : torch.Tensor
            Shape ``(batch, max_len)`` - token indices (for mask creation).
        X : torch.Tensor
            Full concatenated input tensor (for weight extraction).

        Returns
        -------
        torch.Tensor
            Shape ``(batch, emb_dim)`` - pooled embeddings.
        """
        weights = self._resolve_weights(feat_name, X)

        if weights is not None:
            # Ensure weights are on the same device as embeddings
            if weights.device != emb_tensor.device:
                weights = weights.to(emb_tensor.device)
            weights = weights.float()

            # Create sequence mask (non-zero token indices are valid)
            seq_mask = (seq_input != 0).float()

            # Apply weighted pooling: sum(emb_i * weight_i) / sum(weight_i)
            return self.weighted_pooling(emb_tensor, weights, seq_mask)
        else:
            # Fallback: standard unweighted mean pooling
            seq_mask = (seq_input != 0).float()
            return unweighted_mean_pool(emb_tensor, seq_mask)

    # ------------------------------------------------------------------
    # Feature column processing (overrides parent)
    # ------------------------------------------------------------------

    def input_from_feature_columns(
        self,
        X: torch.Tensor,
        feature_columns: list,
        embedding_dict: dict,
        support_dense: bool = True,
    ) -> tuple[list[torch.Tensor], list[torch.Tensor]]:
        """Override to apply weighted pooling for VarLen features.

        Returns lists of tensors (not concatenated) to preserve FM compatibility.
        The Factorization Machine requires separate (Batch, 1, Dim) tensors
        for pairwise feature interactions.

        Parameters
        ----------
        X : torch.Tensor
            Concatenated input tensor (batch × all_features).
        feature_columns : list
            Feature column definitions (SparseFeat, VarLenSparseFeat, DenseFeat).
        embedding_dict : dict
            Mapping from feature name to embedding layer.
        support_dense : bool, default=True
            Whether to include dense feature values in the output.

        Returns
        -------
        tuple[list[torch.Tensor], list[torch.Tensor]]
            (sparse_embedding_list, dense_value_list) - each embedding is
            shaped (Batch, 1, Dim) for FM compatibility.
        """
        sparse_embedding_list: list[torch.Tensor] = []
        dense_value_list: list[torch.Tensor] = []

        for feat_col in feature_columns:
            feat_name = feat_col.name

            if isinstance(feat_col, VarLenSparseFeat):
                # --- VarLen feature: extract, embed, pool ---
                feat_idx = self.feature_index[feat_name]
                seq_input = X[:, feat_idx[0]:feat_idx[1]].long()  # (batch, max_len)
                seq_emb = embedding_dict[feat_name](seq_input)    # (batch, max_len, emb_dim)

                if feat_name in self.varlen_feature_names:
                    # Apply weighted pooling (uses preference weights)
                    pooled_emb = self._apply_weighted_pooling(
                        seq_emb, feat_name, seq_input, X
                    )
                else:
                    # Standard unweighted mean pooling
                    seq_mask = (seq_input != 0).float()
                    pooled_emb = unweighted_mean_pool(seq_emb, seq_mask)

                # Unsqueeze to (Batch, 1, Dim) for FM compatibility
                sparse_embedding_list.append(pooled_emb.unsqueeze(1))

            elif isinstance(feat_col, SparseFeat):
                # --- Regular sparse feature: lookup embedding ---
                feat_idx = self.feature_index[feat_name]
                sparse_input = X[:, feat_idx[0]:feat_idx[1]].long()
                sparse_emb = embedding_dict[feat_name](sparse_input)
                sparse_embedding_list.append(sparse_emb)

            else:
                # --- Dense feature: extract raw values ---
                if support_dense:
                    feat_idx = self.feature_index[feat_name]
                    dense_val = X[:, feat_idx[0]:feat_idx[1]]
                    dense_value_list.append(dense_val)

        # Return lists (not concatenated) - parent DeepFM handles
        # concatenation separately for DNN and FM paths.
        return sparse_embedding_list, dense_value_list

    # Note: We intentionally do NOT override forward().
    # The parent DeepFM.forward() expects input_from_feature_columns() to
    # return lists of (Batch, 1, Dim) tensors and routes them correctly
    # to both the Factorization Machine and the DNN.

    # ------------------------------------------------------------------
    # Training wrapper
    # ------------------------------------------------------------------

    def fit(
        self,
        x=None,
        y=None,
        batch_size=None,
        epochs=1,
        verbose=1,
        initial_epoch=0,
        validation_split=0.0,
        validation_data=None,
        shuffle=True,
        callbacks=None,
    ):
        """Train the model with weighted embeddings.

        Weights should be embedded in the ``x`` dict with keys
        ``'{feature_name}_weights'`` for each VarLen feature.

        Parameters
        ----------
        x : dict
            Training features ``{feature_name: array}``.
            Should include ``'{feature_name}_weights'`` for VarLen features.
        y : array
            Training labels.
        batch_size : int, optional
            Batch size (defaults to deepctr-torch's default).
        epochs : int, default=1
            Number of training epochs.
        verbose : int, default=1
            Verbosity mode (0=silent, 1=progress bar).
        initial_epoch : int, default=0
            Epoch at which to start training (for resuming).
        validation_split : float, default=0.0
            Fraction of training data to use for validation.
        validation_data : tuple, optional
            ``(val_x, val_y)`` where ``val_x`` also contains weight arrays.
        shuffle : bool, default=True
            Whether to shuffle training data each epoch.
        callbacks : list, optional
            Keras-style callback functions.

        Returns
        -------
        History
            Training history object.
        """
        return super().fit(
            x=x, y=y, batch_size=batch_size, epochs=epochs,
            verbose=verbose, initial_epoch=initial_epoch,
            validation_split=validation_split,
            validation_data=validation_data,
            shuffle=shuffle, callbacks=callbacks,
        )
