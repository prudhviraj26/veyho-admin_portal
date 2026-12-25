import { startNotices, enabled as noticesEnabled } from './notices';
import { startCollections } from './ledger';
import { business, businessInstalled } from './business';
import { security, verify, recover } from './security';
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
  const ip = req.baseUrl + ':' + (req.ip || req.socket.remoteAddress || 'unknown');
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
    const primary = await prisma.platformOwner.findUnique({ where: { email: emailLower } });
    const ready = await businessInstalled();
    const member =
      primary || !ready ? null : await prisma.portalMember.findUnique({ where: { email: emailLower } });
    const platformOwner = primary ?? member;
    const role = member?.role ?? 'platform_owner';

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

    const factor = !ready
      ? null
      : await prisma.secondFactor.findUnique({
          where: { id: platformOwner.id },
          select: { active: true },
        });
    if (factor?.active) {
      if (!req.body.code) return res.json({ requiresCode: true });
      if (
        typeof req.body.code === 'string' &&
        /^[a-f0-9]{32}$/i.test(req.body.code) &&
        (await recover(platformOwner.id, req.body.code, !!primary, platformOwner.updatedAt))
      )
        return res.json({ recovered: true });
      if (!(await verify(platformOwner.id, req.body.code)))
        return res.status(401).json({ error: 'Use a fresh authenticator code.' });
    }
    // Only the portal accepts this access token.
    const tokenPayload = {
      id: platformOwner.id,
      sub: platformOwner.id,
      email: platformOwner.email,
      isPlatformOwner: !!primary,
      roles: [role],
      role,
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
        role,
        roles: [role],
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/v1/auth/me', requireAuth, (_req, res) => {
  const { id, firstName, lastName, email, role } = res.locals.owner;
  res.json({
    user: { id, firstName, lastName, email, role, roles: [role] },
  });
});

app.post('/v1/auth/logout-all', requireAuth, async (_req, res) => {
  const { id, updatedAt } = res.locals.owner;
  try {
    const update = {
      where: { id, updatedAt },
      data: { updatedAt: new Date(Math.max(Date.now(), updatedAt.getTime() + 1)) },
    };
    if (res.locals.owner.role === 'platform_owner') await prisma.platformOwner.updateMany(update);
    else await prisma.portalMember.updateMany(update);
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: 'Could not revoke sessions. Try again.' });
  }
});

app.use('/v1/business', requireAuth, business);
app.use(
  '/v1/security',
  requireAuth,
  (req, res, next) => (req.method === 'GET' ? next() : rateLimitLogin(req, res, next)),
  security,
);
app.use('/v1/subscriptions', requireAuth, subscriptions);
app.get('/v1/operations/notices', requireAuth, async (_req, res) => {
  try {
    const notices = await prisma.renewalNotice.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
    const licenses = await prisma.licenseRevision.findMany({
      where: { id: { in: notices.map((n) => n.revisionId) } },
      include: { school: true },
    });
    res.json({
      enabled: noticesEnabled,
      notices: notices.map((n) => ({
        ...n,
        school: licenses.find((l) => l.id === n.revisionId)?.school.name,
      })),
    });
  } catch {
    res.status(503).json({ error: 'Renewal notice history unavailable.' });
  }
});
app.get('/v1/operations', requireAuth, operations);
app.post('/v1/operations/sync', requireAuth, syncNow);

app.post('/v1/auth/logout', (req, res) => {
  return res.json({ success: true });
});

app.use('/v1/platform', requireAuth, platformRequest);

startCollections();
startNotices();
app.listen(Number(PORT), process.env.ADMIN_BIND_HOST || '0.0.0.0', () => {
  console.log(`Veyho Admin backend listening at http://localhost:${PORT}`);
});
