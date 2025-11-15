# API Endpoints for Smart Travel App

### **Authentication**

| Method | Path | Description |
| :---- | :---- | :---- |
| POST | /api/auth/register | Registers a user given a username and password. Returns whether successful |
| POST | /api/auth/login | Logs in a user given a username and password and will return a JWT for further requests |

### **Profile** (authenticated with jwt)

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/user/profile/ | Returns profile data |
| PATCH | /api/user/profile | Update and modify profile data |
| GET | /api/user/profile/wishlist | Returns wishlist |
| POST | /api/user/onboarding | Initial tinder style preference submission |


### **Recommendations** (authenticated with jwt)

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/feed/recommended | Gets recommendation from ML backend |
| GET | /api/feed/trending | Gets trending data from ML backend |
| GET | /api/feed/related | Gets related POIs |

     
### **Interactions (All used with an ID)** (authenticated with jwt)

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
| GET | /api/destination/nearby | Gets nearby destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |

### **Travel Plan** (authenticated with JWT)

## **What's needed from the ML backend**
| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/travelplan | Will take a plan id and get the details of it |
| POST | /api/travelplan/create | Will take details of a travel plan and add it to the DB |
| DELETE | /api/travelplan/delete | Will take a plan id and delete it |
| PATCH | /api/travelplan/update | Will make modifications to an already existing travel plan |

The backend will make requests to the ML backend

ML will need respond to get requests on a recommended endpoint. the recommendations will include context etc including
- Weather
- Location, description
- Rating