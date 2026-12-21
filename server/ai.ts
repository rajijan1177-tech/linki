import { GoogleGenAI } from '@google/genai';
import type {
  AiUsageRecord,
  BusinessProfileRecord,
  DatabaseState,
  ImportedBusinessProfileRecord,
  MessageStyle,
  MissingConnectionGap,
  RecommendationCategory,
  StructuredBusinessProfile,
} from './types.ts';
import { nowIso, saveDb, uid } from './db.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

function recordAiUsage(
  state: DatabaseState,
  userId: string,
  action: AiUsageRecord['action'],
  model: string,
  inputText: string,
  outputText: string,
): void {
  const inputTokens = estimateTokens(inputText);
  const outputTokens = estimateTokens(outputText);
  const estimatedCostUsd =
    (inputTokens / 1000) * state.ai_settings.costPer1kInputUsd +
    (outputTokens / 1000) * state.ai_settings.costPer1kOutputUsd;
  state.ai_usage.unshift({
    id: uid('use'),
    userId,
    action,
    model,
    inputTokens,
    outputTokens,
    estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
    createdAt: nowIso(),
  });
  saveDb(state);
}

function assertAiKey(): void {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim() === '' || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
    throw new Error('AI service key is not configured. Please check your GEMINI_API_KEY secret in Settings > Secrets.');
  }
}

function formatBusinessProfile(bp: BusinessProfileRecord): string {
  return [
    `Name: ${bp.name}`,
    `Company: ${bp.companyName}`,
    `Category: ${bp.businessCategory}`,
    `Industry: ${bp.industry}`,
    `Products: ${bp.products}`,
    `Services: ${bp.services}`,
    `Description: ${bp.description}`,
    `Target Customers: ${bp.targetCustomers}`,
    `Ideal Customer Profile: ${bp.idealCustomerProfile}`,
    `Customer Problems Solved: ${bp.customerProblemsSolved}`,
    `Service Area: ${bp.geographicServiceArea}`,
    `Objectives: ${bp.businessObjectives}`,
    `Preferred Referrals: ${bp.preferredReferrals}`,
    `Required Introductions: ${bp.requiredIntroductions}`,
    `Partnership Requirements: ${bp.partnershipRequirements}`,
  ].join('\n');
}

function formatMemberProfile(p: ImportedBusinessProfileRecord): string {
  return [
    `ID: ${p.id}`,
    `Name: ${p.memberName}`,
    `Role: ${p.roleTitle}`,
    `Company: ${p.companyName}`,
    `Category: ${p.businessCategory}`,
    `Industry: ${p.industry}`,
    `Location: ${p.location}`,
    `Products: ${p.products}`,
    `Services: ${p.services}`,
    `Description: ${p.description}`,
    `Target Customers: ${p.targetCustomers}`,
    `Referral Needs: ${p.referralNeeds}`,
  ].join('\n');
}

function safeJsonParse<T>(raw: string | undefined, fallbackMsg: string): T {
  if (!raw || !raw.trim()) {
    throw new Error(fallbackMsg);
  }
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}

export async function structureBusinessProfileWithAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord,
): Promise<StructuredBusinessProfile> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';
  const prompt = `Analyze this user's business profile and produce a crisp structured business intelligence representation for two-way networking matching.

USER BUSINESS PROFILE:
${formatBusinessProfile(bp)}

Return strictly JSON matching the requested schema. Do not invent facts not implied by the profile.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are an executive B2B business intelligence analyst. Produce concise, evidence-based structured profiles.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          coreOfferings: { type: 'array', items: { type: 'string' } },
          idealBuyerSignals: { type: 'array', items: { type: 'string' } },
          complementaryIndustries: { type: 'array', items: { type: 'string' } },
          referralTriggers: { type: 'array', items: { type: 'string' } },
          partnershipThemes: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'summary',
          'coreOfferings',
          'idealBuyerSignals',
          'complementaryIndustries',
          'referralTriggers',
          'partnershipThemes',
        ],
      },
    },
  });

  const text = interaction.output_text || '';
  recordAiUsage(state, userId, 'profile_analysis', model, prompt, text);
  const parsed = safeJsonParse<Omit<StructuredBusinessProfile, 'generatedAt'>>(
    text,
    'AI did not return a valid structured business profile.',
  );
  return { ...parsed, generatedAt: nowIso() };
}

export interface TwoWayMatchOutput {
  profileId: string;
  category: RecommendationCategory;
  compatibilityScore: number;
  confidenceLabel: 'High' | 'Medium' | 'Emerging';
  explanation: string;
  mutualValueForUser: string;
  mutualValueForMember: string;
  potentialOpportunity: string;
  suggestedApproach: string;
  personalizedMessage: string;
  reasons: Array<{
    factor: string;
    detail: string;
    direction: 'helps_user' | 'helps_member' | 'mutual';
  }>;
}

export async function runTwoWayNetworkMatchWithAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord,
  profiles: ImportedBusinessProfileRecord[],
): Promise<TwoWayMatchOutput[]> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';

  const prompt = `Perform a TWO-WAY business compatibility evaluation between the user's business and EACH authorised member profile below.

USER BUSINESS PROFILE:
${formatBusinessProfile(bp)}

AUTHORISED MEMBER PROFILES (${profiles.length} total):
${profiles.map((p, idx) => `--- PROFILE ${idx + 1} ---\n${formatMemberProfile(p)}`).join('\n\n')}

Rules:
1. Evaluate BOTH directions: how the member helps the user, and how the user helps the member.
2. Never recommend solely because job titles are similar. Focus on complementary services, referral potential, shared target markets, or buyer/supplier fit.
3. Never fabricate prior meetings, shared contacts, or facts not present in the profiles.
4. Assign category ONLY from:
   - Potential Customers
   - Referral Partners
   - Strategic Partners
   - Complementary Businesses
   - Industry Connections
   - Potential Suppliers
   - Professional Collaborators
   - Market Expansion Connections
5. compatibilityScore must be an integer 45–98 reflecting genuine business overlap.
6. Write a UNIQUE, genuinely personalized introduction message for each member referencing BOTH their real work and the user's real business.
7. Include every single profileId from the list above, ranked highest compatibilityScore first.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are the Linki Business Intelligence Engine. Return strictly verified, evidence-based two-way matches in JSON.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            profileId: { type: 'string' },
            category: { type: 'string' },
            compatibilityScore: { type: 'integer' },
            confidenceLabel: { type: 'string' },
            explanation: { type: 'string' },
            mutualValueForUser: { type: 'string' },
            mutualValueForMember: { type: 'string' },
            potentialOpportunity: { type: 'string' },
            suggestedApproach: { type: 'string' },
            personalizedMessage: { type: 'string' },
            reasons: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  factor: { type: 'string' },
                  detail: { type: 'string' },
                  direction: { type: 'string' },
                },
                required: ['factor', 'detail', 'direction'],
              },
            },
          },
          required: [
            'profileId',
            'category',
            'compatibilityScore',
            'confidenceLabel',
            'explanation',
            'mutualValueForUser',
            'mutualValueForMember',
            'potentialOpportunity',
            'suggestedApproach',
            'personalizedMessage',
            'reasons',
          ],
        },
      },
    },
  });

  const text = interaction.output_text || '';
  recordAiUsage(state, userId, 'network_analysis', model, prompt, text);
  const parsed = safeJsonParse<TwoWayMatchOutput[]>(
    text,
    'AI did not return valid network matching results.',
  );

  const allowedCategories = new Set<RecommendationCategory>([
    'Potential Customers',
    'Referral Partners',
    'Strategic Partners',
    'Complementary Businesses',
    'Industry Connections',
    'Potential Suppliers',
    'Professional Collaborators',
    'Market Expansion Connections',
  ]);
  const validProfileIds = new Set(profiles.map((p) => p.id));

  return parsed
    .filter((item) => validProfileIds.has(item.profileId))
    .map((item) => ({
      ...item,
      category: allowedCategories.has(item.category)
        ? item.category
        : 'Complementary Businesses',
      compatibilityScore: Math.max(40, Math.min(99, Math.round(item.compatibilityScore || 70))),
      confidenceLabel: (
        item.confidenceLabel === 'High' || item.confidenceLabel === 'Medium'
          ? item.confidenceLabel
          : 'Emerging'
      ) as 'High' | 'Medium' | 'Emerging',
      reasons: (item.reasons || []).slice(0, 4).map((r) => ({
        factor: r.factor || 'Business Synergy',
        detail: r.detail || '',
        direction: (
          r.direction === 'helps_user' || r.direction === 'helps_member'
            ? r.direction
            : 'mutual'
        ) as 'helps_user' | 'helps_member' | 'mutual',
      })),
    }))
    .sort((a, b) => b.compatibilityScore - a.compatibilityScore);
}

export async function generatePersonalizedMessageWithAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord,
  member: ImportedBusinessProfileRecord,
  style: MessageStyle,
  opportunityContext: string,
): Promise<string> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';
  const prompt = `Write a unique, personalized networking message in the exact style "${style}".

SENDER (USER):
${formatBusinessProfile(bp)}

RECIPIENT (AUTHORISED MEMBER):
${formatMemberProfile(member)}

IDENTIFIED OPPORTUNITY:
${opportunityContext}

Guidelines:
- Reference specific products/services from BOTH profiles.
- Never invent personal history, past meetings, or shared contacts.
- Keep it natural, human, respectful, and ready to copy and send manually.
- Return ONLY the message body text with line breaks, no subject line or quotation marks wrapper.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You craft thoughtful, evidence-based B2B networking outreach messages tailored to two real business profiles.',
    store: false,
  });

  const message = (interaction.output_text || '').trim();
  if (!message) throw new Error('AI returned an empty message.');
  recordAiUsage(state, userId, 'message_generation', model, prompt, message);
  return message;
}

export async function analyzeMissingConnectionsWithAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord,
  profiles: ImportedBusinessProfileRecord[],
): Promise<MissingConnectionGap[]> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';
  const prompt = `Identify "MY MISSING CONNECTIONS" for this user by comparing their business profile against the categories currently represented in their available authorised network.

USER BUSINESS PROFILE:
${formatBusinessProfile(bp)}

CURRENT AVAILABLE NETWORK (${profiles.length} profiles):
${profiles.map((p) => `- ${p.memberName} (${p.companyName}): ${p.businessCategory} / ${p.industry}`).join('\n')}

Identify 5 high-value missing relationship types (industries, categories, decision-maker roles) that would unlock customers, referrals, or expansion, explain why each matters, and explain how to discover them through authorised channels. Return strictly JSON array.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are a strategic networking advisor. Highlight concrete missing relationship gaps honestly based on the supplied network.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            missingCategory: { type: 'string' },
            missingIndustry: { type: 'string' },
            relationshipType: { type: 'string' },
            whyItMatters: { type: 'string' },
            howToFindAuthorised: { type: 'string' },
            priority: { type: 'string' },
          },
          required: [
            'missingCategory',
            'missingIndustry',
            'relationshipType',
            'whyItMatters',
            'howToFindAuthorised',
            'priority',
          ],
        },
      },
    },
  });

  const text = interaction.output_text || '';
  recordAiUsage(state, userId, 'missing_connections', model, prompt, text);
  const parsed = safeJsonParse<MissingConnectionGap[]>(
    text,
    'AI did not return valid missing-connection insights.',
  );
  return parsed.slice(0, 6).map((item) => ({
    ...item,
    priority: item.priority === 'High' ? 'High' : 'Medium',
  }));
}

export async function analyzePageWithAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord | null,
  pageUrl: string,
  pageTitle: string,
  pageText: string,
): Promise<string> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';
  const prompt = `Analyse the following authorised browser page context for the user.

PAGE TITLE: ${pageTitle}
PAGE URL: ${pageUrl}
CONTENT:
${pageText.slice(0, 6000)}

${bp ? `USER BUSINESS PROFILE:\n${formatBusinessProfile(bp)}` : 'Note: User has not filled out their business profile yet.'}

Provide:
1. Concise summary of the page.
2. Key business or networking signals found.
3. Recommended next actions the user can manually take.
Stay strictly factual based on the provided text.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are the Linki page intelligence sidebar. Give crisp, factual, actionable business summaries.',
    store: false,
  });

  const out = (interaction.output_text || '').trim();
  if (!out) throw new Error('AI returned an empty page analysis.');
  recordAiUsage(state, userId, 'page_analysis', model, prompt, out);
  return out;
}

export async function chatWithAssistantAi(
  state: DatabaseState,
  userId: string,
  bp: BusinessProfileRecord | null,
  profiles: ImportedBusinessProfileRecord[],
  recommendationsSummary: string,
  pageContext: { url?: string; title?: string; content?: string } | null,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string,
): Promise<string> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';

  const contextBlock = [
    bp ? `USER BUSINESS PROFILE:\n${formatBusinessProfile(bp)}` : 'USER BUSINESS PROFILE: Not configured yet.',
    `AUTHORISED PROFILES AVAILABLE (${profiles.length}):\n${profiles
      .slice(0, 12)
      .map((p) => `- ${p.memberName} | ${p.companyName} | ${p.businessCategory} (${p.industry}) | ${p.location}`)
      .join('\n')}`,
    recommendationsSummary ? `LATEST RECOMMENDATIONS:\n${recommendationsSummary}` : '',
    pageContext?.title
      ? `ACTIVE BROWSER TAB:\nTitle: ${pageContext.title}\nURL: ${pageContext.url || ''}\n${(pageContext.content || '').slice(0, 2000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const priorTranscript = history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const prompt = `${contextBlock}

CONVERSATION HISTORY:
${priorTranscript || '(New conversation)'}

User: ${userMessage}
Assistant:`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are the Linki networking assistant. Answer specifically, honestly, and concisely using only the supplied business profile, active tab context, and authorised profiles. Never invent contacts or pretend actions were sent automatically; always remind users they stay in control of sending messages.',
    store: false,
  });

  const out = (interaction.output_text || '').trim();
  if (!out) throw new Error('AI returned an empty response.');
  recordAiUsage(state, userId, 'assistant_chat', model, prompt, out);
  return out;
}

export interface ExtractedProfileDraft {
  memberName: string;
  companyName: string;
  roleTitle: string;
  businessCategory: string;
  industry: string;
  location: string;
  products: string;
  services: string;
  description: string;
  targetCustomers: string;
  referralNeeds: string;
  verifiedProfileUrl: string;
}

export async function extractProfilesFromTextWithAi(
  state: DatabaseState,
  userId: string,
  rawText: string,
): Promise<ExtractedProfileDraft[]> {
  assertAiKey();
  const model = state.ai_settings.activeModel || 'gemini-helium';
  const trimmed = rawText.trim().slice(0, 12000);
  if (!trimmed) {
    throw new Error('Please paste profile or directory text to extract.');
  }

  const prompt = `Extract one or more structured business profiles from the user-supplied text below.

TEXT:
${trimmed}

Strict rules:
1. Extract ONLY facts explicitly stated in the text. Never invent names, companies, emails, referral needs, or facts.
2. Set verifiedProfileUrl ONLY if a literal http:// or https:// URL appears in the text for that person; otherwise set it to "".
3. If a field is not mentioned, return "" (empty string).
4. Return at most 20 profiles.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You parse user-supplied business networking bios and directories into clean structured JSON without fabricating missing details.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            memberName: { type: 'string' },
            companyName: { type: 'string' },
            roleTitle: { type: 'string' },
            businessCategory: { type: 'string' },
            industry: { type: 'string' },
            location: { type: 'string' },
            products: { type: 'string' },
            services: { type: 'string' },
            description: { type: 'string' },
            targetCustomers: { type: 'string' },
            referralNeeds: { type: 'string' },
            verifiedProfileUrl: { type: 'string' },
          },
          required: [
            'memberName',
            'companyName',
            'roleTitle',
            'businessCategory',
            'industry',
            'location',
            'products',
            'services',
            'description',
            'targetCustomers',
            'referralNeeds',
            'verifiedProfileUrl',
          ],
        },
      },
    },
  });

  const text = interaction.output_text || '';
  recordAiUsage(state, userId, 'profile_analysis', model, prompt, text);
  const parsed = safeJsonParse<ExtractedProfileDraft[]>(
    text,
    'Could not extract structured profiles from the pasted text.',
  );

  return (Array.isArray(parsed) ? parsed : [])
    .filter((p) => p && (p.memberName?.trim() || p.companyName?.trim()))
    .slice(0, 20)
    .map((p) => ({
      memberName: (p.memberName || '').trim().slice(0, 120),
      companyName: (p.companyName || '').trim().slice(0, 160),
      roleTitle: (p.roleTitle || '').trim().slice(0, 120),
      businessCategory: (p.businessCategory || p.industry || '').trim().slice(0, 120),
      industry: (p.industry || p.businessCategory || '').trim().slice(0, 120),
      location: (p.location || '').trim().slice(0, 120),
      products: (p.products || '').trim().slice(0, 500),
      services: (p.services || '').trim().slice(0, 500),
      description: (p.description || '').trim().slice(0, 1000),
      targetCustomers: (p.targetCustomers || '').trim().slice(0, 500),
      referralNeeds: (p.referralNeeds || '').trim().slice(0, 500),
      verifiedProfileUrl: (p.verifiedProfileUrl || '').trim().slice(0, 500),
    }));
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  domain: string;
}

export interface WebSearchResponse {
  query: string;
  summary: string;
  results: WebSearchResultItem[];
  searchedAt: string;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function searchWebWithAi(
  state: DatabaseState,
  userId: string | null,
  query: string,
): Promise<WebSearchResponse> {
  assertAiKey();
  const cleanQuery = query.trim().slice(0, 240);
  if (!cleanQuery) {
    throw new Error('Please enter a search query.');
  }

  const model = state.ai_settings.activeModel || 'gemini-helium';
  const prompt = `Search the web for: "${cleanQuery}"

Provide a clear, factual, easy-to-scan overview answering this query directly for a business user browsing inside Linki.
Include concrete details, key companies/profiles/pages found, and practical next steps when relevant.
Write concise short paragraphs and plain bullet lines starting with "- ". Do not invent URLs or facts.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction:
      'You are the built-in web search engine inside the Linki browser. Use Google Search grounding to return accurate, up-to-date summaries with verified web citations.',
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const summary = (interaction.output_text || '').trim();
  const seen = new Set<string>();
  const results: WebSearchResultItem[] = [];

  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && isSafeHttpUrl(ann.url)) {
              const normalized = ann.url.trim();
              if (seen.has(normalized)) continue;
              seen.add(normalized);
              let domain = normalized;
              try {
                domain = new URL(normalized).hostname.replace(/^www\./i, '');
              } catch {
                // keep normalized
              }
              results.push({
                title: (ann.title || domain).trim().slice(0, 140),
                url: normalized,
                domain,
              });
            }
          }
        }
      }
    }
  }

  if (!summary && results.length === 0) {
    throw new Error('Search returned no results. Please try a different query.');
  }

  if (userId) {
    recordAiUsage(state, userId, 'page_analysis', model, prompt, summary);
  }

  return {
    query: cleanQuery,
    summary,
    results: results.slice(0, 12),
    searchedAt: nowIso(),
  };
}
