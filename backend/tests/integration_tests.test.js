import { submitOnboardingPreferencesHandler } from "../src/controllers/userController.js";
import { submitOnboardingPreferences } from "../src/services/userService.js";
import { describe, it, expect, jest } from "@jest/globals";
import { updateUserProfile } from "../src/services/userService.js";
import { updateUserProfileHandler } from "../src/controllers/userController.js";


jest.mock("../src/services/userService.js");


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
//I6
//I7
//I8
//I9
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