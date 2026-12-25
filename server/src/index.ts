import { subscriptions } from './subscriptions';
import { operations, platformRequest, syncNow } from './campus-api';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import prisma from './prisma';
import { requireAuth, getJwtKeys } from './middleware/auth';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const { privateKey: JWT_PRIVATE_KEY } = getJwtKeys();

const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function rateLimitLogin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);

  if (!entry || entry.resetAt <= now) {
    loginAttemptsByIp.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return next();
  }

  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  }

  entry.count += 1;
  return next();
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of loginAttemptsByIp) if (entry.resetAt <= now) loginAttemptsByIp.delete(ip);
}, LOGIN_WINDOW_MS).unref();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const defaultOrigins =
  process.env.NODE_ENV === 'production'
    ? 'https://admin.veyho.com'
    : 'http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174';
const origins = (process.env.ADMIN_WEB_ORIGINS || defaultOrigins)
  .split(',')
  .map((value) => new URL(value.trim()).origin);
app.use(
  cors({
    origin: origins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'x-support-access-school-id'],
  }),
);

app.use(express.json());

// Log incoming requests
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Auth Routes
app.post('/v1/auth/login', rateLimitLogin, async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (
      typeof email !== 'string' ||
      !email.trim() ||
      email.length > 255 ||
      typeof password !== 'string' ||
      !password ||
      password.length > 1024
    ) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const emailLower = email.trim().toLowerCase();
    const platformOwner = await prisma.platformOwner.findUnique({
      where: { email: emailLower },
    });

    if (!platformOwner || platformOwner.status !== 'active') {
      return res.status(401).json({ error: 'Invalid credentials or access denied' });
    }

    // Compare password
    const isPasswordValid = platformOwner.passwordHash
      ? await bcrypt.compare(password, platformOwner.passwordHash)
      : false;
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Only the portal accepts this access token.
    const tokenPayload = {
      id: platformOwner.id,
      sub: platformOwner.id,
      email: platformOwner.email,
      isPlatformOwner: true,
      roles: ['platform_owner'],
      role: 'platform_owner',
      type: 'access',
      version: platformOwner.updatedAt.getTime(),
    };
    const accessToken = jwt.sign(tokenPayload, JWT_PRIVATE_KEY, {
      algorithm: 'RS256',
      issuer: 'veyho-admin',
      audience: 'platform-portal',
      expiresIn: '24h',
    });

    return res.json({
      accessToken,
      user: {
        id: platformOwner.id,
        firstName: platformOwner.firstName,
        lastName: platformOwner.lastName,
        email: platformOwner.email,
        role: 'platform_owner',
        roles: ['platform_owner'],
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/v1/auth/me', requireAuth, (_req, res) => {
  const { id, firstName, lastName, email } = res.locals.owner;
  res.json({
    user: { id, firstName, lastName, email, role: 'platform_owner', roles: ['platform_owner'] },
  });
});

app.post('/v1/auth/logout-all', requireAuth, async (_req, res) => {
  const { id, updatedAt } = res.locals.owner;
  try {
    await prisma.platformOwner.updateMany({
      where: { id, updatedAt },
      data: { updatedAt: new Date(Math.max(Date.now(), updatedAt.getTime() + 1)) },
    });
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: 'Could not revoke sessions. Try again.' });
  }
});

app.use('/v1/subscriptions', requireAuth, subscriptions);
app.get('/v1/operations', requireAuth, operations);
app.post('/v1/operations/sync', requireAuth, syncNow);

app.post('/v1/auth/logout', (req, res) => {
  return res.json({ success: true });
});

app.use('/v1/platform', requireAuth, platformRequest);

app.listen(PORT, () => {
  console.log(`Veyho Admin backend listening at http://localhost:${PORT}`);
});
