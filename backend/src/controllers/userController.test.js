import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import userRoutes from "../routes/user.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

// Import the handlers from the userController
import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../controllers/userController.js";

//Have to mock to work as database is not running correctly
jest.mock("../services/userService.js", () => ({
    getUserProfile: jest.fn().mockResolvedValue({ user_id: 1, username: "testUser", email: "test@example.com" }),
    updateUserProfile: jest.fn().mockResolvedValue({ user_id: 1, username: "updatedUser", email: "updated@example.com" }),
    getUserWishlist: jest.fn().mockResolvedValue([{ place_id: 1, name: "London" }]),
    submitOnboardingPreferences: jest.fn().mockResolvedValue()
}));

//Need this to mock the parsing into the app
const app = express();
app.use(express.json());

// Add user routes with JWT authentication
app.get("/api/user/profile", authenticateToken, getUserProfileHandler);
app.patch("/api/user/profile", authenticateToken, updateUserProfileHandler);
app.get("/api/user/profile/wishlist", authenticateToken, getUserWishlistHandler);
app.post("/api/user/onboarding", authenticateToken, submitOnboardingPreferencesHandler);


/**
 * @author: psyeh8 - Elizabeth Hickmott
 */
describe("authMiddleware tests", () => {
    //Mocking the user as a logged-in user
    const testUser = {user_id: 1, username: "testUser"};
    //Test the jsn token
    const jsn = process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";

    test("T11a - Update profile valid token", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h"});

        const res = await request(app) //Add user details e.g. age and bio!
            .get("/api/user/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200); //Check to see the protected route is working
        expect(res.body).toMatchObject({ user_id: 1, username: "testUser" });
    })

    test("T12a - Update profile invalid token", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h"}) + "team12!";

        const res = await request(app) //Add user details e.g. age and bio!
            .get("/api/user/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(401); //Check to see the protected route is working
        expect(res.body.message).toBe("Invalid token");
    })

    test("T13a - View wishlist with token", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h" });

        const res = await request(app)
            .get("/api/user/profile/wishlist")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body[0]).toMatchObject({ place_id: 1, name: "London" });
    });

    test("T14a - View wishlist without token", async () => {

        const res = await request(app)
            .get("/api/user/profile/wishlist");

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Token missing");
    });

    test("T15a - Submit onboarding preferences", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h" });

        const preferences = {
            preferred_categories: ['museums', 'restaurants', 'nature']
        }

        const res = await request(app)
            .post("/api/user/onboarding")
            .set("Authorization", `Bearer ${token}`)
            .send(preferences);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Onboarding preferences submitted successfully");


    })


})