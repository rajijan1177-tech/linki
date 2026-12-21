import type { BusinessProfile } from '../types.ts';

export type PortalPresetId = 'bni_connect' | 'linkedin' | 'instagram' | 'web';

export interface PortalPreset {
  id: PortalPresetId;
  label: string;
  placeholder: string;
  buildUrl: (keyword: string) => string;
}

export const PORTAL_PRESETS: PortalPreset[] = [
  {
    id: 'bni_connect',
    label: 'BNI Connect',
    placeholder: 'Opens add-connections search directly',
    buildUrl: (keyword: string) =>
      `https://www.bniconnectglobal.com/web/connections/add-connections?search=${encodeURIComponent(keyword)}`,
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'Opens LinkedIn people search',
    buildUrl: (keyword: string) =>
      `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keyword)}`,
  },
  {
    id: 'instagram',
    label: 'Instagram',
    placeholder: 'Opens Instagram keyword search',
    buildUrl: (keyword: string) =>
      `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(keyword)}`,
  },
  {
    id: 'web',
    label: 'Web Search',
    placeholder: 'Searches right inside Linki',
    buildUrl: (keyword: string) => `demo://search?q=${encodeURIComponent(keyword)}`,
  },
];

const STOP_PHRASES = [
  'decision makers',
  'decision maker',
  'with high volume online order',
  'with high volume',
  'online order',
  'online orders',
  'needing software',
  'need software',
  'looking for',
  'small medium',
  'small and medium',
  'high value',
  'potential clients',
  'clients',
  'companies',
  'company',
  'businesses',
  'business',
  'owners',
  'owner',
  'retails',
  'retailers',
  'retail',
  'needs',
  'services',
];

const FILLER_WORDS = new Set([
  'and',
  'or',
  'the',
  'for',
  'with',
  'who',
  'that',
  'this',
  'from',
  'into',
  'need',
  'needing',
  'high',
  'volume',
  'small',
  'medium',
  'large',
  'local',
  'global',
  'near',
  'best',
  'top',
  'any',
  'all',
  'our',
  'your',
  'their',
  'more',
  'clients',
  'client',
  'customers',
  'customer',
  'decision',
  'maker',
  'makers',
  'companies',
  'company',
  'business',
  'businesses',
  'people',
  'based',
]);

function cleanKeywordPhrase(raw: string): string {
  let phrase = raw.trim().replace(/^[-•*\d.)\s]+/, '').replace(/[.;:!?]+$/, '');
  if (!phrase) return '';

  const lower = phrase.toLowerCase();
  let working = lower;
  for (const stop of STOP_PHRASES) {
    working = working.replace(new RegExp(`\\b${stop}\\b`, 'gi'), ' ');
  }
  const tokens = working
    .replace(/[^a-z0-9&+\- ]/gi, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !FILLER_WORDS.has(t.toLowerCase()));

  if (tokens.length === 0) return '';
  const compact = tokens.slice(0, 3).join(' ');
  return compact
    .split(' ')
    .map((w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export function extractTargetKeywords(bp: Partial<BusinessProfile> | null | undefined): string[] {
  if (!bp) return [];
  const rawSources = [
    bp.preferredReferrals,
    bp.targetCustomers,
    bp.idealCustomerProfile,
    bp.requiredIntroductions,
    bp.partnershipRequirements,
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .join(', ');

  if (!rawSources) {
    const fallback = [bp.businessCategory, bp.industry]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .join(', ');
    if (!fallback) return [];
    return [cleanKeywordPhrase(fallback)].filter(Boolean);
  }

  const pieces = rawSources
    .split(/[,;\n/|]+|\band\b/i)
    .map((s) => cleanKeywordPhrase(s))
    .filter((s) => s.length >= 3);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const kw of pieces) {
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(kw);
    if (result.length >= 12) break;
  }
  return result;
}

export function buildPortalSearchUrl(presetId: PortalPresetId, keyword: string): string {
  const preset = PORTAL_PRESETS.find((p) => p.id === presetId) || PORTAL_PRESETS[0];
  return preset.buildUrl(keyword.trim());
}

export function detectPortalPresetFromUrl(url: string | undefined): PortalPresetId {
  const lower = (url || '').toLowerCase();
  if (lower.includes('bniconnect')) return 'bni_connect';
  if (lower.includes('linkedin.com')) return 'linkedin';
  if (lower.includes('instagram.com')) return 'instagram';
  return 'bni_connect';
}

function getNestedValue(obj: Record<string, unknown>, path: string[]): string {
  let current: unknown = obj;
  for (const key of path) {
    if (!current || typeof current !== 'object') return '';
    current = (current as Record<string, unknown>)[key];
  }
  if (typeof current === 'string') return current.trim();
  if (current && typeof current === 'object' && 'value' in (current as Record<string, unknown>)) {
    const inner = (current as Record<string, unknown>).value;
    if (typeof inner === 'string') return inner.trim();
  }
  return '';
}

export interface ParsedProfileDraft {
  name: string;
  companyName: string;
  businessCategory: string;
  industry: string;
  products: string;
  services: string;
  description: string;
  targetCustomers: string;
  preferredReferrals: string;
  geographicServiceArea: string;
}

/**
 * Safely parses user-pasted profile JSON (e.g. a member's own exported profile data)
 * or plain bio text locally in the browser with zero private API calls and zero AI quota.
 */
export function parseOwnProfileInput(raw: string): ParsedProfileDraft | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  // Strip optional leading label like "response:" before JSON object
  const braceStart = trimmed.indexOf('{');
  const braceEnd = trimmed.lastIndexOf('}');
  if (braceStart >= 0 && braceEnd > braceStart) {
    const candidateJson = trimmed.slice(braceStart, braceEnd + 1);
    try {
      const parsed = JSON.parse(candidateJson) as Record<string, unknown>;
      const root =
        parsed.content && typeof parsed.content === 'object'
          ? (parsed.content as Record<string, unknown>)
          : parsed;

      const firstName = getNestedValue(root, ['contact', 'firstName']);
      const lastName = getNestedValue(root, ['contact', 'lastName']);
      const fullName =
        [firstName, lastName].filter(Boolean).join(' ').trim() ||
        getNestedValue(root, ['contact', 'displayName']) ||
        getNestedValue(root, ['name']);

      const companyName =
        getNestedValue(root, ['business', 'companyName']) ||
        getNestedValue(root, ['companyName']);

      const primaryCat =
        getNestedValue(root, ['business', 'translatedPrimaryCategory']) ||
        getNestedValue(root, ['business', 'secondaryCategory']) ||
        getNestedValue(root, ['businessCategory']);

      const secondaryCat =
        getNestedValue(root, ['business', 'secondaryCategory']) ||
        getNestedValue(root, ['industry']) ||
        primaryCat;

      const myBusiness =
        getNestedValue(root, ['business', 'myBusiness']) ||
        getNestedValue(root, ['description']);

      const keywords = getNestedValue(root, ['business', 'keywords']);
      const topProduct =
        getNestedValue(root, ['topsProfile', 'topProduct']) ||
        getNestedValue(root, ['products']);
      const topProblem = getNestedValue(root, ['topsProfile', 'topProblemSolved']);
      const idealReferral =
        getNestedValue(root, ['topsProfile', 'idealReferral']) ||
        getNestedValue(root, ['preferredReferrals']);

      const city = getNestedValue(root, ['address', 'city']);
      const state = getNestedValue(root, ['address', 'state']);
      const area =
        [city, state].filter(Boolean).join(', ') ||
        getNestedValue(root, ['geographicServiceArea']);

      if (fullName || companyName || idealReferral || myBusiness) {
        return {
          name: fullName,
          companyName,
          businessCategory: primaryCat,
          industry: secondaryCat,
          products: topProduct,
          services: [myBusiness, keywords ? `Keywords: ${keywords}` : ''].filter(Boolean).join(' | '),
          description: [myBusiness, topProblem].filter(Boolean).join(' — '),
          targetCustomers: idealReferral,
          preferredReferrals: idealReferral,
          geographicServiceArea: area,
        };
      }
    } catch {
      // fall through to plain text extraction
    }
  }

  // Fallback for plain text pasted bios (e.g. from "Ideal Referral: ..." or bullet notes)
  const lines = trimmed
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const referralLine = lines.find((l) => /ideal referral|looking for|target customer/i.test(l));
  const companyLine = lines.find((l) => /company|business name/i.test(l));
  return {
    name: '',
    companyName: companyLine ? companyLine.replace(/^[^:]+:\s*/, '').trim() : '',
    businessCategory: '',
    industry: '',
    products: '',
    services: trimmed.slice(0, 300),
    description: trimmed.slice(0, 500),
    targetCustomers: referralLine ? referralLine.replace(/^[^:]+:\s*/, '').trim() : trimmed.slice(0, 300),
    preferredReferrals: referralLine ? referralLine.replace(/^[^:]+:\s*/, '').trim() : trimmed.slice(0, 300),
    geographicServiceArea: '',
  };
}
