"""Unit tests for shared model utility helpers."""

import os
import random

import numpy as np
import pandas as pd
import pytest

pytestmark = pytest.mark.unit


@pytest.fixture
def utils_module(import_deepfm_module):
    """Return a freshly imported model utilities module for each test.

    Parameters
    ----------
    import_deepfm_module : callable
        Helper fixture that imports modules with lightweight dependency stubs.

    Returns
    -------
    types.ModuleType
        Imported ``model.utils`` module.
    """
    return import_deepfm_module("model.utils")


def test_seed_everything_is_reproducible_across_calls(utils_module):
    """Verify seed_everything makes random and numpy outputs reproducible."""
    utils_module.seed_everything(123)
    first_random = random.random()
    first_np = np.random.rand()

    utils_module.seed_everything(123)
    second_random = random.random()
    second_np = np.random.rand()

    assert first_random == second_random
    assert first_np == second_np
    assert os.environ["PYTHONHASHSEED"] == "123"


def test_sort_key_extracts_timestamp_from_rec_id(utils_module):
    """Verify _sort_key extracts epoch timestamp from rec_id when present."""
    row = pd.Series(
        {
            "time_window": "2026-01-01",
            "rec_id": "rec_1735689600000_abc",
        }
    )
    no_ts = pd.Series({"time_window": "2026-01-01", "rec_id": "rec_no_ts"})

    assert utils_module._sort_key(row) == ("2026-01-01", 1735689600000)
    assert utils_module._sort_key(no_ts) == ("2026-01-01", 0)


def test_chronological_user_split_splits_per_user_and_preserves_order(utils_module):
    """Verify chronological split is per user and preserves event order."""
    df = pd.DataFrame(
        [
            {"user_id": "u1", "time_window": "2026-01-01", "rec_id": "rec_1000_a", "v": 1},
            {"user_id": "u2", "time_window": "2026-01-01", "rec_id": "rec_1000_a", "v": 2},
            {"user_id": "u2", "time_window": "2026-01-01", "rec_id": "rec_2000_b", "v": 3},
            {"user_id": "u2", "time_window": "2026-01-01", "rec_id": "rec_3000_c", "v": 4},
        ]
    )

    train_df, tune_df = utils_module.chronological_user_split(df, train_frac=0.67)

    # u1 has <2 rows, so all in train. u2 has 3 rows, split into 2 train + 1 tune.
    assert len(train_df) == 3
    assert len(tune_df) == 1
    assert (train_df["user_id"] == "u1").sum() == 1
    assert tune_df.iloc[0]["user_id"] == "u2"
    assert tune_df.iloc[0]["rec_id"] == "rec_3000_c"


def test_chronological_user_split_returns_empty_tune_if_all_users_singleton(utils_module):
    """Verify split returns empty tune set when every user has one row."""
    df = pd.DataFrame(
        [
            {"user_id": "u1", "time_window": "2026-01-01", "rec_id": "r1"},
            {"user_id": "u2", "time_window": "2026-01-02", "rec_id": "r2"},
        ]
    )

    train_df, tune_df = utils_module.chronological_user_split(df, train_frac=0.8)

    assert len(train_df) == 2
    assert tune_df.empty
