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
|  |  |  |

### **Recommendations**

| Method | Path | Description |
| :---- | :---- | :---- |
| GET | /api/feed/recommended | Gets recommendation from ML backend |
| GET | /api/feed/trending | Gets trending data |
| GET | /api/feed/nearby | Gets nearby data |
|  |  |  |

     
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

### **Onboarding/Cold Start**

| Method | Path | Description |
| :---- | :---- | :---- |
| POST | /api/user/onboarding | Initial tinder style preference submission |
|  |  |  |

### **ML Communication**
| Method | Path | Description |
| :---- | :---- | :---- |
| POST | /api/recommendations | ML gives data to be put in tables |
|  |  |  |

## **What's needed from the ML endpoint**

- Able to get place data  
- Able to get recommendations tailored to the user  
- Able to get trending recommendations  
- Able to get nearby recommendations  