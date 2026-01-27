import jwt from "jsonwebtoken"; //Import library for jsonwebtokens

/**
 * This middleware acts as a way to authenticate a user using a JWT token. Also, a layer of secure endpoints is ensured to only logged-in users can access.
 * @param {*} req Express request object 
 * @param {*} res Express response object 
 * @param {*} next  Express next middleware function
 * @returns  Sends a 401 or 403 response if authentication fails
 * @author Elizabeth Hickmott (psyeh8 - logic and documentation)
 */
export const authenticateToken = (req, res, next) => {

    //Need to extract the authorization header from frontend
    const authHeader = req.headers["authorization"];
    //If this header exists, extract the actual token
    const token = authHeader && authHeader.split(" ")[1];

    if(!token) { //If there is no token, then need to deny access
        return res.status(401).json({message : "Token missing"});
    }

    // Verify the token using the JWT secret key made in authController.js
    jwt.verify(token, process.env.JWT_SECRET || "yuH?H/68Gd#vg%2", (err, user) => {
        if(err) { //Return error if verfication fails.
            return res.status(401).json({ message: "Invalid token"});
        }
        req.user = user; //Store the decoded user info on the request for later use
        next(); //Now request to continue to the secure endpoint.
    });
};