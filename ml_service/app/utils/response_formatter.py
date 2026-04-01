"""app.utils.response_formatter — response shaping helpers.

Extracted from main.py to keep formatting logic separate from business logic.
"""

import numpy as np
import pandas as pd


def sanitize_df(df: pd.DataFrame) -> pd.DataFrame:
    """Ensure any DataFrame is 100% JSON-safe.

    Converts ±inf → nan, then fills nan with "unknown".
    """
    df = df.replace([np.inf, -np.inf], np.nan)
    return df.fillna("unknown")


def dedupe_ranked_results(results: list[dict]) -> list[dict]:
    """Deduplicate ranked recommendation rows by place_id while preserving order."""
    seen: set[str] = set()
    deduped: list[dict] = []
    for item in results:
        pid = str(item.get("place_id", "")).strip()
        if not pid or pid in seen:
            continue
        seen.add(pid)
        deduped.append(item)
    return deduped
