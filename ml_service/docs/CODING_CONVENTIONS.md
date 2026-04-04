# ML Service Coding Conventions

This document outlines the coding conventions for the ml_service codebase. Following these conventions ensures consistency, maintainability, and clarity across the project.

## Table of Contents

1. [Docstring Styles](#docstring-styles)
2. [Type Hints](#type-hints)
3. [Code Organization](#code-organization)
4. [Imports](#imports)
5. [Naming Conventions](#naming-conventions)
6. [Constants and Configuration](#constants-and-configuration)
7. [Comments and Logging](#comments-and-logging)

---

## Docstring Styles

We use **two distinct docstring styles** depending on the context:

### 1. Numpy Style (for Service Code)

Use **Numpy-style docstrings** for functions and classes in the main service code (`app/services/`, `app/utils/`, `app/feature_store/`, `model/`, etc.).

**When to use:**
- Main service functions that are part of the public API
- Utility functions that are called from multiple places
- Functions with multiple parameters or complex return values
- Any module-level docstring explaining architecture

**Format:**
```python
def build_context(
    city: str,
    effective_travel_date: str,
    travel_end_date: str | None = None,
) -> dict:
    """Build a full context dict for DeepFM inference.

    Fetches weather (with fallback), determines season and time-of-day.

    Parameters
    ----------
    city : str
        Destination city name.
    effective_travel_date : str
        ISO date string (used for season determination and weather lookup).
    travel_end_date : str, optional
        If set and different from *effective_travel_date*, uses monthly
        average weather instead of a single-day forecast.

    Returns
    -------
    dict
        ``{season, hour, time_of_day, weather_condition, temperature}``
    """
    # implementation
```

**Key elements:**
- One-line summary followed by blank line
- Extended description explaining purpose and behavior
- `Parameters` section with parameter name, type, and description
- `Returns` section with type and description
- `Raises` section (optional) if the function raises exceptions
- Wrap long descriptions to ~72 characters

### 2. Simple Style (for Test Code)

Use **simple one-liner docstrings** for standard test functions in `tests/`.

**When to use:**
- Individual test functions (e.g., `test_some_feature()`)
- Test fixtures that are straightforward

**Format:**
```python
def test_aggregate_user_returns_none_when_no_matching_events():
    """Test aggregate_user returns None when no events match."""
    db, user_events_col = _build_db_with_events([])
    result = fa.aggregate_user("u001", db=db, plan_id=None)
    assert result is None
```

**Key elements:**
- Single line describing what the test verifies
- Start with "Test" or "Verify" to make it immediately clear it's a test assertion
- Keep concise and descriptive

### 3. Numpy Style for Frequently-Used Test Helpers

Use **Numpy-style docstrings** for helper functions in test files that are frequently reused.

**When to use:**
- Helper functions called by multiple test functions
- Fixture builders or factory functions
- Mock builders or test data generators

**Format:**
```python
def _build_db_with_events(events):
    """Build a mocked Mongo-like db payload for aggregate tests.

    Parameters
    ----------
    events : list[dict]
        Event rows returned by user_events.find(...).sort("ts", 1).

    Returns
    -------
    tuple[dict, MagicMock]
        Mock db dictionary and the user_events collection mock.
    """
    user_events_col = MagicMock()
    find_result = MagicMock()
    find_result.sort.return_value = events
    user_events_col.find.return_value = find_result

    db = {
        "user_events": user_events_col,
        "feature_store": MagicMock(),
    }
    return db, user_events_col
```

---

## Type Hints

Always use type hints for function parameters and return values.

**Requirements:**
- Use Python 3.10+ union syntax (`str | None` instead of `Optional[str]`)
- For forward compatibility, import `from __future__ import annotations` at the top of files
- Use type hints for all public functions
- Use type hints for private functions with complex signatures
- Use concrete types instead of `Any` where possible

**Examples:**
```python
from __future__ import annotations

def process_events(
    events: list[dict],
    user_id: str,
    weights: dict[str, float] | None = None,
) -> tuple[dict, list[str]]:
    """Process events and return aggregated results."""
    # implementation
```

---

## Code Organization

### Module-Level Docstrings

Every module should have a docstring at the top explaining its purpose, responsibilities, and usage.

**Format:**
```python
"""app.services.recommendation_service - core recommendation logic.

Extracted from main.py ``get_recommended``.  Contains cold-start detection,
ensemble ranking, event boosting, and Thompson sampling.
"""
```

### Section Comments

Use section separators for logical grouping of related functions:

```python
# ---------------------------------------------------------------------------
# Event boost
# ---------------------------------------------------------------------------

def apply_event_boost(...):
    ...

# ---------------------------------------------------------------------------
# Thompson Sampling helpers
# ---------------------------------------------------------------------------

def thompson_resample(...):
    ...
```

### Class Organization

If using classes, organize methods as follows:
1. Module docstring
2. Imports
3. Constants
4. Class definition with docstring
5. `__init__` method
6. Public methods
7. Private methods (prefixed with `_`)
8. Special methods (e.g., `__str__`, `__repr__`)

---

## Imports

**Organization:**
1. Standard library imports
2. Third-party imports (numpy, pandas, etc.)
3. Local application imports

**Example:**
```python
from __future__ import annotations

import sys
import logging
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np
import pandas as pd

from app.config import DEFAULT_RANDOM_SAMPLE_COUNT
from database.db_connect import get_mongo_db
```

**Guidelines:**
- Avoid wildcard imports (`from module import *`)
- Group related imports together
- Use relative imports for local modules within the package
- Use absolute imports for external packages

---

## Naming Conventions

### Variables and Functions

- **snake_case** for variables, functions, and methods
- **UPPER_CASE** for constants
- **PascalCase** for class names

**Examples:**
```python
# Good
def calculate_user_score(user_id: str) -> float:
    total_weight = 0.0
    return total_weight

# Good
class FeatureEncoder:
    def encode_single(self, data: dict) -> dict:
        pass

# Good
MAX_EVENT_BOOST = 2.0
THOMPSON_EPSILON = 0.1

# Avoid
def CalculateUserScore():  # Don't use PascalCase for functions
    pass

def calculate_user_score_float():  # Avoid redundant type info
    pass
```

### Private Functions and Variables

- Use `_` prefix for private functions and variables
- Double underscore (`__`) is rarely needed; prefer single underscore

**Examples:**
```python
def _resolve_poi_wants_tags(poi_tags_str: str) -> set:
    """Extract wants-feature tags from POI tags."""
    pass

class FeatureEncoder:
    def _encode_sparse(self, data: pd.DataFrame) -> pd.DataFrame:
        """Internal sparse encoding method."""
        pass
```

---

## Constants and Configuration

### Definition Location

- **Global configuration**: Define in `app/config.py`
- **Feature store constants**: Define in `app/feature_store/constants.py`
- **Module-specific constants**: Define at the top of the module

**Examples:**
```python
# app/config.py
DEFAULT_RANDOM_SAMPLE_COUNT = 100
THOMPSON_EPSILON = 0.1

# app/services/recommendation_service.py
REQUIRED_PLACE_COLUMNS = [
    "osm_id", "name", "category", "city",
    "latitude", "longitude",
    "popularity_score", "poi_tags", "poi_cuisines",
]
```

### Naming

- Use **UPPER_CASE** with underscores
- Use descriptive names that indicate what the constant represents
- Add comments for non-obvious values

**Example:**
```python
# Beta distribution priors for Thompson sampling
BETA_PRIOR_ALPHA = 1.0  # Prior alpha parameter
BETA_PRIOR_BETA = 1.0   # Prior beta parameter

# Recommendation limits
MAX_EVENT_BOOST = 2.0              # Maximum score boost from event matching
THOMPSON_POOL_MULTIPLIER = 5       # Pool size multiplier for Thompson sampling
```

---

## Comments and Logging

### Inline Comments

Use inline comments sparingly. Code should be self-documenting where possible.

**Good:**
```python
# Prevent active users from saturating all categories
normalized = (points / total_weighted_events) * 100
```

**Avoid:**
```python
# Divide points by total and multiply by 100
normalized = (points / total_weighted_events) * 100
```

### Logging

Use Python's `logging` module for runtime diagnostics.

**Pattern:**
```python
import logging

logger = logging.getLogger(__name__)

def process_user(user_id: str):
    logger.info(f"Processing user {user_id}")
    try:
        result = do_work()
        logger.debug(f"Processed {len(result)} items")
        return result
    except Exception as e:
        logger.error(f"Failed to process user {user_id}: {e}")
        raise
```

### Print Debugging

For temporary debug output in service code, use `print()` with prefixes:

**Pattern:**
```python
print(f"[DEBUG-BOOST] Event counts per category: {category_counts}")
print(f"[FILTER] Removed {before - len(candidates)} already-saved places")
print(f"[EVENT_BOOST] {boosted_count}/{len(results)} POIs boosted")
```

**Conventions:**
- Use `[OPERATION_NAME]` prefix to indicate what phase of processing is running
- Remove debug print statements before merging to main
- For persistent logging, use the `logging` module instead

---

## Testing Conventions

### Test File Naming

- Test files should match the module they test: `test_<module_name>.py`
- Place tests in `tests/unit/` or `tests/integration/` as appropriate

### Test Function Naming

- Test functions should start with `test_`
- Use descriptive names that explain what is being tested
- Follow the pattern: `test_<what>_<condition>_<expected_outcome>`

**Examples:**
```python
# Good
def test_encode_single_handles_defaults_scaling_and_binary():
    pass

def test_parse_varlen_field_single_row_uses_weights():
    pass

def test_aggregate_user_returns_none_when_no_matching_events():
    pass

# Avoid
def test_encode():  # Too vague
    pass

def test_fails():  # Doesn't explain what fails
    pass
```

### Test Markers

Use pytest markers to categorize tests:

```python
import pytest

pytestmark = pytest.mark.unit

def test_something():
    pass
```

---

## Summary

| Context | Docstring Style | Details |
|---------|-----------------|---------|
| Service code (app/*, model/*, data/*) | Numpy-style | Full Parameters, Returns sections |
| Test functions | Simple one-liner | Concise assertion description |
| Frequently-used test helpers | Numpy-style | Parameters and Returns for clarity |
| Simple utility functions | One-liner or short | Brief description of purpose |
| Module level | Extended/Numpy-style | Explain purpose and usage |

By following these conventions, we maintain a consistent, readable, and maintainable codebase.
