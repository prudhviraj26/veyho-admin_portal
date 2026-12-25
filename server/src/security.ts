import { Router } from 'express';
import { randomBytes, createCipheriv, createDecipheriv, createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import prisma from './prisma';
import { handle } from './business';

export const security = Router();
const key = Buffer.from(process.env.PORTAL_MFA_KEY || '', 'base64');
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes: Buffer) {
  let bits = 0,
    buffer = 0,
    out = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >>> bits) & 31];
    }
  }
  return out;
}
function seal(secret: Buffer, id: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString(
    'base64',
  );
}
function open(value: string, id: string) {
  const data = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]);
}
// Authenticator apps use a 30-second HOTP counter and six decimal digits.
export function otp(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', secret).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
export async function verify(id: string, code: unknown, active = true) {
  const factor = await prisma.secondFactor.findUnique({ where: { id } });
  if (!factor || factor.active !== active || typeof code !== 'string' || !/^\d{6}$/.test(code))
    return false;
  const secret = open(factor.encrypted, id);
  const step = Math.floor(Date.now() / 30000);
  for (const counter of [step, step - 1, step + 1]) {
    if (!timingSafeEqual(Buffer.from(otp(secret, counter)), Buffer.from(code))) continue;
    const result = await prisma.secondFactor.updateMany({
      where: { id, active, encrypted: factor.encrypted, counter: { lt: counter } },
      data: { counter },
    });
    return result.count === 1 ? factor.encrypted : false;
  }
  return false;
}
security.get(
  '/',
  handle(async (_req, res) => {
    const factor = await prisma.secondFactor.findUnique({ where: { id: res.locals.owner.id } });
    res.json({ enabled: !!factor?.active, configured: key.length === 32 });
  }),
);
security.post(
  '/',
  handle(async (req, res) => {
    const { id, role } = res.locals.owner;
    const { password, action, code } = req.body ?? {};
    const account =
      role === 'platform_owner'
        ? await prisma.platformOwner.findUniqueOrThrow({ where: { id } })
        : await prisma.portalMember.findUniqueOrThrow({ where: { id } });
    if (
      typeof password !== 'string' ||
      !account.passwordHash ||
      !(await bcrypt.compare(password, account.passwordHash))
    )
      return res.status(400).json({ error: 'Check the current password.' });
    const version = new Date(Math.max(Date.now(), account.updatedAt.getTime() + 1));
    if (action === 'password' && role !== 'platform_owner') {
      const next = req.body.newPassword;
      if (typeof next !== 'string' || next.length < 14 || Buffer.byteLength(next) > 72)
        return res.status(400).json({ error: 'Use at least 14 characters and at most 72 bytes.' });
      await prisma.portalMember.update({
        where: { id, updatedAt: account.updatedAt },
        data: { passwordHash: await bcrypt.hash(next, 12), updatedAt: version },
      });
      return res.json({ reauth: true });
    }
    if (key.length !== 32)
      return res.status(503).json({ error: 'Configure PORTAL_MFA_KEY on the admin server.' });
    if (action === 'setup') {
      const secret = randomBytes(20);
      const encrypted = seal(secret, id);
      const backup = randomBytes(16).toString('hex');
      const recovery = await bcrypt.hash(backup, 12);
      await prisma.secondFactor.upsert({
        where: { id, active: false },
        create: { id, encrypted, recovery },
        update: { encrypted, recovery, counter: 0 },
      });
      return res.json({ secret: base32(secret), backup });
    }
    if (!['enable', 'disable'].includes(action)) return res.sendStatus(400);
    const encrypted = await verify(id, code, action === 'disable');
    if (!encrypted) return res.status(400).json({ error: 'Enter a fresh authenticator code.' });
    await prisma.$transaction(async (tx) => {
      await tx.secondFactor.update({
        where: { id, encrypted, active: action === 'disable' },
        data: action === 'enable' ? { active: true } : { active: false, recovery: null, encrypted: '' },
      });
      const args = { where: { id, updatedAt: account.updatedAt }, data: { updatedAt: version } };
      if (role === 'platform_owner') await tx.platformOwner.update(args);
      else await tx.portalMember.update(args);
    });
    res.json({ reauth: true });
  }),
);

export async function recover(id: string, code: string, owner: boolean, updatedAt: Date) {
  const factor = await prisma.secondFactor.findUnique({ where: { id } });
  if (
    !factor?.active ||
    !factor.recovery ||
    !(await bcrypt.compare(code.toLowerCase(), factor.recovery))
  )
    return false;
  return prisma.$transaction(async (tx) => {
    const changed = await tx.secondFactor.updateMany({
      where: { id, active: true, recovery: factor.recovery },
      data: { active: false, recovery: null, encrypted: '' },
    });
    if (!changed.count) return false;
    const args = {
      where: { id, updatedAt },
      data: { updatedAt: new Date(Math.max(Date.now(), updatedAt.getTime() + 1)) },
    };
    if (owner) await tx.platformOwner.update(args);
    else await tx.portalMember.update(args);
    return true;
  });
}
