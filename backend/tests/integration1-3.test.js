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

