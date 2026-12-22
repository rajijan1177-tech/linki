import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { BusinessProfile } from '../types.ts';
import type { PortalPresetId } from './keywordQueue.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export const ADMIN_BOOTSTRAP_EMAIL = 'rajijan1177@gmail.com';

export interface CloudMatchQueueState {
  portalId: PortalPresetId;
  customKeywords: string[];
  completedUrls: string[];
  sentNames: string[];
}

export interface DemoDirectoryDoc {
  id: string;
  name: string;
  sourceType: string;
  description: string;
  baseUrl: string;
  isDemonstration: boolean;
  profileCount: number;
}

export interface DemoProfileDoc {
  id: string;
  sourceId: string;
  memberName: string;
  companyName: string;
  roleTitle?: string;
  businessCategory: string;
  industry?: string;
  location: string;
  description?: string;
  targetCustomers?: string;
  referralNeeds?: string;
  isDemonstration: boolean;
}

export interface DemoPlanDoc {
  id: string;
  code: string;
  name: string;
  billingCycle: 'free' | 'monthly' | 'annual';
  priceCents: number;
  currency: string;
  isActive: boolean;
}

export interface DemoActivityDoc {
  id: string;
  category: string;
  action: string;
  details: string;
  isDemonstration: boolean;
}

const DEMO_DIRECTORIES: DemoDirectoryDoc[] = [
  {
    id: 'src_demo_chapter',
    name: 'Business Chapter Directory (Demonstration)',
    sourceType: 'demo_chapter',
    description:
      'Sample chapter profiles for testing two-way matching, referral discovery, and intro drafts.',
    baseUrl: 'demo://chapter-directory',
    isDemonstration: true,
    profileCount: 4,
  },
  {
    id: 'src_demo_partner',
    name: 'Industrial & B2B Partner Directory (Demonstration)',
    sourceType: 'demo_directory',
    description:
      'Sample partner directory covering logistics, real estate, manufacturing ops, and commercial services.',
    baseUrl: 'demo://partner-directory',
    isDemonstration: true,
    profileCount: 2,
  },
  {
    id: 'src_user_supplied',
    name: 'User-Supplied Profiles',
    sourceType: 'user_supplied',
    description: 'Profiles pasted or imported manually by you.',
    baseUrl: 'demo://manual-import',
    isDemonstration: true,
    profileCount: 0,
  },
];

const DEMO_PROFILES: DemoProfileDoc[] = [
  {
    id: 'prof_arjun_mehta',
    sourceId: 'src_demo_chapter',
    memberName: 'Arjun Mehta',
    companyName: 'Mehta Commercial Studio',
    roleTitle: 'Principal Architect',
    businessCategory: 'Commercial Architecture',
    industry: 'Architecture & Industrial Design',
    location: 'Bengaluru, India',
    description: 'Designs manufacturing plants, research parks, and smart warehouses.',
    targetCustomers: 'Factory owners, industrial developers, pharma manufacturers',
    referralNeeds: 'Automation partners, structural engineers, commercial lenders',
    isDemonstration: true,
  },
  {
    id: 'prof_claire_bennett',
    sourceId: 'src_demo_chapter',
    memberName: 'Claire Bennett',
    companyName: 'Bennett Operations Advisory',
    roleTitle: 'Managing Director',
    businessCategory: 'Manufacturing Consulting',
    industry: 'Operations & Lean Manufacturing',
    location: 'Pune, India',
    description: 'Advises mid-sized factory owners on reducing downtime and modernising plants.',
    targetCustomers: 'Automotive suppliers, FMCG plants, engineering founders',
    referralNeeds: 'PLC/SCADA specialists, robotics integrators, energy auditors',
    isDemonstration: true,
  },
  {
    id: 'prof_david_chen',
    sourceId: 'src_demo_chapter',
    memberName: 'David Chen',
    companyName: 'Harborstone Industrial Realty',
    roleTitle: 'Director, Industrial Leasing',
    businessCategory: 'Industrial Real Estate',
    industry: 'Commercial Real Estate',
    location: 'Singapore & Chennai',
    description: 'Helps expanding manufacturers secure new plants and logistics hubs.',
    targetCustomers: 'Expanding manufacturers, 3PL operators, EV component firms',
    referralNeeds: 'Fit-out contractors, factory architects, compliance teams',
    isDemonstration: true,
  },
  {
    id: 'prof_elena_ross',
    sourceId: 'src_demo_chapter',
    memberName: 'Elena Ross',
    companyName: 'Northstar Logistics Tech',
    roleTitle: 'Head of Partnerships',
    businessCategory: 'Supply Chain Software',
    industry: 'Logistics & SaaS',
    location: 'Mumbai, India',
    description: 'Provides warehouse and fleet visibility software for regional distributors.',
    targetCustomers: 'Distributors, cold-chain operators, retail fulfillment centers',
    referralNeeds: 'ERP consultants, warehousing partners, fleet owners',
    isDemonstration: true,
  },
  {
    id: 'prof_sam_patel',
    sourceId: 'src_demo_partner',
    memberName: 'Sam Patel',
    companyName: 'Apex Build & Interiors',
    roleTitle: 'Founder',
    businessCategory: 'Construction | Commercial Interiors',
    industry: 'Construction',
    location: 'Bengaluru, India',
    description: 'Delivers turnkey commercial office and retail build-outs.',
    targetCustomers: 'Retail chains, restaurants, growing tech offices',
    referralNeeds: 'Commercial software vendors, architects, MEP consultants',
    isDemonstration: true,
  },
  {
    id: 'prof_maya_kapoor',
    sourceId: 'src_demo_partner',
    memberName: 'Maya Kapoor',
    companyName: 'Brightleaf Hospitality Group',
    roleTitle: 'Operations Lead',
    businessCategory: 'Food & Hospitality | Restaurants',
    industry: 'Hospitality',
    location: 'Hyderabad, India',
    description: 'Operates multi-brand cloud kitchens and high-volume food courts.',
    targetCustomers: 'Food courts, corporate cafeterias, delivery-first brands',
    referralNeeds: 'Online ordering software, kitchen equipment suppliers, packaging vendors',
    isDemonstration: true,
  },
];

const DEMO_PLANS: DemoPlanDoc[] = [
  {
    id: 'plan_free',
    code: 'free',
    name: 'Free Browser Access',
    billingCycle: 'free',
    priceCents: 0,
    currency: 'USD',
    isActive: true,
  },
  {
    id: 'plan_pro_monthly',
    code: 'pro_monthly',
    name: 'Intelligence Pro Monthly',
    billingCycle: 'monthly',
    priceCents: 2900,
    currency: 'USD',
    isActive: true,
  },
  {
    id: 'plan_pro_annual',
    code: 'pro_annual',
    name: 'Intelligence Pro Annual',
    billingCycle: 'annual',
    priceCents: 27900,
    currency: 'USD',
    isActive: true,
  },
];

const DEMO_ACTIVITY: DemoActivityDoc[] = [
  {
    id: 'act_demo_init',
    category: 'system',
    action: 'Cloud database initialised',
    details: 'Linki demo directories, profiles, and plans seeded to Cloud Firestore.',
    isDemonstration: true,
  },
  {
    id: 'act_demo_directory',
    category: 'profile',
    action: 'Demo directories ready',
    details: 'Loaded sample Business Chapter and B2B Partner directories.',
    isDemonstration: true,
  },
  {
    id: 'act_demo_queue',
    category: 'queue',
    action: 'Match Queue workflow enabled',
    details: '3-step profile import, keyword URL checklist, and shortlist tracker ready.',
    isDemonstration: true,
  },
];

function clampStr(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function clampStringList(list: string[], maxItems: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.trim().slice(0, 500);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export async function ensureCloudUserAccount(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email || '', 200),
        fullName: clampStr(user.displayName || user.email?.split('@')[0] || 'Linki User', 120),
        photoURL: clampStr(user.photoURL || '', 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudBusinessProfile(
  uid: string,
): Promise<Partial<BusinessProfile> | null> {
  const path = `users/${uid}/business_profile/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'business_profile', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      name: clampStr(d.name, 120),
      companyName: clampStr(d.companyName, 160),
      businessCategory: clampStr(d.businessCategory, 160),
      industry: clampStr(d.industry, 160),
      products: clampStr(d.products, 800),
      services: clampStr(d.services, 800),
      description: clampStr(d.description, 1500),
      targetCustomers: clampStr(d.targetCustomers, 800),
      preferredReferrals: clampStr(d.preferredReferrals, 800),
      geographicServiceArea: clampStr(d.geographicServiceArea, 200),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudBusinessProfile(
  uid: string,
  profile: Partial<BusinessProfile>,
): Promise<void> {
  const path = `users/${uid}/business_profile/main`;
  try {
    const ref = doc(db, 'users', uid, 'business_profile', 'main');
    const existing = await getDoc(ref);
    const payload = {
      ownerId: uid,
      name: clampStr(profile.name, 120),
      companyName: clampStr(profile.companyName || 'My Business', 160),
      businessCategory: clampStr(profile.businessCategory, 160),
      industry: clampStr(profile.industry, 160),
      products: clampStr(profile.products, 800),
      services: clampStr(profile.services, 800),
      description: clampStr(profile.description, 1500),
      targetCustomers: clampStr(profile.targetCustomers, 800),
      preferredReferrals: clampStr(profile.preferredReferrals, 800),
      geographicServiceArea: clampStr(profile.geographicServiceArea, 200),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: existing.data().createdAt || serverTimestamp() }, { merge: false });
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudMatchQueue(uid: string): Promise<CloudMatchQueueState | null> {
  const path = `users/${uid}/match_queue/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'match_queue', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const portalId: PortalPresetId =
      d.portalId === 'linkedin' || d.portalId === 'instagram' || d.portalId === 'web'
        ? d.portalId
        : 'bni_connect';
    return {
      portalId,
      customKeywords: Array.isArray(d.customKeywords) ? d.customKeywords.map(String) : [],
      completedUrls: Array.isArray(d.completedUrls) ? d.completedUrls.map(String) : [],
      sentNames: Array.isArray(d.sentNames) ? d.sentNames.map(String) : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudMatchQueue(
  uid: string,
  state: CloudMatchQueueState,
): Promise<void> {
  const path = `users/${uid}/match_queue/main`;
  try {
    await setDoc(doc(db, 'users', uid, 'match_queue', 'main'), {
      ownerId: uid,
      portalId: state.portalId,
      customKeywords: clampStringList(state.customKeywords, 50),
      completedUrls: clampStringList(state.completedUrls, 100),
      sentNames: clampStringList(state.sentNames, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function logUserCloudActivity(
  uid: string,
  category: 'profile' | 'queue' | 'capture' | 'outreach' | 'system',
  action: string,
  details: string,
): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/activity_logs/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activity_logs', id), {
      ownerId: uid,
      category,
      action: clampStr(action, 120) || 'Activity',
      details: clampStr(details, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedDemoDataToFirestore(adminUid: string): Promise<{ seeded: boolean; count: number }> {
  const sentinelPath = 'meta/demo_seed_v1';
  try {
    const sentinelRef = doc(db, 'meta', 'demo_seed_v1');
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists() && sentinelSnap.data()?.seeded === true) {
      return { seeded: false, count: 0 };
    }

    // Batch 1: Directories + Plans + Demo Activity (9 docs <= 10 limit)
    const batchA = writeBatch(db);
    for (const dir of DEMO_DIRECTORIES) {
      batchA.set(doc(db, 'demo_directories', dir.id), { ...dir, updatedAt: serverTimestamp() });
    }
    for (const plan of DEMO_PLANS) {
      batchA.set(doc(db, 'demo_plans', plan.id), { ...plan, updatedAt: serverTimestamp() });
    }
    for (const act of DEMO_ACTIVITY) {
      batchA.set(doc(db, 'demo_activity', act.id), { ...act, createdAt: serverTimestamp() });
    }
    await batchA.commit();

    // Batch 2: Sample Member Profiles + Seed Sentinel (7 docs <= 10 limit)
    const batchB = writeBatch(db);
    for (const prof of DEMO_PROFILES) {
      batchB.set(doc(db, 'demo_profiles', prof.id), { ...prof, updatedAt: serverTimestamp() });
    }
    batchB.set(sentinelRef, {
      seeded: true,
      seededBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    await batchB.commit();

    return {
      seeded: true,
      count: DEMO_DIRECTORIES.length + DEMO_PLANS.length + DEMO_ACTIVITY.length + DEMO_PROFILES.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sentinelPath);
  }
}

export async function loadDemoCatalogCounts(): Promise<{
  directories: number;
  profiles: number;
  plans: number;
  activities: DemoActivityDoc[];
}> {
  try {
    const [dirSnap, profSnap, planSnap, actSnap] = await Promise.all([
      getDocs(query(collection(db, 'demo_directories'), where('isDemonstration', '==', true), limit(20))),
      getDocs(query(collection(db, 'demo_profiles'), where('isDemonstration', '==', true), limit(50))),
      getDocs(query(collection(db, 'demo_plans'), where('isActive', '==', true), limit(10))),
      getDocs(query(collection(db, 'demo_activity'), where('isDemonstration', '==', true), limit(20))),
    ]);
    return {
      directories: dirSnap.size,
      profiles: profSnap.size,
      plans: planSnap.size,
      activities: actSnap.docs.map((d) => d.data() as DemoActivityDoc),
    };
  } catch {
    return { directories: 0, profiles: 0, plans: 0, activities: [] };
  }
}
