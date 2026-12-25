import { manual, include, Invalid, totals, online, createLink, syncLink } from './ledger';
import { Router, type Request, type Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import bcrypt from 'bcrypt';

export const business = Router();
const day = 86400000;
const today = () => new Date(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
const plus = (d: Date, n: number) => new Date(d.getTime() + n * day);
const uuid = (v: unknown) =>
  typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const defaults = { taxRate: new Prisma.Decimal(0), issuer: 'Veyho', dueDays: 14, reminderDays: 30 };
// Support an existing development database before rollout. Once installed,
// a missing factor table must fail closed.
let installed = false;
export async function businessInstalled() {
  if (installed || process.env.NODE_ENV === 'production') return true;
  const [schema] = await prisma.$queryRaw<
    { available: boolean }[]
  >`SELECT to_regclass('public.second_factors') IS NOT NULL OR to_regclass('public.portal_members') IS NOT NULL AS available`;
  installed = schema.available;
  return installed;
}
export async function settings() {
  if (!(await businessInstalled())) return defaults;
  return (await prisma.portalSettings.findUnique({ where: { id: 1 } })) ?? defaults;
}

export function handle(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response) => {
    void fn(req, res).catch((e) => {
      if (e instanceof Invalid) return res.status(400).json({ error: e.message });
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002' || e.code === 'P2034')
          return res
            .status(409)
            .json({ error: 'Duplicate record or concurrent change. Refresh and check the record.' });
        if (e.code === 'P2021')
          return res
            .status(503)
            .json({ error: 'The business migration is pending on this admin database.' });
      }
      res.status(503).json({ error: 'Unable to confirm the result. Refresh before retrying.' });
    });
  };
}
async function billable() {
  const rows = await prisma.licenseRevision.findMany({
    orderBy: [{ schoolId: 'asc' }, { revision: 'asc' }],
    include: { plan: true, school: true },
  });
  const billed = new Set(
    (await prisma.invoice.findMany({ select: { revisionId: true } })).map((i) => i.revisionId),
  );
  const terms = new Map<
    string,
    {
      id: string;
      schoolId: string;
      school: string;
      plan: string;
      fromDate: Date;
      through: Date;
      amount: Prisma.Decimal;
    }[]
  >();
  const last = new Map<string, Date>();
  for (const row of rows) {
    const key = row.schoolId;
    if (row.action === 'Cancel') {
      terms.delete(key);
      continue;
    }
    const fromDate = row.action === 'Renew' ? plus(last.get(key)!, 1) : row.start;
    last.set(key, row.end);
    if (billed.has(row.id) || !row.plan.price.gt(0) || !['ACTIVE', 'PAUSED'].includes(row.school.status))
      continue;
    const list = terms.get(key) ?? [];
    list.push({
      id: row.id,
      schoolId: key,
      school: row.school.name,
      plan: row.plan.name,
      fromDate,
      through: row.end,
      amount: row.plan.price,
    });
    terms.set(key, list);
  }
  return [...terms.values()].flat();
}
business.get(
  '/billing',
  handle(async (_req, res) => {
    const [invoices, terms, config] = await Promise.all([
      prisma.invoice.findMany({ orderBy: { number: 'desc' }, include }),
      billable(),
      settings(),
    ]);
    const now = today();
    res.json({
      terms,
      today: now,
      online,
      taxRate: config.taxRate,
      defaultDue: plus(now, config.dueDays),
      issuer: config.issuer,
      invoices: invoices.map((i) => {
        const summary = totals(i);
        const { remaining, net, collected } = summary;
        return {
          ...i,
          ...summary,
          state: i.corrections.some((c) => c.kind === 'Void')
            ? 'Void'
            : net.isZero()
              ? 'Credited'
              : remaining.isZero()
                ? 'Paid'
                : i.due < now
                  ? 'Overdue'
                  : collected.gt(0)
                    ? 'Partial'
                    : 'Unpaid',
        };
      }),
    });
  }),
);
business.post(
  '/billing/invoices',
  handle(async (req, res) => {
    const { revisionId, due } = req.body ?? {};
    const date = new Date(due),
      issued = today();
    if (
      !uuid(revisionId) ||
      typeof due !== 'string' ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== due ||
      date < issued
    )
      throw new Invalid('Select a term and a valid due date.');
    const config = await settings();
    const result = await prisma.$transaction(
      async (tx) => {
        const row = await tx.licenseRevision.findUnique({
          where: { id: revisionId },
          include: { school: true, plan: true },
        });
        if (
          !row ||
          row.action === 'Cancel' ||
          !row.plan.price.gt(0) ||
          !['ACTIVE', 'PAUSED'].includes(row.school.status)
        )
          throw new Invalid('Term unavailable.');
        const cancelled = await tx.licenseRevision.findFirst({
          where: { schoolId: row.schoolId, action: 'Cancel', revision: { gt: row.revision } },
        });
        if (cancelled) throw new Invalid('This term was cancelled.');
        const prior =
          row.action === 'Renew'
            ? await tx.licenseRevision.findFirstOrThrow({
                where: { schoolId: row.schoolId, revision: row.revision - 1 },
              })
            : null;
        if (req.body.taxRate !== undefined && !config.taxRate.eq(String(req.body.taxRate)))
          throw new Invalid('Tax rate changed. Refresh the invoice preview.');
        const tax = row.plan.price
          .mul(config.taxRate)
          .div(100)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        if (row.plan.price.plus(tax).gte('10000000000'))
          throw new Invalid('Invoice amount exceeds the supported limit.');
        return tx.invoice.create({
          data: {
            revisionId,
            schoolId: row.schoolId,
            school: row.school.name,
            issuer: config.issuer,
            plan: row.plan.name,
            fromDate: prior ? plus(prior.end, 1) : row.start,
            through: row.end,
            issued,
            due: date,
            amount: row.plan.price.plus(tax),
            tax,
            taxRate: config.taxRate,
            ownerId: res.locals.owner.id,
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    res.status(201).json(result);
  }),
);
business.post(
  '/billing/payments',
  handle(async (req, res) => {
    const { id, invoiceId, method, amount, paid, reference } = req.body ?? {};
    const ref = typeof reference === 'string' ? reference.trim().toUpperCase() : '';
    if (
      !uuid(id) ||
      !uuid(invoiceId) ||
      typeof amount !== 'string' ||
      !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) ||
      !new Prisma.Decimal(amount).gt(0) ||
      !['Bank transfer', 'UPI', 'Card', 'Cheque', 'Cash'].includes(method) ||
      ref.length > 100 ||
      (!ref && method !== 'Cash')
    )
      throw new Invalid('Enter a valid amount, method and payment reference.');
    const date = new Date(paid);
    if (
      typeof paid !== 'string' ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== paid ||
      date > today()
    )
      throw new Invalid('Invalid payment date.');
    const result = await prisma.$transaction(
      async (tx) => {
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include });
        if (date < invoice.issued || manual(invoice).remaining.lt(amount))
          throw new Invalid('Check the invoice date and outstanding balance.');
        return tx.collection.create({
          data: {
            id,
            invoiceId,
            method,
            amount,
            paid: date,
            reference: ref || null,
            ownerId: res.locals.owner.id,
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    res.status(201).json(result);
  }),
);
business.get(
  '/settings',
  handle(async (_req, res) => res.json(await settings())),
);
business.post(
  '/settings',
  handle(async (req, res) => {
    const { issuer, dueDays, reminderDays } = req.body ?? {};
    if (
      typeof issuer !== 'string' ||
      !issuer.trim() ||
      issuer.length > 100 ||
      !Number.isInteger(dueDays) ||
      dueDays < 0 ||
      dueDays > 365 ||
      !Number.isInteger(reminderDays) ||
      reminderDays < 1 ||
      reminderDays > 365
    )
      throw new Invalid('Check issuer and day limits.');
    const rate = String(req.body.taxRate ?? (await settings()).taxRate);
    if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(rate) || Number(rate) > 100)
      throw new Invalid('Enter a tax rate between 0 and 100.');
    const data = {
      issuer: issuer.trim(),
      taxRate: new Prisma.Decimal(rate),
      dueDays,
      reminderDays,
      changedBy: res.locals.owner.id,
    };
    res.json(
      await prisma.portalSettings.upsert({ where: { id: 1 }, create: { ...data, id: 1 }, update: data }),
    );
  }),
);
const fields = { id: true, email: true, firstName: true, lastName: true, status: true, role: true };
business.get(
  '/team',
  handle(async (_req, res) =>
    res.json(await prisma.portalMember.findMany({ select: fields, orderBy: { firstName: 'asc' } })),
  ),
);
business.post(
  '/team',
  handle(async (req, res) => {
    const { firstName, lastName, email, password, role } = req.body ?? {};
    if (
      ![firstName, lastName, email].every((v) => typeof v === 'string' && v.trim() && v.length <= 100) ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      !['finance', 'sales', 'support'].includes(role) ||
      typeof password !== 'string' ||
      password.length < 14 ||
      Buffer.byteLength(password) > 72
    )
      throw new Invalid(
        'Enter a valid name, email, role and password of at least 14 characters and at most 72 bytes.',
      );
    const address = email.trim().toLowerCase();
    if (await prisma.platformOwner.findUnique({ where: { email: address } }))
      throw new Invalid('Email already in use.');
    res.status(201).json(
      await prisma.portalMember.create({
        data: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: address,
          passwordHash: await bcrypt.hash(password, 12),
          role,
          sponsor: res.locals.owner.id,
        },
        select: fields,
      }),
    );
  }),
);
business.post(
  '/team/:id',
  handle(async (req, res) => {
    const { status, role } = req.body ?? {};
    if (
      !uuid(req.params.id) ||
      !['active', 'disabled'].includes(status) ||
      !['finance', 'sales', 'support'].includes(role)
    )
      throw new Invalid('Invalid access settings.');
    res.json(
      await prisma.portalMember.update({
        where: { id: String(req.params.id) },
        data: { role, status },
        select: fields,
      }),
    );
  }),
);

business.post(
  '/billing/corrections',
  handle(async (req, res) => {
    const { invoiceId, id, kind, paymentId, reason, amount } = req.body ?? {};
    if (
      !uuid(invoiceId) ||
      !uuid(id) ||
      !['Void', 'Credit', 'Reversal'].includes(kind) ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      reason.length > 500
    )
      throw new Invalid('Select a correction and enter a reason.');
    const result = await prisma.$transaction(
      async (tx) => {
        const i = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include });
        const { remaining, credited, collected } = manual(i);
        let value = remaining;
        if (kind === 'Reversal') {
          const p = i.payments.find((p) => p.id === paymentId);
          if (!p || i.corrections.some((c) => c.paymentId === paymentId) || p.method === 'Razorpay')
            throw new Invalid('This payment cannot be reversed here.');
          value = p.amount;
        } else if (kind === 'Void') {
          if (!collected.isZero() || !credited.isZero())
            throw new Invalid('Only an unpaid invoice without credits can be voided.');
        } else {
          if (
            typeof amount !== 'string' ||
            !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) ||
            remaining.lt(amount)
          )
            throw new Invalid('Credit exceeds the outstanding balance.');
          value = new Prisma.Decimal(amount);
        }
        if (!value.gt(0)) throw new Invalid('Amount must be positive.');
        return tx.correction.create({
          data: {
            id,
            invoiceId,
            kind,
            amount: value,
            paymentId: kind === 'Reversal' ? paymentId : null,
            reason: reason.trim(),
            ownerId: res.locals.owner.id,
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    res.status(201).json(result);
  }),
);
business.post(
  '/billing/links',
  handle(async (req, res) => {
    const { invoiceId, linkId, externalId } = req.body ?? {};
    if (linkId ? !uuid(linkId) : !uuid(invoiceId)) throw new Invalid('Invalid link request.');
    const link = linkId
      ? await syncLink(linkId, externalId)
      : await createLink(invoiceId, res.locals.owner.id);
    res.json(link);
  }),
);
