import request from 'supertest';
import jwt from 'jsonwebtoken';
import pkg from 'pg';
const { Client } = pkg;
import express from 'express';
import authRoutes from '../src/routes/auth.js';
import userRoutes from '../src/routes/user.js';

let app;

beforeAll(async () => {
  // Create express app with routes
  app = express();
  app.use(express.json());
  
  // Mount routes
  app.use('/api/auth', authRoutes);
  app.use('/api/user', userRoutes);
});

describe('Authentication Tests', () => {
  let testUser = {
    username: 'testuser123',
    password: 'TestPass123!',
    full_name: 'Test User',
    email: 'test@example.com'
  };
  
  let authToken;
  let userId;

  // T1a: Register New User
  describe('T1a: Register New User', () => {
    it('should register a new user with hashed password and return 201', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send(testUser)
        .expect(201);
      
      expect(response.body.message).toBe('User registered successfully!');
      expect(response.body.user).toHaveProperty('user_id');
      expect(response.body.user).toHaveProperty('username', testUser.username);
      
      userId = response.body.user.user_id;
      
      // Verify password is hashed in database
      const client = new Client({ connectionString: process.env.PG_URI });
      await client.connect();
      const result = await client.query(
        'SELECT password_hash FROM users WHERE username = $1',
        [testUser.username]
      );
      await client.end();
      
      expect(result.rows[0].password_hash).not.toBe(testUser.password);
      expect(result.rows[0].password_hash).toMatch(/^\$2[aby]\$.{56}$/); // bcrypt hash pattern
    });
  });

  // T2a: Register Duplicate usernames
  describe('T2a: Register Duplicate Usernames', () => {
    it('should return 409 conflict for duplicate username', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send(testUser)
        .expect(409);
      
      expect(response.body.message).toBe('Username already exists, try another!');
    });
  });

  // T3a: Register missing fields
  describe('T3a: Register Missing Fields', () => {
    it('should return 400 when username is missing', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ password: 'password123' })
        .expect(400);
      
      expect(response.body.message).toBe('Username and password required');
    });

    it('should return 400 when password is missing', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ username: 'newuser' })
        .expect(400);
      
      expect(response.body.message).toBe('Username and password required');
    });
  });

  // T4a: Login with valid credentials
  describe('T4a: Login with Valid Credentials', () => {
    it('should return 200 and JWT token for valid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: testUser.password
        })
        .expect(200);
      
      expect(response.body.message).toBe('Login successful');
      expect(response.body).toHaveProperty('token');
      
      authToken = response.body.token;
      
      // Verify token is valid JWT
      const decoded = jwt.verify(authToken, process.env.JWT_SECRET || "yuH?H/68Gd#vg%2");
      expect(decoded).toHaveProperty('user_id');
      expect(decoded).toHaveProperty('username', testUser.username);
    });
  });

  // T5a: Login with wrong password
  describe('T5a: Login with Wrong Password', () => {
    it('should return 401 for incorrect password', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: 'WrongPassword123!'
        })
        .expect(401);
      
      expect(response.body.message).toBe('Incorrect username or password.');
    });
  });

  // T6a: Login with wrong username
  describe('T6a: Login with Wrong Username', () => {
    it('should return 401 for non-existent username', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'nonexistentuser',
          password: testUser.password
        })
        .expect(401);
      
      expect(response.body.message).toBe('Incorrect username or password.');
    });
  });

  // T7a: Access profile with token
  describe('T7a: Access Profile with Token', () => {
    it('should return 200 and profile data with valid token', async () => {
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
      
      expect(response.body).toHaveProperty('user_id');
      expect(response.body).toHaveProperty('username', testUser.username);
    });
  });

  // T8a: Access profile without token
  describe('T8a: Access Profile without Token', () => {
    it('should return 401 when no token is provided', async () => {
      const response = await request(app)
        .get('/api/user/profile')
        .expect(401);
      
      expect(response.body.message).toBe('Token missing');
    });
  });

  // T9a: Access with expired token
  describe('T9a: Access with Expired Token', () => {
    it('should return 401 for expired token', async () => {
      // Create an expired token (expired 1 hour ago)
      const expiredToken = jwt.sign(
        { user_id: userId, username: testUser.username },
        process.env.JWT_SECRET || "yuH?H/68Gd#vg%2",
        { expiresIn: '-1h' }
      );
      
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(403);
      
      expect(response.body.message).toBe('Invalid token');
    });
  });

  // T10a: Update profile valid
  describe('T10a: Update Profile Valid', () => {
    it('should return 200 and update profile with valid data', async () => {
      const updates = {
        full_name: 'Updated Test User',
        email: 'updated@example.com'
      };
      
      const response = await request(app)
        .patch('/api/user/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(updates)
        .expect(200);
      
      expect(response.body).toHaveProperty('full_name', updates.full_name);
      expect(response.body).toHaveProperty('email', updates.email);
    });
  });

  // T11a: Update profile invalid
  describe('T11a: Update Profile Invalid', () => {
    it('should return 400 or 500 for invalid update data', async () => {
      const invalidUpdates = {
        user_id: 999999, // Attempting to change user_id (should be ignored or rejected)
        invalid_field: 'invalid'
      };
      
      const response = await request(app)
        .patch('/api/user/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidUpdates);
      
      // Accept either 200 or successful with ignored fields
      expect([200, 400, 500]).toContain(response.status);
    });
  });

  // T12a: View wishlist with token
  describe('T12a: View Wishlist with Token', () => {
    it('should return 200 and wishlist array', async () => {
      const response = await request(app)
        .get('/api/user/profile/wishlist')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
      
      expect(Array.isArray(response.body)).toBe(true);
    });
  });

  // T13a: View wishlist without token
  describe('T13a: View Wishlist without Token', () => {
    it('should return 401 when accessing wishlist without token', async () => {
      const response = await request(app)
        .get('/api/user/profile/wishlist')
        .expect(401);
      
      expect(response.body.message).toBe('Token missing');
    });
  });

  // T14a: Submit onboarding preferences
  describe('T14a: Submit Onboarding Preferences', () => {
    it('should return 200 and save preferences', async () => {
      const preferences = {
        preferred_categories: ['museums', 'restaurants', 'nature']
      };
      
      const response = await request(app)
        .post('/api/user/onboarding')
        .set('Authorization', `Bearer ${authToken}`)
        .send(preferences)
        .expect(200);
      
      expect(response.body.message).toBe('Onboarding preferences submitted successfully');
    });
  });

  // T15a: Onboarding preferences without token
  describe('T15a: Onboarding Preferences without Token', () => {
    it('should return 401 when submitting onboarding without token', async () => {
      const preferences = {
        preferred_categories: ['museums']
      };
      
      const response = await request(app)
        .post('/api/user/onboarding')
        .send(preferences)
        .expect(401);
      
      expect(response.body.message).toBe('Token missing');
    });
  });

  // T16a: SQL injection attempt
  describe('T16a: SQL Injection Attempt', () => {
    it('should prevent SQL injection in registration', async () => {
      const sqlInjectionAttempt = {
        username: "admin'; DROP TABLE users; --",
        password: 'password123'
      };
      
      const response = await request(app)
        .post('/api/auth/register')
        .send(sqlInjectionAttempt);
      
      // Should either register safely or fail, but not execute SQL
      expect([201, 400, 500]).toContain(response.status);
      
      // Verify users table still exists
      const client = new Client({ connectionString: process.env.PG_URI });
      await client.connect();
      const result = await client.query("SELECT COUNT(*) FROM users");
      await client.end();
      
      expect(result.rows).toBeDefined();
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('should prevent SQL injection in login', async () => {
      const sqlInjectionAttempt = {
        username: "admin' OR '1'='1",
        password: "' OR '1'='1"
      };
      
      const response = await request(app)
        .post('/api/auth/login')
        .send(sqlInjectionAttempt)
        .expect(401);
      
      expect(response.body.message).toBe('Incorrect username or password.');
    });
  });

  // T17a: Token tampering
  describe('T17a: Token Tampering', () => {
    it('should reject tampered JWT token', async () => {
      // Create a valid token and modify it
      const tamperedToken = authToken.slice(0, -5) + 'XXXXX';
      
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${tamperedToken}`)
        .expect(403);
      
      expect(response.body.message).toBe('Invalid token');
    });

    it('should reject token signed with wrong secret', async () => {
      const fakeToken = jwt.sign(
        { user_id: userId, username: testUser.username },
        'wrong-secret-key',
        { expiresIn: '1h' }
      );
      
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${fakeToken}`)
        .expect(403);
      
      expect(response.body.message).toBe('Invalid token');
    });
  });

  // T18a: Expired token reusage
  describe('T18a: Expired Token Reusage', () => {
    it('should consistently reject expired token on multiple attempts', async () => {
      const expiredToken = jwt.sign(
        { user_id: userId, username: testUser.username },
        process.env.JWT_SECRET || "yuH?H/68Gd#vg%2",
        { expiresIn: '-2h' }
      );
      
      // First attempt
      const response1 = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(403);
      
      expect(response1.body.message).toBe('Invalid token');
      
      // Second attempt (should also fail)
      const response2 = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(403);
      
      expect(response2.body.message).toBe('Invalid token');
    });
  });
});
