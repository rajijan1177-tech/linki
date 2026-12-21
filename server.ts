import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  getActiveSubscriptionStatus,
  getDb,
  getUserAiUsageThisMonth,
  logAdminActivity,
  nowIso,
  saveDb,
  uid,
} from './server/db.ts';
import {
  ADMIN_COOKIE_NAME,
  USER_COOKIE_NAME,
  checkRateLimit,
  clearAuthCookie,
  extractToken,
  generateOtp,
  hashOtp,
  hashPassword,
  isSafeHttpOrDemoUrl,
  isValidEmail,
  rateLimitMiddleware,
  sanitizeText,
  setAuthCookie,
  signSessionToken,
  timingSafeEqualString,
  verifyCsrfIfCookie,
  verifyOtpHash,
  verifyPassword,
  verifySessionToken,
} from './server/security.ts';
import {
  createCheckoutOrder,
  dispatchTestSignedWebhook,
  processVerifiedWebhook,
} from './server/payments.ts';
import {
  analyzeMissingConnectionsWithAi,
  analyzePageWithAi,
  chatWithAssistantAi,
  extractProfilesFromTextWithAi,
  generatePersonalizedMessageWithAi,
  runTwoWayNetworkMatchWithAi,
  searchWebWithAi,
  structureBusinessProfileWithAi,
} from './server/ai.ts';
import { searchPublicWebApis } from './server/search.ts';
import type {
  BusinessProfileRecord,
  ImportedBusinessProfileRecord,
  MessageStyle,
  PaymentProvider,
  PipelineStage,
  RecommendationRecord,
  UserRecord,
} from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', true);

// Capture raw body for webhook HMAC verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  }),
);

// Helper: sanitize user record for API responses
function publicUser(user: UserRecord) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    emailVerified: user.emailVerified,
    status: user.status,
    role: user.role,
    createdAt: user.createdAt,
  };
}

interface AuthedRequest extends Request {
  user?: UserRecord;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractToken(req, USER_COOKIE_NAME);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (!verifyCsrfIfCookie(req, res, viaCookie)) return;
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'user') {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
    return;
  }
  req.user = user;
  next();
}

function requirePremium(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const db = getDb();
  const subStatus = getActiveSubscriptionStatus(db, req.user.id);
  if (!subStatus.isPremium) {
    res.status(402).json({
      error:
        subStatus.status === 'expired'
          ? 'Your subscription has expired. Normal browsing remains available; renew to unlock AI intelligence.'
          : 'An active Pro subscription is required for AI intelligence features.',
      code: subStatus.status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : 'SUBSCRIPTION_REQUIRED',
      subscriptionStatus: subStatus.status,
    });
    return;
  }
  const usage = getUserAiUsageThisMonth(db, req.user.id);
  if (subStatus.plan && subStatus.plan.aiRequestsLimit > 0 && usage.aiRequests >= subStatus.plan.aiRequestsLimit) {
    res.status(429).json({
      error: `Monthly AI usage limit (${subStatus.plan.aiRequestsLimit}) reached for your current plan.`,
      code: 'AI_LIMIT_REACHED',
    });
    return;
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractToken(req, ADMIN_COOKIE_NAME);
  if (!token) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (!verifyCsrfIfCookie(req, res, viaCookie)) return;
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(401).json({ error: 'Administrator session expired or invalid.' });
    return;
  }
  next();
}

// ==================================================
// HEALTH & PUBLIC CONFIG
// ==================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'linki' });
});

app.get('/api/plans', (_req, res) => {
  const db = getDb();
  const plans = db.subscription_plans.filter((p) => p.isActive);
  const gateways = db.payment_gateways.map((g) => ({
    provider: g.provider,
    mode: g.mode,
    enabled: g.enabled,
  }));
  res.json({ plans, gateways });
});

// ==================================================
// AUTHENTICATION & EMAIL OTP
// ==================================================
app.post('/api/auth/register', rateLimitMiddleware(15, 60_000, 'reg'), (req, res) => {
  const fullName = sanitizeText(req.body?.fullName, 120);
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'Password and confirm password do not match.' });
    return;
  }

  const db = getDb();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const otp = generateOtp();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  // Remove older unverified registration OTPs for this email
  db.email_verifications = db.email_verifications.filter(
    (v) => !(v.email === email && v.purpose === 'registration' && !v.verified),
  );

  db.email_verifications.unshift({
    id: uid('otp'),
    email,
    fullName,
    passwordHash: hashPassword(password),
    purpose: 'registration',
    otpHash: hashOtp(email, otp),
    expiresAt,
    attempts: 0,
    maxAttempts: 5,
    verified: false,
    lastSentAt: now,
    createdAt: now,
  });
  saveDb(db);

  const hasLiveEmail = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim());
  res.json({
    ok: true,
    email,
    expiresAt,
    deliveryMode: hasLiveEmail ? 'email' : 'sandbox',
    sandboxOtp: hasLiveEmail ? undefined : otp,
    message: hasLiveEmail
      ? 'A 6-digit verification code has been sent to your email.'
      : 'Verification code generated in Sandbox Mail mode (configure RESEND_API_KEY for live email delivery).',
  });
});

app.post('/api/auth/resend-otp', rateLimitMiddleware(10, 60_000, 'resend'), (req, res) => {
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  const purpose = req.body?.purpose === 'password_reset' ? 'password_reset' : 'registration';
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Valid email address required.' });
    return;
  }
  const db = getDb();
  const record = db.email_verifications.find(
    (v) => v.email === email && v.purpose === purpose && !v.verified,
  );
  if (!record) {
    res.status(404).json({ error: 'No pending verification found for this email.' });
    return;
  }
  const elapsedMs = Date.now() - new Date(record.lastSentAt).getTime();
  if (elapsedMs < 15_000) {
    res.status(429).json({ error: `Please wait ${Math.ceil((15_000 - elapsedMs) / 1000)}s before resending.` });
    return;
  }

  const otp = generateOtp();
  record.otpHash = hashOtp(email, otp);
  record.expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  record.attempts = 0;
  record.lastSentAt = nowIso();
  saveDb(db);

  const hasLiveEmail = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim());
  res.json({
    ok: true,
    expiresAt: record.expiresAt,
    deliveryMode: hasLiveEmail ? 'email' : 'sandbox',
    sandboxOtp: hasLiveEmail ? undefined : otp,
    message: 'New 6-digit verification code issued.',
  });
});

app.post('/api/auth/verify-otp', rateLimitMiddleware(20, 60_000, 'votp'), (req, res) => {
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  const otp = sanitizeText(req.body?.otp, 6);
  if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: 'Please provide a valid email and 6-digit code.' });
    return;
  }

  const db = getDb();
  const record = db.email_verifications.find(
    (v) => v.email === email && v.purpose === 'registration' && !v.verified,
  );
  if (!record) {
    res.status(404).json({ error: 'No pending registration verification found.' });
    return;
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
    return;
  }
  if (record.attempts >= record.maxAttempts) {
    res.status(429).json({ error: 'Too many invalid attempts. Please resend a new code.' });
    return;
  }
  record.attempts += 1;
  if (!verifyOtpHash(email, otp, record.otpHash)) {
    saveDb(db);
    res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
    return;
  }

  if (db.users.some((u) => u.email === email)) {
    record.verified = true;
    saveDb(db);
    res.status(409).json({ error: 'Account already exists. Please sign in.' });
    return;
  }

  const now = nowIso();
  record.verified = true;
  const user: UserRecord = {
    id: uid('usr'),
    fullName: record.fullName,
    email,
    passwordHash: record.passwordHash,
    emailVerified: true,
    status: 'active',
    role: 'user',
    createdAt: now,
    updatedAt: now,
  };
  db.users.push(user);

  db.user_profiles.push({
    id: uid('uprof'),
    userId: user.id,
    theme: 'light',
    defaultSearchEngine: 'https://www.google.com/search?q=',
    timezone: 'UTC',
    onboardingComplete: false,
    updatedAt: now,
  });

  // Create empty business profile shell ready for user input
  db.business_profiles.push({
    id: uid('bp'),
    userId: user.id,
    name: user.fullName,
    companyName: '',
    businessCategory: '',
    industry: '',
    products: '',
    services: '',
    description: '',
    targetCustomers: '',
    idealCustomerProfile: '',
    customerProblemsSolved: '',
    geographicServiceArea: '',
    businessObjectives: '',
    preferredReferrals: '',
    requiredIntroductions: '',
    partnershipRequirements: '',
    structuredRepresentation: null,
    updatedAt: now,
  });

  const freePlan = db.subscription_plans.find((p) => p.code === 'free');
  if (freePlan) {
    db.subscriptions.push({
      id: uid('sub'),
      userId: user.id,
      planId: freePlan.id,
      planCode: freePlan.code,
      provider: 'none',
      status: 'free',
      startDate: now,
      expiryDate: null,
      renewalDate: null,
      autoRenew: false,
      updatedAt: now,
    });
  }

  // Record baseline consent preferences
  const defaultConsents = [
    'terms_of_service',
    'privacy_policy',
    'ai_profile_processing',
    'authorised_sources_only',
  ] as const;
  for (const key of defaultConsents) {
    db.user_consents.push({
      id: uid('cns'),
      userId: user.id,
      consentKey: key,
      granted: true,
      updatedAt: now,
    });
  }

  logAdminActivity(db, user.email, 'auth', 'User registered & verified', user.id, 'Completed 6-digit email OTP verification.');
  saveDb(db);

  const token = signSessionToken({ sub: user.id, role: 'user', email: user.email });
  setAuthCookie(res, USER_COOKIE_NAME, token);
  res.json({
    ok: true,
    token,
    user: publicUser(user),
    redirectTo: 'subscription',
  });
});

app.post('/api/auth/login', rateLimitMiddleware(20, 60_000, 'login'), (req, res) => {
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!isValidEmail(email) || !password) {
    res.status(400).json({ error: 'Please enter your email and password.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'This account is currently suspended.' });
    return;
  }
  const token = signSessionToken({ sub: user.id, role: 'user', email: user.email });
  setAuthCookie(res, USER_COOKIE_NAME, token);
  res.json({ ok: true, token, user: publicUser(user) });
});

app.post('/api/auth/logout', (_req, res) => {
  clearAuthCookie(res, USER_COOKIE_NAME);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', rateLimitMiddleware(10, 60_000, 'forgot'), (req, res) => {
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    res.json({
      ok: true,
      message: 'If an account matches this email, a 6-digit password reset code has been issued.',
    });
    return;
  }
  const otp = generateOtp();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.email_verifications = db.email_verifications.filter(
    (v) => !(v.email === email && v.purpose === 'password_reset' && !v.verified),
  );
  db.email_verifications.unshift({
    id: uid('otp'),
    email,
    fullName: user.fullName,
    passwordHash: '',
    purpose: 'password_reset',
    otpHash: hashOtp(email, otp),
    expiresAt,
    attempts: 0,
    maxAttempts: 5,
    verified: false,
    lastSentAt: now,
    createdAt: now,
  });
  saveDb(db);

  const hasLiveEmail = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim());
  res.json({
    ok: true,
    expiresAt,
    deliveryMode: hasLiveEmail ? 'email' : 'sandbox',
    sandboxOtp: hasLiveEmail ? undefined : otp,
    message: 'If an account matches this email, a 6-digit password reset code has been issued.',
  });
});

app.post('/api/auth/reset-password', rateLimitMiddleware(15, 60_000, 'reset'), (req, res) => {
  const email = sanitizeText(req.body?.email, 200).toLowerCase();
  const otp = sanitizeText(req.body?.otp, 6);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!isValidEmail(email) || !/^\d{6}$/.test(otp) || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid email, 6-digit code, and 8+ character password are required.' });
    return;
  }
  const db = getDb();
  const record = db.email_verifications.find(
    (v) => v.email === email && v.purpose === 'password_reset' && !v.verified,
  );
  if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Reset code is invalid or expired.' });
    return;
  }
  if (record.attempts >= record.maxAttempts) {
    res.status(429).json({ error: 'Too many invalid attempts.' });
    return;
  }
  record.attempts += 1;
  if (!verifyOtpHash(email, otp, record.otpHash)) {
    saveDb(db);
    res.status(400).json({ error: 'Incorrect 6-digit reset code.' });
    return;
  }
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = nowIso();
  record.verified = true;
  logAdminActivity(db, user.email, 'auth', 'Password reset completed', user.id, 'User reset password via verified OTP.');
  saveDb(db);
  res.json({ ok: true, message: 'Password updated. You can now sign in.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.user!;
  const userProfile = db.user_profiles.find((p) => p.userId === user.id) || null;
  const businessProfile = db.business_profiles.find((p) => p.userId === user.id) || null;
  const subStatus = getActiveSubscriptionStatus(db, user.id);
  const aiUsage = getUserAiUsageThisMonth(db, user.id);
  const recommendationsCount = db.recommendations.filter((r) => r.userId === user.id).length;
  const savedCount = db.saved_connections.filter((s) => s.userId === user.id).length;
  const pendingFollowUps = db.follow_up_reminders.filter((r) => r.userId === user.id && !r.completed).length;

  res.json({
    user: publicUser(user),
    userProfile,
    businessProfile,
    subscription: subStatus,
    aiUsage,
    stats: {
      recommendationsCount,
      savedCount,
      pendingFollowUps,
    },
  });
});

app.get('/api/auth/export', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const bundle = {
    exportedAt: nowIso(),
    account: publicUser(req.user!),
    businessProfile: db.business_profiles.find((p) => p.userId === userId) || null,
    importedProfiles: db.imported_business_profiles.filter((p) => p.userId === userId),
    recommendations: db.recommendations.filter((r) => r.userId === userId),
    savedConnections: db.saved_connections.filter((s) => s.userId === userId),
    pipeline: db.connection_pipeline.filter((p) => p.userId === userId),
    followUps: db.follow_up_reminders.filter((r) => r.userId === userId),
    subscriptions: db.subscriptions.filter((s) => s.userId === userId),
    payments: db.payments.filter((p) => p.userId === userId),
    invoices: db.invoices.filter((i) => i.userId === userId),
    consents: db.user_consents.filter((c) => c.userId === userId),
  };
  res.setHeader('Content-Disposition', 'attachment; filename="linki-export.json"');
  res.json(bundle);
});

app.delete('/api/auth/account', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const email = req.user!.email;
  db.users = db.users.filter((u) => u.id !== userId);
  db.user_profiles = db.user_profiles.filter((p) => p.userId !== userId);
  db.business_profiles = db.business_profiles.filter((p) => p.userId !== userId);
  db.subscriptions = db.subscriptions.filter((s) => s.userId !== userId);
  db.imported_business_profiles = db.imported_business_profiles.filter((p) => p.userId !== userId);
  db.recommendations = db.recommendations.filter((r) => r.userId !== userId);
  db.saved_connections = db.saved_connections.filter((s) => s.userId !== userId);
  db.connection_pipeline = db.connection_pipeline.filter((p) => p.userId !== userId);
  db.follow_up_reminders = db.follow_up_reminders.filter((r) => r.userId !== userId);
  db.ai_conversations = db.ai_conversations.filter((c) => c.userId !== userId);
  db.ai_messages = db.ai_messages.filter((m) => m.userId !== userId);
  db.user_consents = db.user_consents.filter((c) => c.userId !== userId);
  db.integration_consents = db.integration_consents.filter((c) => c.userId !== userId);
  delete db.missing_connections[userId];
  logAdminActivity(db, email, 'user', 'Account deleted', userId, 'User initiated permanent account deletion.');
  saveDb(db);
  clearAuthCookie(res, USER_COOKIE_NAME);
  res.json({ ok: true });
});

// ==================================================
// USER PROFILE, BUSINESS PROFILE, CONSENTS, DIRECTORIES
// ==================================================
app.put('/api/user/profile', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  let profile = db.user_profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = {
      id: uid('uprof'),
      userId,
      theme: 'light',
      defaultSearchEngine: 'https://www.google.com/search?q=',
      timezone: 'UTC',
      onboardingComplete: true,
      updatedAt: nowIso(),
    };
    db.user_profiles.push(profile);
  }
  if (req.body?.theme === 'light' || req.body?.theme === 'dark') {
    profile.theme = req.body.theme;
  }
  if (typeof req.body?.defaultSearchEngine === 'string' && isSafeHttpOrDemoUrl(req.body.defaultSearchEngine)) {
    profile.defaultSearchEngine = req.body.defaultSearchEngine;
  }
  if (typeof req.body?.timezone === 'string') {
    profile.timezone = sanitizeText(req.body.timezone, 64) || 'UTC';
  }
  profile.updatedAt = nowIso();
  saveDb(db);
  res.json({ userProfile: profile });
});

app.get('/api/business-profile', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const bp = db.business_profiles.find((p) => p.userId === req.user!.id) || null;
  res.json({ businessProfile: bp });
});

app.put('/api/business-profile', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  let bp = db.business_profiles.find((p) => p.userId === userId);
  const now = nowIso();
  if (!bp) {
    bp = {
      id: uid('bp'),
      userId,
      name: req.user!.fullName,
      companyName: '',
      businessCategory: '',
      industry: '',
      products: '',
      services: '',
      description: '',
      targetCustomers: '',
      idealCustomerProfile: '',
      customerProblemsSolved: '',
      geographicServiceArea: '',
      businessObjectives: '',
      preferredReferrals: '',
      requiredIntroductions: '',
      partnershipRequirements: '',
      structuredRepresentation: null,
      updatedAt: now,
    };
    db.business_profiles.push(bp);
  }

  const fields: Array<keyof BusinessProfileRecord> = [
    'name',
    'companyName',
    'businessCategory',
    'industry',
    'products',
    'services',
    'description',
    'targetCustomers',
    'idealCustomerProfile',
    'customerProblemsSolved',
    'geographicServiceArea',
    'businessObjectives',
    'preferredReferrals',
    'requiredIntroductions',
    'partnershipRequirements',
  ];
  for (const field of fields) {
    if (req.body?.[field] !== undefined) {
      (bp as unknown as Record<string, string>)[field] = sanitizeText(req.body[field], 1500);
    }
  }
  bp.updatedAt = now;
  const up = db.user_profiles.find((p) => p.userId === userId);
  if (up && bp.companyName && bp.businessCategory) up.onboardingComplete = true;
  saveDb(db);
  res.json({ businessProfile: bp });
});

app.get('/api/consents', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userConsents = db.user_consents.filter((c) => c.userId === req.user!.id);
  const integrations = db.website_integrations.map((int) => {
    const ic = db.integration_consents.find((x) => x.userId === req.user!.id && x.integrationId === int.id);
    return { ...int, userConsented: ic ? ic.consented : int.adapterType === 'demo_sandbox' };
  });
  res.json({ userConsents, integrations });
});

app.put('/api/consents', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  if (req.body?.integrationId) {
    const intId = sanitizeText(req.body.integrationId, 80);
    const consented = Boolean(req.body.consented);
    const integration = db.website_integrations.find((i) => i.id === intId);
    if (!integration) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }
    let ic = db.integration_consents.find((x) => x.userId === userId && x.integrationId === intId);
    if (ic) {
      ic.consented = consented;
      ic.updatedAt = nowIso();
    } else {
      ic = {
        id: uid('ic'),
        userId,
        integrationId: intId,
        consented,
        scopeSummary: integration.permissions.join(', '),
        updatedAt: nowIso(),
      };
      db.integration_consents.push(ic);
    }
    saveDb(db);
    res.json({ ok: true, integrationConsent: ic });
    return;
  }

  const key = req.body?.consentKey;
  const validKeys = ['terms_of_service', 'privacy_policy', 'ai_profile_processing', 'authorised_sources_only'];
  if (!validKeys.includes(key)) {
    res.status(400).json({ error: 'Invalid consent key.' });
    return;
  }
  let record = db.user_consents.find((c) => c.userId === userId && c.consentKey === key);
  if (record) {
    record.granted = Boolean(req.body.granted);
    record.updatedAt = nowIso();
  } else {
    record = { id: uid('cns'), userId, consentKey: key, granted: Boolean(req.body.granted), updatedAt: nowIso() };
    db.user_consents.push(record);
  }
  saveDb(db);
  res.json({ ok: true, consent: record });
});

app.get('/api/directories', (req: AuthedRequest, res) => {
  const db = getDb();
  const { token } = extractToken(req, USER_COOKIE_NAME);
  const payload = token ? verifySessionToken(token) : null;
  const userId = payload?.role === 'user' ? payload.sub : null;

  const profiles = db.imported_business_profiles.filter(
    (p) => p.userId === null || (userId && p.userId === userId),
  );
  const sources = db.authorised_data_sources.map((s) => ({
    ...s,
    profileCount: profiles.filter((p) => p.sourceId === s.id).length,
  }));
  res.json({ sources, profiles });
});

app.get('/api/search', rateLimitMiddleware(30, 60_000, 'search'), async (req, res) => {
  const rawQuery = typeof req.query?.q === 'string' ? req.query.q : '';
  const query = sanitizeText(rawQuery, 240);
  const mode = req.query?.mode === 'ai' ? 'ai' : 'web';
  if (!query || query.length < 2) {
    res.status(400).json({ error: 'Please enter at least 2 characters to search.' });
    return;
  }

  const db = getDb();
  const { token } = extractToken(req, USER_COOKIE_NAME);
  const payload = token ? verifySessionToken(token) : null;
  const userId = payload?.role === 'user' ? payload.sub : null;

  // Match authorised workspace profiles (public demo records + signed-in user's own imports)
  const terms = query
    .toLowerCase()
    .replace(/site:\S+/gi, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const localMatches = db.imported_business_profiles
    .filter((p) => p.userId === null || (userId && p.userId === userId))
    .filter((p) => {
      if (terms.length === 0) return false;
      const haystack = [
        p.memberName,
        p.companyName,
        p.roleTitle,
        p.businessCategory,
        p.industry,
        p.location,
        p.products,
        p.services,
        p.description,
      ]
        .join(' ')
        .toLowerCase();
      return terms.some((t) => haystack.includes(t));
    })
    .slice(0, 6);

  if (mode === 'ai') {
    try {
      const aiResult = await searchWebWithAi(db, userId, query);
      res.json({
        ...aiResult,
        provider: 'ai_grounded',
        summarySource: 'Gemini Search Grounding',
        summaryUrl: null,
        results: aiResult.results.map((r) => ({ ...r, snippet: '', source: 'Web' })),
        workspaceMatches: localMatches,
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'AI web search failed.';
      const isQuota = /429|quota|rate limit|RESOURCE_EXHAUSTED/i.test(rawMessage);
      res.status(isQuota ? 429 : 502).json({
        error: isQuota
          ? 'AI Search Grounding quota has been reached for your current Gemini API key. Standard direct web search below remains unlimited and free.'
          : rawMessage,
        code: isQuota ? 'AI_QUOTA_EXCEEDED' : 'AI_SEARCH_FAILED',
        query,
        workspaceMatches: localMatches,
      });
    }
    return;
  }

  try {
    const publicResult = await searchPublicWebApis(query);
    res.json({
      ...publicResult,
      workspaceMatches: localMatches,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'In-app web search failed.';
    res.status(502).json({
      error: message,
      query,
      workspaceMatches: localMatches,
    });
  }
});

app.post('/api/profiles/import', requireAuth, (req: AuthedRequest, res) => {
  const memberName = sanitizeText(req.body?.memberName, 120);
  const companyName = sanitizeText(req.body?.companyName, 160);
  const businessCategory = sanitizeText(req.body?.businessCategory, 120);
  const industry = sanitizeText(req.body?.industry, 120);
  const verifiedProfileUrl = sanitizeText(req.body?.verifiedProfileUrl, 500) || 'demo://manual-import';

  if (!memberName || !companyName || !businessCategory) {
    res.status(400).json({ error: 'Member name, company name, and business category are required.' });
    return;
  }
  if (!isSafeHttpOrDemoUrl(verifiedProfileUrl)) {
    res.status(400).json({ error: 'Please provide a valid http(s) profile URL.' });
    return;
  }

  const db = getDb();
  const profile: ImportedBusinessProfileRecord = {
    id: uid('prof'),
    userId: req.user!.id,
    sourceId: 'src_user_supplied',
    isDemonstration: false,
    memberName,
    avatarUrl: null,
    companyName,
    roleTitle: sanitizeText(req.body?.roleTitle, 120) || 'Business Contact',
    businessCategory,
    industry: industry || businessCategory,
    location: sanitizeText(req.body?.location, 120) || 'Not specified',
    products: sanitizeText(req.body?.products, 500),
    services: sanitizeText(req.body?.services, 500),
    description: sanitizeText(req.body?.description, 1000),
    targetCustomers: sanitizeText(req.body?.targetCustomers, 500),
    referralNeeds: sanitizeText(req.body?.referralNeeds, 500),
    verifiedProfileUrl,
    websiteUrl: sanitizeText(req.body?.websiteUrl, 500) || verifiedProfileUrl,
    createdAt: nowIso(),
  };
  db.imported_business_profiles.unshift(profile);
  saveDb(db);
  res.status(201).json({ profile });
});

app.post('/api/ai/extract-profiles', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
  if (rawText.trim().length < 20) {
    res.status(400).json({ error: 'Please paste at least a short profile bio or directory snippet.' });
    return;
  }
  const db = getDb();
  try {
    const profiles = await extractProfilesFromTextWithAi(db, req.user!.id, rawText);
    res.json({ profiles });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Profile extraction failed.' });
  }
});

app.post('/api/profiles/import-batch', requireAuth, (req: AuthedRequest, res) => {
  const items = Array.isArray(req.body?.profiles) ? req.body.profiles : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'No profiles provided to import.' });
    return;
  }
  if (items.length > 50) {
    res.status(400).json({ error: 'Please import up to 50 profiles per batch.' });
    return;
  }

  const db = getDb();
  const created: ImportedBusinessProfileRecord[] = [];
  let skipped = 0;

  for (const raw of items) {
    const memberName = sanitizeText(raw?.memberName, 120);
    const companyName = sanitizeText(raw?.companyName, 160);
    const businessCategory = sanitizeText(raw?.businessCategory, 120) || sanitizeText(raw?.industry, 120);
    if (!memberName || !companyName || !businessCategory) {
      skipped += 1;
      continue;
    }
    const candidateUrl = sanitizeText(raw?.verifiedProfileUrl, 500);
    const verifiedProfileUrl = candidateUrl && isSafeHttpOrDemoUrl(candidateUrl)
      ? candidateUrl
      : 'demo://manual-import';

    const profile: ImportedBusinessProfileRecord = {
      id: uid('prof'),
      userId: req.user!.id,
      sourceId: 'src_user_supplied',
      isDemonstration: false,
      memberName,
      avatarUrl: null,
      companyName,
      roleTitle: sanitizeText(raw?.roleTitle, 120) || 'Business Contact',
      businessCategory,
      industry: sanitizeText(raw?.industry, 120) || businessCategory,
      location: sanitizeText(raw?.location, 120) || 'Not specified',
      products: sanitizeText(raw?.products, 500),
      services: sanitizeText(raw?.services, 500),
      description: sanitizeText(raw?.description, 1000),
      targetCustomers: sanitizeText(raw?.targetCustomers, 500),
      referralNeeds: sanitizeText(raw?.referralNeeds, 500),
      verifiedProfileUrl,
      websiteUrl: verifiedProfileUrl,
      createdAt: nowIso(),
    };
    db.imported_business_profiles.unshift(profile);
    created.push(profile);
  }

  if (created.length === 0) {
    res.status(400).json({ error: 'Every profile needs at least a member name, company name, and category.' });
    return;
  }

  saveDb(db);
  res.status(201).json({ importedCount: created.length, skippedCount: skipped, profiles: created });
});

app.delete('/api/profiles/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const target = db.imported_business_profiles.find(
    (p) => p.id === req.params.id && p.userId === req.user!.id,
  );
  if (!target) {
    res.status(404).json({ error: 'User-supplied profile not found.' });
    return;
  }
  db.imported_business_profiles = db.imported_business_profiles.filter((p) => p.id !== target.id);
  saveDb(db);
  res.json({ ok: true });
});

// ==================================================
// SUBSCRIPTION, BILLING & VERIFIED WEBHOOKS
// ==================================================
app.get('/api/billing/status', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const subStatus = getActiveSubscriptionStatus(db, userId);
  const plans = db.subscription_plans.filter((p) => p.isActive);
  const payments = db.payments.filter((p) => p.userId === userId);
  const invoices = db.invoices.filter((i) => i.userId === userId);
  const gateways = db.payment_gateways.map((g) => ({
    provider: g.provider,
    mode: g.mode,
    enabled: g.enabled,
    webhookConfigured: g.webhookConfigured,
  }));
  const aiUsage = getUserAiUsageThisMonth(db, userId);
  res.json({ subscription: subStatus, plans, payments, invoices, gateways, aiUsage });
});

app.post('/api/billing/checkout', requireAuth, (req: AuthedRequest, res) => {
  const planId = sanitizeText(req.body?.planId, 80);
  const provider: PaymentProvider = req.body?.provider === 'razorpay' ? 'razorpay' : 'stripe';
  const db = getDb();
  const plan = db.subscription_plans.find((p) => p.id === planId && p.isActive);
  if (!plan) {
    res.status(404).json({ error: 'Subscription plan not found.' });
    return;
  }
  try {
    const order = createCheckoutOrder(db, req.user!.id, plan, provider);
    res.status(201).json(order);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start checkout.' });
  }
});

// Sandbox webhook trigger — signs the payload server-side with HMAC and runs the EXACT webhook verifier
app.post('/api/billing/test-webhook', requireAuth, (req: AuthedRequest, res) => {
  const paymentId = sanitizeText(req.body?.paymentId, 80);
  const outcome = req.body?.outcome === 'payment.failed' ? 'payment.failed' : 'payment.succeeded';
  const db = getDb();
  const ownedPayment = db.payments.find((p) => p.id === paymentId && p.userId === req.user!.id);
  if (!ownedPayment) {
    res.status(404).json({ error: 'Payment order not found.' });
    return;
  }
  try {
    const signed = dispatchTestSignedWebhook(db, ownedPayment.id, outcome);
    const result = processVerifiedWebhook(db, signed.provider, signed.rawBody, signed.signature);
    const subStatus = getActiveSubscriptionStatus(db, req.user!.id);
    res.status(result.status).json({ ...result, subscription: subStatus });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook test failed.' });
  }
});

app.post('/api/webhooks/stripe', (req, res) => {
  const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
  const sig = String(req.headers['stripe-signature'] || req.headers['x-webhook-signature'] || '');
  const result = processVerifiedWebhook(getDb(), 'stripe', rawBody, sig);
  res.status(result.status).json(result);
});

app.post('/api/webhooks/razorpay', (req, res) => {
  const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
  const sig = String(req.headers['x-razorpay-signature'] || req.headers['x-webhook-signature'] || '');
  const result = processVerifiedWebhook(getDb(), 'razorpay', rawBody, sig);
  res.status(result.status).json(result);
});

app.post('/api/billing/cancel', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const sub = db.subscriptions.find((s) => s.userId === req.user!.id);
  if (!sub) {
    res.status(404).json({ error: 'No subscription found.' });
    return;
  }
  sub.status = 'cancelled';
  sub.autoRenew = false;
  sub.updatedAt = nowIso();
  logAdminActivity(db, req.user!.email, 'subscription', 'Subscription cancelled', sub.id, 'User cancelled renewal.');
  saveDb(db);
  res.json({ ok: true, subscription: getActiveSubscriptionStatus(db, req.user!.id) });
});

// Sandbox helper strictly to test Acceptance Tests 15-18 (expiry locks AI, keeps browser & data)
app.post('/api/billing/simulate-expiry', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const sub = db.subscriptions.find((s) => s.userId === req.user!.id);
  if (!sub || sub.planCode === 'free') {
    res.status(400).json({ error: 'Activate a Pro subscription first before simulating expiry.' });
    return;
  }
  sub.status = 'expired';
  sub.expiryDate = new Date(Date.now() - 60_000).toISOString();
  sub.autoRenew = false;
  sub.updatedAt = nowIso();
  logAdminActivity(db, req.user!.email, 'subscription', 'Subscription expired (sandbox test)', sub.id, 'Simulated expiry to verify locking behaviour.');
  saveDb(db);
  res.json({ ok: true, subscription: getActiveSubscriptionStatus(db, req.user!.id) });
});

// ==================================================
// PREMIUM AI INTELLIGENCE ROUTES
// ==================================================
app.post('/api/ai/structure-profile', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  const bp = db.business_profiles.find((p) => p.userId === req.user!.id);
  if (!bp || !bp.companyName || !bp.services) {
    res.status(400).json({ error: 'Please complete your company name and services before running AI analysis.' });
    return;
  }
  try {
    const structured = await structureBusinessProfileWithAi(db, req.user!.id, bp);
    bp.structuredRepresentation = structured;
    bp.updatedAt = nowIso();
    saveDb(db);
    res.json({ businessProfile: bp, structured });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'AI profile analysis failed.' });
  }
});

app.post('/api/ai/analyze-page', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.ai_settings.pageAnalysisEnabled) {
    res.status(403).json({ error: 'Page analysis is temporarily disabled by the administrator.' });
    return;
  }
  const pageUrl = sanitizeText(req.body?.url, 1000);
  const pageTitle = sanitizeText(req.body?.title, 240) || 'Current Browser Tab';
  const pageText = sanitizeText(req.body?.content, 8000);
  if (!pageText) {
    res.status(400).json({ error: 'No authorised page content available to analyse.' });
    return;
  }
  const bp = db.business_profiles.find((p) => p.userId === req.user!.id) || null;
  try {
    const analysis = await analyzePageWithAi(db, req.user!.id, bp, pageUrl, pageTitle, pageText);
    res.json({ analysis, analyzedAt: nowIso() });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'AI page analysis failed.' });
  }
});

app.post('/api/ai/analyze-network', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.ai_settings.networkMatchingEnabled) {
    res.status(403).json({ error: 'Network analysis is temporarily disabled by the administrator.' });
    return;
  }
  const userId = req.user!.id;
  const bp = db.business_profiles.find((p) => p.userId === userId);
  if (!bp || !bp.companyName || (!bp.services && !bp.products)) {
    res.status(400).json({
      error: 'Please fill in your company name and products/services in My Business Profile before analysing your network.',
    });
    return;
  }

  const selectedSourceIds: string[] = Array.isArray(req.body?.sourceIds)
    ? req.body.sourceIds.filter((x: unknown) => typeof x === 'string')
    : [];

  const availableProfiles = db.imported_business_profiles.filter((p) => {
    const visibleToUser = p.userId === null || p.userId === userId;
    if (!visibleToUser) return false;
    if (selectedSourceIds.length > 0 && !selectedSourceIds.includes(p.sourceId)) return false;
    return true;
  });

  if (availableProfiles.length === 0) {
    res.status(400).json({ error: 'No authorised profiles available in the selected data sources.' });
    return;
  }

  // Stream real step-by-step progress over SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    sendEvent({
      step: 1,
      percent: 12,
      label: 'Understanding your business profile',
      availableCount: availableProfiles.length,
      analyzedCount: 0,
      foundCount: 0,
    });

    if (!bp.structuredRepresentation) {
      bp.structuredRepresentation = await structureBusinessProfileWithAi(db, userId, bp);
      bp.updatedAt = nowIso();
      saveDb(db);
    }

    sendEvent({
      step: 2,
      percent: 28,
      label: 'Loading authorised network information',
      availableCount: availableProfiles.length,
      analyzedCount: 0,
      foundCount: 0,
    });

    sendEvent({
      step: 3,
      percent: 45,
      label: 'Analysing member business profiles',
      availableCount: availableProfiles.length,
      analyzedCount: availableProfiles.length,
      foundCount: 0,
    });

    const matches = await runTwoWayNetworkMatchWithAi(db, userId, bp, availableProfiles);

    sendEvent({
      step: 4,
      percent: 78,
      label: 'Evaluating business compatibility & referral opportunities',
      availableCount: availableProfiles.length,
      analyzedCount: availableProfiles.length,
      foundCount: matches.length,
    });

    const now = nowIso();
    // Replace previous recommendation snapshot for this user while preserving saved/pipeline links by profileId
    const oldRecIds = new Set(db.recommendations.filter((r) => r.userId === userId).map((r) => r.id));
    db.recommendations = db.recommendations.filter((r) => r.userId !== userId);
    db.recommendation_reasons = db.recommendation_reasons.filter((rr) => !oldRecIds.has(rr.recommendationId));

    const newRecs: RecommendationRecord[] = [];
    for (const m of matches) {
      const profile = availableProfiles.find((p) => p.id === m.profileId);
      if (!profile) continue;
      const source = db.authorised_data_sources.find((s) => s.id === profile.sourceId);
      const recId = uid('rec');
      const rec: RecommendationRecord = {
        id: recId,
        userId,
        profileId: profile.id,
        category: m.category,
        compatibilityScore: m.compatibilityScore,
        confidenceLabel: m.confidenceLabel,
        explanation: m.explanation,
        mutualValueForUser: m.mutualValueForUser,
        mutualValueForMember: m.mutualValueForMember,
        potentialOpportunity: m.potentialOpportunity,
        suggestedApproach: m.suggestedApproach,
        dataSourceLabel: source?.name || 'Authorised Source',
        isDemonstration: profile.isDemonstration,
        activeMessageStyle: 'Professional introduction',
        activeMessage: m.personalizedMessage,
        messageHistory: [
          {
            style: 'Professional introduction',
            content: m.personalizedMessage,
            createdAt: now,
          },
        ],
        analyzedAt: now,
      };
      db.recommendations.push(rec);
      newRecs.push(rec);

      for (const reason of m.reasons) {
        db.recommendation_reasons.push({
          id: uid('rsn'),
          recommendationId: recId,
          factor: reason.factor,
          detail: reason.detail,
          direction: reason.direction,
        });
      }
    }

    sendEvent({
      step: 5,
      percent: 92,
      label: 'Generating personalised messages & preparing recommendations',
      availableCount: availableProfiles.length,
      analyzedCount: availableProfiles.length,
      foundCount: newRecs.length,
    });

    saveDb(db);

    sendEvent({
      step: 6,
      percent: 100,
      done: true,
      label: 'Analysis complete',
      availableCount: availableProfiles.length,
      analyzedCount: availableProfiles.length,
      foundCount: newRecs.length,
      lastAnalyzedAt: now,
    });
    res.end();
  } catch (err) {
    sendEvent({
      error: err instanceof Error ? err.message : 'Network analysis failed. Please try again.',
    });
    res.end();
  }
});

app.post('/api/ai/recommendations/:id/regenerate-message', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.ai_settings.messageGenerationEnabled) {
    res.status(403).json({ error: 'Message generation is temporarily disabled.' });
    return;
  }
  const userId = req.user!.id;
  const rec = db.recommendations.find((r) => r.id === req.params.id && r.userId === userId);
  if (!rec) {
    res.status(404).json({ error: 'Recommendation not found.' });
    return;
  }
  const bp = db.business_profiles.find((p) => p.userId === userId);
  const member = db.imported_business_profiles.find((p) => p.id === rec.profileId);
  if (!bp || !member) {
    res.status(400).json({ error: 'Profile information is incomplete.' });
    return;
  }

  const validStyles: MessageStyle[] = [
    'Friendly introduction',
    'Professional introduction',
    'Business collaboration',
    'Referral opportunity',
    'One-to-one meeting request',
    'Short connection request',
    'Strategic partnership',
  ];
  const style: MessageStyle = validStyles.includes(req.body?.style)
    ? req.body.style
    : 'Professional introduction';

  try {
    const message = await generatePersonalizedMessageWithAi(
      db,
      userId,
      bp,
      member,
      style,
      rec.potentialOpportunity,
    );
    rec.activeMessageStyle = style;
    rec.activeMessage = message;
    rec.messageHistory.unshift({ style, content: message, createdAt: nowIso() });
    if (rec.messageHistory.length > 10) rec.messageHistory = rec.messageHistory.slice(0, 10);
    saveDb(db);
    res.json({ recommendation: rec });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Message generation failed.' });
  }
});

app.get('/api/missing-connections', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const data = db.missing_connections[req.user!.id] || null;
  res.json({ missingConnections: data });
});

app.post('/api/ai/missing-connections', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.ai_settings.missingConnectionsEnabled) {
    res.status(403).json({ error: 'Missing Connections analysis is temporarily disabled.' });
    return;
  }
  const userId = req.user!.id;
  const bp = db.business_profiles.find((p) => p.userId === userId);
  if (!bp || !bp.companyName) {
    res.status(400).json({ error: 'Complete your business profile first.' });
    return;
  }
  const profiles = db.imported_business_profiles.filter((p) => p.userId === null || p.userId === userId);
  try {
    const items = await analyzeMissingConnectionsWithAi(db, userId, bp, profiles);
    const payload = { items, generatedAt: nowIso() };
    db.missing_connections[userId] = payload;
    saveDb(db);
    res.json({ missingConnections: payload });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to analyse missing connections.' });
  }
});

app.get('/api/ai/conversations', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const conversations = db.ai_conversations.filter((c) => c.userId === req.user!.id);
  res.json({ conversations });
});

app.get('/api/ai/conversations/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const conv = db.ai_conversations.find((c) => c.id === req.params.id && c.userId === req.user!.id);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const messages = db.ai_messages.filter((m) => m.conversationId === conv.id && m.userId === req.user!.id);
  res.json({ conversation: conv, messages });
});

app.post('/api/ai/chat', requireAuth, requirePremium, async (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const message = sanitizeText(req.body?.message, 2000);
  if (!message) {
    res.status(400).json({ error: 'Please enter a question.' });
    return;
  }
  const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId : null;
  const pageContext = req.body?.pageContext && typeof req.body.pageContext === 'object' ? req.body.pageContext : null;

  let conv = conversationId
    ? db.ai_conversations.find((c) => c.id === conversationId && c.userId === userId)
    : null;
  const now = nowIso();
  if (!conv) {
    conv = {
      id: uid('conv'),
      userId,
      title: message.slice(0, 60),
      contextUrl: typeof pageContext?.url === 'string' ? sanitizeText(pageContext.url, 500) : null,
      createdAt: now,
      updatedAt: now,
    };
    db.ai_conversations.unshift(conv);
  } else {
    conv.updatedAt = now;
  }

  const history = db.ai_messages
    .filter((m) => m.conversationId === conv!.id && m.userId === userId)
    .map((m) => ({ role: m.role, content: m.content }));

  db.ai_messages.push({
    id: uid('msg'),
    conversationId: conv.id,
    userId,
    role: 'user',
    content: message,
    createdAt: now,
  });

  const bp = db.business_profiles.find((p) => p.userId === userId) || null;
  const profiles = db.imported_business_profiles.filter((p) => p.userId === null || p.userId === userId);
  const recs = db.recommendations.filter((r) => r.userId === userId);
  const recSummary = recs
    .slice(0, 8)
    .map((r) => {
      const m = profiles.find((p) => p.id === r.profileId);
      return `- ${m?.memberName || r.profileId} (${r.category}, ${r.compatibilityScore}%): ${r.potentialOpportunity}`;
    })
    .join('\n');

  try {
    const reply = await chatWithAssistantAi(
      db,
      userId,
      bp,
      profiles,
      recSummary,
      pageContext,
      history,
      message,
    );
    const assistantMsg = {
      id: uid('msg'),
      conversationId: conv.id,
      userId,
      role: 'assistant' as const,
      content: reply,
      createdAt: nowIso(),
    };
    db.ai_messages.push(assistantMsg);
    saveDb(db);
    res.json({ conversation: conv, reply: assistantMsg });
  } catch (err) {
    saveDb(db);
    res.status(502).json({ error: err instanceof Error ? err.message : 'AI assistant request failed.' });
  }
});

// ==================================================
// RECOMMENDATIONS, SAVED CONNECTIONS & PIPELINE
// (Readable even when expired — user data is never deleted)
// ==================================================
app.get('/api/recommendations', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const recs = db.recommendations.filter((r) => r.userId === userId);
  const savedSet = new Set(db.saved_connections.filter((s) => s.userId === userId).map((s) => s.profileId));
  const pipelineMap = new Map(db.connection_pipeline.filter((p) => p.userId === userId).map((p) => [p.profileId, p]));

  const enriched = recs.map((r) => {
    const member = db.imported_business_profiles.find((p) => p.id === r.profileId) || null;
    const reasons = db.recommendation_reasons.filter((rr) => rr.recommendationId === r.id);
    const pipe = pipelineMap.get(r.profileId) || null;
    return {
      ...r,
      member,
      reasons,
      isSaved: savedSet.has(r.profileId),
      pipelineStage: pipe?.stage || 'Recommended',
      pipelineId: pipe?.id || null,
    };
  });

  const lastAnalyzedAt = recs.length > 0 ? recs[0].analyzedAt : null;
  const availableProfilesCount = db.imported_business_profiles.filter(
    (p) => p.userId === null || p.userId === userId,
  ).length;

  res.json({ recommendations: enriched, lastAnalyzedAt, availableProfilesCount });
});

app.patch('/api/recommendations/:id/message', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const rec = db.recommendations.find((r) => r.id === req.params.id && r.userId === req.user!.id);
  if (!rec) {
    res.status(404).json({ error: 'Recommendation not found.' });
    return;
  }
  const content = sanitizeText(req.body?.content, 3000);
  if (!content) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }
  rec.activeMessage = content;
  saveDb(db);
  res.json({ recommendation: rec });
});

app.post('/api/connections/save', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const recommendationId = sanitizeText(req.body?.recommendationId, 80);
  const rec = db.recommendations.find((r) => r.id === recommendationId && r.userId === userId);
  const profileId = rec?.profileId || sanitizeText(req.body?.profileId, 80);
  const member = db.imported_business_profiles.find(
    (p) => p.id === profileId && (p.userId === null || p.userId === userId),
  );
  if (!member) {
    res.status(404).json({ error: 'Member profile not found.' });
    return;
  }

  let saved = db.saved_connections.find((s) => s.userId === userId && s.profileId === member.id);
  if (!saved) {
    saved = {
      id: uid('sav'),
      userId,
      recommendationId: rec?.id || '',
      profileId: member.id,
      createdAt: nowIso(),
    };
    db.saved_connections.unshift(saved);
  }

  let pipe = db.connection_pipeline.find((p) => p.userId === userId && p.profileId === member.id);
  if (!pipe) {
    pipe = {
      id: uid('pipe'),
      userId,
      recommendationId: rec?.id || null,
      profileId: member.id,
      memberName: member.memberName,
      companyName: member.companyName,
      category: rec?.category || member.businessCategory,
      stage: 'Saved',
      notes: '',
      meetingDate: null,
      opportunityValue: '',
      history: [
        {
          id: uid('h'),
          note: 'Saved connection to personal networking pipeline.',
          stage: 'Saved',
          loggedAt: nowIso(),
        },
      ],
      updatedAt: nowIso(),
    };
    db.connection_pipeline.unshift(pipe);
  }
  saveDb(db);
  res.json({ saved, pipeline: pipe });
});

app.delete('/api/connections/save/:profileId', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  db.saved_connections = db.saved_connections.filter(
    (s) => !(s.userId === userId && s.profileId === req.params.profileId),
  );
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/pipeline', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const pipeline = db.connection_pipeline.filter((p) => p.userId === userId);
  const reminders = db.follow_up_reminders.filter((r) => r.userId === userId);
  res.json({ pipeline, reminders });
});

const VALID_STAGES: PipelineStage[] = [
  'Recommended',
  'Saved',
  'Planning to Connect',
  'Contacted',
  'Meeting Scheduled',
  'Follow-up Required',
  'Business Opportunity',
  'Converted',
];

app.post('/api/pipeline', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const profileId = sanitizeText(req.body?.profileId, 80);
  const member = db.imported_business_profiles.find(
    (p) => p.id === profileId && (p.userId === null || p.userId === userId),
  );
  if (!member) {
    res.status(404).json({ error: 'Member profile not found.' });
    return;
  }
  const stage: PipelineStage = VALID_STAGES.includes(req.body?.stage) ? req.body.stage : 'Contacted';
  let pipe = db.connection_pipeline.find((p) => p.userId === userId && p.profileId === profileId);
  const now = nowIso();
  if (pipe) {
    pipe.stage = stage;
    pipe.updatedAt = now;
    pipe.history.unshift({
      id: uid('h'),
      note: sanitizeText(req.body?.note, 400) || `Moved stage to ${stage}.`,
      stage,
      loggedAt: now,
    });
  } else {
    pipe = {
      id: uid('pipe'),
      userId,
      recommendationId: typeof req.body?.recommendationId === 'string' ? req.body.recommendationId : null,
      profileId: member.id,
      memberName: member.memberName,
      companyName: member.companyName,
      category: sanitizeText(req.body?.category, 100) || member.businessCategory,
      stage,
      notes: sanitizeText(req.body?.notes, 1000),
      meetingDate: typeof req.body?.meetingDate === 'string' ? req.body.meetingDate : null,
      opportunityValue: sanitizeText(req.body?.opportunityValue, 80),
      history: [{ id: uid('h'), note: `Added to pipeline as ${stage}.`, stage, loggedAt: now }],
      updatedAt: now,
    };
    db.connection_pipeline.unshift(pipe);
  }
  saveDb(db);
  res.json({ pipelineItem: pipe });
});

app.patch('/api/pipeline/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const pipe = db.connection_pipeline.find((p) => p.id === req.params.id && p.userId === req.user!.id);
  if (!pipe) {
    res.status(404).json({ error: 'Pipeline entry not found.' });
    return;
  }
  const now = nowIso();
  if (req.body?.stage && VALID_STAGES.includes(req.body.stage) && req.body.stage !== pipe.stage) {
    pipe.stage = req.body.stage;
    pipe.history.unshift({
      id: uid('h'),
      note: sanitizeText(req.body?.historyNote, 400) || `Status updated to ${pipe.stage}.`,
      stage: pipe.stage,
      loggedAt: now,
    });
  }
  if (typeof req.body?.notes === 'string') pipe.notes = sanitizeText(req.body.notes, 2000);
  if (req.body?.meetingDate !== undefined) {
    pipe.meetingDate = req.body.meetingDate ? sanitizeText(String(req.body.meetingDate), 40) : null;
  }
  if (typeof req.body?.opportunityValue === 'string') {
    pipe.opportunityValue = sanitizeText(req.body.opportunityValue, 80);
  }
  pipe.updatedAt = now;
  saveDb(db);
  res.json({ pipelineItem: pipe });
});

app.post('/api/reminders', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const pipelineId = sanitizeText(req.body?.pipelineId, 80);
  const pipe = db.connection_pipeline.find((p) => p.id === pipelineId && p.userId === userId);
  if (!pipe) {
    res.status(404).json({ error: 'Pipeline entry not found.' });
    return;
  }
  const dueDate = sanitizeText(req.body?.dueDate, 40);
  const note = sanitizeText(req.body?.note, 400);
  if (!dueDate || !note) {
    res.status(400).json({ error: 'Due date and reminder note are required.' });
    return;
  }
  const reminder = {
    id: uid('rem'),
    userId,
    pipelineId: pipe.id,
    memberName: pipe.memberName,
    companyName: pipe.companyName,
    dueDate,
    note,
    completed: false,
    createdAt: nowIso(),
  };
  db.follow_up_reminders.unshift(reminder);
  saveDb(db);
  res.status(201).json({ reminder });
});

app.patch('/api/reminders/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const rem = db.follow_up_reminders.find((r) => r.id === req.params.id && r.userId === req.user!.id);
  if (!rem) {
    res.status(404).json({ error: 'Reminder not found.' });
    return;
  }
  rem.completed = Boolean(req.body?.completed);
  saveDb(db);
  res.json({ reminder: rem });
});

app.delete('/api/reminders/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  db.follow_up_reminders = db.follow_up_reminders.filter(
    (r) => !(r.id === req.params.id && r.userId === req.user!.id),
  );
  saveDb(db);
  res.json({ ok: true });
});

// ==================================================
// ADMIN PORTAL (env passcode OR one-time first-run claim)
// ==================================================
function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

app.get('/api/admin/status', (req, res) => {
  const db = getDb();
  const envConfigured = getEnvAdminPasscode().length > 0;
  const claimed = db.admin_users.length > 0;
  const { token } = extractToken(req, ADMIN_COOKIE_NAME);
  const payload = token ? verifySessionToken(token) : null;
  res.json({
    needsInitialSetup: !envConfigured && !claimed,
    authenticated: payload?.role === 'admin',
    usingEnvPasscode: envConfigured,
  });
});

app.post('/api/admin/claim', rateLimitMiddleware(10, 60_000, 'aclaim'), (req, res) => {
  const db = getDb();
  if (getEnvAdminPasscode().length > 0) {
    res.status(403).json({ error: 'Admin passcode is managed via server environment.' });
    return;
  }
  if (db.admin_users.length > 0) {
    res.status(403).json({ error: 'Admin access has already been claimed. Please sign in.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (passcode.length < 8) {
    res.status(400).json({ error: 'Choose an admin passcode of at least 8 characters.' });
    return;
  }
  db.admin_users.push({
    id: uid('adm'),
    label: 'Primary Administrator',
    passwordHash: hashPassword(passcode),
    claimedAt: nowIso(),
  });
  logAdminActivity(db, 'admin', 'security', 'Admin access claimed', 'portal', 'Initial administrator passcode set via one-time claim.');
  saveDb(db);
  const token = signSessionToken({ sub: 'admin', role: 'admin', email: 'admin' }, 60 * 60 * 12);
  setAuthCookie(res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  res.json({ ok: true, token });
});

app.post('/api/admin/login', rateLimitMiddleware(12, 60_000, 'alogin'), (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  const envPass = getEnvAdminPasscode();
  const db = getDb();

  let valid = false;
  if (envPass.length > 0) {
    valid = timingSafeEqualString(passcode, envPass);
  } else if (db.admin_users.length > 0) {
    valid = verifyPassword(passcode, db.admin_users[0].passwordHash);
  } else {
    res.status(400).json({ error: 'No admin passcode configured yet. Complete initial setup first.' });
    return;
  }

  if (!valid) {
    logAdminActivity(db, 'unknown', 'security', 'Failed admin login', 'portal', 'Invalid passcode attempt.');
    saveDb(db);
    res.status(401).json({ error: 'Invalid administrator passcode.' });
    return;
  }

  const token = signSessionToken({ sub: 'admin', role: 'admin', email: 'admin' }, 60 * 60 * 12);
  setAuthCookie(res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  logAdminActivity(db, 'admin', 'auth', 'Admin signed in', 'portal', 'Authenticated to administrator portal.');
  saveDb(db);
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', (_req, res) => {
  clearAuthCookie(res, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const db = getDb();
  const users = db.users.map((u) => {
    const sub = getActiveSubscriptionStatus(db, u.id);
    const usage = getUserAiUsageThisMonth(db, u.id);
    return {
      ...publicUser(u),
      subscriptionStatus: sub.status,
      planName: sub.plan?.name || 'Free Browser Access',
      expiryDate: sub.subscription?.expiryDate || null,
      aiRequests: usage.aiRequests,
      totalTokens: usage.totalTokens,
    };
  });

  const activeSubs = users.filter((u) => u.subscriptionStatus === 'active' || u.subscriptionStatus === 'trialing').length;
  const expiredSubs = users.filter((u) => u.subscriptionStatus === 'expired').length;
  const failedPayments = db.payments.filter((p) => p.status === 'failed').length;
  const mrrCents = db.subscriptions.reduce((acc, s) => {
    if (s.status !== 'active' && s.status !== 'trialing') return acc;
    const plan = db.subscription_plans.find((p) => p.id === s.planId);
    if (!plan) return acc;
    return acc + (plan.billingCycle === 'annual' ? Math.round(plan.priceCents / 12) : plan.priceCents);
  }, 0);
  const totalTokens = db.ai_usage.reduce((acc, r) => acc + r.inputTokens + r.outputTokens, 0);
  const totalAiCostUsd = Number(db.ai_usage.reduce((acc, r) => acc + r.estimatedCostUsd, 0).toFixed(4));

  res.json({
    metrics: {
      totalUsers: users.length,
      activeSubscriptions: activeSubs,
      expiredSubscriptions: expiredSubs,
      mrrCents,
      totalAiRequests: db.ai_usage.length,
      totalTokens,
      totalAiCostUsd,
      totalRecommendations: db.recommendations.length,
      failedPayments,
    },
    users,
    plans: db.subscription_plans,
    payments: db.payments,
    invoices: db.invoices,
    webhooks: db.payment_webhooks.slice(0, 40),
    gateways: db.payment_gateways,
    aiSettings: db.ai_settings,
    integrations: db.website_integrations,
    auditLogs: db.admin_activity_logs.slice(0, 100),
  });
});

app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (req.body?.status === 'active' || req.body?.status === 'suspended') {
    user.status = req.body.status;
    logAdminActivity(db, 'admin', 'user', `User ${user.status}`, user.email, `Account status changed to ${user.status}.`);
  }
  if (typeof req.body?.emailVerified === 'boolean') {
    user.emailVerified = req.body.emailVerified;
    logAdminActivity(db, 'admin', 'user', 'Email verification updated', user.email, `Set emailVerified=${user.emailVerified}.`);
  }
  user.updatedAt = nowIso();
  saveDb(db);
  res.json({ user: publicUser(user) });
});

app.post('/api/admin/users/:id/subscription', requireAdmin, (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const action = req.body?.action;
  const sub = db.subscriptions.find((s) => s.userId === user.id);
  if (action === 'extend' && sub) {
    const days = Math.max(1, Math.min(365, Number(req.body?.days || 30)));
    const base = sub.expiryDate && new Date(sub.expiryDate).getTime() > Date.now()
      ? new Date(sub.expiryDate).getTime()
      : Date.now();
    sub.expiryDate = new Date(base + days * 24 * 60 * 60 * 1000).toISOString();
    sub.renewalDate = sub.expiryDate;
    sub.status = 'active';
    sub.updatedAt = nowIso();
    logAdminActivity(db, 'admin', 'subscription', 'Subscription extended', user.email, `Extended by ${days} days.`);
  } else if (action === 'cancel' && sub) {
    sub.status = 'cancelled';
    sub.autoRenew = false;
    sub.updatedAt = nowIso();
    logAdminActivity(db, 'admin', 'subscription', 'Subscription cancelled', user.email, 'Cancelled by administrator.');
  } else if (action === 'expire' && sub) {
    sub.status = 'expired';
    sub.expiryDate = new Date(Date.now() - 60_000).toISOString();
    sub.updatedAt = nowIso();
    logAdminActivity(db, 'admin', 'subscription', 'Subscription expired', user.email, 'Marked expired by administrator.');
  }
  saveDb(db);
  res.json({ ok: true, subscription: getActiveSubscriptionStatus(db, user.id) });
});

app.patch('/api/admin/plans/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const plan = db.subscription_plans.find((p) => p.id === req.params.id);
  if (!plan) {
    res.status(404).json({ error: 'Plan not found.' });
    return;
  }
  if (typeof req.body?.name === 'string') plan.name = sanitizeText(req.body.name, 100);
  if (typeof req.body?.priceCents === 'number' && req.body.priceCents >= 0) {
    plan.priceCents = Math.round(req.body.priceCents);
  }
  if (typeof req.body?.currency === 'string') plan.currency = sanitizeText(req.body.currency, 6).toUpperCase();
  if (typeof req.body?.trialDays === 'number' && req.body.trialDays >= 0) {
    plan.trialDays = Math.round(req.body.trialDays);
  }
  if (typeof req.body?.aiRequestsLimit === 'number' && req.body.aiRequestsLimit >= 0) {
    plan.aiRequestsLimit = Math.round(req.body.aiRequestsLimit);
  }
  if (typeof req.body?.isActive === 'boolean') plan.isActive = req.body.isActive;
  plan.updatedAt = nowIso();
  logAdminActivity(db, 'admin', 'subscription', 'Plan updated', plan.name, `${plan.currency} ${(plan.priceCents / 100).toFixed(2)} / ${plan.billingCycle}`);
  saveDb(db);
  res.json({ plan });
});

app.patch('/api/admin/gateways/:provider', requireAdmin, (req, res) => {
  const provider = req.params.provider === 'razorpay' ? 'razorpay' : 'stripe';
  const db = getDb();
  const gw = db.payment_gateways.find((g) => g.provider === provider);
  if (!gw) {
    res.status(404).json({ error: 'Gateway not found.' });
    return;
  }
  if (req.body?.mode === 'test' || req.body?.mode === 'live') gw.mode = req.body.mode;
  if (typeof req.body?.enabled === 'boolean') gw.enabled = req.body.enabled;
  gw.updatedAt = nowIso();
  logAdminActivity(db, 'admin', 'payment', 'Gateway updated', provider, `mode=${gw.mode}, enabled=${gw.enabled}`);
  saveDb(db);
  res.json({ gateway: gw });
});

app.post('/api/admin/payments/:id/refund', requireAdmin, (req, res) => {
  const db = getDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment || payment.status !== 'successful') {
    res.status(400).json({ error: 'Only successful payments can be refunded.' });
    return;
  }
  payment.status = 'refunded';
  payment.updatedAt = nowIso();
  const inv = db.invoices.find((i) => i.paymentId === payment.id);
  if (inv) inv.status = 'refunded';
  logAdminActivity(db, 'admin', 'payment', 'Payment refunded', payment.id, `Refunded ${payment.currency} ${(payment.amountCents / 100).toFixed(2)}.`);
  saveDb(db);
  res.json({ payment });
});

app.patch('/api/admin/ai-settings', requireAdmin, (req, res) => {
  const db = getDb();
  const allowedModels = ['gemini-helium', 'gemini-3.5-flash-lite'];
  if (typeof req.body?.activeModel === 'string' && allowedModels.includes(req.body.activeModel)) {
    db.ai_settings.activeModel = req.body.activeModel;
  }
  if (typeof req.body?.pageAnalysisEnabled === 'boolean') {
    db.ai_settings.pageAnalysisEnabled = req.body.pageAnalysisEnabled;
  }
  if (typeof req.body?.networkMatchingEnabled === 'boolean') {
    db.ai_settings.networkMatchingEnabled = req.body.networkMatchingEnabled;
  }
  if (typeof req.body?.messageGenerationEnabled === 'boolean') {
    db.ai_settings.messageGenerationEnabled = req.body.messageGenerationEnabled;
  }
  if (typeof req.body?.missingConnectionsEnabled === 'boolean') {
    db.ai_settings.missingConnectionsEnabled = req.body.missingConnectionsEnabled;
  }
  db.ai_settings.updatedAt = nowIso();
  logAdminActivity(db, 'admin', 'ai', 'AI configuration updated', db.ai_settings.activeModel, 'Updated model or feature access flags.');
  saveDb(db);
  res.json({ aiSettings: db.ai_settings });
});

app.patch('/api/admin/integrations/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const integration = db.website_integrations.find((i) => i.id === req.params.id);
  if (!integration) {
    res.status(404).json({ error: 'Integration not found.' });
    return;
  }
  if (req.body?.status === 'active' || req.body?.status === 'suspended' || req.body?.status === 'planned') {
    integration.status = req.body.status;
  }
  integration.updatedAt = nowIso();
  logAdminActivity(db, 'admin', 'integration', 'Integration status updated', integration.name, `Set status=${integration.status}.`);
  saveDb(db);
  res.json({ integration });
});

// ==================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
// ==================================================
async function start() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      process.env.LINKI_DIST_DIR ? path.resolve(process.env.LINKI_DIST_DIR) : '',
      moduleDir,
      path.resolve(process.cwd(), 'dist'),
    ].filter(Boolean);
    const distDir = candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || path.resolve(process.cwd(), 'dist');

    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      console.error(`Linki UI build (index.html) not found. Checked: ${candidates.join(', ')}`);
      app.get('/', (_req, res) => {
        res.status(500).send('Linki frontend assets (dist/index.html) were not found.');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Linki server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
