"""pipeline_runner
==================

Two independent background job runners for the ML pipeline.

These runners are managed by an APScheduler (configured in ``app.main``) and
exposed via REST endpoints for manual triggering and status monitoring.

AggregationRunner
-----------------
Runs ``aggregate_all_users()`` on a fast schedule (default 20 minutes).

What it does:
1. Reads all ``user_events`` from MongoDB
2. Computes per-user behavioural features (dwell, CTR, learned preferences, etc.)
3. Upserts results into the ``feature_store`` collection
4. Recomputes global place co-occurrence and POI behavioral stats

The feature_store documents are then used by:
- DeepFM: ``learned_general_wants``, ``learned_plan_wants`` override user preferences
- XGBoost: behavioural features (``avg_dwell_ms``, ``ctr_7d``, etc.) as input

TrainingRunner
--------------
Runs the full retrain pipeline on a slower schedule (default 60 minutes).

What it does (6 steps):
1. **Build DeepFM training data** - Reads user events + POI metadata from DBs,
   creates the training dataset with tag matching features.
2. **Fine-tune DeepFM** - Fine-tunes the model on real user data with frozen
   embeddings, using a low learning rate to avoid catastrophic forgetting.
3. **Build XGBoost training data** - Creates the behavioural feature dataset
   from feature_store and POI metadata.
4. **Retrain XGBoost** - Trains the behavioural tower from scratch on the latest data.
5. **Tune ensemble alpha** - Searches for the optimal DeepFM/XGBoost fusion weight
   using NDCG on held-out interactions.
6. **Reload predictor** - Calls the reload callback to swap the in-memory model
   without restarting the server.

Threading model
---------------
Each runner has its own ``threading.Lock`` so concurrent runs of the same job
are blocked (returns ``False`` from ``trigger()``).  However, the two jobs can
overlap each other safely - aggregation can run while training is in progress.

All background threads are daemons, so they don't prevent the process from exiting.

Usage
-----
::

    from runner.pipeline_runner import AggregationRunner, TrainingRunner

    agg = AggregationRunner()
    agg.trigger()  # Returns True if started, False if already running
    agg.get_status()  # Returns {"status": "running", "last_run": ..., "last_error": ...}

    train = TrainingRunner()
    train.set_reload_callback(lambda: print("Reload models"))
    train.trigger()
    train.get_status()  # Returns {"status": "running", "current_step": "finetune_deepfm", ...}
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
    """Lifecycle states for a background job run.

    - ``IDLE``: No run has been triggered yet (or the runner was just created).
    - ``RUNNING``: A job is currently executing in a background thread.
    - ``SUCCESS``: The most recent run completed without errors.
    - ``FAILED``: The most recent run raised an exception.
    """
    IDLE = "idle"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"


# ---------------------------------------------------------------------------
# AggregationRunner
# ---------------------------------------------------------------------------

class AggregationRunner:
    """Runs ``aggregate_all_users()`` in a background thread.

    This runner is triggered on a fast schedule (default 20 minutes) to keep
    the feature_store collection up to date with the latest user events.

    Thread safety
    -------------
    Uses a ``threading.Lock`` to prevent concurrent aggregation runs.
    If ``trigger()`` is called while a run is already in progress, it returns
    ``False`` immediately without blocking.

    Example
    -------
    ::

        runner = AggregationRunner()
        if runner.trigger():
            print("Aggregation started")
        else:
            print("Aggregation already running")

        status = runner.get_status()
        # {"status": "running", "last_run": null, "last_error": null}
    """

    def __init__(self) -> None:
        self._status = JobStatus.IDLE
        self._last_run: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._lock = threading.Lock()

    def trigger(self) -> bool:
        """Attempt to start an aggregation run.

        Acquires the internal lock (non-blocking).  If the lock is already
        held (a previous run is still in progress), returns ``False`` immediately.

        Returns
        -------
        bool
            ``True`` if the run was started, ``False`` if already running.
        """
        if not self._lock.acquire(blocking=False):
            print("[AGGREGATION] Already running - skipping trigger.")
            return False
        self._status = JobStatus.RUNNING
        thread = threading.Thread(target=self._run, daemon=True, name="aggregation-runner")
        thread.start()
        return True

    def get_status(self) -> dict:
        """Return the current status of the aggregation runner.

        Returns
        -------
        dict
            - ``status``: Current job state (``idle``, ``running``, ``success``, ``failed``)
            - ``last_run``: ISO timestamp of the last successful run, or ``null``
            - ``last_error``: Error message from the last failed run, or ``null``
        """
        return {
            "status": self._status.value,
            "last_run": self._last_run.isoformat() if self._last_run else None,
            "last_error": self._last_error,
        }

    def _run(self) -> None:
        """Execute the aggregation pipeline in the background thread.

        Imports ``aggregate_all_users`` lazily (inside the thread) to avoid
        circular import issues during module initialization.

        On completion:
        - Sets ``_last_run`` to the current UTC time
        - Clears ``_last_error``
        - Sets ``_status`` to ``SUCCESS`` or ``FAILED``
        - Always releases the lock (via ``finally``)
        """
        try:
            print("[AGGREGATION] Starting feature aggregation for all users.")
            # Lazy import to avoid circular dependencies
            from app.feature_aggregator import aggregate_all_users
            count = aggregate_all_users()
            self._last_run = datetime.now(timezone.utc)
            self._last_error = None
            self._status = JobStatus.SUCCESS
            print(f"[AGGREGATION] Completed - {count} users processed.")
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
    """Runs the full ML retraining pipeline in a background thread.

    This runner is triggered on a slower schedule (default 60 minutes) to
    periodically retrain both the DeepFM and XGBoost models with the latest data.

    Pipeline steps
    --------------
    1. **Build DeepFM training data** - Reads user events and POI metadata from
       PostgreSQL and MongoDB, creates the training dataset with tag matching
       features.  Output: ``data/processed/deepfm_train_data.csv``

    2. **Fine-tune DeepFM** - Fine-tunes the pre-trained DeepFM model on real
       user data with frozen embeddings.  Uses a low learning rate (5e-5) and
       early stopping (patience=15) to avoid catastrophic forgetting.
       Output: ``model/saved_models/deepfm_smarttravel_multilabel.pth``

    3. **Build XGBoost training data** - Creates the behavioural feature dataset
       from feature_store documents and POI metadata.
       Output: ``data/processed/xgboost_train_data.csv``

    4. **Retrain XGBoost** - Trains the XGBoost behavioural tower from scratch
       on the latest data.
       Output: ``model/saved_models/xgboost_behavioral.json``

    5. **Tune ensemble alpha** - Searches for the optimal DeepFM/XGBoost fusion
       weight using NDCG on held-out interactions.
       Output: ``data/processed/alpha_tuning_results.csv``

    6. **Reload predictor** - Calls the reload callback (set by ``main.py``) to
       swap the in-memory ``EnsemblePredictor`` with the newly trained models
       and optimal alpha, without restarting the server.

    Thread safety
    -------------
    Uses a ``threading.Lock`` to prevent concurrent training runs.
    If ``trigger()`` is called while a run is already in progress, it returns
    ``False`` immediately without blocking.

    Error handling
    --------------
    If any step fails, the pipeline stops immediately.  The ``current_step``
    field in ``get_status()`` indicates which step failed.  The in-memory
    predictor is NOT reloaded if training fails - the previous model continues
    serving requests.

    Example
    -------
    ::

        runner = TrainingRunner()
        runner.set_reload_callback(lambda: print("Models reloaded"))
        if runner.trigger():
            print("Training started")

        status = runner.get_status()
        # {"status": "running", "current_step": "finetune_deepfm", "last_run": null, "last_error": null}
    """

    def __init__(self) -> None:
        self._status = JobStatus.IDLE
        self._last_run: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._current_step: Optional[str] = None
        self._lock = threading.Lock()
        self._reload_callback: Optional[Callable] = None

    def set_reload_callback(self, cb: Callable) -> None:
        """Set the function to call after successful retraining to reload models.

        This callback is invoked in step 6 of the pipeline, after all models
        have been retrained and the optimal alpha has been tuned.  It should
        reload the in-memory ``EnsemblePredictor`` with the new model weights.

        Parameters
        ----------
        cb : Callable
            A zero-argument function that reloads the predictor.  Typically
            ``_reload_predictor`` from ``app.main``.
        """
        self._reload_callback = cb

    def trigger(self) -> bool:
        """Attempt to start a training run.

        Acquires the internal lock (non-blocking).  If the lock is already
        held (a previous run is still in progress), returns ``False`` immediately.

        Returns
        -------
        bool
            ``True`` if the run was started, ``False`` if already running.
        """
        if not self._lock.acquire(blocking=False):
            print("[TRAINING] Already running - skipping trigger.")
            return False
        self._status = JobStatus.RUNNING
        thread = threading.Thread(target=self._run, daemon=True, name="training-runner")
        thread.start()
        return True

    def get_status(self) -> dict:
        """Return the current status of the training runner.

        Returns
        -------
        dict
            - ``status``: Current job state (``idle``, ``running``, ``success``, ``failed``)
            - ``current_step``: Name of the currently executing step (or ``null`` if idle)
            - ``last_run``: ISO timestamp of the last successful run, or ``null``
            - ``last_error``: Error message from the last failed run, or ``null``
        """
        return {
            "status": self._status.value,
            "current_step": self._current_step,
            "last_run": self._last_run.isoformat() if self._last_run else None,
            "last_error": self._last_error,
        }

    def _run(self) -> None:
        """Execute the 6-step training pipeline in the background thread.

        Each step updates ``_current_step`` so that ``get_status()`` can report
        progress.  If any step raises an exception, the pipeline stops and the
        error is recorded.  The reload callback (step 6) is only invoked if all
        previous steps succeeded.

        All imports are lazy (inside the method) to avoid circular dependencies
        during module initialization.
        """
        try:
            # Step 1 - Build DeepFM training data from databases
            # Reads user events + POI metadata, creates training dataset with tag matching
            self._current_step = "build_training_data"
            print("[TRAINING] Step 1/6 - Building DeepFM training data.")
            from data.build_deepfm_data import main as build_deepfm_data
            build_deepfm_data(args=[])

            # Step 2 - Fine-tune DeepFM with frozen embeddings on real user data
            # Low learning rate (5e-5) to avoid catastrophic forgetting
            self._current_step = "finetune_deepfm"
            print("[TRAINING] Step 2/6 - Fine-tuning DeepFM.")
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

            # Step 3 - Build XGBoost behavioural feature dataset
            # Reads feature_store documents + POI metadata
            self._current_step = "build_xgboost_data"
            print("[TRAINING] Step 3/6 - Building XGBoost training data.")
            from data.build_xgboost_data import build_xgboost_dataset, DEFAULT_OUTPUT
            build_xgboost_dataset(DEFAULT_OUTPUT)

            # Step 4 - Retrain XGBoost behavioural tower from scratch
            self._current_step = "retrain_xgboost"
            print("[TRAINING] Step 4/6 - Retraining XGBoost.")
            from model.xgboost_train import main as xgboost_train
            xgboost_train(args=[])

            # Step 5 - Tune optimal ensemble alpha using NDCG on held-out interactions
            self._current_step = "tune_alpha"
            print("[TRAINING] Step 5/6 - Tuning ensemble alpha.")
            from model.tune_alpha import main as tune_alpha
            tune_alpha(args=[])

            # Step 6 - Reload in-memory predictor with new weights and optimal alpha
            # This swaps the model without restarting the server
            if self._reload_callback is not None:
                self._current_step = "reload_predictor"
                print("[TRAINING] Step 6/6 - Reloading predictor with updated models and alpha.")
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
