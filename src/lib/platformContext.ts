export interface PlatformProfile {
  id:
    | 'instagram'
    | 'linkedin'
    | 'youtube'
    | 'x'
    | 'facebook'
    | 'directory'
    | 'google'
    | 'reddit'
    | 'ecommerce'
    | 'general';
  name: string;
  focusLabel: string;
  summary: string;
  blocksIframe: boolean;
  quickPrompts: string[];
  manualTip: string;
  systemHint: string;
}

const PLATFORM_DEFINITIONS: Record<PlatformProfile['id'], Omit<PlatformProfile, 'id'>> = {
  instagram: {
    name: 'Instagram',
    focusLabel: 'Target audience, creators & brand partners',
    summary:
      'Focuses on finding your ideal Instagram buyer personas, creator collaborations, niche keywords, and friendly DM openers based on your business profile.',
    blocksIframe: true,
    quickPrompts: [
      'Suggest my ideal Instagram target audience & buyer personas.',
      'Recommend creator & niche account types to collaborate with.',
      'Suggest Instagram bio keywords, content pillars & hashtags.',
      'Draft a warm, non-salesy Instagram collaboration DM.',
    ],
    manualTip: 'Paste an Instagram bio, captions, or About details you are authorised to review.',
    systemHint:
      'The user is working in Instagram mode. Tailor every recommendation to Instagram: target audience segments, creator/micro-influencer partner types, content hooks, hashtags, and short conversational DM drafts. Do not claim to read private Instagram accounts.',
  },
  linkedin: {
    name: 'LinkedIn',
    focusLabel: 'Decision-makers, buyers & B2B referral partners',
    summary:
      'Focuses on identifying decision-maker titles, complementary B2B service partners, profile positioning, and concise connection notes.',
    blocksIframe: true,
    quickPrompts: [
      'Which decision-maker job titles should I target on LinkedIn?',
      'Identify complementary B2B partners for mutual referrals.',
      'Draft a concise LinkedIn connection note (under 300 characters).',
      'Suggest ways to sharpen my LinkedIn headline & About section.',
    ],
    manualTip: 'Paste a LinkedIn About section, headline, or company summary you are authorised to review.',
    systemHint:
      'The user is working in LinkedIn mode. Tailor recommendations to B2B decision-makers, job titles, industry verticals, complementary service partners, profile positioning, and concise connection notes (<300 chars).',
  },
  youtube: {
    name: 'YouTube',
    focusLabel: 'Channels, sponsors & audience overlap',
    summary:
      'Focuses on identifying relevant channel niches, sponsor/guest opportunities, and educational topics your buyers watch.',
    blocksIframe: true,
    quickPrompts: [
      'What YouTube channel niches do my ideal customers watch?',
      'Suggest video topics or podcast guest angles for my business.',
      'Draft a sponsorship or guest-collaboration outreach message.',
      'Identify complementary creators for joint webinars or demos.',
    ],
    manualTip: 'Paste a YouTube channel description or video summary you want analysed.',
    systemHint:
      'The user is working in YouTube mode. Focus on viewer personas, channel niches, guest/sponsor partnerships, content ideas, and creator outreach emails.',
  },
  x: {
    name: 'X (Twitter)',
    focusLabel: 'Founders, industry conversations & communities',
    summary:
      'Focuses on communities, founder circles, conversation topics, and short reply/DM starters.',
    blocksIframe: true,
    quickPrompts: [
      'Which founder & industry niches should I follow on X?',
      'Suggest 3 authority-building post topics for my buyers.',
      'Draft a short, thoughtful reply or intro DM opener.',
      'What keywords should I monitor for warm buying signals?',
    ],
    manualTip: 'Paste a bio, thread, or public post snippet you want analysed.',
    systemHint:
      'The user is working in X (Twitter) mode. Focus on concise posts, founder/industry communities, buying-signal keywords, and brief reply/DM openers.',
  },
  facebook: {
    name: 'Facebook',
    focusLabel: 'Local communities, groups & SMB buyers',
    summary:
      'Focuses on community group themes, local customer segments, and friendly referral introductions.',
    blocksIframe: true,
    quickPrompts: [
      'Which Facebook group themes match my ideal customers?',
      'Suggest local community engagement ideas for my business.',
      'Draft a helpful, non-promotional group introduction post.',
      'Suggest complementary local businesses to co-market with.',
    ],
    manualTip: 'Paste a business page bio, post, or group rules summary you want analysed.',
    systemHint:
      'The user is working in Facebook mode. Focus on local audiences, community groups, trust-first engagement posts, and local co-marketing partners.',
  },
  directory: {
    name: 'Business Directory',
    focusLabel: 'Mutual referral partners & chapter matches',
    summary:
      'Focuses on two-way referral synergy, complementary trade categories, and warm introduction strategies across authorised directory profiles.',
    blocksIframe: false,
    quickPrompts: [
      'Who are my strongest mutual referral partners here?',
      'Find businesses whose customers need my services.',
      'Which referral categories am I missing right now?',
      'Prepare a 1-to-1 networking meeting agenda.',
    ],
    manualTip: 'Select a profile or import a permitted CSV directory export for batch matching.',
    systemHint:
      'The user is reviewing a business networking directory. Focus on two-way referral compatibility, complementary categories, missing network roles, and warm 1-to-1 meeting preparation.',
  },
  google: {
    name: 'Web Search',
    focusLabel: 'Market research & prospect discovery',
    summary:
      'Google blocks web-preview embedding inside iframes for security. Open your search in a normal tab or use Linki to craft targeted search queries and prospect criteria.',
    blocksIframe: true,
    quickPrompts: [
      'Write exact search queries to find my ideal B2B clients.',
      'Write search queries to discover complementary referral partners.',
      'Suggest industries & cities to focus my next outreach sprint.',
      'Summarise what signals qualify a strong prospect website.',
    ],
    manualTip: 'Paste company details or a website About page snippet to evaluate fit.',
    systemHint:
      'The user is doing web search / prospect research. Suggest sharp search operators/queries, qualification criteria, ideal industries, and outreach angles.',
  },
  reddit: {
    name: 'Reddit',
    focusLabel: 'Customer pain points & niche communities',
    summary:
      'Focuses on relevant subreddits, buyer pain points, and authentic value-first responses.',
    blocksIframe: true,
    quickPrompts: [
      'Which subreddit topics attract my target customers?',
      'List common pain points I should look for in discussions.',
      'Draft a helpful, non-salesy answer framework for prospects.',
      'Suggest research questions to validate demand.',
    ],
    manualTip: 'Paste a public discussion or post summary you want analysed.',
    systemHint:
      'The user is working in Reddit mode. Focus on relevant communities, genuine customer pain points, and non-promotional helpful replies.',
  },
  ecommerce: {
    name: 'Store / Marketplace',
    focusLabel: 'Buyers, product positioning & B2B resellers',
    summary:
      'Focuses on product positioning, wholesale/reseller opportunities, and target shopper segments.',
    blocksIframe: false,
    quickPrompts: [
      'Identify ideal buyer segments for this product line.',
      'Suggest complementary brands for bundle or cross-promo deals.',
      'Highlight positioning improvements to convert B2B buyers.',
      'Draft a distributor or reseller outreach email.',
    ],
    manualTip: 'Paste a product listing or store About section to analyse.',
    systemHint:
      'The user is analysing an e-commerce store or marketplace. Focus on buyer segments, product positioning, cross-promotion brands, and reseller/wholesale opportunities.',
  },
  general: {
    name: 'Web Workspace',
    focusLabel: 'Universal page & audience intelligence',
    summary:
      'Adapts to whatever website you visit using explicitly authorised or pasted content.',
    blocksIframe: false,
    quickPrompts: [
      'Who should I connect with based on my business profile?',
      'Suggest target audiences & complementary referral partners.',
      'Which business categories am I missing in my network?',
      'Draft a personalised introduction message.',
    ],
    manualTip: 'Paste any authorised profile bio, About page, or company summary to analyse.',
    systemHint:
      'Give crisp, evidence-based business intelligence, target-audience ideas, and networking strategies tailored to the user business profile and any pasted text.',
  },
};

const BLOCKED_HOST_PATTERNS: Array<{ match: RegExp; id: PlatformProfile['id'] }> = [
  { match: /(^|\.)instagram\.com$/i, id: 'instagram' },
  { match: /(^|\.)linkedin\.com$/i, id: 'linkedin' },
  { match: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, id: 'youtube' },
  { match: /(^|\.)x\.com$|(^|\.)twitter\.com$/i, id: 'x' },
  { match: /(^|\.)facebook\.com$|(^|\.)fb\.com$/i, id: 'facebook' },
  { match: /(^|\.)reddit\.com$/i, id: 'reddit' },
  { match: /(^|\.)google\./i, id: 'google' },
  { match: /(^|\.)bing\.com$/i, id: 'google' },
  { match: /(^|\.)duckduckgo\.com$/i, id: 'google' },
  { match: /(^|\.)bni\.com$|(^|\.)bniconnectglobal\.com$/i, id: 'directory' },
];

export const PLATFORM_LAUNCH_APPS: Array<{
  id: PlatformProfile['id'];
  name: string;
  url: string;
  tagline: string;
}> = [
  {
    id: 'instagram',
    name: 'Instagram',
    url: 'https://www.instagram.com',
    tagline: 'Audience, creators & DMs',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    url: 'https://www.linkedin.com',
    tagline: 'Decision-makers & B2B',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    tagline: 'Channels & sponsors',
  },
  {
    id: 'x',
    name: 'X',
    url: 'https://x.com',
    tagline: 'Founders & communities',
  },
];

export function detectPlatform(rawUrl: string | undefined): PlatformProfile {
  if (!rawUrl || rawUrl === 'demo://new-tab') {
    return { id: 'general', ...PLATFORM_DEFINITIONS.general };
  }
  if (
    rawUrl === 'demo://chapter-directory' ||
    rawUrl === 'demo://partner-directory' ||
    rawUrl.startsWith('demo://profile/')
  ) {
    return { id: 'directory', ...PLATFORM_DEFINITIONS.directory };
  }
  if (rawUrl.startsWith('demo://search')) {
    return {
      id: 'google',
      ...PLATFORM_DEFINITIONS.google,
      blocksIframe: false,
      summary:
        'Live in-app web search powered by grounded citations and matched against your authorised Linki workspace directories.',
    };
  }
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    for (const entry of BLOCKED_HOST_PATTERNS) {
      if (entry.match.test(host)) {
        const def = PLATFORM_DEFINITIONS[entry.id];
        return {
          id: entry.id,
          ...def,
          // Known sites that block iframe embedding in web previews
          blocksIframe: entry.id === 'directory' ? true : def.blocksIframe,
        };
      }
    }
    if (/(shopify|amazon|etsy|flipkart|alibaba|indiamart)/i.test(host)) {
      return { id: 'ecommerce', ...PLATFORM_DEFINITIONS.ecommerce, blocksIframe: true };
    }
    return { id: 'general', ...PLATFORM_DEFINITIONS.general };
  } catch {
    return { id: 'general', ...PLATFORM_DEFINITIONS.general };
  }
}

export function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return rawUrl;
  }
}

export function extractDirectUrl(rawInput: string): string | null {
  const cleaned = (rawInput || '')
    .trim()
    .replace(/^[\s\-–—•'"`]+/, '')
    .replace(/[\s'"`]+$/, '');
  if (!cleaned) return null;

  if (/^demo:\/\//i.test(cleaned)) {
    return cleaned;
  }

  const embeddedHttp = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
  if (embeddedHttp && embeddedHttp[0] === cleaned) {
    try {
      const u = new URL(cleaned);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      return null;
    }
  }

  if (embeddedHttp && cleaned.length < embeddedHttp[0].length + 4) {
    try {
      const u = new URL(embeddedHttp[0]);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      return null;
    }
  }

  // Bare domain with optional path/query (e.g., bniconnectglobal.com/login/, www.instagram.com)
  if (!/\s/.test(cleaned) && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{2,5})?(?:[/?#].*)?$/i.test(cleaned)) {
    try {
      return new URL(`https://${cleaned}`).toString();
    } catch {
      return null;
    }
  }

  return null;
}

export function normalizeSmartInput(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return 'demo://new-tab';
  const direct = extractDirectUrl(trimmed);
  if (direct) return direct;
  return `demo://search?q=${encodeURIComponent(trimmed)}`;
}

