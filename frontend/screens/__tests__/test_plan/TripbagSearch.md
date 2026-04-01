# Unit Tests for Tripbag Search Screen

This document outlines the test plan for the testing of TripbagScreen. Unit tests include checking that the components of the file work as expected.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1 | Basic Rendering | Valid | Empty favorites and places mock; currentCity set to "London" | Component renders; Header shows "London"; Empty state strings displayed | P |
| T2 | Tripbag filtering | Valid | 2 places: "Burger" (restaurants) and "Museum" (museums). | Pressing "Restaurants" filter reduces visible cards from 2 to 1. | P |
| T3 | Tripbag Search | Valid | 2 places: "Pizza" (Italian) and "Sushi" (Japanese). | Searching "Pizza" shows 1 card; Searching "Japanese" shows 1 card. | P |
| T4 | Fetch Logic | Valid | currentCityId set to "london-123". | fetchTripbagByCity is called with the correct ID on mount. | P |
| T5 | Edge Cases | Valid | Place with missing image; Search term "french" for "FRENCH BISTRO". | Mock t function and a custom translation override for empty state. | Card renders without crashing; Search remains case-insensitive. | P |
| T6 | Translations | Valid | Text matches the returned value of the translation hook e.g. "Empty!" | P |

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1    | @psyeh8 | @psyeh8 |
| T2    | @psyeh8 | @psyeh8 |
| T3    | @psyeh8 | @psyeh8 |
| T4    | @psyeh8 | @psyeh8 | 
| T5    | @psyeh8 | @psyeh8 | 
| T6    | @psyeh8 | @psyeh8 | 
