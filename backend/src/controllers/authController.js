import { registerUser, loginUser } from "../services/authService.js";

export const registerUserHandler = async (req, res) => {
  const { username, password, full_name, email } = req.body;
import bcrypt from "bcrypt"; // for hashing passwords
import pool from "../utils/pgClient.js"; // for postgreSQL client to connect to database
import jwt from "jsonwebtoken";       // for generating JWTs for login

/**
 * This function registers a new user in the system. 
 * @param {*} req - Express request object
 * @param {*} res - Express response object
 * @returns - sends a JSON response with success or error message
 */
export const registerUserHandler = async (req, res) => {
  const { username, password, full_name, email } = req.body; //getting input from user in registration form. 

  if (!username || !password)
    return res.status(400).json({ message: "Username and password required" });

  const user = await registerUser(username, password, full_name, email);

  if (!user)
    return res.status(409).json({ message: "Username already exists" });

  res.status(201).json({ message: "User registered successfully!", user_id: user.user_id });
};

/**
 * This function handles user login requests
 * @param {*} req Express request object
 * @param {*} res Express response object
 * @returns sends a JSON message if login has been successful or not.
 */
export const loginUserHandler = async (req, res) => {
  // Extracting the username and password from the request body.
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ message: "Username and password required" });

    const user = await loginUser(username, password);

    if (!user)
      return res.status(401).json({ message: "Invalid credentials" });

    const token = "jwt"
    res.json({ message: "Login successful", token });
};


