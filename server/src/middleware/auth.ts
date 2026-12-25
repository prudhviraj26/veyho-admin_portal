import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';
import fs from 'fs';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    isPlatformOwner: boolean;
  };
}

function loadPemKey(rawValue?: string, pathValue?: string): string {
  if (rawValue && rawValue.trim()) {
    return rawValue.trim().replace(/\\n/g, '\n');
  }
  if (pathValue && pathValue.trim() && fs.existsSync(pathValue.trim())) {
    return fs.readFileSync(pathValue.trim(), 'utf8');
  }
  return '';
}

/**
 * Returns the RS256 keypair from environment variables or fails fast if missing.
 */
export function getJwtKeys(): { privateKey: string; publicKey: string } {
  const privateKey = loadPemKey(process.env.JWT_PRIVATE_KEY, process.env.JWT_PRIVATE_KEY_PATH);
  const publicKey = loadPemKey(process.env.JWT_PUBLIC_KEY, process.env.JWT_PUBLIC_KEY_PATH);

  if (!privateKey || !publicKey) {
    throw new Error(
      'FATAL: JWT_PRIVATE_KEY and JWT_PUBLIC_KEY (or *_PATH) must be configured for veyho-admin-backend.',
    );
  }

  return { privateKey, publicKey };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const { publicKey } = getJwtKeys();
    const decoded = jwt.verify(token, publicKey, {
      algorithms: ['RS256'],
      issuer: 'veyho-admin',
      audience: 'platform-portal',
    }) as jwt.JwtPayload & {
      id?: string;
      email?: string;
      isPlatformOwner?: boolean;
      roles?: string[];
    };
    const isOwner =
      Boolean(decoded.isPlatformOwner) ||
      (Array.isArray(decoded.roles) && decoded.roles.includes('platform_owner'));
    const userId = decoded.id || decoded.sub;
    const userEmail = decoded.email;
    const role = String(decoded.role);
    if (
      !(isOwner ? role === 'platform_owner' : ['finance', 'sales', 'support'].includes(role)) ||
      !userId ||
      !userEmail ||
      decoded.type !== 'access' ||
      !Number.isSafeInteger(decoded.version)
    ) {
      return res.status(401).json({ error: 'Sign in again to continue.' });
    }
    try {
      const select = {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        updatedAt: true,
      } as const;
      const owner = isOwner
        ? await prisma.platformOwner.findUnique({ where: { id: userId }, select })
        : await prisma.portalMember.findUnique({
            where: { id: userId },
            select: { ...select, role: true, sponsor: true },
          });
      if (owner && 'role' in owner && owner.role !== role) return res.sendStatus(401);
      if (!owner || owner.status !== 'active' || owner.updatedAt.getTime() !== decoded.version) {
        return res.status(401).json({ error: 'Session expired. Sign in again.' });
      }
      res.locals.owner = { ...owner, role };
      if (!isOwner) {
        const path = req.originalUrl.split('?')[0];
        const allowed =
          path.startsWith('/v1/auth/') ||
          path === '/v1/security' ||
          (role === 'sales' && path.startsWith('/v1/subscriptions')) ||
          (role === 'finance' && path.startsWith('/v1/business/billing')) ||
          (role === 'support' &&
            ((req.method === 'GET' &&
              ['/v1/platform/support-tickets', '/v1/platform/support-tickets/stats'].includes(path)) ||
              (req.method === 'PATCH' &&
                /^\/v1\/platform\/support-tickets\/[a-f0-9-]{36}$/i.test(path))));
        if (!allowed) return res.status(403).json({ error: 'This action requires a different role.' });
      }
    } catch {
      return res.status(503).json({ error: 'Admin account service unavailable. Please retry.' });
    }
    req.user = {
      id: userId,
      email: userEmail,
      isPlatformOwner: isOwner,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
}
