import { Prisma } from '@prisma/client';
import prisma from './prisma';
export class Invalid extends Error {}
export const include = {
  payments: { orderBy: { createdAt: 'asc' as const } },
  corrections: { orderBy: { number: 'asc' as const } },
  links: { orderBy: { createdAt: 'desc' as const } },
};
type Detail = Prisma.InvoiceGetPayload<{ include: typeof include }>;
export function totals(i: Detail) {
  const credited = i.corrections
    .filter((c) => c.kind !== 'Reversal')
    .reduce((v, c) => v.plus(c.amount), new Prisma.Decimal(0));
  const collected = i.payments
    .filter((p) => !i.corrections.some((c) => c.paymentId === p.id))
    .reduce((v, p) => v.plus(p.amount), new Prisma.Decimal(0));
  const net = i.amount.minus(credited);
  const remaining = net.minus(collected);
  const checkout = i.links.find((l) => ['Creating', 'Open', 'Review'].includes(l.state));
  return { credited, collected, net, remaining, checkout };
}
export function manual(i: Detail) {
  const summary = totals(i);
  if (summary.checkout)
    throw new Invalid('Close or reconcile the payment link before changing this invoice.');
  return summary;
}
const api = 'https://api.razorpay.com/v1/payment_links';
const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
export const online = Boolean(key && secret && process.env.ENABLE_PAYMENT_LINKS === 'true');
async function provider(path: string, body?: object) {
  if (!online) throw new Invalid('Payment links are disabled.');
  const r = await fetch(api + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (body && [400, 401, 403, 422].includes(r.status))
    throw new Invalid('Provider rejected the link. Check configuration and invoice amount.');
  if (!r.ok) throw new Error('Payment link request failed');
  return r.json() as Promise<{
    id: string;
    reference_id: string;
    amount: number;
    amount_paid: number;
    currency: string;
    status: string;
    short_url: string;
  }>;
}
async function reconcile(id: string, remote: Awaited<ReturnType<typeof provider>>) {
  return prisma.$transaction(
    async (tx) => {
      const link = await tx.checkout.findUniqueOrThrow({ where: { id } });
      if (!['Creating', 'Open', 'Review'].includes(link.state)) return link;
      if (
        !/^plink_[A-Za-z0-9]+$/.test(remote.id) ||
        remote.reference_id !== id ||
        remote.currency !== 'INR' ||
        remote.amount !== link.amount.mul(100).toNumber() ||
        (link.externalId && link.externalId !== remote.id)
      )
        throw new Invalid('Payment link details do not match.');
      let state = 'Review';
      if (remote.status === 'paid' && remote.amount_paid === remote.amount) {
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: link.invoiceId }, include });
        if (!totals(invoice).remaining.eq(link.amount)) throw new Invalid('Review the payment amount.');
        await tx.collection.create({
          data: {
            id,
            invoiceId: invoice.id,
            method: 'Razorpay',
            reference: remote.id,
            paid: new Date(Date.now() + 330 * 60000),
            amount: link.amount,
            ownerId: link.ownerId,
          },
        });
        state = 'Paid';
      } else if (remote.amount_paid === 0) {
        if (remote.status === 'created' && remote.short_url.startsWith('https://')) state = 'Open';
        if (remote.status === 'cancelled' || remote.status === 'expired') state = 'Closed';
      }
      return tx.checkout.update({
        where: { id },
        data: { state, externalId: remote.id, url: state === 'Open' ? remote.short_url : null },
      });
    },
    { isolationLevel: 'Serializable' },
  );
}
export async function createLink(invoiceId: string, ownerId: string) {
  if (!online) throw new Invalid('Payment links are disabled.');
  const link = await prisma.$transaction(
    async (tx) => {
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include });
      const { remaining } = manual(invoice);
      if (remaining.lt(1)) throw new Invalid('At least INR 1 must be outstanding.');
      return tx.checkout.create({ data: { invoiceId, ownerId, amount: remaining, state: 'Creating' } });
    },
    { isolationLevel: 'Serializable' },
  );
  try {
    return await reconcile(
      link.id,
      await provider('', {
        amount: link.amount.mul(100).toNumber(),
        currency: 'INR',
        reference_id: link.id,
        accept_partial: false,
        notify: { sms: false, email: false },
        description: 'Veyho subscription',
      }),
    );
  } catch (error) {
    const rejected = error instanceof Invalid && error.message.startsWith('Provider rejected');
    await prisma.checkout.updateMany({
      where: { id: link.id, state: 'Creating' },
      data: { state: rejected ? 'Closed' : 'Review' },
    });
    if (rejected) throw error;
    throw new Invalid('Could not confirm creation. Refresh and reconcile by reference before retrying.');
  }
}
export async function syncLink(id: string, externalId?: string) {
  const l = await prisma.checkout.findUniqueOrThrow({ where: { id } });
  const ref = l.externalId || externalId;
  if (!ref || !/^plink_[a-zA-Z0-9]+$/.test(ref)) throw new Invalid('Enter the provider link ID.');
  return reconcile(id, await provider('/' + ref));
}
let pending = false;
export function startCollections() {
  if (!online) return;
  setInterval(async () => {
    if (pending) return;
    pending = true;
    try {
      const list = await prisma.checkout.findMany({
        where: { state: 'Open' },
        orderBy: { updatedAt: 'asc' },
        take: 20,
      });
      for (const item of list)
        try {
          await syncLink(item.id);
        } catch {
          console.warn('Payment reconciliation pending', item.id);
        }
    } catch {
      console.warn('Payment service unavailable');
    } finally {
      pending = false;
    }
  }, 60000).unref();
}
