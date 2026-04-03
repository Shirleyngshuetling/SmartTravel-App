# Unit Tests for Explore Search Screen

This document outlines the test plan for the testing of ExploreScreen. Unit tests include checking that the components of the file work as expected.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1 | Basic Rendering - renders without crashing | Valid | No inputs as just loading screen | Screen should be shown. | P |
| T2 | Basic rendering - displays current city name in header | Valid | Default contexts (City: London) | Header should show London | P |
| T3 | Basic rendering - shows loading state initially. | Valid | No inputs as loading screen | Screen should show loading_recommendations | P |
| T4 | Basic rendering - displays SmartTravel title | Valid | No inputs as main screen. |  SmartTravel title shown. | P|
| T5 | Recommendation fetching - fetches recommendations when component mounts | Valid | Mocks Api |  Checks the api has been called. | P |
| T6 | Recommendation fetching - fetches recommendations with current city parameter | Valid | Fetches API with default city, London | City = London | P | 
| T7 | Recommendation fetching - displays recommendations after fetch completes | Valid | No input as api fecthes recommendations | Recommendations should be shown | P | 
| T8 | Recommendation fetching - handles fetch error | Valid | Mock API failing | Error shown to user - 'Failed_to_load_recommendations' | P | 
| T9 | Recommendation fetching - shows retry button on error |  Valid | Mock API failing | Retry button shown | P|
| T10 | Filter Functionality tests - displays all filters by default | Valid | No input | Filters shown on screen | P |
| T11 | Filter Functionality tests - shows category filters after recommendations load | Valid | Recommendations load in | Category filters should be shown on screen | P | 
| T12 | Sorting Functionality tests - displays sort button | Valid | Explore page loaded in | Sort button should be on the screen | P |
| T13 | Favorite Toggle tests - calls addToTripBag when favouriting a place | Valid | Mock favourites | Show AnalyticsTrackedRecommendationCard, adds place to trip bag. | P | 
| T14 | Favorite Toggle tests - calls removeFromTripbag when unfavouriting a place | Valid | Unlike a place. | Remove place/card from trip bag. | P|
| T15 | City Selection tests -  displays current city in header | Valid | Store current city = Paris | Display Paris as current screen | P |
| T16 | City Selection tests - fetches new recommendations when city changes | Valid | Change city to Lodon | Should change recommendations that fit London locations | P | 
| T17 | Search Functionality tests - displays search bar | Valid  | No input as checking screen | Should see text: Search... | P |
| T18 | Date range selection - displays date picker button | Valid | No input as checking screen | Should see the text 'Dates' | P |
| T19 | Date range selection - displays selected date range in button | Valid | Checks that it accepts dates and stores them. | Date is saved and shown on screen | P |
| T20 | Weather Display - fetches weather for current city | Valid | Mock API for current weather for a location. | Weather for that date and location are as expected. | P | 
| T21 | Empty State Handling - shows empty state when no recommendations exist | Valid | No input as checking screen | 'No_recommendations_available' shown | P |
| T22 | Empty State Handling - shows empty subset | Valid | No input as checking screen | Shows 'Try_selecting_a_different_city_or_filter' | P |
| T23 | Edge Cases - handles missing image URLs | Valid | image = null | Return AnalyticsTrackedRecommendationCard' | P | 
| T24 | Edge Cases - handles missing rating | rating = null | Return 'AnalyticsTrackedRecommendationCard' | P | 
| T25 | Edge Cases - handles invalid coordinates | Valid |  lat = null, lon = null | P |
| T26 | Edge Cases - handles empty category list | Valid | No inputs | Return 'All' | P |
| T27 | Analytics Integration -initialises analytics with token on mount | Valid | No inputs | Component should render successfully | P |
| T28 | Analytics Integration -  ets plan ID in analytics when active plan exists | Inputs currentCity: 'London'; selectCity: jest.fn(); startDate: null; endDate: null; updatePlanDates: jest.fn; activePlan: { backendId } 'plan-123', iconColor: '#ae3cff'; temperatureUnit: 'C'; convertTemp: jest.fn((temp) => temp);  setTemperatureUnit: jest.fn(), |  Plan id set | P |


## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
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
| T12   | @psyeh8 | @psyeh8 |
| T13   | @psyeh8 | @psyeh8 |
| T14   | @psyeh8 | @psyeh8 |
| T15   | @psyeh8 | @psyeh8 |
| T16   | @psyeh8 | @psyeh8 |
| T17   | @psyeh8 | @psyeh8 |
| T18   | @psyeh8 | @psyeh8 |
| T19   | @psyeh8 | @psyeh8 |
| T20   | @psyeh8 | @psyeh8 |
| T21   | @psyeh8 | @psyeh8 |
| T22   | @psyeh8 | @psyeh8 |
| T23   | @psyeh8 | @psyeh8 |
| T24   | @psyeh8 | @psyeh8 |
| T25   | @psyeh8 | @psyeh8 |
| T26   | @psyeh8 | @psyeh8 |
| T27   | @psyeh8 | @psyeh8 |
| T28   | @psyeh8 | @psyeh8 |
