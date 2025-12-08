import { registerUser, loginUser } from "../services/authService.js";
import bcrypt from "bcrypt"; // for hashing passwords
import pool from "../utils/pgClient.js"; // for postgreSQL client to connect to database
import jwt from "jsonwebtoken";       // for generating JWTs for login

/**
 * This function registers a new user in the system. 
 * @param {*} req - Express request object
 * @param {*} res - Express response object
 * @returns - sends a JSON response with success or error message
 * @author: psyeh8 - Elizabeth Hickmott
 */
export const registerUserHandler = async (req, res) => {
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
        return res.status(409).json({message: "Username already exists, try another!"});
    }
    throw err; //if any other error occurs, return it!
    } finally { //always runs to check if there is an error or not as we need to make sure the database connection is released back to the pool.
      client.release();
    }  
  } catch(err) { //Handles any errors that occur like database connection, bcrypt, etc...
    res.status(500).json({error: err.message });
  }
 
};

/**
 * This function handles user login requests
 * @param {*} req Express request object
 * @param {*} res Express response object
 * @returns sends a JSON message if login has been successful or not.
 * @author: psyeh8 - Elizabeth Hickmott
 */
export const loginUserHandler = async (req, res) => {
  // Extracting the username and password from the request body.
    const { username, password } = req.body;

    //Checking both fields have been entered
    if (!username || !password)
      return res.status(400).json({ message: "Username and password required" });

    const sus = /['";]/;
    if (sus.test(username) || sus.test(password)) {
        return res.status(401).json({ message: "Invalid input." });
    }

    let client; 
    try {
      client = await pool.connect(); //Connecting to postgreSQL
      
      //Query database for the user with the given username. 
      //Then only set active users (i.e. is_active=TRUE)
      const result = await client.query(
        `SELECT user_id, username, password_hash 
         FROM users 
         WHERE username = $1 AND is_active = TRUE`,
         [username] //Paramterised to prevent future SQL injections
      );

      if (result.rows.length === 0) { //If no user is found, they do not have an account.
        return res.status(401).json({message: "Incorrect username or password."});
      }

      const user = result.rows[0];

      //If password is inputted, compare this with the hashed password (stored in database) using bcrypt. 
      const match = await bcrypt.compare(password, user.password_hash);
      if(!match){
        //If it doesn't match, user has not entered correct login details.
        return res.status(401). json({message: "Incorrect username or password."});
      }

      //Creating a jwt token to contain the user_id and username, signed with a secret key which will expire in one hour.
      const token = jwt.sign(
        {user_id: user.user_id, username: user.username },
        process.env.JWT_SECRET || "yuH?H/68Gd#vg%2", //secret key 
        { expiresIn: "1h"} //valid period
      );

      //If login details is succesfully, send a message with the token.
    res.json({ message: "Login successful", token });
    } catch (err) {
      // Any unexpected errors will cause an internal server error. 
        res.status(500).json({error: err.message});
     } finally { 
      if(client){
        //Release database connection.
        client.release();
      }   
    }
       
};

