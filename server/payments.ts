import crypto from 'crypto';
import type {
  DatabaseState,
  PaymentProvider,
  PaymentRecord,
  SubscriptionPlanRecord,
} from './types.ts';
import { logAdminActivity, nowIso, saveDb, uid } from './db.ts';
import { signWebhookPayload, verifyWebhookSignature } from './security.ts';

const SANDBOX_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

export function getWebhookSecret(provider: PaymentProvider): string {
  if (provider === 'stripe' && process.env.STRIPE_WEBHOOK_SECRET) {
    return process.env.STRIPE_WEBHOOK_SECRET;
  }
  if (provider === 'razorpay' && process.env.RAZORPAY_WEBHOOK_SECRET) {
    return process.env.RAZORPAY_WEBHOOK_SECRET;
  }
  return SANDBOX_WEBHOOK_SECRET;
}

export interface CheckoutOrderResult {
  payment: PaymentRecord;
  providerMode: 'test' | 'live';
  checkoutInstructions: string;
}

/**
 * Payment-provider abstraction supporting Stripe and Razorpay.
 * Creates a server-side PENDING payment record; NEVER activates subscription here.
 * Subscriptions activate strictly after a HMAC-verified webhook event.
 */
export function createCheckoutOrder(
  state: DatabaseState,
  userId: string,
  plan: SubscriptionPlanRecord,
  provider: PaymentProvider,
): CheckoutOrderResult {
  const gateway = state.payment_gateways.find((g) => g.provider === provider);
  if (!gateway || !gateway.enabled) {
    throw new Error(`${provider === 'stripe' ? 'Stripe' : 'Razorpay'} is currently disabled by the administrator.`);
  }
  if (plan.billingCycle === 'free' || plan.priceCents <= 0) {
    throw new Error('Paid checkout is only required for paid subscription plans.');
  }

  const now = nowIso();
  const payment: PaymentRecord = {
    id: uid('pay'),
    userId,
    subscriptionId: null,
    planId: plan.id,
    provider,
    providerOrderId: `${provider === 'stripe' ? 'cs' : 'order'}_${crypto.randomBytes(8).toString('hex')}`,
    providerPaymentId: null,
    amountCents: plan.priceCents,
    currency: plan.currency,
    status: 'pending',
    mode: gateway.mode,
    description: `${plan.name} (${plan.billingCycle})`,
    createdAt: now,
    updatedAt: now,
  };
  state.payments.unshift(payment);
  saveDb(state);

  const checkoutInstructions =
    gateway.mode === 'test'
      ? `Sandbox ${provider === 'stripe' ? 'Stripe' : 'Razorpay'} checkout order created. Complete payment verification to trigger the signed webhook.`
      : `Live ${provider === 'stripe' ? 'Stripe' : 'Razorpay'} order created. Waiting for provider webhook confirmation.`;

  return { payment, providerMode: gateway.mode, checkoutInstructions };
}

/**
 * For sandbox/test mode ONLY: simulates the external provider dispatching a signed webhook
 * so the exact same HMAC verification & activation pipeline executes end-to-end.
 */
export function dispatchTestSignedWebhook(
  state: DatabaseState,
  paymentId: string,
  outcome: 'payment.succeeded' | 'payment.failed',
): { rawBody: string; signature: string; provider: PaymentProvider } {
  const payment = state.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error('Payment order not found.');
  if (payment.mode !== 'test') {
    throw new Error('Test webhook dispatch is only permitted in test mode.');
  }
  const eventPayload = {
    eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
    eventType: outcome,
    paymentId: payment.id,
    providerOrderId: payment.providerOrderId,
    providerPaymentId: `${payment.provider === 'stripe' ? 'pi' : 'pay'}_${crypto.randomBytes(6).toString('hex')}`,
    amountCents: payment.amountCents,
    currency: payment.currency,
    occurredAt: nowIso(),
  };
  const rawBody = JSON.stringify(eventPayload);
  const signature = signWebhookPayload(rawBody, getWebhookSecret(payment.provider));
  return { rawBody, signature, provider: payment.provider };
}

/**
 * Verifies the incoming HMAC-SHA256 webhook signature and activates the subscription
 * atomically ONLY when signature verification passes.
 */
export function processVerifiedWebhook(
  state: DatabaseState,
  provider: PaymentProvider,
  rawBody: string,
  signature: string,
): { ok: boolean; status: number; message: string; subscriptionId?: string } {
  const secret = getWebhookSecret(provider);
  const valid = verifyWebhookSignature(rawBody, signature, secret);
  if (!valid) {
    state.payment_webhooks.unshift({
      id: uid('wh'),
      provider,
      eventId: 'unverified',
      eventType: 'signature_rejected',
      signatureVerified: false,
      payloadSummary: 'Rejected due to invalid HMAC signature.',
      processed: false,
      receivedAt: nowIso(),
    });
    logAdminActivity(state, 'webhook', 'security', 'Webhook signature rejected', provider, 'Invalid HMAC signature blocked.');
    saveDb(state);
    return { ok: false, status: 401, message: 'Invalid webhook signature.' };
  }

  let event: {
    eventId?: string;
    eventType?: string;
    paymentId?: string;
    providerOrderId?: string;
    providerPaymentId?: string;
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, message: 'Malformed webhook payload.' };
  }

  const eventId = event.eventId || uid('evt');
  const duplicate = state.payment_webhooks.find((w) => w.eventId === eventId && w.processed);
  if (duplicate) {
    return { ok: true, status: 200, message: 'Duplicate webhook ignored (idempotent).' };
  }

  const payment = state.payments.find(
    (p) =>
      p.provider === provider &&
      ((event.paymentId && p.id === event.paymentId) ||
        (event.providerOrderId && p.providerOrderId === event.providerOrderId)),
  );
  if (!payment) {
    state.payment_webhooks.unshift({
      id: uid('wh'),
      provider,
      eventId,
      eventType: event.eventType || 'unknown',
      signatureVerified: true,
      payloadSummary: `No matching payment for ${event.providerOrderId || event.paymentId}`,
      processed: false,
      receivedAt: nowIso(),
    });
    saveDb(state);
    return { ok: false, status: 404, message: 'Payment record not found.' };
  }

  const now = new Date();
  const nowStr = now.toISOString();

  if (event.eventType === 'payment.failed') {
    payment.status = 'failed';
    payment.updatedAt = nowStr;
    state.payment_webhooks.unshift({
      id: uid('wh'),
      provider,
      eventId,
      eventType: 'payment.failed',
      signatureVerified: true,
      payloadSummary: `Payment ${payment.id} marked failed.`,
      processed: true,
      receivedAt: nowStr,
    });
    logAdminActivity(state, 'webhook', 'payment', 'Payment failed', payment.id, `Provider ${provider} reported failure.`);
    saveDb(state);
    return { ok: true, status: 200, message: 'Payment marked failed.' };
  }

  if (event.eventType === 'payment.succeeded') {
    const plan = state.subscription_plans.find((pl) => pl.id === payment.planId);
    if (!plan) {
      return { ok: false, status: 400, message: 'Associated subscription plan not found.' };
    }

    const durationDays = plan.billingCycle === 'annual' ? 365 : 30;
    const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    let sub = state.subscriptions.find((s) => s.userId === payment.userId);
    if (sub) {
      sub.planId = plan.id;
      sub.planCode = plan.code;
      sub.provider = provider;
      sub.status = 'active';
      sub.startDate = nowStr;
      sub.expiryDate = expiryDate;
      sub.renewalDate = expiryDate;
      sub.autoRenew = true;
      sub.updatedAt = nowStr;
    } else {
      sub = {
        id: uid('sub'),
        userId: payment.userId,
        planId: plan.id,
        planCode: plan.code,
        provider,
        status: 'active',
        startDate: nowStr,
        expiryDate,
        renewalDate: expiryDate,
        autoRenew: true,
        updatedAt: nowStr,
      };
      state.subscriptions.push(sub);
    }

    payment.status = 'successful';
    payment.providerPaymentId = event.providerPaymentId || `${provider}_ok_${crypto.randomBytes(4).toString('hex')}`;
    payment.subscriptionId = sub.id;
    payment.updatedAt = nowStr;

    const invCount = state.invoices.length + 1001;
    state.invoices.unshift({
      id: uid('inv'),
      invoiceNumber: `LNK-${now.getUTCFullYear()}-${invCount}`,
      userId: payment.userId,
      paymentId: payment.id,
      planName: plan.name,
      amountCents: payment.amountCents,
      currency: payment.currency,
      status: 'successful',
      issuedAt: nowStr,
    });

    state.payment_webhooks.unshift({
      id: uid('wh'),
      provider,
      eventId,
      eventType: 'payment.succeeded',
      signatureVerified: true,
      payloadSummary: `Activated ${plan.name} for user ${payment.userId}.`,
      processed: true,
      receivedAt: nowStr,
    });

    logAdminActivity(
      state,
      'webhook',
      'subscription',
      'Subscription activated',
      sub.id,
      `Verified ${provider} payment ${payment.id} activated ${plan.name}.`,
    );

    saveDb(state);
    return { ok: true, status: 200, message: 'Subscription activated via verified webhook.', subscriptionId: sub.id };
  }

  return { ok: true, status: 200, message: 'Unhandled event acknowledged.' };
}
