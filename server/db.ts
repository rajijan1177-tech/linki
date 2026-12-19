import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { DatabaseState } from './types.ts';

const DATA_DIR = process.env.LINKI_DATA_DIR
  ? path.resolve(process.env.LINKI_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function createInitialState(): DatabaseState {
  const now = nowIso();
  return {
    users: [],
    user_profiles: [],
    business_profiles: [],
    email_verifications: [],
    subscription_plans: [
      {
        id: 'plan_free',
        code: 'free',
        name: 'Free Browser Access',
        audience: 'For everyday browsing and workspace setup',
        billingCycle: 'free',
        priceCents: 0,
        currency: 'USD',
        trialDays: 0,
        aiRequestsLimit: 0,
        networkAnalysesLimit: 0,
        features: [
          'Multi-tab Chromium-style browsing',
          'Bookmarks, history, and downloads',
          'Light and dark desktop themes',
          'Business profile editor & saved data',
        ],
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'plan_pro_monthly',
        code: 'pro_monthly',
        name: 'Intelligence Pro Monthly',
        audience: 'For founders, consultants, and networking leaders',
        billingCycle: 'monthly',
        priceCents: 2900,
        currency: 'USD',
        trialDays: 7,
        aiRequestsLimit: 250,
        networkAnalysesLimit: 30,
        features: [
          'AI Sidebar & current-page analysis',
          'Two-way network matching engine',
          '7-style personalised outreach generator',
          'Missing connections gap discovery',
          'Connection pipeline, reminders & AI reports',
        ],
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'plan_pro_annual',
        code: 'pro_annual',
        name: 'Intelligence Pro Annual',
        audience: 'For scaling teams and high-volume referral networks',
        billingCycle: 'annual',
        priceCents: 27900,
        currency: 'USD',
        trialDays: 14,
        aiRequestsLimit: 1000,
        networkAnalysesLimit: 120,
        features: [
          'Everything in Intelligence Pro Monthly',
          'Save 20% compared to monthly billing',
          'Priority AI reasoning capacity',
          'Full year of saved intelligence reports',
          'Exportable CSV & JSON networking summaries',
        ],
        isActive: true,
        updatedAt: now,
      },
    ],
    subscriptions: [],
    payments: [],
    invoices: [],
    payment_webhooks: [],
    ai_usage: [],
    ai_conversations: [],
    ai_messages: [],
    authorised_data_sources: [
      {
        id: 'src_demo_chapter',
        name: 'Business Chapter Directory (Demonstration)',
        sourceType: 'demo_chapter',
        description:
          'Clearly labelled sample chapter profiles for testing two-way matching, referral discovery, and personalised outreach.',
        isDemonstration: true,
        isEnabled: true,
        baseUrl: 'demo://chapter-directory',
        profileCount: 4,
        lastSyncedAt: now,
      },
      {
        id: 'src_demo_partner',
        name: 'Industrial & B2B Partner Directory (Demonstration)',
        sourceType: 'demo_directory',
        description:
          'Sample authorised partner directory covering logistics, industrial real estate, manufacturing ops, and commercial services.',
        isDemonstration: true,
        isEnabled: true,
        baseUrl: 'demo://partner-directory',
        profileCount: 2,
        lastSyncedAt: now,
      },
      {
        id: 'src_user_supplied',
        name: 'User-Supplied Profiles',
        sourceType: 'user_supplied',
        description:
          'Business profiles manually supplied by you from any website, event, or authorised export.',
        isDemonstration: false,
        isEnabled: true,
        baseUrl: 'demo://manual-import',
        profileCount: 0,
        lastSyncedAt: now,
      },
    ],
    website_integrations: [
      {
        id: 'int_demo_chapter',
        name: 'Sample Networking Chapter',
        domain: 'demo://chapter-directory',
        category: 'Networking Platform',
        adapterType: 'demo_sandbox',
        status: 'active',
        mode: 'test',
        permissions: ['Read authorised sample profiles', 'Open verified profile tabs'],
        notes: 'Built-in demonstration adapter with zero external scraping.',
        healthStatus: 'healthy',
        updatedAt: now,
      },
      {
        id: 'int_linkedin',
        name: 'LinkedIn',
        domain: 'linkedin.com',
        category: 'Professional Network',
        adapterType: 'user_supplied',
        status: 'active',
        mode: 'live',
        permissions: ['Normal browsing', 'User-supplied profile input only'],
        notes: 'No scraping or script injection. Users manually paste authorised context.',
        healthStatus: 'healthy',
        updatedAt: now,
      },
      {
        id: 'int_company_web',
        name: 'Public Company Websites',
        domain: '*',
        category: 'Company Websites',
        adapterType: 'browse_only',
        status: 'active',
        mode: 'live',
        permissions: ['Normal navigation', 'User-initiated page summary'],
        notes: 'Respects site policies, robots rules, and iframe restrictions.',
        healthStatus: 'healthy',
        updatedAt: now,
      },
      {
        id: 'int_crm_api',
        name: 'Approved CRM Connector',
        domain: 'api.example-crm.com',
        category: 'CRM Systems',
        adapterType: 'approved_api',
        status: 'planned',
        mode: 'test',
        permissions: ['OAuth read-only contact sync (when configured)'],
        notes: 'Modular adapter slot ready for future authorised API credentials.',
        healthStatus: 'offline',
        updatedAt: now,
      },
    ],
    integration_consents: [],
    imported_business_profiles: [
      {
        id: 'prof_arjun_mehta',
        userId: null,
        sourceId: 'src_demo_chapter',
        isDemonstration: true,
        memberName: 'Arjun Mehta',
        avatarUrl: '/src/assets/images/avatar_member_arjun_1797695623292.jpg',
        companyName: 'Mehta Commercial Studio',
        roleTitle: 'Principal Architect',
        businessCategory: 'Commercial Architecture',
        industry: 'Architecture & Industrial Design',
        location: 'Bengaluru, India',
        products: 'Turnkey industrial facility blueprints, MEP coordination packages',
        services: 'Commercial & factory architecture, greenfield site planning, retrofit design',
        description:
          'Designs manufacturing plants, research parks, and smart warehouses for mid-market industrial owners across South India.',
        targetCustomers: 'Factory owners, industrial park developers, pharma and electronics manufacturers',
        referralNeeds: 'Industrial automation partners, structural engineers, and commercial lenders',
        verifiedProfileUrl: 'demo://profile/prof_arjun_mehta',
        websiteUrl: 'demo://chapter-directory',
        createdAt: now,
      },
      {
        id: 'prof_priya_nair',
        userId: null,
        sourceId: 'src_demo_chapter',
        isDemonstration: true,
        memberName: 'Claire Bennett',
        avatarUrl: '/src/assets/images/avatar_member_priya_1797695624225.jpg',
        companyName: 'Bennett Operations Advisory',
        roleTitle: 'Managing Director',
        businessCategory: 'Manufacturing Consulting',
        industry: 'Operations & Lean Manufacturing',
        location: 'Pune, India',
        products: 'Factory throughput audit framework, Industry 4.0 readiness roadmaps',
        services: 'Lean operations consulting, plant turnaround advisory, ERP/MES vendor selection',
        description:
          'Advises mid-sized factory owners on reducing downtime, modernising legacy production lines, and preparing plants for automation.',
        targetCustomers: 'Automotive tier-2 suppliers, FMCG plants, precision engineering founders',
        referralNeeds: 'PLC/SCADA automation specialists, robotics integrators, and energy auditors',
        verifiedProfileUrl: 'demo://profile/prof_priya_nair',
        websiteUrl: 'demo://chapter-directory',
        createdAt: now,
      },
      {
        id: 'prof_david_chen',
        userId: null,
        sourceId: 'src_demo_chapter',
        isDemonstration: true,
        memberName: 'David Chen',
        avatarUrl: '/src/assets/images/avatar_member_david_1797695624584.jpg',
        companyName: 'Harborstone Industrial Realty',
        roleTitle: 'Director, Industrial Leasing',
        businessCategory: 'Industrial Real Estate',
        industry: 'Commercial Real Estate',
        location: 'Singapore & Chennai',
        products: 'Industrial land parcels, Grade-A built-to-suit factory leasing',
        services: 'Tenant representation, expansion site scouting, warehouse park advisory',
        description:
          'Helps expanding manufacturers and cold-chain operators secure new plants and logistics hubs before build-out begins.',
        targetCustomers: 'Expanding manufacturers, 3PL operators, semiconductor & EV component firms',
        referralNeeds: 'Automation fit-out contractors, factory architects, and legal compliance teams',
        verifiedProfileUrl: 'demo://profile/prof_david_chen',
        websiteUrl: 'demo://chapter-directory',
        createdAt: now,
      },
      {
        id: 'prof_elena_ross',
        userId: null,
        sourceId: 'src_demo_chapter',
        isDemonstration: true,
        memberName: 'Elena Brooks',
        avatarUrl: '/src/assets/images/avatar_member_elena_1797695623694.jpg',
        companyName: 'Meridian ColdChain Logistics',
        roleTitle: 'Founder & CEO',
        businessCategory: 'Supply Chain & Logistics',
        industry: 'Logistics & Warehousing',
        location: 'Mumbai, India',
        products: 'Temperature-controlled fulfilment hubs, real-time fleet telemetry',
        services: '3PL warehousing, automated sorting operations, cross-border pharma freight',
        description:
          'Operates six automated cold-storage warehouses serving food processors and pharmaceutical manufacturers.',
        targetCustomers: 'Food & beverage brands, pharma exporters, healthcare distributors',
        referralNeeds: 'Conveyor & warehouse automation partners, solar EPC contractors, packaging suppliers',
        verifiedProfileUrl: 'demo://profile/prof_elena_ross',
        websiteUrl: 'demo://chapter-directory',
        createdAt: now,
      },
      {
        id: 'prof_rohan_kulkarni',
        userId: null,
        sourceId: 'src_demo_partner',
        isDemonstration: true,
        memberName: 'Rohan Kulkarni',
        avatarUrl: null,
        companyName: 'SolGrid Industrial Energy',
        roleTitle: 'VP Commercial Projects',
        businessCategory: 'Industrial Solar & Power',
        industry: 'Renewable Energy',
        location: 'Hyderabad, India',
        products: 'Rooftop solar arrays, battery storage & harmonic filtration systems',
        services: 'Industrial power audits, turnkey captive solar EPC, energy cost reduction',
        description:
          'Works directly with plant CFOs and facility heads to lower electricity costs across energy-intensive manufacturing sites.',
        targetCustomers: 'Textile mills, plastics moulding factories, cold storage facilities',
        referralNeeds: 'Smart energy monitoring integrators, factory consultants, industrial brokers',
        verifiedProfileUrl: 'demo://profile/prof_rohan_kulkarni',
        websiteUrl: 'demo://partner-directory',
        createdAt: now,
      },
      {
        id: 'prof_sara_patel',
        userId: null,
        sourceId: 'src_demo_partner',
        isDemonstration: true,
        memberName: 'Sara Patel',
        avatarUrl: null,
        companyName: 'Vertex B2B Brand & Web',
        roleTitle: 'Managing Partner',
        businessCategory: 'B2B Digital Marketing',
        industry: 'Marketing & Growth Services',
        location: 'London, UK',
        products: 'Industrial brand systems, technical lead-generation websites',
        services: 'Account-based marketing, trade show campaigns, B2B SEO for engineering firms',
        description:
          'Helps technical B2B founders, SaaS tools, and manufacturing suppliers turn complex engineering capabilities into qualified pipeline.',
        targetCustomers: 'Engineering firms, B2B SaaS startups, industrial equipment exporters',
        referralNeeds: 'Sales enablement consultants, ERP partners, business coaches',
        verifiedProfileUrl: 'demo://profile/prof_sara_patel',
        websiteUrl: 'demo://partner-directory',
        createdAt: now,
      },
    ],
    recommendations: [],
    recommendation_reasons: [],
    saved_connections: [],
    connection_pipeline: [],
    follow_up_reminders: [],
    user_consents: [],
    admin_users: [],
    admin_activity_logs: [
      {
        id: uid('log'),
        actor: 'system',
        category: 'security',
        action: 'Workspace initialised',
        target: 'database',
        details: 'Created relational store with demonstration directory sources and default plans.',
        createdAt: now,
      },
    ],
    payment_gateways: [
      {
        provider: 'stripe',
        mode: process.env.STRIPE_SECRET_KEY ? 'live' : 'test',
        enabled: true,
        webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
        updatedAt: now,
      },
      {
        provider: 'razorpay',
        mode: process.env.RAZORPAY_KEY_ID ? 'live' : 'test',
        enabled: true,
        webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
        updatedAt: now,
      },
    ],
    ai_settings: {
      activeModel: 'gemini-helium',
      fallbackNotice: 'All AI operations run server-side using the environment Gemini API key.',
      pageAnalysisEnabled: true,
      networkMatchingEnabled: true,
      messageGenerationEnabled: true,
      missingConnectionsEnabled: true,
      costPer1kInputUsd: 0.00015,
      costPer1kOutputUsd: 0.0006,
      updatedAt: now,
    },
    missing_connections: {},
  };
}

let cachedState: DatabaseState | null = null;

function ensureLoaded(): DatabaseState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      cachedState = { ...createInitialState(), ...parsed };
      return cachedState;
    }
  } catch (err) {
    console.error('Failed to read store.json, starting fresh:', err);
  }
  cachedState = createInitialState();
  persistState(cachedState);
  return cachedState;
}

function persistState(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function getDb(): DatabaseState {
  return ensureLoaded();
}

export function saveDb(state: DatabaseState): void {
  cachedState = state;
  persistState(state);
}

export function logAdminActivity(
  state: DatabaseState,
  actor: string,
  category: DatabaseState['admin_activity_logs'][number]['category'],
  action: string,
  target: string,
  details: string,
): void {
  state.admin_activity_logs.unshift({
    id: uid('log'),
    actor,
    category,
    action,
    target,
    details,
    createdAt: nowIso(),
  });
  if (state.admin_activity_logs.length > 500) {
    state.admin_activity_logs = state.admin_activity_logs.slice(0, 500);
  }
}

export function getActiveSubscriptionStatus(state: DatabaseState, userId: string): {
  isPremium: boolean;
  status: DatabaseState['subscriptions'][number]['status'];
  subscription: DatabaseState['subscriptions'][number] | null;
  plan: DatabaseState['subscription_plans'][number] | null;
} {
  const sub = state.subscriptions.find((s) => s.userId === userId) || null;
  if (!sub) {
    const freePlan = state.subscription_plans.find((p) => p.code === 'free') || null;
    return { isPremium: false, status: 'free', subscription: null, plan: freePlan };
  }
  const plan = state.subscription_plans.find((p) => p.id === sub.planId) || null;
  const nowMs = Date.now();
  if (
    (sub.status === 'active' || sub.status === 'trialing') &&
    sub.expiryDate &&
    new Date(sub.expiryDate).getTime() <= nowMs
  ) {
    sub.status = 'expired';
    sub.updatedAt = nowIso();
    saveDb(state);
  }
  const isPremium =
    (sub.status === 'active' || sub.status === 'trialing') &&
    plan !== null &&
    plan.billingCycle !== 'free';
  return { isPremium, status: sub.status, subscription: sub, plan };
}

export function getUserAiUsageThisMonth(state: DatabaseState, userId: string): {
  aiRequests: number;
  networkAnalyses: number;
  totalTokens: number;
  estimatedCostUsd: number;
} {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);
  const cutoff = startOfMonth.getTime();
  let aiRequests = 0;
  let networkAnalyses = 0;
  let totalTokens = 0;
  let estimatedCostUsd = 0;
  for (const row of state.ai_usage) {
    if (row.userId !== userId) continue;
    if (new Date(row.createdAt).getTime() < cutoff) continue;
    aiRequests += 1;
    if (row.action === 'network_analysis') networkAnalyses += 1;
    totalTokens += row.inputTokens + row.outputTokens;
    estimatedCostUsd += row.estimatedCostUsd;
  }
  return { aiRequests, networkAnalyses, totalTokens, estimatedCostUsd };
}
