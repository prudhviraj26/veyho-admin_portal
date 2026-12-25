import prisma from './prisma';
import { campus } from './campus-api';
import { settings } from './business';

const sender = process.env.RENEWAL_NOTICE_OWNER_ID;
export const enabled = !!sender && process.env.ENABLE_CAMPUS_RENEWAL_NOTICES === 'true';
let running = false;
async function notify() {
  if (!enabled || !sender || running) return;
  running = true;
  try {
    const owner = await prisma.platformOwner.findFirst({
      where: { id: sender, status: 'active' },
      select: { id: true },
    });
    if (!owner) return;
    const { reminderDays, issuer } = await settings();
    const today = new Date(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
    const schools = await prisma.schoolRegistry.findMany({
      where: { status: 'ACTIVE' },
      select: { licenses: { orderBy: { revision: 'desc' }, take: 1 } },
    });
    for (const {
      licenses: [l],
    } of schools) {
      if (
        !l ||
        l.action === 'Cancel' ||
        l.start > today ||
        l.end < today ||
        l.end.getTime() > today.getTime() + reminderDays * 86400000
      )
        continue;
      const where = { revisionId: l.id };
      if (await prisma.renewalNotice.findUnique({ where })) continue;
      const latest = await prisma.licenseRevision.findFirst({
        where: { schoolId: l.schoolId },
        orderBy: { revision: 'desc' },
      });
      if (latest?.id !== l.id) continue;
      const claimed = await prisma.renewalNotice.createMany({
        data: [{ ...where, status: 'Pending' }],
        skipDuplicates: true,
      });
      if (!claimed.count) continue;
      let status = 'Unconfirmed';
      try {
        const r = await campus(sender, '/notifications', 'POST', {
          schoolIds: [l.schoolId],
          title: 'School subscription renewal',
          priority: 'INFO',
          message:
            'Your ' +
            issuer +
            ' subscription expires on ' +
            l.end.toLocaleDateString('en-IN', { timeZone: 'UTC', dateStyle: 'long' }) +
            '. Please contact your account manager for renewal.',
          expiresAt: new Date(l.end.getTime() + 86400000 - 330 * 60000).toISOString(),
        });
        if (r.ok && r.headers.get('content-type')?.includes('application/json')) status = 'Sent';
        else if (r.status >= 400 && r.status < 500) status = 'Rejected';
        await r.body?.cancel();
      } catch {
        console.warn('Renewal notice pending review', l.id);
      }
      await prisma.renewalNotice.update({ where, data: { status } });
    }
  } catch {
    console.warn('Renewal reminder scan unavailable');
  } finally {
    running = false;
  }
}
export function startNotices() {
  if (!enabled) return;
  setInterval(() => void notify(), 3600000).unref();
  void notify();
}
