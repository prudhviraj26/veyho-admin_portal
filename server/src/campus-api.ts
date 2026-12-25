import type { Response } from 'express';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import type { AuthenticatedRequest } from './middleware/auth';

const endpoint = new URL(process.env.CAMPUS_API_ORIGIN || 'http://127.0.0.1:3000');
if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
  throw new Error('Remote campus connections require HTTPS');
}
const secret = process.env.PLATFORM_BRIDGE_SECRET;
if (!secret || secret.length < 48) throw new Error('Configure PLATFORM_BRIDGE_SECRET');

export async function campus(owner: string, path: string, method = 'GET', body?: unknown) {
  const url = new URL('/v1/internal/platform' + path, endpoint.origin);
  if (!url.pathname.startsWith('/v1/internal/platform/')) throw new Error('Invalid path');
  const token = jwt.sign(
    { method, path: url.pathname.slice('/v1/internal/platform'.length) + url.search },
    secret!,
    {
      algorithm: 'HS256',
      audience: 'campus-management',
      issuer: 'veyho-admin',
      subject: owner,
      expiresIn: 30,
    },
  );
  return fetch(url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(method === 'GET' && path !== '/registry' ? 20000 : 90000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
}

// The registry is a read model. Never replay a school mutation if refreshing it fails.
type Registry = {
  schools: Prisma.SchoolRegistryCreateManyInput[];
  modules: Prisma.ModuleEntitlementCreateManyInput[];
  history: Prisma.SchoolStatusHistoryCreateManyInput[];
};
async function refreshRegistry(owner: string) {
  const response = await campus(owner, '/registry');
  if (!response.ok) throw new Error('Registry unavailable');
  const snapshot = (await response.json()) as Registry;
  await prisma.$transaction(
    async (tx) => {
      // Bulk merge by source timestamp so delayed snapshots cannot undo newer changes.
      await tx.$executeRaw`
      INSERT INTO school_registry(id, group_id, name, status, max_students, created_at, updated_at)
      SELECT id, "groupId", name, status, "maxStudents", "createdAt", "updatedAt"
      FROM jsonb_to_recordset(${JSON.stringify(snapshot.schools)}::jsonb)
        AS s(id uuid, "groupId" uuid, name text, status text, "maxStudents" integer,
             "createdAt" timestamp, "updatedAt" timestamp)
      ON CONFLICT (id) DO UPDATE SET group_id=excluded.group_id, name=excluded.name,
        status=excluded.status, max_students=excluded.max_students, updated_at=excluded.updated_at
      WHERE school_registry.updated_at < excluded.updated_at`;
      await tx.$executeRaw`
      INSERT INTO module_entitlements(id, school_id, module_key, is_enabled, updated_at)
      SELECT id, "schoolId", "moduleKey", "isEnabled", "updatedAt"
      FROM jsonb_to_recordset(${JSON.stringify(snapshot.modules)}::jsonb)
        AS m(id uuid, "schoolId" uuid, "moduleKey" text, "isEnabled" boolean, "updatedAt" timestamp)
      ON CONFLICT (school_id, module_key) DO UPDATE SET id=excluded.id,
        is_enabled=excluded.is_enabled, updated_at=excluded.updated_at
      WHERE module_entitlements.updated_at < excluded.updated_at`;
      await tx.schoolStatusHistory.createMany({ data: snapshot.history, skipDuplicates: true });
    },
    { timeout: 60000 },
  );
}

// Coalesce reads. Queue another snapshot when a mutation finishes during a sync.
let refreshing = false;
let queued: string | undefined;
let retryTimer: NodeJS.Timeout | undefined;
let lastSuccess: number | null = null;
let lastFailure: number | null = null;
let retryAt: number | null = null;
let attempts = 0;

async function scheduleRefresh(owner: string, force = false) {
  if (refreshing) {
    if (force) queued = owner;
    return;
  }
  if (!force && (retryTimer || (lastSuccess && Date.now() - lastSuccess < 60000))) return;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  retryAt = null;
  refreshing = true;
  try {
    await refreshRegistry(owner);
    lastSuccess = Date.now();
    attempts = 0;
  } catch {
    lastFailure = Date.now();
    const delay = [15000, 60000, 180000][attempts++];
    if (delay) {
      retryAt = Date.now() + delay;
      retryTimer = setTimeout(() => void scheduleRefresh(owner, true), delay);
      retryTimer.unref();
    }
    console.error('School registry refresh failed', { attempts });
  } finally {
    refreshing = false;
    const next = queued;
    queued = undefined;
    if (next) void scheduleRefresh(next, true);
  }
}

export async function syncNow(req: AuthenticatedRequest, res: Response) {
  const owner = req.user!.id;
  if (refreshing) return res.status(409).json({ error: 'A registry sync is already running.' });
  attempts = 0;
  void scheduleRefresh(owner, true);
  return res.status(202).json({ accepted: true });
}

export async function operations(req: AuthenticatedRequest, res: Response) {
  const page = Math.min(100000, Math.max(1, parseInt(String(req.query.page), 10) || 1));
  const areas = ['schools', 'support-access', 'support-tickets', 'notifications'];
  const area = String(req.query.area || '');
  const where: Prisma.PlatformActionWhereInput = {};
  if (areas.includes(area))
    where.OR = [{ path: '/' + area }, { path: { startsWith: '/' + area + '/' } }];
  if (req.query.result === 'unknown') where.status = null;
  if (req.query.result === 'failed') where.status = { gte: 300 };
  if (req.query.result === 'success') where.status = { gte: 200, lt: 300 };
  try {
    const [actions, total, schools] = await prisma.$transaction([
      prisma.platformAction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
        skip: (page - 1) * 20,
      }),
      prisma.platformAction.count({ where }),
      prisma.schoolRegistry.count(),
    ]);
    const owners = await prisma.platformOwner.findMany({
      where: { id: { in: [...new Set(actions.map((a) => a.ownerId))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const missing = actions.map((a) => a.ownerId).filter((id) => !owners.some((o) => o.id === id));
    if (missing.length)
      owners.push(
        ...(await prisma.portalMember.findMany({
          where: { id: { in: missing } },
          select: { id: true, firstName: true, lastName: true },
        })),
      );
    const names = new Map(owners.map((o) => [o.id, o.firstName + ' ' + o.lastName]));
    return res.json({
      actions: actions.map((a) => ({ ...a, owner: names.get(a.ownerId) || a.ownerId })),
      total,
      registry: { schools, refreshing, lastSuccess, lastFailure, retryAt },
    });
  } catch {
    return res.status(503).json({ error: 'Cannot load operations from the admin database.' });
  }
}

export async function platformRequest(req: AuthenticatedRequest, res: Response) {
  const owner = req.user?.id;
  if (!owner) return res.sendStatus(401);
  if (
    !['GET', 'POST', 'PATCH'].includes(req.method) ||
    !/^\/(schools|support-access|support-tickets|notifications|adoption)(\/[a-zA-Z0-9_-]+)*\/?$/.test(
      req.path,
    )
  )
    return res.sendStatus(404);
  try {
    const action =
      req.method === 'GET'
        ? null
        : await prisma.platformAction.create({
            data: { ownerId: owner, method: req.method, path: req.path },
          });
    const response = await campus(res.locals.owner.sponsor ?? owner, req.url, req.method, req.body);

    const payload = response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => undefined)
      : undefined;
    if (action) {
      await prisma.platformAction
        .update({
          where: { id: action.id },
          data: { status: response.ok && payload === undefined ? null : response.status },
        })
        .catch(() => console.error('Action outcome pending review', action.id));
    }
    if (
      response.status === 404 &&
      ['/schools', '/support-tickets/stats', '/support-access/active'].includes(req.path)
    ) {
      return res.status(502).json({
        error:
          'The Campus management routes are missing. Check CAMPUS_API_ORIGIN and the Campus API deployment.',
      });
    }
    if (response.status === 401 || response.status === 403)
      return res.status(502).json({
        error:
          'Campus rejected the management request. Check the bridge configuration and owner access.',
      });
    if (payload === undefined)
      return res.status(502).json({
        error: action
          ? 'Unconfirmed request. Check the affected record before trying again.'
          : 'Campus API unavailable. Check the school service.',
      });
    if (response.ok && req.path.startsWith('/schools') && (action || /^\/schools\/?$/.test(req.path)))
      void scheduleRefresh(owner, Boolean(action));
    return res.status(response.status).json(payload);
  } catch {
    return res.status(503).json({
      error:
        req.method === 'GET'
          ? endpoint.origin === 'http://127.0.0.1:3010'
            ? 'Campus management is offline. Run npm run start:management in the Campus API folder.'
            : 'Cannot reach the school service. Try again.'
          : 'Unable to confirm the result. Check the latest school status before retrying.',
    });
  }
}
