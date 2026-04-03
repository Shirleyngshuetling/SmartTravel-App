import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import crypto from "crypto";
import jwt from "jsonwebtoken";

const mockClient = {
  query: jest.fn(),
  release: jest.fn(),
};

jest.mock("../src/clients/pgClient.js", () => {
  return {
    __esModule: true,
    default: {
      connect: jest.fn(),
      on: jest.fn(),
    },
  };
});

jest.mock("../src/clients/redisClient.js", () => {
  return {
    __esModule: true,
    default: {
      setex: jest.fn(),
      get: jest.fn(),
      del: jest.fn(),
      ttl: jest.fn(),
    },
  };
});

jest.mock("nodemailer", () => {
  const sendMail = jest.fn((mailConfig, callback) => {
    callback(null, { accepted: [mailConfig.to] });
  });

  return {
    __esModule: true,
    default: {
      createTransport: jest.fn(() => ({ sendMail })),
    },
  };
});

jest.mock("../src/utils/logger.js", () => {
  return {
    __esModule: true,
    default: {
      error: jest.fn(),
      info: jest.fn(),
      child: jest.fn().mockReturnValue({
        error: jest.fn(),
        info: jest.fn(),
        child: jest.fn(),
      }),
    },
  };
});

import pool from "../src/clients/pgClient.js";
import redis from "../src/clients/redisClient.js";
import nodemailer from "nodemailer";
import {
  requestPasswordResetOtpHandler,
  verifyPasswordResetOtpHandler,
} from "../src/controllers/otpController.js";
import { resetPasswordHandler } from "../src/controllers/authController.js";

const buildRes = () => {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
};

const hashOtp = (otp) => {
  const secret = process.env.OTP_HASH_SECRET || process.env.RESET_PASSWORD_TOKEN_SECRET || process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";
  return crypto.createHash("sha256").update(`${otp}:${secret}`).digest("hex");
};

describe("Password reset OTP flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RESET_PASSWORD_TOKEN_SECRET = "test-reset-secret";
    process.env.OTP_HASH_SECRET = "test-otp-secret";
    pool.connect.mockResolvedValue(mockClient);
    redis.setex.mockResolvedValue("OK");
    redis.get.mockResolvedValue(null);
    redis.del.mockResolvedValue(1);
    redis.ttl.mockResolvedValue(300);
  });

  it("creates an OTP challenge for an existing account", async () => {
    mockClient.query.mockResolvedValue({
      rows: [{ user_id: 12, email: "user@example.com" }],
    });

    const req = { body: { identifier: "user@example.com" } };
    const res = buildRes();

    await requestPasswordResetOtpHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(nodemailer.createTransport).toHaveBeenCalledTimes(1);
    const transport = nodemailer.createTransport.mock.results[0].value;
    expect(transport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "user@example.com" }),
      expect.any(Function),
    );
    expect(redis.setex).toHaveBeenCalledTimes(1);

    const storedPayload = redis.setex.mock.calls[0][2];
    const parsedPayload = JSON.parse(storedPayload);

    expect(parsedPayload.userId).toBe(12);
    expect(parsedPayload.email).toBe("user@example.com");
    expect(parsedPayload.attempts).toBe(0);
    expect(typeof parsedPayload.otpHash).toBe("string");
  });

  it("verifies OTP and returns a reset token", async () => {
    const otp = "123456";
    redis.get.mockResolvedValue(
      JSON.stringify({
        userId: 7,
        email: "known@example.com",
        otpHash: hashOtp(otp),
        attempts: 0,
      }),
    );

    const req = {
      body: {
        challengeId: "challenge-abc",
        otp,
      },
    };
    const res = buildRes();

    await verifyPasswordResetOtpHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.resetToken).toBeDefined();

    const decoded = jwt.verify(payload.resetToken, process.env.RESET_PASSWORD_TOKEN_SECRET);
    expect(decoded.user_id).toBe(7);
    expect(decoded.purpose).toBe("password_reset");
    expect(redis.del).toHaveBeenCalledWith("password_reset:challenge:challenge-abc");
  });

  it("rejects an incorrect OTP and increments attempts", async () => {
    redis.get.mockResolvedValue(
      JSON.stringify({
        userId: 7,
        email: "known@example.com",
        otpHash: hashOtp("999999"),
        attempts: 1,
      }),
    );

    const req = {
      body: {
        challengeId: "challenge-bad",
        otp: "123456",
      },
    };
    const res = buildRes();

    await verifyPasswordResetOtpHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(redis.ttl).toHaveBeenCalledWith("password_reset:challenge:challenge-bad");
    expect(redis.setex).toHaveBeenCalledWith(
      "password_reset:challenge:challenge-bad",
      300,
      expect.any(String),
    );

    const updatedSession = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(updatedSession.attempts).toBe(2);
  });
});

describe("Token-bound password reset", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RESET_PASSWORD_TOKEN_SECRET = "test-reset-secret";
    pool.connect.mockResolvedValue(mockClient);
    mockClient.query.mockResolvedValue({ rowCount: 1 });
  });

  it("updates password using user_id from reset token", async () => {
    const resetToken = jwt.sign(
      { user_id: 99, purpose: "password_reset" },
      process.env.RESET_PASSWORD_TOKEN_SECRET,
      { expiresIn: "15m" },
    );

    const req = {
      body: {
        resetToken,
        newPassword: "Aa1!aaaa",
      },
    };
    const res = buildRes();

    await resetPasswordHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(mockClient.query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $2"),
      [expect.any(String), 99],
    );
  });

  it("rejects invalid reset tokens", async () => {
    const req = {
      body: {
        resetToken: "invalid-token",
        newPassword: "Aa1!aaaa",
      },
    };
    const res = buildRes();

    await resetPasswordHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Reset link/token is invalid or expired" }),
    );
  });
});
