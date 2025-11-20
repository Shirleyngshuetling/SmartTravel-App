import bcrypt from "bcrypt"; // for hashing passwords
import pool from "../database/pgClient.js"; // for postgreSQL client to connect to database
import jwt from "jsonwebtoken";       // for generating JWTs for login

/**
 * This function registers a new user in the system. 
 * @param {*} req - Express request object
 * @param {*} res - Express response object
 * @returns - sends a JSON response with success or error message
 */
export const registerUser = async (req, res) => {
  const { username, password, full_name, email } = req.body; //getting input from user in registration form. 

  if (!username || !password) //Check both fields have been entered
    return res.status(400).json({ message: "Username and password required" });

  try {
    const hashPassword = await bcrypt.hash(password, 10); //hash the password using 10 salt rounds in bcrypt

    const client = await pool.connect(); //connecting to the database to store values.
    try{ 
      const result = await client.query(
        // inserting user into the users table
        `INSERT INTO users 
        (username, full_name, password_hash, email, signup_date, is_active, created_at, updated_at)
        VALUES ($1, $2, $3, $4, NOW(), TRUE, NOW(), NOW()) 
        RETURNING user_id, username`,
        [username, full_name, hashPassword, email]
      ); //$1 acts as a placeholder for actual values in postgre sql

      res.status(201).json({ // sends success message to frontend that the user has created an account
        message: "User registered successfully!",
        user: result.rows[0], //To return the user_id and username!
      });
    } catch(err) {
      if(err.code == 23505) { //postgre error code for unique violation as usernames need to be unique in column.
        return resizeTo.status(409).json({message: "Username already exists, try another!"});
    }
    throw err; //if any other error occurs, return it!
    } finally { //always runs to check if there is an error or not as we need to make sure the database connection is released back to the pool.
      client.release();
    }  
  } catch(err) { //Handles any errors that occur like database connection, bcrypt, etc...
    res.status(500).json({error: err.message });
  }
 
};

export const loginUser = async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ message: "Username and password required" });

    if (username !== "testuser" || password !== "testpass")
      return res.json({ message: "Login unsuccessful" });
        

    const token = "jwt"
    res.json({ message: "Login successful", token });
};


