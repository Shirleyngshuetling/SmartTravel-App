import { describe, it, expect, jest } from "@jest/globals";
import bcrypt from "bcrypt";

const mockClient = {
  query: jest.fn(),
  release: jest.fn()
};

jest.mock("../src/utils/pgClient.js", () => {
    return {
      __esModule: true,
      default: {
        connect: jest.fn(),
        on: jest.fn()
      }
    };
  });

jest.mock("../src/utils/logger.js", () => ({
  default: {
    error: jest.fn(),
    info: jest.fn()
  }
}));

import { loginUserHandler } from "../src/controllers/authController.js";
import pool from "../src/utils/pgClient.js";

beforeEach(() => {
  jest.clearAllMocks();
  pool.connect.mockResolvedValue(mockClient);
});

/**
 * T1- Login and authenticate user.
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */

describe("I1 - Login Correct User", () => {
  it("should authenticate valid user and return welcome message", async () => {

    const hashedPassword = await bcrypt.hash("h", 10);
    mockClient.query.mockResolvedValue({
      rows: [{ user_id: 1, username: "hh", password_hash: hashedPassword }]
    });

    const req = { body: { username: "hh", password: "h" } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await loginUserHandler(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Login successful" })
    );

  });
});

/**
 * T2- Login with wrong credentials
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */

describe("I2 - Login With Wrong Credentials (invalid password)", () => {
    it("should return an error when the password is wrong", async () => {
    
    const hashedPassword = await bcrypt.hash("h", 10);
    mockClient.query.mockResolvedValue({
      rows: [{ user_id: 1, username: "hh", password_hash: hashedPassword }]
    });

    const req = { body: { username: "hh", password: "no" } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await loginUserHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Incorrect email or password." })
    );

});

/**
* T3- Login with wrong credentials
* Test plan created by: @psyeh8
* 
* @author @psyeh8
*/

describe("I3 - Login With Wrong Credentials (invalid username )", () => {
   it("should return an error when the username is wrong", async () => {
   
   const hashedPassword = await bcrypt.hash("h", 10);
   mockClient.query.mockResolvedValue({
     rows: [{ user_id: 1, username: "hh", password_hash: hashedPassword }]
   });

   const req = { body: { username: "no", password: "h" } };
   const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

   await loginUserHandler(req, res);

   expect(res.status).toHaveBeenCalledWith(401);
   expect(res.json).toHaveBeenCalledWith(
     expect.objectContaining({ message: "Incorrect email or password." })
   );

});
});




 


});




  

