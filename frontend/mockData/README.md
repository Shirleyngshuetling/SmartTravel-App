# Frontend Mock Data

This directory contains mock data for testing the frontend without requiring a live backend connection.

## Test Mode

The frontend supports a test mode that allows you to develop and test UI features without relying on the backend API.

### How to Enable Test Mode

1. **Set the environment variable** in your `.env` file (in the project root):
   ```bash
   TEST_MODE_FRONTEND=true
   ```

2. **Restart your development server** for the changes to take effect:
   ```bash
   cd frontend
   npm start
   ```

3. The app will now use mock data from `mockData/recommendationsResponse.json` instead of making real API calls.

### How to Disable Test Mode

Set the environment variable to `false` or remove it:
```bash
TEST_MODE_FRONTEND=false
```

Then restart your development server.

## Mock Data Files

### `recommendationsResponse.json`

This file contains the mock response for the recommendations API endpoint (`/api/feed/recommended`).

**Structure:**
- `category_list`: Array of available categories with counts
- `recommendations`: Array of place recommendations with full details

You can modify this file to test different scenarios:
- Add/remove places
- Change categories
- Test error cases (by modifying the data structure)
- Test edge cases (empty arrays, missing fields, etc.)

## Benefits of Test Mode

1. **Offline Development**: Work without internet or backend access
2. **Consistent Testing**: Same data every time, easier to reproduce bugs
3. **Faster Iteration**: No network latency
4. **Backend Independence**: Frontend team can work independently
5. **Demo Mode**: Show features even when backend is down

## Notes

- Test mode is indicated in the console with: `🧪 Test Mode: Using mock data for recommendations`
- A simulated 500ms delay is added to mock network latency
- Mock data is based on real API responses from London
- Update mock data when API response structure changes
- **Analytics is NOT affected by test mode** — user behaviour events are always sent to `PUT /api/interactions/event` regardless of `TEST_MODE_FRONTEND`. The backend and MongoDB must be running for analytics data to be recorded.
