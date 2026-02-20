const express = require('express');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const PORT = 3000;
const SECRET_KEY = 'super-secret-key';
const REFRESH_SECRET_KEY = 'refresh-secret-key';

app.use(cors());
app.use(bodyParser.json());

const users = [
    { id: 1, username: 'admin', password: 'password123', role: 'admin' },
    { id: 2, username: 'user', password: 'password123', role: 'user' }
];

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Login - Generates tokens
app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    const user = users.find(u => u.username === username && u.password === password);

    if (user) {
        const accessToken = jwt.sign(
            { id: user.id, username: user.username, role: user.role },
            SECRET_KEY,
            { expiresIn: '15m' }
        );
        const refreshToken = jwt.sign(
            { id: user.id },
            REFRESH_SECRET_KEY,
            { expiresIn: '7d' }
        );
        res.json({ accessToken, refreshToken, expiresIn: 900 });
    } else {
        res.status(401).json({ message: 'Invalid credentials' });
    }
});

// Refresh - Generates new access token
app.post('/api/auth/refresh', (req, res) => {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(401).json({ message: 'Refresh token required' });

    jwt.verify(refreshToken, REFRESH_SECRET_KEY, (err, decoded) => {
        if (err) return res.status(403).json({ message: 'Invalid refresh token' });

        const user = users.find(u => u.id === decoded.id);
        if (!user) return res.status(403).json({ message: 'User not found' });

        const accessToken = jwt.sign(
            { id: user.id, username: user.username, role: user.role },
            SECRET_KEY,
            { expiresIn: '15m' }
        );
        res.json({ accessToken });
    });
});

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: 'Access token required' });

    jwt.verify(token, SECRET_KEY, (err, user) => {
        if (err) return res.status(401).json({ message: 'Invalid or expired token' });
        req.user = user;
        next();
    });
};

// Protected routes
app.get('/api/protected', authenticateToken, (req, res) => {
    res.json({ message: `Hello ${req.user.username}, you accessed a protected route!`, user: req.user });
});

app.get('/api/admin', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access required' });
    }
    res.json({ message: 'Welcome to the admin area!' });
});

app.listen(PORT, () => {
    console.log(`Mock auth server running at http://localhost:${PORT}`);
});
