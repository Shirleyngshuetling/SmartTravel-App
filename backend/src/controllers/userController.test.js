import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import userRoutes from "../routes/user.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

//Need this to mock the parsing into the app
const app = express();
app.use(express.json());

//Using the user routes.
app.use("/api/user", userRoutes);

/**
 * @author: psyeh8 - Elizabeth Hickmott
 */
describe("authMiddleware tests", () => {
    //Mocking the user as a logged-in user
    const testUser = {user_id: 1, username: "testUser"};
    //Test the jsn token
    const jsn = process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";

    test("T11a - Update profile valid", async () => {
        const token = jwt.sign(testUser, jsn, { expiresIn: "-1s" })

        const res = await request(app) //Add user details e.g. age and bio!
            .patch("/api/user/profile")
            .set("Authorization", `Bearer ${token}`)
            .send({ age: 20, bio: "hiya!" });

        expect(res.status).toBe(401); //Check to see the protected route is working
    })

})