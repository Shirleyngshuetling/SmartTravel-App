import request from "supertest";
import jwt from "jsonwebtoken";
import { authenticateToken } from "../middleware/authMiddleware.js";
import express from "express";

// Create a mock Express app for testing the middleware
const app = express();

//This helps to protect the route as it can only be accessible with a valid token.
app.get("/protected", authenticateToken, (req, res) => {
    res.json({message: "Authenticated!", user: req.user});
})


describe("authMiddleware tests", () => {
    //Mocking the user as a logged-in user
    const testUser = {user_id: 1, username: "testUser"};
    //Test the jsn token
    const jsn = process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";

    test("T7a - Access profile with valid token" , async() => {

        //Creates a valid JWT token which expires in one hour
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h"});

        //Sends the request with the authentication header
        const res = await request(app)
            .get("/protected")
            .set("Authorization", `Bearer ${token}`);

        //Expects the middleare to accept the valid token!
        expect(res.status).toBe(200);
        expect(res.body.user).toMatchObject(testUser);
    })

    test("T8a - Access profile without token" , async() => {
        //Creates a valid JWT token which expires in one hour
        const res = await request(app).get("/protected");


        //Expects the middleare to accept the valid token!
        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Token missing");
    })

    test("T9a - Access with expired token" , async() => {
        // Setting the JWT token to have negative expiry
        const token = jwt.sign(testUser, jsn, { expiresIn: "-1s" });

        const res = await request(app)
            .get("/protected")
            .set("Authorization", `Bearer ${token}`);

        expect(res.statusCode).toBe(401);
        expect(res.body.message).toBe("Invalid token");
    })

    test("T17a - Token tampering" , async() => {
    // Setting the JWT token to have negative expiry
    const token = jwt.sign(testUser, jsn, { expiresIn: "-1s" });

    const res = await request(app)
        .get("/protected")
        .set("Authorization", `Bearer ${token}`);

    expect(res.statusCode).toBe(401);
    expect(res.body.message).toBe("Invalid token");
    })

    test("T17a - tampered token", async () => {
        // Creating a token and adding extra to it - should fail as invalid token
        const token = jwt.sign(testUser, jsn, { expiresIn: "1h" }) + "team12!";

        const res = await request(app)
            .get("/protected")
            .set("Authorization", `Bearer ${token}`);

        expect(res.statusCode).toBe(401);
        expect(res.body.message).toBe("Invalid token");
    });

})
