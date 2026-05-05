import logger from "../utils/logger.js";
import {
  AuthServiceError,
  loginUser,
  registerUser,
  resetPasswordByToken,
  updateUserEmail,
} from "../services/authService.js";

const isAuthServiceError = (err) => {
  if (!err) return false;
  if (typeof AuthServiceError === "function" && err instanceof AuthServiceError) return true;
  return Number.isInteger(err.status) && typeof err.message === "string";
};

   /**
     * This is to validate a username. There should be no spaces, 3-20 characters, should be made of letters, numbers + underscores only.
     */
   const validateUsername = (value) => {
    if (!value.trim()) return 'Username is required';
    if(/\s/.test(value)) return 'Username cannot contain spaces';
    if(value.length < 3) return "Username must be at least three characters";
    if(value.length >20) return 'Username must be twenty chracters or fewer';
    if(!/^[a-zA-Z0-9_]+$/.test(value)) return 'Username can only contain letters, numbers, and underscores';
    return null;
  }

  /**
   * This is to validate a full name. This should be made of letters, spaces and more then 2 characters
   */
  const validateFullName = (value) => {
    if(!value.trim()) return 'Full name is required';
    if(value.trim().length < 1) return 'Full name must be at least 1 characters';
    if(!/^[a-zA-Z\s'-]+$/.test(value.trim())) return 'Full name can only contain letters, spaces, hyphens, and apostrophes';
    return null;
  }

  /**
   * This is to validate an age. They must be between 13 and 130. 
   * @param {} value 
   * @returns 
   */
  const validateAge = (value) => {
    // Handle undefined/null
    if (value === undefined || value === null) {
      return 'Age is required';
    }

    // Convert EVERYTHING to string safely
    const strValue = String(value).trim();

    if (!strValue) return 'Age is required';
    if (!/^\d+$/.test(strValue)) return 'Age must be a whole number (no letters of symbols)';

    const num = parseInt(strValue, 10);

    if (num < 13) return 'You must be at least 13 years old to sign up';
    if (num > 130) return 'Age is invalid';

    return null;
  }


  /**
   * This vaidates an email address! HSould have no double dots, only valid characters, correct format such as local@domain.com 
   * @param {*} value 
   * @returns 
   */
  const validateEmail = (value) => {
    if(!value.trim()) return 'Email is required';
    if(!value.includes('@')) return 'Email must contain an @ symbol';
    const parts = value.split('@');
    if(parts.length !== 2) return 'Email can only contain one @ symbol';
    const [local, domain] = parts; //split the email up into the local name and the doman (aka where the email is e.g. gmail)
    if(!local) return 'Email must have content before the @ symbol';
    if(!domain) return 'Email must have a domain after the @';
    if(!domain.includes('.')) return 'The email domain must contain a dot (e.g. gmail.com)';
    if(domain.startsWith('.') || domain.endsWith('.')) return 'Email domain cannot start or end with a dot';
    if(/\.\./.test(value)) return 'Email cannot contain consecutive dots';
    const email = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/; //-> FOund on: https://www.geeksforgeeks.org/javascript/how-to-validate-email-address-using-regexp-in-javascript/ (back up for final check)
    if(!email.test(value.trim())) return 'Please enter a valid email address'; 
    return null;
  }

  /**
   * This validates a password! Should contain at least: 8 character, one uppercase letter, one lowercase letter, one digit, one special character
   */
  const validatePassword = (value) => {
    if(!value) return 'Password is required';
    if(value.length < 8) return 'Password must be at least 8 characters';
    if(!/[A-Z]/.test(value)) return 'Password must contain at least one uppercase letter'
    if(!/[a-z]/.test(value)) return 'Password must contain at least one lowercase letter'
    if(!/[0-9]/.test(value)) return 'Password must contain at least one number'
    if(!/[^a-zA-Z0-9]/.test(value)) return 'Password must contain at least one special character e.g. !@#$%'
    return null;
  }

/**
 * Registers a new user in the system.
 * Validates request fields and delegates registration logic to authService.
 * @param {Object} req - Express request object (expects body.username, body.password, body.full_name, body.email, body.age, body.budget_limit)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response with user_id and username on success, or error message on failure
 * @author Elizabeth Hickmott
 */
export const registerUserHandler = async (req, res) => {
  const { username, password, full_name, email, age, budget_limit } = req.body; 

  if (!username || !password) {
    return res.status(400).json({
      message: "Username and password required"
    });
  }

  if (full_name) {
    const fullNameError = validateFullName(full_name);
    if (fullNameError) return res.status(400).json({ message: fullNameError });
  }
  
  if (email) {
    const emailError = validateEmail(email);
    if (emailError) return res.status(400).json({ message: emailError });
  }


 
    const ageError = validateAge(age);
    if (ageError) return res.status(400).json({ message: ageError });
 
    
    if (full_name && full_name.trim().length < 2) {
        return res.status(400).json({ message: "Full name must be at least 2 characters" });
    }
    if (full_name.trim().length > 100) {
        return res.status(400).json({ message: "Full name must be 100 characters or fewer" });
    }
 

  try {
    const user = await registerUser({
      username,
      password,
      full_name,
      email,
      age,
      budget_limit,
    });

    // Send success message to frontend that the user has created an account
    res.status(201).json({
      message: "User registered successfully!",
      // Return the user_id and username
      user,
    });
  } catch (err) {
    if (isAuthServiceError(err)) {
      return res.status(err.status).json({ message: err.message });
    }

    logger.error("Registration error", { error: err.message });
    res.status(500).json({ error: err.message });
  }
 
};


/**
 * Authenticates a user and generates a JWT token.
 * Validates request shape and delegates credential checks/token creation to authService.
 * @param {Object} req - Express request object (expects body.username, body.password)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response with JWT token and user info on success, or error message on failure
 * @author Elizabeth Hickmott
 */
export const loginUserHandler = async (req, res) => {
  // Extract username and password from request body
  const { username, password } = req.body;

  // Check that both fields have been entered
  if (!username || !password) {
    return res.status(400).json({ message: "Username and password required" });
  }

  try {
    const loginPayload = await loginUser({
      username: username.trim(),
      password,
    });

    // If login details are successful, send a message with the token
    res.json({
      message: "Login successful",
      token: loginPayload.token,
      user: loginPayload.user,
    });
  } catch (err) {
    if (isAuthServiceError(err)) {
      return res.status(err.status).json({ message: err.message });
    }

    logger.error("Login error", { error: err.message });
    res.status(500).json({ error: err.message });
  }
}

  /**
    * Handles resetting a user's password using a verified reset token.
    * @param {Object} req - Express request object containing resetToken and newPassword.
    * @param {Object} res - Express response object.
    * @returns {Promise<void>} JSON response indicating reset success or failure.
    */
export const resetPasswordHandler = async (req, res) => {
    const { resetToken, newPassword } = req.body;

    if (!resetToken || !newPassword) {
        return res.status(400).json({ message: "resetToken and newPassword are required" });
    }

    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    try {
        await resetPasswordByToken(resetToken, newPassword);

        res.status(200).json({ message: "Password updated successfully!" });
    } catch (err) {
        if (isAuthServiceError(err)) {
          return res.status(err.status).json({ message: err.message });
        }

        logger.error("Reset password error", { error: err.message });
        res.status(500).json({ error: "Internal server error" });
    }
};

/**
 * Handles authenticated email updates after verifying current password.
 * Delegates password verification + update logic to authService.
 * @param {Object} req - Express request object containing userId, currentPassword, and newEmail.
 * @param {Object} res - Express response object.
 * @returns {Promise<void>} JSON response indicating update success or failure.
 */
export const updateEmailHandler = async (req, res) => {
    const { userId, currentPassword, newEmail } = req.body;

    try {
        await updateUserEmail({ userId, currentPassword, newEmail });
        
        res.status(200).json({ message: "Email updated successfully" });
    } catch (err) {
        if (isAuthServiceError(err)) {
          return res.status(err.status).json({ message: err.message });
        }

        res.status(500).json({ error: err.message });
    }
};