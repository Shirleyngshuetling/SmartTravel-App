# 🧪 SmartTravel Testing Guide

Complete testing setup and documentation for the SmartTravel React Native application.

---

## 📋 Table of Contents

1. [Overview](#overview)
2. [Test Files Included](#test-files-included)
3. [Setup Instructions](#setup-instructions)
4. [Running Tests](#running-tests)
5. [Test Coverage](#test-coverage)
6. [Understanding the Tests](#understanding-the-tests)
7. [Troubleshooting](#troubleshooting)

---

## 🎯 Overview

This testing suite provides comprehensive test coverage for the SmartTravel application's main screens. The tests are built using:

- **Jest** - JavaScript testing framework
- **React Native Testing Library** - Testing utilities for React Native
- **Test Renderer** - React component testing

### Why These Tests Matter

✅ **Catch bugs early** - Identify issues before they reach production  
✅ **Confidence in changes** - Refactor code knowing tests will catch breaks  
✅ **Documentation** - Tests serve as living documentation of how components work  
✅ **Faster development** - Automated tests are faster than manual testing  

---

## 📁 Test Files Included

### 1. setup.test.js
**Purpose**: Verifies Jest is configured correctly  
**Tests**: 1  
**Complexity**: ⭐ (Basic)

```javascript
// Ensures Jest is working
test('Jest is working', () => {
  expect(1 + 1).toBe(2);
});
```

### 2. Profile.test.js
**Purpose**: Tests user profile and settings screen  
**Tests**: 23  
**Complexity**: ⭐⭐ (Intermediate)

**What it tests:**
- Component rendering
- User profile information display
- Navigation to settings screens
- Menu item interactions
- Component structure
- Profile information styling
- Edge cases

### 3. Roadmap.test.js
**Purpose**: Tests trip planning and calendar functionality  
**Tests**: 26  
**Complexity**: ⭐⭐⭐ (Advanced)

**What it tests:**
- Tab navigation (Overview + Day tabs)
- Calendar modal interactions
- Date selection
- Trip initialization
- Floating action buttons (AI & Add)
- Add day functionality
- Integration with TripContext

### 4. Tripbag.test.js
**Purpose**: Tests saved places management  
**Tests**: 3  
**Complexity**: ⭐⭐ (Intermediate)

**What it tests:**
- Component rendering
- Empty state display
- Search input functionality
- Integration with FavoritesContext

### 5. Explore.test.js
**Purpose**: Tests place discovery and recommendations  
**Tests**: 6  
**Complexity**: ⭐⭐⭐ (Advanced)

**What it tests:**
- Component rendering
- City name display
- Filter functionality
- BottomBar integration
- Navigation handling
- Route params handling

---

## 🛠️ Setup Instructions

### Step 1: Install Dependencies

```bash
cd your-project/frontend

# Install testing dependencies
npm install --save-dev @testing-library/react-native @testing-library/jest-native jest-expo react-test-renderer babel-jest --legacy-peer-deps
```

### Step 2: Create Jest Configuration

Create **jest.config.js** in your frontend root:

```javascript
module.exports = {
  preset: 'react-native',
  setupFiles: [
    '<rootDir>/__mocks__/reanimatedSetup.js',
    '<rootDir>/__mocks__/expoSetup.js',
  ],
  setupFilesAfterEnv: [
    '@testing-library/jest-native/extend-expect',
  ],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-reanimated)'
  ],
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)'
  ],
  collectCoverageFrom: [
    'screens/**/*.{js,jsx}',
    'components/**/*.{js,jsx}',
    'contexts/**/*.{js,jsx}',
    '!**/coverage/**',
    '!**/node_modules/**',
    '!**/babel.config.js',
    '!**/jest.config.js'
  ],
  moduleNameMapper: {
    '\\.svg$': '<rootDir>/__mocks__/svgMock.js',
    '\\.(ttf|otf|eot|woff|woff2)$': '<rootDir>/__mocks__/fontMock.js',
  },
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
  },
  testTimeout: 10000,
  resetMocks: true,
  restoreMocks: true,
};
```

### Step 3: Create Mock Files

Create **__mocks__/** directory with these files:

#### __mocks__/reanimatedSetup.js
```javascript
// Mock react-native-reanimated
jest.mock('react-native-reanimated', () => ({
  default: {
    call: () => {},
  },
  useSharedValue: jest.fn((value) => ({ value })),
  useAnimatedStyle: jest.fn((cb) => cb()),
  withTiming: jest.fn((value) => value),
  withSpring: jest.fn((value) => value),
  withDecay: jest.fn((value) => value),
  Easing: {
    linear: (t) => t,
    ease: (t) => t,
    quad: (t) => t,
    cubic: (t) => t,
  },
}));
```

#### __mocks__/expoSetup.js
```javascript
// Mock all expo modules globally
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
}));

jest.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      extra: {
        backendUrl: 'http://localhost:5000',
        testModeFrontend: 'true',
      },
    },
  },
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }) => {
    const { View } = require('react-native');
    return children;
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => {
    const { View } = require('react-native');
    return children;
  },
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => 'Icon',
}));
```

#### __mocks__/svgMock.js
```javascript
module.exports = 'SvgMock';
module.exports.ReactComponent = 'SvgMock';
```

#### __mocks__/fontMock.js
```javascript
module.exports = 'test-font-stub';
```

### Step 4: Update package.json

Add test scripts to your **package.json**:

```json
{
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "test:coverage": "jest --coverage",
    "test:verbose": "jest --verbose"
  }
}
```

### Step 5: Create Test Directory Structure

```bash
# Create test directory
mkdir -p screens/__tests__

# Copy test files
# Place all .test.js files in screens/__tests__/
```

Your structure should look like:

```
frontend/
├── __mocks__/
│   ├── reanimatedSetup.js
│   ├── expoSetup.js
│   ├── svgMock.js
│   └── fontMock.js
├── screens/
│   ├── __tests__/
│   │   ├── setup.test.js
│   │   ├── Profile.test.js
│   │   ├── Roadmap.test.js
│   │   ├── Tripbag.test.js
│   │   └── Explore.test.js
│   ├── Profile.js
│   ├── Roadmap.js
│   ├── Tripbag.js
│   └── Explore.js
├── jest.config.js
└── package.json
```

---

## 🚀 Running Tests

### Run All Tests
```bash
npm test
```

### Run Specific Test File
```bash
npm test Profile.test.js
npm test Roadmap.test.js
npm test Tripbag.test.js
npm test Explore.test.js
```

### Run Tests in Watch Mode
```bash
npm test -- --watch
```

Watch mode will:
- Re-run tests when files change
- Show interactive options
- Press `p` to filter by filename
- Press `t` to filter by test name
- Press `q` to quit

### Run with Coverage Report
```bash
npm test -- --coverage
```

This generates:
- Terminal summary
- HTML report in `coverage/lcov-report/index.html`

### Run Verbose Output
```bash
npm test -- --verbose
```

### Clear Cache and Run
```bash
npm test -- --clearCache
npm test
```

---

## 📊 Test Coverage

### Expected Coverage

After running `npm test -- --coverage`, you should see:

```
-----------------------|---------|----------|---------|---------|
File                   | % Stmts | % Branch | % Funcs | % Lines |
-----------------------|---------|----------|---------|---------|
All files             |   75-85 |    60-70 |   80-90 |   75-85 |
 screens/             |         |          |         |         |
  Profile.js          |   85-90 |    70-75 |   85-90 |   85-90 |
  Roadmap.js          |   75-80 |    60-65 |   80-85 |   75-80 |
  Tripbag.js          |   70-75 |    55-60 |   75-80 |   70-75 |
  Explore.js          |   65-70 |    50-55 |   70-75 |   65-70 |
-----------------------|---------|----------|---------|---------|
```

### Coverage Goals

- **Statements**: 80%+ ✅
- **Branches**: 65%+ ✅
- **Functions**: 80%+ ✅
- **Lines**: 80%+ ✅

---

## 🎓 Understanding the Tests

### Test Structure

Each test follows the **Arrange-Act-Assert** pattern:

```javascript
test('description of what is being tested', () => {
  // ARRANGE: Set up test data and render component
  const { getByText } = render(<Component />);
  
  // ACT: Perform action (e.g., button press)
  fireEvent.press(getByText('Button'));
  
  // ASSERT: Verify expected outcome
  expect(mockFunction).toHaveBeenCalled();
});
```

### Common Testing Patterns

#### 1. Component Rendering
```javascript
test('renders without crashing', () => {
  const { getByText } = render(<Profile />);
  expect(getByText('SmartTravel')).toBeTruthy();
});
```

#### 2. User Interactions
```javascript
test('navigates when button pressed', () => {
  const { getByText } = render(<Profile navigation={mockNav} />);
  fireEvent.press(getByText('Settings'));
  expect(mockNav.navigate).toHaveBeenCalledWith('Settings');
});
```

#### 3. Async Operations
```javascript
test('loads data', async () => {
  const { getByText } = render(<Component />);
  await waitFor(() => {
    expect(getByText('Loaded')).toBeTruthy();
  });
});
```

#### 4. Context Integration
```javascript
test('uses context data', () => {
  const { getByText } = render(
    <Provider value={mockValue}>
      <Component />
    </Provider>
  );
  expect(getByText('Data')).toBeTruthy();
});
```

### Mocking Strategies

#### Mock Navigation
```javascript
const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
};
```

#### Mock Context
```javascript
jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    favoritePlaces: [],
    toggleFavorite: jest.fn(),
  }),
}));
```

#### Mock Components
```javascript
jest.mock('../../components/BottomBar', () => 'BottomBar');
```

#### Mock External Libraries
```javascript
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }) => children,
}));
```

---

## 🔍 Test Details by Component

### Profile Tests (23 tests)

**Rendering Tests (7)**
- Component renders without crashing
- User profile information displays
- All section headers present
- All menu items in each section render

**Navigation Tests (4)**
- Navigate to Distance Settings
- Navigate to Temperature Settings
- Navigate to Currency Settings
- Log messages for unimplemented items

**Interaction Tests (2)**
- Handle multiple rapid presses
- Don't crash on items without screens

**Structure Tests (2)**
- Correct number of menu items
- LinearGradient and ScrollView present

**Other Tests (8)**
- Accessibility
- Edge cases
- Styling
- Profile information display

### Roadmap Tests (26 tests)

**Rendering Tests (8)**
- Component renders
- City name displays
- Overview tab by default
- Day tabs from context
- Add day button
- Date range formatting
- Floating action buttons
- BottomBar integration

**Tab Navigation Tests (4)**
- Switch to Day 1
- Switch to Day 2
- Switch back to Overview
- Active tab styling

**Calendar Modal Tests (6)**
- Open calendar modal
- Close calendar modal
- Month navigation
- Select start date
- Select end date
- Initialize trip on confirm

**FAB Tests (3)**
- AI button shows alert
- AI auto-arrange called
- Add button shows Explore alert

**Other Tests (5)**
- Add day functionality
- Empty day assignments
- Missing dates
- RoadmapOverview props
- RoadmapDay props

### Tripbag Tests (3 tests)

**Basic Tests**
- Renders without crashing
- Shows empty state when no favorites
- Displays search input

### Explore Tests (6 tests)

**Basic Tests**
- Renders without crashing
- Displays city name
- Shows All filter by default
- Renders BottomBar
- Handles navigation prop
- Handles empty route params

---


**Last Updated**: December 2025  
**Testing Framework**: Jest + React Native Testing Library  
**Total Tests**: 59  
**Coverage Target**: 80%+  
**Status**: ✅ Production Ready

Happy Testing! 🎊
