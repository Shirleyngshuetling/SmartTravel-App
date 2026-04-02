# Unit Tests for Tripbag Search Screen

This document outlines the test plan for the testing of TripbagScreen. Unit tests include checking that the components of the file work as expected.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1 | Basic Rendering | Valid | Empty favorites and places mock; currentCity set to "London" | Component renders; Header shows "London"; Empty state strings displayed | P |
| T2 | Recommendations Fetching | Valid | Mock API response with 1 restaurant | apiFetch called with city=London; Loading disappears and AnalyticsTrackedRecommendationCard appears | P |
| T2a | Fetch Error Handling | Invalid | API Promise rejection | "Failed_to_load_recommendations" text and a "Retry" button are displayed. | P |
| T3 | Filter Functionality | Valid | category_list with "restaurants" | Filter bar displays "All" and "Restaurants" after the fetch completes | P |
| T4 | Sorting Functionality | Valid | Component Mount | A "Sort" button is rendered to allow user re-ordering of results | P |
| T5 | Favorite Toggle | Valid | Empty favorites vs. Existing favorites | addToTripbag called when clicking empty heart; removeFromTripbag logic triggered when clicking filled heart | P |
| T6 | City Selection | Valid | currentCity changed to "Paris" | Component re-renders and triggers a new API fetch with city=Paris | P |
| T7 | Search Functionality | Valid | Component Mount | Search bar/button with placeholder "Search..." is rendered in the header section | P |
| T8 | Date Range Selection | Valid | startDate: Jan 15, endDate: Jan 20 | The date selection button updates its label to show "/Jan 15/". | P | 
| T9 | Weather Display | Valid | Mock Weather API response | apiFetch is called a second time  to retrieve temperature for the city | P | 
| T10 | Empty State Handling | Valid | API returns recommendations: [] | "No_recommendations_available" and subtext "Try selecting a different city or filter" are shown | P | 
| T11 | Edge Case: Missing Data | Valid | Place with null image, rating, or coords | The screen should render cards without crashing by using fallback UI/defaults for missing properties | P | 
| T12 | Analytics Integration | Valid | activePlan exists in context | Analytics service is initialized with the auth token and current planId | P |

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|---------|---------|
| T1    | @psyeh8 | @psyeh8 |
| T2    | @psyeh8 | @psyeh8 |
| T2a   | @psyeh8 | @psyeh8 |
| T3    | @psyeh8 | @psyeh8 | 
| T4    | @psyeh8 | @psyeh8 | 
| T5    | @psyeh8 | @psyeh8 | 
| T6    | @psyeh8 | @psyeh8 | 
| T7    | @psyeh8 | @psyeh8 | 
| T8    | @psyeh8 | @psyeh8 | 
| T9    | @psyeh8 | @psyeh8 | 
| T10   | @psyeh8 | @psyeh8 | 
| T11   | @psyeh8 | @psyeh8 | 
| T12   | @psyeh8 | @psyeh8 | 