# Unit Tests for Tripbag Search Screen

This document outlines the test plan for the testing of TripbagScreen. Unit tests include checking that the components of the file work as expected.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1 | Basic Rendering - shows empty state when no places exist | Valid | No inputs as testing empty trip bag | Should display: 'Your_Tripbag_is_empty' and 'Go_to_Explore_to_add_some_places' | P |
| T2 | Basic Rendering - displays current city in header | Valid | No inputs as testing empty screen | Should display London in header | P |
| T3 | Tripbag Filtering - shows all places by default | Valid | Mock the default places values | TripbagPlaceCard length = 2 | P |
| T4 | Tripbag Filtering - filters places when category is selected | Valid | Mock the default places values, select category = 'Restaurants' | TripbagPlaceCard length = 1 | P |
| T5 | Tripbag Search - filters by name | Valid | Mock the default places values, 'Search your saved places', select category = Restaurants | 'TripbagPlaceCard' for Pizza place | P |
| T6 | Tripbag Search -  filters by cuisine | Mock the default places values, 'Search your saved places', select category = 'cuisine' | 'TripbagPlaceCard' for Japanese place | P |
| T7 | Fetch Logic - fetches using currentCityId | Use mock values, currentCity: 'London', currentCityId : 'london-123', activePlan: 'null', favouritePlaces: [], fetchTripbagByCity: mock values | CityId = 'london-123' | P |
| T8 | Edge cases - handles missing image | place_id: '1', title: 'No Image', tag: 'restaurants' | TripbagPlaceCard' shown with no image | P | 
| T9 | Edge cases - handles cases in-sensitive search | place_id: '1', title: 'FRENCH BISTRO', tag: 'restaurants' | TripbagPlaceCard' shown with French restaurants | P |
| T10 | Translations - uses translated text | Empty mock values | 'Your_Tripbag_is_empty' shown | P | 
| T11 | Translations - handles custom translation | Pick random language using i18n | Translates Empty! correctly. | P | 

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|---------|---------|
| T1    | @psyeh8 | @psyeh8 |
| T2    | @psyeh8 | @psyeh8 |
| T3    | @psyeh8 | @psyeh8 | 
| T4    | @psyeh8 | @psyeh8 | 
| T5    | @psyeh8 | @psyeh8 | 
| T6    | @psyeh8 | @psyeh8 | 
| T7    | @psyeh8 | @psyeh8 | 
| T8    | @psyeh8 | @psyeh8 | 
| T9    | @psyeh8 | @psyeh8 | 
| T10   | @psyeh8 | @psyeh8 | 
| T11   | @psyeh8 | @psyeh8 | 
