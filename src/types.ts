export type SubscriptionStatus = 'free' | 'trialing' | 'active' | 'expired' | 'cancelled';
export type PaymentStatus = 'pending' | 'successful' | 'failed' | 'expired' | 'cancelled' | 'refunded';
export type PaymentProvider = 'stripe' | 'razorpay';

export type RecommendationCategory =
  | 'Potential Customers'
  | 'Referral Partners'
  | 'Strategic Partners'
  | 'Complementary Businesses'
  | 'Industry Connections'
  | 'Potential Suppliers'
  | 'Professional Collaborators'
  | 'Market Expansion Connections';

export type PipelineStage =
  | 'Recommended'
  | 'Saved'
  | 'Planning to Connect'
  | 'Contacted'
  | 'Meeting Scheduled'
  | 'Follow-up Required'
  | 'Business Opportunity'
  | 'Converted';

export type MessageStyle =
  | 'Friendly introduction'
  | 'Professional introduction'
  | 'Business collaboration'
  | 'Referral opportunity'
  | 'One-to-one meeting request'
  | 'Short connection request'
  | 'Strategic partnership';

export const MESSAGE_STYLES: MessageStyle[] = [
  'Professional introduction',
  'Friendly introduction',
  'Business collaboration',
  'Referral opportunity',
  'One-to-one meeting request',
  'Short connection request',
  'Strategic partnership',
];

export const RECOMMENDATION_CATEGORIES: RecommendationCategory[] = [
  'Potential Customers',
  'Referral Partners',
  'Strategic Partners',
  'Complementary Businesses',
  'Industry Connections',
  'Potential Suppliers',
  'Professional Collaborators',
  'Market Expansion Connections',
];

export const PIPELINE_STAGES: PipelineStage[] = [
  'Recommended',
  'Saved',
  'Planning to Connect',
  'Contacted',
  'Meeting Scheduled',
  'Follow-up Required',
  'Business Opportunity',
  'Converted',
];

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  status: 'active' | 'suspended';
  role: 'user' | 'admin';
  createdAt: string;
}

export interface UserProfile {
  id: string;
  userId: string;
  theme: 'light' | 'dark';
  defaultSearchEngine: string;
  timezone: string;
  onboardingComplete: boolean;
  updatedAt: string;
}

export interface StructuredBusinessProfile {
  summary: string;
  coreOfferings: string[];
  idealBuyerSignals: string[];
  complementaryIndustries: string[];
  referralTriggers: string[];
  partnershipThemes: string[];
  generatedAt: string;
}

export interface BusinessProfile {
  id: string;
  userId: string;
  name: string;
  companyName: string;
  businessCategory: string;
  industry: string;
  products: string;
  services: string;
  description: string;
  targetCustomers: string;
  idealCustomerProfile: string;
  customerProblemsSolved: string;
  geographicServiceArea: string;
  businessObjectives: string;
  preferredReferrals: string;
  requiredIntroductions: string;
  partnershipRequirements: string;
  structuredRepresentation: StructuredBusinessProfile | null;
  updatedAt: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  audience: string;
  billingCycle: 'free' | 'monthly' | 'annual';
  priceCents: number;
  currency: string;
  trialDays: number;
  aiRequestsLimit: number;
  networkAnalysesLimit: number;
  features: string[];
  isActive: boolean;
  updatedAt: string;
}

export interface SubscriptionInfo {
  isPremium: boolean;
  status: SubscriptionStatus;
  subscription: {
    id: string;
    userId: string;
    planId: string;
    planCode: string;
    provider: PaymentProvider | 'none';
    status: SubscriptionStatus;
    startDate: string;
    expiryDate: string | null;
    renewalDate: string | null;
    autoRenew: boolean;
    updatedAt: string;
  } | null;
  plan: SubscriptionPlan | null;
}

export interface PaymentItem {
  id: string;
  planId: string;
  provider: PaymentProvider;
  providerOrderId: string;
  providerPaymentId: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  mode: 'test' | 'live';
  description: string;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  paymentId: string;
  planName: string;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  issuedAt: string;
}

export interface AuthorisedDataSource {
  id: string;
  name: string;
  sourceType: 'demo_chapter' | 'demo_directory' | 'user_supplied' | 'approved_api';
  description: string;
  isDemonstration: boolean;
  isEnabled: boolean;
  baseUrl: string;
  profileCount: number;
  lastSyncedAt: string;
}

export interface MemberProfile {
  id: string;
  userId: string | null;
  sourceId: string;
  isDemonstration: boolean;
  memberName: string;
  avatarUrl: string | null;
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
  websiteUrl: string;
  createdAt: string;
}

export interface RecommendationReason {
  id: string;
  recommendationId: string;
  factor: string;
  detail: string;
  direction: 'helps_user' | 'helps_member' | 'mutual';
}

export interface MessageVersion {
  style: MessageStyle;
  content: string;
  createdAt: string;
}

export interface EnrichedRecommendation {
  id: string;
  userId: string;
  profileId: string;
  category: RecommendationCategory;
  compatibilityScore: number;
  confidenceLabel: 'High' | 'Medium' | 'Emerging';
  explanation: string;
  mutualValueForUser: string;
  mutualValueForMember: string;
  potentialOpportunity: string;
  suggestedApproach: string;
  dataSourceLabel: string;
  isDemonstration: boolean;
  activeMessageStyle: MessageStyle;
  activeMessage: string;
  messageHistory: MessageVersion[];
  analyzedAt: string;
  member: MemberProfile | null;
  reasons: RecommendationReason[];
  isSaved: boolean;
  pipelineStage: PipelineStage;
  pipelineId: string | null;
}

export interface MissingConnectionGap {
  missingCategory: string;
  missingIndustry: string;
  relationshipType: string;
  whyItMatters: string;
  howToFindAuthorised: string;
  priority: 'High' | 'Medium';
}

export interface PipelineItem {
  id: string;
  userId: string;
  recommendationId: string | null;
  profileId: string;
  memberName: string;
  companyName: string;
  category: string;
  stage: PipelineStage;
  notes: string;
  meetingDate: string | null;
  opportunityValue: string;
  history: Array<{ id: string; note: string; stage: PipelineStage; loggedAt: string }>;
  updatedAt: string;
}

export interface FollowUpReminder {
  id: string;
  userId: string;
  pipelineId: string;
  memberName: string;
  companyName: string;
  dueDate: string;
  note: string;
  completed: boolean;
  createdAt: string;
}

export interface AiConversation {
  id: string;
  title: string;
  contextUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  loading: boolean;
  faviconLabel?: string;
}

export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface BrowserHistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: string;
}

export interface BrowserDownloadItem {
  id: string;
  filename: string;
  source: string;
  sizeLabel: string;
  status: 'Completed' | 'Ready';
  downloadedAt: string;
}

export interface MePayload {
  user: PublicUser;
  userProfile: UserProfile | null;
  businessProfile: BusinessProfile | null;
  subscription: SubscriptionInfo;
  aiUsage: {
    aiRequests: number;
    networkAnalyses: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  stats: {
    recommendationsCount: number;
    savedCount: number;
    pendingFollowUps: number;
  };
}
