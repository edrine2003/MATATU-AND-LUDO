const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('../config');
const prisma = require('../db');

function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/** Express middleware: requires a valid Bearer token, sets req.user */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    prisma.user
      .findUnique({ where: { id: payload.sub } })
      .then((user) => {
        if (!user) return res.status(401).json({ error: 'Account no longer exists' });
        req.user = user;
        next();
      })
      .catch(() => res.status(500).json({ error: 'Server error' }));
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Socket.IO middleware: authenticates the handshake token */
function socketAuth(socket, next) {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    prisma.user
      .findUnique({ where: { id: payload.sub } })
      .then((user) => {
        if (!user) return next(new Error('Account no longer exists'));
        socket.user = user;
        next();
      })
      .catch(() => next(new Error('Server error')));
  } catch {
    next(new Error('Invalid or expired token'));
  }
}

module.exports = { signToken, hashPassword, verifyPassword, requireAuth, socketAuth };
