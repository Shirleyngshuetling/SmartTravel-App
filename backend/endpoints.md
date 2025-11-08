# API Endpoints for Smart Travel App

### **Authentication**

| Method | Path | Description |
| :---- | :---- | :---- |
| POST | /api/auth/register | Registers a user given a username and password. Returns whether successful |
| POST | /api/auth/login | Logs in a user given a username and password and will return a JWT for further requests |

### **Profile (Authorized with JWT)**

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/profile/ | Returns profile data |
| PATCH | /api/profile | Update and modify profile data |
| GET | /api/profile/wishlist | Returns wishlist |

### **Recommendations**

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/feed/recommended | Gets recommendation from database - request if needed|
| GET | /api/feed/trending | Gets trending data from database |
| GET | /api/feed/nearby | Gets nearby data from database |

     
### **Interactions (All used with an ID)**

| Method | Path | Description |
| :---- | :---- | :---- |
| PUT | /api/interactions/wishlist | Adds to wishlist |
| DELETE | /api/interactions/wishlist | Remove item from a wishlist |
| PUT | /api/interactions/view | If clicked on shows how long it was viewed for |
| PUT | /api/interactions/like | Like a recommendation |
| PUT | /api/interactions/dislike | Dislike a recommendation |

### **Destination details (All used with an ID)**

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/destination/details | Gets the details of the destination (POI) |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |

### **Onboarding/Cold Start**

| Method | Path | Description |
| :---- | :---- | :---- |
| POST | /api/user/onboarding | Initial tinder style preference submission |



## **What's needed from the ML backend**

The backend will make requests to the ML backend

ML will need respond to get requests on a recommended endpoint. the recommendations will include context etc including
- Weather
- Location, description
- Rating

ML will also need to serve requests on an event endpoint. the events will include the above context also as well as dates.