# Unit Tests for Tripbag Search Screen

This document outlines the test plan for the testing of TripbagScreen. Unit tests include checking that the components of the file work as expected.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1 | Renders without crashing | Valid | None (Screen load) | 'Create Account' header text is visible | P |
| T2 | Shows all input fields | Valid | None (Screen load) | Placeholders for Username, Full Name, Age, Email, and Password are all visible | 
| T3 | Error on empty form submit | Valid | Click 'Sign Up' with all fields empty | Alert displays: 'Please fix the errors first' / 'Check the highlighted fields before continuing' | P | 
| T4 | Validates username length | Valid | Username = ab, Click 'Sign Up' | Alert displays error due to username being too short | P |
| T5 | Validates email format | Valid | Email = invalidemail, Click 'Sign Up' | Alert displays error due to invalid email format | P |
| T6 | Updates input fields | Valid | Type test_user into Username field | Username input state updates its value to test_user | P |
| T7 | Toggles budget selection | Valid | Click '£0-£250' option twice | Button toggles state correctly and remains interactive | P |
| T8 | Submits valid form | Valid | Valid form details, Mock API Success response, Click 'Sign Up' | API fetch is called, Alert displays: 'Success' / 'Account created!' | P |
| T9 | Handles API failure | Valid | Valid form details, Mock API Email already exists response, Click 'Sign Up' | Alert displays: 'Signup Failed' / 'Email already exists' | P | 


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
