import { describe, it, expect, jest } from "@jest/globals";
import bcrypt from "bcrypt";

const mockClient = {
  query: jest.fn(),
  release: jest.fn()
};

jest.mock("../src/clients/pgClient.js", () => {
    return {
      __esModule: true,
      default: {
        connect: jest.fn(),
        on: jest.fn()
      }
    };
  });

jest.mock("../src/utils/logger.js", () => {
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

import { loginUserHandler, registerUserHandler } from "../../backend/src/controllers/authController.js";
import pool from "../../backend/src/clients/pgClient.js";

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

describe("i1 - Login Correct User", () => {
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

describe("i2 - Login With Wrong Credentials (invalid password)", () => {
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
      expect.objectContaining({ message: "Incorrect username or password." })
    );

});

/**
* T3- Login with wrong credentials
* Test plan created by: @psyeh8
* 
* @author @psyeh8
*/

describe("iI3 - Login With Wrong Credentials (invalid username )", () => {
   it("should return an error when the username is wrong", async () => {
      
    mockClient.query.mockResolvedValue({ rows: [] });

    const req = { body: { username: "no", password: "h" } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await loginUserHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Incorrect username or password." })
   );

});
});
});



// | i27 | Register New User (valid details) | Valid | User inputs new details to make an account | Should create a new user and return 201. | | 
//| i28 | Register With Duplicate Username | Invalid | User inputs a duplicate username. | Should return 409 when username already exists. | | 
//| i29 |  Register With Missing Fields | Invalid | User misses some fileds when signing up. | Should return 400 when username or password missing. | | 

/**
* T27- Register New User (valid details)
* Test plan created by: @psyeh8
* 
* @author @psyeh8
*/

describe("i27 - Register New User (valid details)", () => {
    it("Should create a new user and return 201.", async () => {

        mockClient.query.mockResolvedValue({
            rows: [{ user_id: 1, username: "hh" }]
          });
      
          const req = {
            body: {
              username: "hh",
              password: "h",
              full_name: "Test User",
              email: "hh@test.com",
              age: 25,
              budget_limit: 250
            }
          };
      
          const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
          };
      

          await registerUserHandler(req, res);
      
          expect(res.status).toHaveBeenCalledWith(201);
          expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: "User registered successfully!" })
          );
    });
});

/**
* T28- Register With Duplicate Username
* Test plan created by: @psyeh8
* 
* @author @psyeh8
*/

describe("i28- Register With Duplicate Username", () => {
    it("Should return 409 when username already exists", async () => {

        const duplicate = new Error("duplicate key");
        duplicate.code = "23505";
        mockClient.query.mockRejectedValue(duplicate);
      
          const req = {
            body: {
              username: "hh",
              password: "h",
              full_name: "Test User",
              email: "hh@test.com",
              age: 25,
              budget_limit: 250
            }
          };
      
          const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
          };


      
          await registerUserHandler(req, res);
      
          expect(res.status).toHaveBeenCalledWith(409);
          expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: "Username already exists, try another!" })
          );
    });
});

/**
* T29- Register With Missing Fields
* Test plan created by: @psyeh8
* 
* @author @psyeh8
*/

describe("i29- Register With Missing Fields", () => {
    it(" Should return 400 when username or password missing.", async () => {

      
          const req = {
            body: {
              username: "",
              password: "",
            }
          };
      
          const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
          };

      
          await registerUserHandler(req, res);
      
          expect(res.status).toHaveBeenCalledWith(400);
          expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: "Username and password required" })
          );
    });
});

 






  








  

