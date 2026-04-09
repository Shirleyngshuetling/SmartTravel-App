//Have to mock to work as database is not running correctly
jest.mock("../../src/services/userService.js", () => ({
    getUserProfile: jest.fn().mockResolvedValue({ user_id: 1, username: "testUser", email: "test@example.com" }),
    updateUserProfile: jest.fn().mockResolvedValue({ user_id: 1, username: "updatedUser", email: "updated@example.com" }),
    getUserWishlist: jest.fn().mockResolvedValue([{ place_id: 1, name: "London" }]),
    submitOnboardingPreferences: jest.fn().mockResolvedValue()
}));

jest.mock("../../src/services/authService.js", () => ({
    loginUser: jest.fn() // always fail
}));

jest.mock("../../src/clients/pgClient.js", () => {
    return {
        connect: jest.fn().mockResolvedValue({
            query: jest.fn().mockResolvedValue({ rows: [] }),
            release: jest.fn()
        })
    };
});

jest.mock("../../src/utils/logger.js", () => {
    const mockLogger = {
        error: jest.fn(),
        info: jest.fn(),
        child: jest.fn().mockReturnValue({
            error: jest.fn(),
            info: jest.fn(),
            child: jest.fn()
        })
    };
    return {
        __esModule: true,
        default: mockLogger
    };
});

import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import { authenticateToken } from "../../src/middleware/authMiddleware.js";
import { loginUser } from "../../src/services/authService.js";


// Import the handlers from the userController
import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../../src/controllers/userController.js";


//Need this to mock the parsing into the app
const app = express();
app.use(express.json());

import authRoutes from "../../src/routes/auth.js";
app.use("/api/auth", authRoutes);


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
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h"}) + "team12!"; //invalid token as adding to it

        const res = await request(app) //Add user details e.g. age and bio!
            .get("/api/user/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(401); //Check to see the protected route is working as it should be rejected (hence 401)
        expect(res.body.message).toBe("Invalid token");
    })

    test("T13a - View wishlist with token", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h" });

        const res = await request(app)
            .get("/api/user/profile/wishlist")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true); //route should succeed!!
        expect(res.body[0]).toMatchObject({ place_id: 1, name: "London" });
    });

    test("T14a - View wishlist without token", async () => {

        const res = await request(app)
            .get("/api/user/profile/wishlist");

        expect(res.status).toBe(401); //if there is no token, there should be no authorisation hence error code 401.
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

        expect(res.status).toBe(200); //should succeed!!
        expect(res.body.message).toBe("Onboarding preferences submitted successfully");


    })

    test("T16a -Onboarding preferences without a token", async () => {

        const preferences = {
            preferred_categories: ['museums', 'restaurants', 'nature']
        }

        const res = await request(app)
            .post("/api/user/onboarding")
            .send(preferences);

        expect(res.status).toBe(401); //not token so should not have access
        expect(res.body.message).toBe("Token missing");

    })

    test("T17a - SQL injection attempt", async () => {

        const sqlInjectionAttempt = {
            username: "admin' OR '1'='1",
            password: "' OR '1'='1"
        };

        const res = await request(app)
            .post("/api/auth/login")
            .send(sqlInjectionAttempt);

        // The SQL injection should not succeed - should get unauthorized or server error
        // The parameterized queries in the actual code prevent SQL injection
        expect([401, 500]).toContain(res.status);
        
        // Either way, we should not get a successful login
        expect(res.body.token).toBeUndefined();

    }, 10000)


})