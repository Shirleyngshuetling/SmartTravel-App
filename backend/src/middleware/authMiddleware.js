// Library for JSON Web Tokens
import jwt from "jsonwebtoken";

/**
 * Authenticates requests using JWT tokens.
 * Verifies the JWT token in the Authorization header and attaches decoded user data to the request.
 * Only allows authenticated users to access protected endpoints.
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware function
 * @returns {void} Calls next() on success, or sends 401 response on authentication failure
 * @author Elizabeth Hickmott
 */
export const authenticateToken = (req, res, next) => {
  // Extract the Authorization header from the request
  const authHeader = req.headers["authorization"];
  // Extract the token from "Bearer <token>" format
  const token = authHeader && authHeader.split(" ")[1];

  // Deny access if no token is provided
  if (!token) {
    return res.status(401).json({ message: "Token missing" });
  }

  // Verify the token using the JWT secret key
  jwt.verify(
    token,
    process.env.JWT_SECRET || "yuH?H/68Gd#vg%2",
    (err, user) => {
      // Return error if verification fails
      if (err) {
        return res.status(401).json({ message: "Invalid token" });
      }
      // Store the decoded user info on the request for later use
      req.user = user;
      // Continue to the next middleware or route handler
      next();
    },
  );
};