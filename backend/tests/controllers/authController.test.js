import request from 'supertest';
import bcrypt from "bcrypt";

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
jest.mock("../../src/clients/pgClient.js", () => {
    return {
        connect: jest.fn().mockResolvedValue({
            query: jest.fn().mockResolvedValue({
                rows: [{ user_id: 1, username: "testUser" }]
            }),
            release: jest.fn()
        })
    };
});

jest.mock("bcrypt", () => ({
    hash: jest.fn().mockResolvedValue("fakeHashPassword"),
    compare: jest.fn().mockResolvedValue(true),
}));

jest.mock("../../src/utils/logger.js", () => {
    const mockLogger = {
        error: jest.fn(),
        info: jest.fn(),
        child: jest.fn().mockReturnValue({
            error: jest.fn(),
            info: jest.fn(),
            child: jest.fn()
        })
    };
    return {
        __esModule: true,
        default: mockLogger
    };
});

import app from '../../src/index.js'; //Leads to the express app to test
// This needs to happen after the mocks are applied otherwise it will connect to the previous.
import pool from '../../src/clients/pgClient.js';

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
        email: 'test@example.com',
        age: "20"
    };
    const testUser2 = {
        username: 'testUser2',
        full_name: 'Test User2',
        email: 'test2@example.com',
        age: "47"
    };

    beforeEach(() => {
        jest.clearAllMocks();
        pool.connect.mockResolvedValue({
            query: jest.fn().mockResolvedValue({
                rows: [{ user_id: 1, username: "testUser" }],
                rowCount: 0,
            }),
            release: jest.fn(),
        });

        bcrypt.hash.mockReset();
        bcrypt.hash.mockResolvedValue("fakeHashPassword");

        bcrypt.compare.mockReset();
        bcrypt.compare.mockResolvedValue(true);
    });

    test('T1a - Register new user', async () => {
        pool.connect.mockResolvedValueOnce({ //mocking the database insert
            query: jest.fn().mockResolvedValueOnce({
                rows: [{user_id: 1, username: "testUser"}]
            }),
            release: jest.fn()
        });

        const res = await request(app).post('/api/auth/register').send(testUser);
        expect(res.statusCode).toBe(201)
        expect(res.body).toHaveProperty('user');

    })


    test('T2a - Register Duplicate usernames', async () => {
        pool.connect.mockResolvedValueOnce({
            query: jest.fn().mockRejectedValueOnce({code: "23505"}), //code 23505 simulates a duplicate key error
            release: jest.fn()
        });

        const res = await request(app).post('/api/auth/register').send(testUser);
        expect(res.statusCode).toBe(409); //409 flag as there has been conflict i.e. same username

    })


    test('T3a -Register missing fields', async () => {
        const res = await request(app).post('/api/auth/register').send(testUser2);
        expect(res.statusCode).toBe(400) //error flag as the registration is missing details
        expect(pool.connect).not.toHaveBeenCalled();
    });



    test("T4a - Login Valid Credentials", async () => {
        pool.connect.mockResolvedValueOnce({
            query: jest.fn().mockResolvedValue({
            rows: [
                {
                    user_id: 1,
                    username: "testUser",
                    password_hash: "$2b$10$fakehash"
                }
            ]
        }),
            release: jest.fn()
        });

        const res = await request(app)
            .post("/api/auth/login")
            .send(testUser);

        expect(res.statusCode).toBe(200); //200 flag as should be successful as credentials are valid and password is hashed
        expect(res.body).toHaveProperty("token");
    });


    test("T5a - Login with wrong password", async () => {
        bcrypt.compare.mockResolvedValueOnce(false)
        pool.connect.mockResolvedValueOnce({
            query: jest.fn().mockResolvedValue({
                rows: [
                    { user_id: 1, username: "testUser", password_hash: "fakehash" }
                ],
                rowCount: 0,
            }),
            release: jest.fn()
        });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: "testUser", password: "wrong" });

        expect(res.statusCode).toBe(401);  //401 as they should not get access to the account as the details are wrong
    });


    test("T6a - Login Wrong Username", async () => {
        pool.connect.mockResolvedValueOnce({
            query: jest.fn().mockResolvedValue({ rows: [] }), // no user is found (hence empty array)
            release: jest.fn()
        });
        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: "wrong", password: "password123!" });

        expect(res.statusCode).toBe(401); //unauthorised again as no username exists.
    });

    test("T18a - Login Inactive Account", async () => {
        pool.connect.mockResolvedValueOnce({
            query: jest.fn().mockResolvedValue({
                rows: [
                    {
                        user_id: 1,
                        username: "testUser",
                        password_hash: "$2b$10$fakehash",
                        is_active: false,
                    }
                ]
            }),
            release: jest.fn()
        });

        const res = await request(app)
            .post("/api/auth/login")
            .send(testUser);

        expect(res.statusCode).toBe(403);
        expect(res.body).toHaveProperty("message");
        expect(res.body.message).toContain("deactivated");
    });

    test("T19a - Login Auto-deactivates stale account", async () => {
        const originalThreshold = process.env.INACTIVITY_DEACTIVATION_DAYS;
        process.env.INACTIVITY_DEACTIVATION_DAYS = "30";
        bcrypt.compare.mockClear();

        pool.connect.mockResolvedValueOnce({
            query: jest.fn()
                .mockResolvedValueOnce({
                    rows: [
                        {
                            user_id: 1,
                            username: "testUser",
                            password_hash: "$2b$10$fakehash",
                            is_active: true,
                        }
                    ],
                })
                .mockResolvedValueOnce({
                    rowCount: 1,
                    rows: [{ user_id: 1 }],
                }),
            release: jest.fn()
        });

        const res = await request(app)
            .post("/api/auth/login")
            .send(testUser);

        if (originalThreshold === undefined) {
            delete process.env.INACTIVITY_DEACTIVATION_DAYS;
        } else {
            process.env.INACTIVITY_DEACTIVATION_DAYS = originalThreshold;
        }

        expect(res.statusCode).toBe(403);
        expect(res.body).toHaveProperty("message");
        expect(res.body.message).toContain("30 days");
        expect(bcrypt.compare).not.toHaveBeenCalled();
    });

})
   

