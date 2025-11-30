import request from 'supertest';
import app from '../../index.js'; //Leads to the express app to test


describe('Auth Controller Endpoints', () => {
    const testUser = {
        username: 'testuser',
        password: 'password123!',
        full_name: 'Test User',
        email: 'test@example.com'
};
    let token = '';

    //T1a - register new user
    testUser('T1a - Register new user', async () => {
        const res = await request(app)
        .post('/api/auth/register')
        .send(testUser);
        expect(res.statusCode).toBe(201);
        expect(res.body).toHaveProperty('user');
    })

})
   

