import request from 'supertest';

/**
 * Need to mock the redis client. Currently, the actual redis client tries to connect to a real redis server, which I noticed
 * won't work during unit tests. Hence, I was getting a 500 error as it couldn't connect. I decided to the replace the ioredis
 * constructor with a jest mock that returns "dummy" functions.
 * @author: psyeh8 - Elizabeth Hickmott
 */
jest.mock("ioredis", () => {
    return jest.fn().mockImplementation(() => {
        return {
            set: jest.fn(), //mock the set command
            get: jest.fn(), //mock the get command
            on: jest.fn() //mock the event listener like connect and error!
        };
    });
});

/**
 * The authController uses pyClient's pool.connect() to query the database. However, for unit testing, I don't need to connect
 * to a real databse so I wanted to return a fake object for client, mock a query() method to simulate successful insert and mock a
 * release() method so nothing breaks my code (again lol).
 * @author: psyeh8 - Elizabeth Hickmott
 */
jest.mock("../utils/pgClient.js", () => {
    return {
        connect: jest.fn().mockResolvedValue({
            query: jest.fn().mockResolvedValue({
                rows: [{ user_id: 1, username: "testUser" }]
            }),
            release: jest.fn()
        })
    };
});

import app from '../index.js'; //Leads to the express app to test
// This needs to happen after the mocks are applied otherwise it will connect to the previous.


/**
 * AuthController tests!
 * @author: psyeh8 - Elizabeth Hickmott
 */
describe('Auth Controller Endpoints', () => {
    const testUser = {
        //Example user data for the register endpoint
        username: 'testUser',
        password: 'password123!',
        full_name: 'Test User',
        email: 'test@example.com'
};
    let token = '';

    /**
     * T1a - Register new user
     * This test should tst that a valid user registration request returns a HTTP 201 token and a JSON body containing the user object
     * @author: psyeh8 - Elizabeth Hickmott
     */
    test('T1a - Register new user', async () => {
        const res = await request(app).post('/api/auth/register').send(testUser);
        expect(res.statusCode).toBe(201)
        expect(res.body).toHaveProperty('user');
    })

})
   

