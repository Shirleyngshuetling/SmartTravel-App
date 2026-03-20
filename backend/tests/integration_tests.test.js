import { submitOnboardingPreferencesHandler } from "../src/controllers/userController.js";
import { submitOnboardingPreferences } from "../src/services/userService.js";
import { describe, it, expect, jest } from "@jest/globals";
import { updateUserProfile } from "../src/services/userService.js";
import { updateUserProfileHandler } from "../src/controllers/userController.js";


jest.mock("../src/services/userService.js");
beforeEach(() => {
    jest.clearAllMocks();
});


//I4

describe("I4 - Update travel preference", () => {

  it("should accept valid preferences and return 200", async () => {

    const req = {
      user: { user_id: 1 },
      body: {
        preferred_categories: ["cafes", "parks"]
      }
    };

    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };

    await submitOnboardingPreferencesHandler(req, res);

    expect(submitOnboardingPreferences).toHaveBeenCalledWith(
      1,
      req.body
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: "Onboarding preferences submitted successfully"
    });

  });

});

//I5

describe("I5 - Add new travel preference", () => {

    it("should add cafes preference", async () => {

        const req = {
            user: { user_id: 1 },
            body: { preferred_categories: ["cafes"] }
        };

        const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
        };

        await submitOnboardingPreferencesHandler(req, res);

        expect(submitOnboardingPreferences).toHaveBeenCalledWith(1, req.body);
        expect(res.status).toHaveBeenCalledWith(200);

    });

});

//I6

describe("I6 - Modify budget preference", () => {

    it("should update budget", async () => {

        const req = {
            user: { user_id: 1 },
            body: { budget: "high" }
        };

        const res = { json: jest.fn() };

        updateUserProfile.mockResolvedValue({ user_id: 1, budget: "high" });

        await updateUserProfileHandler(req, res);

        expect(updateUserProfile).toHaveBeenCalledWith(1, req.body);
        expect(res.json).toHaveBeenCalledWith({ user_id: 1, budget: "high" });

    });

});

//I7

describe("I7 - Modify destination preference", () => {

    it("should update destination", async () => {

        const req = {
            user: { user_id: 1 },
            body: { destination: "Paris" }
        };

        const res = { json: jest.fn() };

        updateUserProfile.mockResolvedValue({ user_id: 1, destination: "Paris" });

        await updateUserProfileHandler(req, res);

        expect(updateUserProfile).toHaveBeenCalledWith(1, req.body);
        expect(res.json).toHaveBeenCalledWith({ user_id: 1, destination: "Paris" });

    });

});

//I8

describe("I8 - Change currency", () => {

    it("should update currency to USD", async () => {

        const req = {
            user: { user_id: 1 },
            body: { currency: "USD" }
        };

        const res = { json: jest.fn() };

        updateUserProfile.mockResolvedValue({ user_id: 1, currency: "USD" });

        await updateUserProfileHandler(req, res);

        expect(updateUserProfile).toHaveBeenCalledWith(1, req.body);
        expect(res.json).toHaveBeenCalledWith({ user_id: 1, currency: "USD" });

    });

});

//I9

describe("I9 - Like a place", () => {

    it("should update preferences when a place is liked", async () => {

        const req = {
            user: { user_id: 1 },
            body: { liked_place: "cafe" }
        };

        const res = { json: jest.fn() };

        updateUserProfile.mockResolvedValue({ user_id: 1, liked_place: "cafe" });

        await updateUserProfileHandler(req, res);

        expect(updateUserProfile).toHaveBeenCalledWith(1, req.body);
        expect(res.json).toHaveBeenCalledWith({ user_id: 1, liked_place: "cafe" });

    });

});

//I10

describe("I10 - Change distance units", () => {

  it("should update distance unit to kilometers", async () => {

    const req = {
      user: { user_id: 1 },
      body: {
        distance_unit: "km"
      }
    };

    const res = {
      json: jest.fn()
    };

    const mockUpdatedProfile = {
      user_id: 1,
      distance_unit: "km"
    };

    updateUserProfile.mockResolvedValue(mockUpdatedProfile);

    await updateUserProfileHandler(req, res);

    expect(updateUserProfile).toHaveBeenCalledWith(
      1,
      req.body
    );

    expect(res.json).toHaveBeenCalledWith(mockUpdatedProfile);

  });

});

//I11

describe("I11 - Change temperature units", () => {

  it("should update temperature unit to fahrenheit", async () => {

    const req = {
      user: { user_id: 1 },
      body: {
        temperature_unit: "fahrenheit"
      }
    };

    const res = {
      json: jest.fn()
    };

    const mockUpdatedProfile = {
      user_id: 1,
      temperature_unit: "fahrenheit"
    };

    updateUserProfile.mockResolvedValue(mockUpdatedProfile);

    await updateUserProfileHandler(req, res);

    expect(updateUserProfile).toHaveBeenCalledWith(
      1,
      req.body
    );

    expect(res.json).toHaveBeenCalledWith(mockUpdatedProfile);

  });

});