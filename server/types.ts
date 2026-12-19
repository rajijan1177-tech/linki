export type SubscriptionStatus =
  | 'free'
  | 'trialing'
  | 'active'
  | 'expired'
  | 'cancelled';

export type PaymentStatus =
  | 'pending'
  | 'successful'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded';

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

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  emailVerified: boolean;
  status: 'active' | 'suspended';
  role: 'user' | 'admin';
  createdAt: string;
  updatedAt: string;
}

export interface UserProfileRecord {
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

export interface BusinessProfileRecord {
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

export interface EmailVerificationRecord {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  purpose: 'registration' | 'password_reset';
  otpHash: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  verified: boolean;
  lastSentAt: string;
  createdAt: string;
}

export interface SubscriptionPlanRecord {
  id: string;
  code: 'free' | 'pro_monthly' | 'pro_annual' | string;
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

export interface SubscriptionRecord {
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
}

export interface PaymentRecord {
  id: string;
  userId: string;
  subscriptionId: string | null;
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
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  userId: string;
  paymentId: string;
  planName: string;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  issuedAt: string;
}

export interface PaymentWebhookRecord {
  id: string;
  provider: PaymentProvider;
  eventId: string;
  eventType: string;
  signatureVerified: boolean;
  payloadSummary: string;
  processed: boolean;
  receivedAt: string;
}

export interface AiUsageRecord {
  id: string;
  userId: string;
  action:
    | 'page_analysis'
    | 'profile_analysis'
    | 'network_analysis'
    | 'message_generation'
    | 'missing_connections'
    | 'assistant_chat';
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  createdAt: string;
}

export interface AiConversationRecord {
  id: string;
  userId: string;
  title: string;
  contextUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageRecord {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface AuthorisedDataSourceRecord {
  id: string;
  name: string;
  sourceType:
    | 'demo_chapter'
    | 'demo_directory'
    | 'user_supplied'
    | 'approved_api';
  description: string;
  isDemonstration: boolean;
  isEnabled: boolean;
  baseUrl: string;
  profileCount: number;
  lastSyncedAt: string;
}

export interface WebsiteIntegrationRecord {
  id: string;
  name: string;
  domain: string;
  category: string;
  adapterType:
    | 'approved_api'
    | 'user_supplied'
    | 'demo_sandbox'
    | 'browse_only';
  status: 'active' | 'suspended' | 'planned';
  mode: 'test' | 'live';
  permissions: string[];
  notes: string;
  healthStatus: 'healthy' | 'degraded' | 'offline';
  updatedAt: string;
}

export interface IntegrationConsentRecord {
  id: string;
  userId: string;
  integrationId: string;
  consented: boolean;
  scopeSummary: string;
  updatedAt: string;
}

export interface ImportedBusinessProfileRecord {
  id: string;
  userId: string | null; // null = shared authorised demonstration directory profile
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

export interface GeneratedMessageVersion {
  style: MessageStyle;
  content: string;
  createdAt: string;
}

export interface RecommendationRecord {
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
  messageHistory: GeneratedMessageVersion[];
  analyzedAt: string;
}

export interface RecommendationReasonRecord {
  id: string;
  recommendationId: string;
  factor: string;
  detail: string;
  direction: 'helps_user' | 'helps_member' | 'mutual';
}

export interface SavedConnectionRecord {
  id: string;
  userId: string;
  recommendationId: string;
  profileId: string;
  createdAt: string;
}

export interface ContactHistoryItem {
  id: string;
  note: string;
  stage: PipelineStage;
  loggedAt: string;
}

export interface ConnectionPipelineRecord {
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
  history: ContactHistoryItem[];
  updatedAt: string;
}

export interface FollowUpReminderRecord {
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

export interface UserConsentRecord {
  id: string;
  userId: string;
  consentKey:
    | 'terms_of_service'
    | 'privacy_policy'
    | 'ai_profile_processing'
    | 'authorised_sources_only';
  granted: boolean;
  updatedAt: string;
}

export interface AdminUserRecord {
  id: string;
  label: string;
  passwordHash: string;
  claimedAt: string;
}

export interface AdminActivityLogRecord {
  id: string;
  actor: string;
  category: 'auth' | 'subscription' | 'payment' | 'integration' | 'ai' | 'user' | 'security';
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface PaymentGatewayConfig {
  provider: PaymentProvider;
  mode: 'test' | 'live';
  enabled: boolean;
  webhookConfigured: boolean;
  updatedAt: string;
}

export interface AiSettingsConfig {
  activeModel: string;
  fallbackNotice: string;
  pageAnalysisEnabled: boolean;
  networkMatchingEnabled: boolean;
  messageGenerationEnabled: boolean;
  missingConnectionsEnabled: boolean;
  costPer1kInputUsd: number;
  costPer1kOutputUsd: number;
  updatedAt: string;
}

export interface MissingConnectionGap {
  missingCategory: string;
  missingIndustry: string;
  relationshipType: string;
  whyItMatters: string;
  howToFindAuthorised: string;
  priority: 'High' | 'Medium';
}

export interface DatabaseState {
  users: UserRecord[];
  user_profiles: UserProfileRecord[];
  business_profiles: BusinessProfileRecord[];
  email_verifications: EmailVerificationRecord[];
  subscription_plans: SubscriptionPlanRecord[];
  subscriptions: SubscriptionRecord[];
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  payment_webhooks: PaymentWebhookRecord[];
  ai_usage: AiUsageRecord[];
  ai_conversations: AiConversationRecord[];
  ai_messages: AiMessageRecord[];
  authorised_data_sources: AuthorisedDataSourceRecord[];
  website_integrations: WebsiteIntegrationRecord[];
  integration_consents: IntegrationConsentRecord[];
  imported_business_profiles: ImportedBusinessProfileRecord[];
  recommendations: RecommendationRecord[];
  recommendation_reasons: RecommendationReasonRecord[];
  saved_connections: SavedConnectionRecord[];
  connection_pipeline: ConnectionPipelineRecord[];
  follow_up_reminders: FollowUpReminderRecord[];
  user_consents: UserConsentRecord[];
  admin_users: AdminUserRecord[];
  admin_activity_logs: AdminActivityLogRecord[];
  payment_gateways: PaymentGatewayConfig[];
  ai_settings: AiSettingsConfig;
  missing_connections: Record<string, { items: MissingConnectionGap[]; generatedAt: string }>;
}
