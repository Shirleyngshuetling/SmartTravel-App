"""pipeline_runner
==================

Two independent background job runners for the ML pipeline:

- AggregationRunner  — runs ``aggregate_all_users()`` on a fast schedule (default 20 min).
- TrainingRunner     — runs the full retrain pipeline on a slower schedule (default 60 min):
    1. Build DeepFM training data from DBs
    2. Fine-tune the DeepFM model
    3. Build XGBoost training data from DBs
    4. Retrain the XGBoost behavioral tower
    5. Tune ensemble alpha on held-out interactions
    6. Reload the in-memory EnsemblePredictor via a callback

Each runner has its own threading.Lock so concurrent runs of the same job are
blocked, but the two jobs can overlap each other safely.
"""

import argparse
import sys
import threading
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Callable, Optional

CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))


class JobStatus(str, Enum):
    IDLE = "idle"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"


# ---------------------------------------------------------------------------
# AggregationRunner
# ---------------------------------------------------------------------------

class AggregationRunner:
    """Runs aggregate_all_users() in a background thread on a fast schedule."""

    def __init__(self) -> None:
        self._status = JobStatus.IDLE
        self._last_run: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._lock = threading.Lock()

    def trigger(self) -> bool:
        """Attempt to start a run. Returns False if already running."""
        if not self._lock.acquire(blocking=False):
            print("[AGGREGATION] Already running — skipping trigger.")
            return False
        self._status = JobStatus.RUNNING
        thread = threading.Thread(target=self._run, daemon=True, name="aggregation-runner")
        thread.start()
        return True

    def get_status(self) -> dict:
        return {
            "status": self._status.value,
            "last_run": self._last_run.isoformat() if self._last_run else None,
            "last_error": self._last_error,
        }

    def _run(self) -> None:
        try:
            print("[AGGREGATION] Starting feature aggregation for all users.")
            from app.feature_aggregator import aggregate_all_users
            count = aggregate_all_users()
            self._last_run = datetime.now(timezone.utc)
            self._last_error = None
            self._status = JobStatus.SUCCESS
            print(f"[AGGREGATION] Completed — {count} users processed.")
        except Exception as exc:
            self._status = JobStatus.FAILED
            self._last_error = str(exc)
            print(f"[AGGREGATION] Failed: {exc}", flush=True)
        finally:
            self._lock.release()


# ---------------------------------------------------------------------------
# TrainingRunner
# ---------------------------------------------------------------------------

class TrainingRunner:
    """Runs the full retraining pipeline in a background thread on a slower schedule.

    Steps:
      1. Build DeepFM training data  (data.build_deepfm_data.main)
      2. Fine-tune DeepFM            (model.deepfm_finetune.finetune)
      3. Build XGBoost training data (data.build_xgboost_data.build_xgboost_dataset)
      4. Retrain XGBoost             (model.xgboost_train.main)
      5. Tune ensemble alpha         (model.tune_alpha.main)
      6. Reload predictor            (via reload_callback set by main.py)
    """

    def __init__(self) -> None:
        self._status = JobStatus.IDLE
        self._last_run: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._current_step: Optional[str] = None
        self._lock = threading.Lock()
        self._reload_callback: Optional[Callable] = None

    def set_reload_callback(self, cb: Callable) -> None:
        """Set the function to call after successful retraining to reload models."""
        self._reload_callback = cb

    def trigger(self) -> bool:
        """Attempt to start a run. Returns False if already running."""
        if not self._lock.acquire(blocking=False):
            print("[TRAINING] Already running — skipping trigger.")
            return False
        self._status = JobStatus.RUNNING
        thread = threading.Thread(target=self._run, daemon=True, name="training-runner")
        thread.start()
        return True

    def get_status(self) -> dict:
        return {
            "status": self._status.value,
            "current_step": self._current_step,
            "last_run": self._last_run.isoformat() if self._last_run else None,
            "last_error": self._last_error,
        }

    def _run(self) -> None:
        try:
            # Step 1 — Build training data from databases
            self._current_step = "build_training_data"
            print("[TRAINING] Step 1/6 — Building DeepFM training data.")
            from data.build_deepfm_data import main as build_deepfm_data
            build_deepfm_data(args=[])

            # Step 2 — Fine-tune DeepFM (frozen embeddings, real user data)
            self._current_step = "finetune_deepfm"
            print("[TRAINING] Step 2/6 — Fine-tuning DeepFM.")
            from model.deepfm_finetune import finetune
            finetune_args = argparse.Namespace(
                data_path=None,
                lr=5e-5,
                weight_decay=1e-4,
                dnn_dropout=0.15,
                l2_reg_embedding=1e-4,
                l2_reg_dnn=5e-3,
                batch_size=32,
                max_epochs=100,
                patience=15,
            )
            finetune(finetune_args)

            # Step 3 — Build XGBoost training data from databases
            self._current_step = "build_xgboost_data"
            print("[TRAINING] Step 3/6 — Building XGBoost training data.")
            from data.build_xgboost_data import build_xgboost_dataset, DEFAULT_OUTPUT
            build_xgboost_dataset(DEFAULT_OUTPUT)

            # Step 4 — Retrain XGBoost
            self._current_step = "retrain_xgboost"
            print("[TRAINING] Step 4/6 — Retraining XGBoost.")
            from model.xgboost_train import main as xgboost_train
            xgboost_train(args=[])

            # Step 5 — Tune optimal ensemble alpha using NDCG
            self._current_step = "tune_alpha"
            print("[TRAINING] Step 5/6 — Tuning ensemble alpha.")
            from model.tune_alpha import main as tune_alpha
            tune_alpha(args=[])

            # Step 6 — Reload in-memory predictor with new weights and optimal alpha
            if self._reload_callback is not None:
                self._current_step = "reload_predictor"
                print("[TRAINING] Step 6/6 — Reloading predictor with updated models and alpha.")
                self._reload_callback()

            self._last_run = datetime.now(timezone.utc)
            self._last_error = None
            self._status = JobStatus.SUCCESS
            print("[TRAINING] Pipeline completed successfully.")

        except Exception as exc:
            self._status = JobStatus.FAILED
            self._last_error = str(exc)
            print(f"[TRAINING] Failed at step '{self._current_step}': {exc}", flush=True)
        finally:
            self._current_step = None
            self._lock.release()
