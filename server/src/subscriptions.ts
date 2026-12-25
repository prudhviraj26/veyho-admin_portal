import { settings } from './business';
import { Router, type Request, type Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from './prisma';

export const subscriptions = Router();
const day = 86400000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function today() {
  return new Date(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
}
// Compute successive terms from the original anniversary. Adding a month
// to the day after a short February would skip a billing period.
function termEnd(start: Date, months: number, previous?: Date) {
  const anchor = start.getUTCDate();
  if (previous) {
    const elapsed =
      (previous.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      previous.getUTCMonth() -
      start.getUTCMonth();
    months += elapsed + (anchor === 1 ? 1 : 0);
  }
  const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(anchor - 1, last));
  return target;
}
class Conflict extends Error {}
function route(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response) => {
    void fn(req, res).catch((e) => {
      if (e instanceof Conflict) return res.status(409).json({ error: e.message });
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002' || e.code === 'P2034')
          return res
            .status(409)
            .json({ error: 'Duplicate name or concurrent update. Refresh before trying again.' });
        if (e.code === 'P2021')
          return res
            .status(503)
            .json({ error: 'Subscription tables are missing. Apply the admin database migration.' });
      }
      res.status(503).json({ error: 'Unable to confirm subscription data. Refresh before retrying.' });
    });
  };
}
subscriptions.get(
  '/reminders',
  route(async (_req, res) => {
    const { reminderDays } = await settings();
    const now = today();
    const schools = await prisma.schoolRegistry.findMany({
      select: {
        licenses: {
          take: 1,
          orderBy: { revision: 'desc' },
          select: { start: true, end: true, action: true },
        },
      },
    });
    const count = schools.filter(
      ({ licenses: [l] }) =>
        l &&
        l.action !== 'Cancel' &&
        l.start <= now &&
        l.end >= now &&
        l.end.getTime() <= now.getTime() + day * reminderDays,
    ).length;
    res.json({ count, reminderDays });
  }),
);
subscriptions.get(
  '/',
  route(async (_req, res) => {
    const [plans, schools] = await prisma.$transaction([
      prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.schoolRegistry.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          status: true,
          maxStudents: true,
          licenses: { orderBy: { revision: 'desc' }, take: 1, include: { plan: true } },
        },
      }),
    ]);
    const now = today();
    const { reminderDays } = await settings();
    res.json({
      plans,
      reminderDays,
      today: now,
      schools: schools.map(({ licenses, ...school }) => {
        const license = licenses[0] ?? null;
        const remaining = license ? (license.end.getTime() - now.getTime()) / day : null;
        const state = !license
          ? 'Unassigned'
          : license.action === 'Cancel'
            ? 'Cancelled'
            : license.start > now
              ? 'Scheduled'
              : license.end < now
                ? 'Expired'
                : remaining !== null && remaining <= reminderDays
                  ? 'Due soon'
                  : 'Active';
        return { ...school, license, state, remaining };
      }),
    });
  }),
);
subscriptions.get(
  '/history/:id',
  route(async (req, res) => {
    const id = String(req.params.id);
    if (!uuid.test(id)) return res.sendStatus(400);
    const history = await prisma.licenseRevision.findMany({
      where: { schoolId: id },
      orderBy: { revision: 'desc' },
      include: { plan: true },
    });
    const owners = await prisma.platformOwner.findMany({
      where: { id: { in: history.map((h) => h.ownerId) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(owners.map((o) => [o.id, o.firstName + ' ' + o.lastName]));
    res.json(history.map((h) => ({ ...h, owner: names.get(h.ownerId) || h.ownerId })));
  }),
);
subscriptions.post(
  '/plans',
  route(async (req, res) => {
    const { name, months, price, seats } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.trim().length > 80 ||
      !Number.isInteger(months) ||
      months < 1 ||
      months > 60 ||
      typeof price !== 'string' ||
      !/^\d{1,10}(?:\.\d{1,2})?$/.test(price) ||
      (seats !== null && (!Number.isInteger(seats) || seats < 1 || seats > 2147483647))
    )
      return res.status(400).json({
        error: 'Enter a plan name, term of 1 to 60 months, INR price and optional positive seat limit.',
      });
    const plan = await prisma.subscriptionPlan.create({
      data: { name: name.trim(), months, price, seats, createdBy: res.locals.owner.id },
    });
    res.status(201).json(plan);
  }),
);
subscriptions.post(
  '/plans/:id/retire',
  route(async (req, res) => {
    const id = String(req.params.id);
    if (!uuid.test(id)) return res.sendStatus(400);
    const result = await prisma.subscriptionPlan.updateMany({
      where: { id, retiredAt: null },
      data: { retiredAt: new Date(), retiredBy: res.locals.owner.id },
    });
    if (!result.count) throw new Conflict('This plan is unavailable. Refresh the list.');
    res.json({ success: true });
  }),
);
subscriptions.post(
  '/licenses',
  route(async (req, res) => {
    const { schoolId, planId, action, revision, startDate, note } = req.body ?? {};
    if (
      typeof schoolId !== 'string' ||
      !uuid.test(schoolId) ||
      typeof planId !== 'string' ||
      !uuid.test(planId) ||
      !['Assign', 'Cancel', 'Renew'].includes(action) ||
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      typeof note !== 'string' ||
      note.length > 500 ||
      (action === 'Cancel' && !note.trim())
    )
      return res
        .status(400)
        .json({ error: 'Select a school and plan. Cancellation requires a reason.' });
    const now = today();
    const result = await prisma.$transaction(
      async (tx) => {
        const school = await tx.schoolRegistry.findUnique({ where: { id: schoolId } });
        const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
        const current = await tx.licenseRevision.findFirst({
          where: { schoolId },
          orderBy: { revision: 'desc' },
        });
        if (!school || !plan || (current?.revision ?? 0) !== revision)
          throw new Conflict('This record has changed. Refresh the list.');
        const live = current && current.action !== 'Cancel' && current.end >= now;
        if (action !== 'Cancel' && !['ACTIVE', 'PAUSED'].includes(school.status))
          throw new Conflict('This school is archived or unavailable.');
        let start: Date, end: Date;
        if (action === 'Assign') {
          if (live || plan.retiredAt)
            throw new Conflict('A current license exists or the plan has been retired.');
          start = new Date(startDate);
          if (
            typeof startDate !== 'string' ||
            !Number.isFinite(start.getTime()) ||
            start.toISOString().slice(0, 10) !== startDate ||
            start < now ||
            start.getUTCFullYear() > 9990
          )
            throw new Conflict('Select today or a future start date.');
          end = termEnd(start, plan.months);
        } else {
          if (!current || !live || current.planId !== planId)
            throw new Conflict('This license is no longer current.');
          start = current.start;
          end = current.end;
          if (action === 'Renew') {
            if (start > now) throw new Conflict('The license has not started yet.');
            end = termEnd(start, plan.months, end);
            if (end.getUTCFullYear() > 9999)
              throw new Conflict('The renewed term exceeds the supported date range.');
          }
        }
        return tx.licenseRevision.create({
          data: {
            schoolId,
            planId,
            revision: revision + 1,
            action,
            start,
            end,
            note: note.trim(),
            ownerId: res.locals.owner.id,
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    res.status(201).json(result);
  }),
);
