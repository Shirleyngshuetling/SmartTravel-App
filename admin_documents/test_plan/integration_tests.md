# Integration Tests for SmartTravelApp

This document outlines the test plan for the integration of SmartTravelApp. Integration tests include checking that the system works together rather than on its own. 


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| i1    | Login Correct User |  Valid | username = hh, password = h | Welcome back, hh! User should be authenticated | P |
| i2    | Login With Wrong Credentials | Invalid | username = hh, password = no | Error shown, user stays on login. | P |
| i3    | Login With Wrong Credentials | Invalid | username = no, password = h | error shown, user stays on login. | P | 
| i4    | Update a new travel preference | Valid | Change Interest | Backend updates preferences and stored in database. | | 
| i5    | Add a new travel preference  | Valid | User clicks a lot of cafes | Preference saved in DB, appears in user profile. More cafe's shown on feed. | | 
| i6    | Modify existing preferences. | Valid | Change budget | Preferences recorded in backend, saved in database, new preferences shown. | | 
| i7    | Modify existing preferences | Valid | Change destination | Preferences recorded in backend, saved in database, new preferences shown whilst using old preferences. | 
| i8    | Currency changed | Valid | User clicks dollars. | App should change to use dollars. | |
| i9    | Likes a place | Valid | User likes an acitivity | Update preference and reflections show more similar places. | | 
| i10   | Distance units changed | Valid | User clicks kilometers. | App should change to use kilometers. | 
| i11   | Temperature units changed | Valid | User clicks to use fahrenheit | App should change to use fahrenheit. | | 
| i12   | Generate personalised recommendations. | Valid | Like chill cafe on tindercards in start up | App should recommend cafes depending on location, weather, time, etc... | |
| i13   | Update recommendations after user action | Valid | User clicks on places. | Recommendations update to show similar experiences. | | 
| i14   | Update recommendations after user action | Valid | User ignores places. | Recommendations update to not show similar experiences and save in database. | | 
| i14   | Update recommendations after user action | Valid | User spends a long time browsing, e.g. 20 seconds on one place | Recommendations update to not show similar experiences and save in database | 
| i15   | Handle trip itinerary | Valid | User presses AI tool to generate itinerary | AI should create the perfect itinerary in terms of distance, time and user productivity. | 
| i16   | Handle trip itinerary | Valid | User chooses intinerary | AI should not change the itinerary and save trip in database. | |
| i17   | Learns user behaviour | Valid | User provided with a rating | Rating reflected on how much they would enjoy a place based on popularity, recent browses and contextual factors. |
| i18   | Click stream tracking | Valid | User clicks a recommendation | Logged in analytics db | |
| i19   | Dwell time tracking | Valid | User views a place for 20+seconds | Dwell time logged and recommendations shown. | | 
| i20   | Abandonment pattern | Valid | User leaves recommendation page without saving. | Abandonment recorded. | |
| i21   | User likes a recommendation | Valid | Press like button | Feedback saved, future recommendations adjusted | | 
| i22   | User dislikes a recommendation | Valid | Does not like place | Feedback saved, future recommendations adjusted | | 
| i23   | Booking outcome | Valid | User books trip | Recommendation engine learns from outcome. | |
| i24   | User wants to look at route | Valid | Route displayed on a map | Opens google/apple maps to view travel options other than car or walk. | | 
| i25   | User dislikes all tinder card options | Valid | Recommendations still shown | Shows popular choices and builds recommendations from there. | | 
| i26 | Handle ambiguous trips | Valid | User only inputs some ideas/incompelete travel plan | System generates relevant suggestions without crashing | | 
| i27 | Register New User (valid details) | Valid | User inputs new details to make an account | Should create a new user and return 201. | P | 
| i28 | Register With Duplicate Username | Invalid | User inputs a duplicate username. | Should return 409 when username already exists. | P | 
| i29 |  Register With Missing Fields | Invalid | User misses some fileds when signing up. | Should return 400 when username or password missing. | P | 

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| i1    | @psyeh8 | @psyeh8 |
| i2    | @psyeh8 | @psyeh8 |
| i3    | @psyeh8 | @psyeh8 |
| i4    | @psyeh8 | @psybt4 | 
| i5    | @psyeh8 | @psybt4 | 
| i6    | @psyeh8 | @psybt4 | 
| i7    | @psyeh8 | @psybt4 | 
| i8    | @psyeh8 | @psybt4 | 
| i9    | @psyeh8 | @psybt4 | 
| i10   | @psyeh8 | @psybt4 | 
| i11   | @psyeh8 | @psybt4 | 
| i12   | @psyeh8 | @psybt4 | 
| i13   | @psyeh8 | @psybt4 | 
| i14   | @psyeh8 | @psybt4 | 
| i14   | @psyeh8 | @psybt4 | 
| i15   | @psyeh8 | @psybt4 | 
| i16   | @psyeh8 | @psybt4 | 
| i17   | @psyeh8 | @psybt4 | 
| i18   | @psyeh8 | @psybt4 | 
| i19   | @psyeh8 | @psybt4 | 
| i20   | @psyeh8 | @psybt4 | 
| i21   | @psyeh8 | @psybt4 | 
| i22   | @psyeh8 | @psybt4 | 
| i23   | @psyeh8 | @psybt4 | 
| i24   | @psyeh8 | @psybt4 | 
| i25   | @psyeh8 | @psybt4 | 
| i26   | @psyeh8 | @psybt4 | 
| i27   | @psyeh8 | @psyeh8 |
| i28   | @psyeh8 | @psyeh8 |
| i29   | @psyeh8 | @psyeh8 |