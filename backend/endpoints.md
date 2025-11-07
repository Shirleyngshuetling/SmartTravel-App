# API Endpoints for Smart Travel App

### **Authentication**

| POST | /api/auth/register | Registers a user given a username and password. Returns whether successful |
| :---- | :---- | :---- |
| POST | /api/auth/login | Logs in a user given a username and password and will return a JWT for further requests |

### **Profile (Authorized with JWT)**

| GET | /api/profile/ | Returns profile data |
| :---- | :---- | :---- |
| PATCH | /api/profile | Update and modify profile data |
| GET | /api/profile/wishlist | Returns wishlist |
|  |  |  |

### **Recommendations**

| GET | /api/feed/recommended | Gets recommendation from ML backend |
| :---- | :---- | :---- |
| GET | /api/feed/trending | Gets trending data |
| GET | /api/feed/nearby | Gets nearby data |
|  |  |  |

     
### **Interactions (All used with an ID)**

| PUT | /api/interactions/wishlist | Adds to wishlist |
| :---- | :---- | :---- |
| DELETE | /api/interactions/wishlist | Remove item from a wishlist |
| PUT | /api/interactions/view | If clicked on shows how long it was viewed for |
| PUT | /api/interactions/like | Like a recommendation |
| PUT | /api/interactions/dislike | Dislike a recommendation |

### **Destination details (All used with an ID)**

| GET | /api/destination/details | Gets the details of the destination (POI) |
| :---- | :---- | :---- |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |

### **Onboarding/Cold Start**

| POST | /api/user/onboarding | Initial tinder style preference submission |
| :---- | :---- | :---- |
|  |  |  |

## **What's needed from the ML endpoint**

- Able to get place data  
- Able to get recommendations tailored to the user  
- Able to get trending recommendations  
- Able to get nearby recommendations  
- 

