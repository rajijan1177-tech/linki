import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ClipboardPaste,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  Lock,
  LogOut,
  Menu,
  Moon,
  Network,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatDate, formatDateTime, formatMoney } from '../lib/api.ts';
import { CSV_TEMPLATE_CONTENT, parseProfilesCsv, type ParsedProfileDraft } from '../lib/csv.ts';
import type {
  AiConversation,
  AuthorisedDataSource,
  BusinessProfile,
  EnrichedRecommendation,
  FollowUpReminder,
  InvoiceItem,
  MePayload,
  MemberProfile,
  MessageStyle,
  MissingConnectionGap,
  PaymentItem,
  PaymentProvider,
  PipelineItem,
  PipelineStage,
  SubscriptionPlan,
} from '../types.ts';
import { PIPELINE_STAGES, RECOMMENDATION_CATEGORIES } from '../types.ts';
import { RecommendationCard } from './RecommendationCard.tsx';

export type DashboardSection =
  | 'overview'
  | 'profile'
  | 'analyse'
  | 'recommendations'
  | 'missing'
  | 'pipeline'
  | 'reports'
  | 'chats'
  | 'subscription'
  | 'payments'
  | 'settings';

interface UserDashboardProps {
  section: DashboardSection;
  me: MePayload;
  sources: AuthorisedDataSource[];
  profiles: MemberProfile[];
  recommendations: EnrichedRecommendation[];
  lastAnalyzedAt: string | null;
  availableProfilesCount: number;
  missingConnections: { items: MissingConnectionGap[]; generatedAt: string } | null;
  pipeline: PipelineItem[];
  reminders: FollowUpReminder[];
  conversations: AiConversation[];
  theme: 'light' | 'dark';
  onSectionChange: (section: DashboardSection) => void;
  onBackToBrowser: () => void;
  onToggleTheme: () => void;
  onRefreshAll: () => Promise<void>;
  onRunNetworkAnalysis: (sourceIds: string[]) => void;
  onOpenProfileInBrowser: (url: string, title: string) => void;
  onOpenTopMatches: () => void;
  onOpenAiSidebar: () => void;
  onRecordDownload: (filename: string, source: string, sizeLabel: string) => void;
  onLogout: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const SAMPLE_BUSINESS_PROFILE = {
  name: 'Maya Deshmukh',
  companyName: 'AxisFlow Industrial Automation',
  businessCategory: 'Industrial Automation',
  industry: 'Manufacturing Technology',
  products: 'PLC/SCADA control panels, automated conveyor cells, IoT energy meters',
  services: 'Turnkey factory automation, robotics retrofits, OEE monitoring deployment',
  description:
    'We help mid-market manufacturing plants automate repetitive production lines, reduce unplanned downtime, and gain real-time visibility into floor efficiency.',
  targetCustomers: 'Factory owners, plant directors, cold-chain warehouse operators, pharma manufacturers',
  idealCustomerProfile: 'Manufacturing facilities with 50–500 staff expanding production or upgrading legacy lines',
  customerProblemsSolved: 'Manual bottlenecks, high rejection rates, rising labour and power costs',
  geographicServiceArea: 'India, Singapore, and export-oriented hubs',
  businessObjectives: 'Win 12 turnkey plant automation contracts and build 5 active referral partnerships this year',
  preferredReferrals: 'Factory architects, manufacturing consultants, industrial real estate advisors',
  requiredIntroductions: 'Greenfield industrial project owners, plant operations heads, warehouse founders',
  partnershipRequirements: 'Mutual B2B referral exchange with commercial builders, solar EPCs, and lean advisors',
};

export function UserDashboard(props: UserDashboardProps) {
  const { section, me, sources, profiles, recommendations, missingConnections, pipeline, reminders, conversations, theme } = props;
  const isPremium = me.subscription.isPremium;
  const isExpired = me.subscription.status === 'expired';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Business profile form state
  const [bpDraft, setBpDraft] = useState<Partial<BusinessProfile>>(me.businessProfile || {});
  const [savingBp, setSavingBp] = useState(false);
  const [structuringBp, setStructuringBp] = useState(false);
  const [bpError, setBpError] = useState<string | null>(null);

  // Source selection & manual profile import
  const [selectedSources, setSelectedSources] = useState<string[]>(sources.map((s) => s.id));
  const [importTab, setImportTab] = useState<'paste' | 'csv' | 'manual'>('paste');
  const [rawPasteText, setRawPasteText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [previewDrafts, setPreviewDrafts] = useState<ParsedProfileDraft[]>([]);
  const [batchImporting, setBatchImporting] = useState(false);
  const [importDraft, setImportDraft] = useState({
    memberName: '',
    companyName: '',
    roleTitle: '',
    businessCategory: '',
    industry: '',
    location: '',
    products: '',
    services: '',
    description: '',
    targetCustomers: '',
    referralNeeds: '',
    verifiedProfileUrl: '',
  });
  const [importing, setImporting] = useState(false);

  // Recommendations filters
  const [catFilter, setCatFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'score' | 'industry' | 'location' | 'confidence'>('score');
  const [recSearch, setRecSearch] = useState('');

  // Missing connections
  const [loadingMissing, setLoadingMissing] = useState(false);
  const [missingError, setMissingError] = useState<string | null>(null);

  // Pipeline & reminders
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [reminderDraft, setReminderDraft] = useState<Record<string, { dueDate: string; note: string }>>({});

  // Billing state
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [gateways, setGateways] = useState<Array<{ provider: PaymentProvider; mode: 'test' | 'live'; enabled: boolean }>>([]);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('stripe');
  const [pendingPayment, setPendingPayment] = useState<{ payment: PaymentItem; instructions: string } | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);

  // Settings / consents
  const [consents, setConsents] = useState<Array<{ consentKey: string; granted: boolean }>>([]);
  const [integrations, setIntegrations] = useState<Array<{ id: string; name: string; domain: string; adapterType: string; userConsented: boolean }>>([]);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    if (me.businessProfile) setBpDraft(me.businessProfile);
  }, [me.businessProfile]);

  useEffect(() => {
    if (section === 'subscription' || section === 'payments') {
      void loadBilling();
    }
    if (section === 'settings') {
      void loadConsents();
    }
  }, [section]);

  async function loadBilling() {
    try {
      const res = await apiRequest<{
        plans: SubscriptionPlan[];
        payments: PaymentItem[];
        invoices: InvoiceItem[];
        gateways: Array<{ provider: PaymentProvider; mode: 'test' | 'live'; enabled: boolean }>;
      }>('/api/billing/status');
      setPlans(res.plans);
      setPayments(res.payments);
      setInvoices(res.invoices);
      setGateways(res.gateways);
      const firstEnabled = res.gateways.find((g) => g.enabled);
      if (firstEnabled && !res.gateways.some((g) => g.provider === selectedProvider && g.enabled)) {
        setSelectedProvider(firstEnabled.provider);
      }
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'Unable to load billing status.');
    }
  }

  async function loadConsents() {
    try {
      const res = await apiRequest<{
        userConsents: Array<{ consentKey: string; granted: boolean }>;
        integrations: Array<{ id: string; name: string; domain: string; adapterType: string; userConsented: boolean }>;
      }>('/api/consents');
      setConsents(res.userConsents);
      setIntegrations(res.integrations);
    } catch {
      // Ignore silent load error
    }
  }

  async function handleSaveBusinessProfile(e?: React.FormEvent) {
    e?.preventDefault();
    setBpError(null);
    setSavingBp(true);
    try {
      await apiRequest('/api/business-profile', {
        method: 'PUT',
        body: JSON.stringify(bpDraft),
      });
      await props.onRefreshAll();
      props.onNotify('Business profile saved.');
    } catch (err) {
      setBpError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingBp(false);
    }
  }

  async function handleStructureProfile() {
    if (!isPremium) {
      props.onSectionChange('subscription');
      return;
    }
    setBpError(null);
    setStructuringBp(true);
    try {
      await apiRequest('/api/business-profile', {
        method: 'PUT',
        body: JSON.stringify(bpDraft),
      });
      await apiRequest('/api/ai/structure-profile', { method: 'POST' });
      await props.onRefreshAll();
      props.onNotify('Structured business representation generated.');
    } catch (err) {
      setBpError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setStructuringBp(false);
    }
  }

  async function handleImportProfile(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    try {
      await apiRequest('/api/profiles/import', {
        method: 'POST',
        body: JSON.stringify(importDraft),
      });
      setImportDraft({
        memberName: '',
        companyName: '',
        roleTitle: '',
        businessCategory: '',
        industry: '',
        location: '',
        products: '',
        services: '',
        description: '',
        targetCustomers: '',
        referralNeeds: '',
        verifiedProfileUrl: '',
      });
      await props.onRefreshAll();
      props.onNotify('Authorised profile added to your workspace.');
    } catch (err) {
      props.onNotify(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  async function handleExtractFromText() {
    if (!isPremium) {
      props.onSectionChange('subscription');
      return;
    }
    if (rawPasteText.trim().length < 20) {
      setExtractError('Paste at least a short bio, directory snippet, or profile summary.');
      return;
    }
    setExtractError(null);
    setExtracting(true);
    try {
      const res = await apiRequest<{ profiles: ParsedProfileDraft[] }>('/api/ai/extract-profiles', {
        method: 'POST',
        body: JSON.stringify({ rawText: rawPasteText }),
      });
      const extracted = (res.profiles || []).map((p) => ({
        memberName: p.memberName || '',
        companyName: p.companyName || '',
        roleTitle: p.roleTitle || '',
        businessCategory: p.businessCategory || '',
        industry: p.industry || '',
        location: p.location || '',
        products: p.products || '',
        services: p.services || '',
        description: p.description || '',
        targetCustomers: p.targetCustomers || '',
        referralNeeds: p.referralNeeds || '',
        verifiedProfileUrl: p.verifiedProfileUrl || '',
      }));
      if (extracted.length === 0) {
        setExtractError('No structured profiles could be found in that text.');
      } else {
        setPreviewDrafts(extracted);
        props.onNotify(`Extracted ${extracted.length} profile${extracted.length === 1 ? '' : 's'} — review before saving.`);
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setExtracting(false);
    }
  }

  async function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCsvError(null);
    if (file.size > 2 * 1024 * 1024) {
      setCsvError('Please upload a CSV file smaller than 2 MB.');
      return;
    }
    try {
      const text = await file.text();
      const { drafts, error } = parseProfilesCsv(text);
      if (error) {
        setCsvError(error);
        setPreviewDrafts([]);
        return;
      }
      setPreviewDrafts(drafts);
      props.onNotify(`Loaded ${drafts.length} profile${drafts.length === 1 ? '' : 's'} from ${file.name}.`);
    } catch {
      setCsvError('Could not read the selected file. Please check that it is a valid UTF-8 CSV.');
    }
  }

  function handleDownloadCsvTemplate() {
    const blob = new Blob([CSV_TEMPLATE_CONTENT], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'authorised-profiles-template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    props.onRecordDownload('authorised-profiles-template.csv', 'Authorised Import Template', '1 KB');
    props.onNotify('Downloaded sample CSV template.');
  }

  function updateDraftField(index: number, field: keyof ParsedProfileDraft, value: string) {
    setPreviewDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }

  function removeDraftRow(index: number) {
    setPreviewDrafts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleImportBatch() {
    if (previewDrafts.length === 0) return;
    setBatchImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number; skippedCount: number }>('/api/profiles/import-batch', {
        method: 'POST',
        body: JSON.stringify({ profiles: previewDrafts }),
      });
      setPreviewDrafts([]);
      setRawPasteText('');
      setExtractError(null);
      setCsvError(null);
      await props.onRefreshAll();
      setSelectedSources((prev) => (prev.includes('src_user_supplied') ? prev : [...prev, 'src_user_supplied']));
      props.onNotify(
        `Saved ${res.importedCount} profile${res.importedCount === 1 ? '' : 's'}${res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''}.`,
      );
    } catch (err) {
      props.onNotify(err instanceof Error ? err.message : 'Batch import failed.');
    } finally {
      setBatchImporting(false);
    }
  }

  async function handleDeleteUserProfile(id: string, name: string) {
    try {
      await apiRequest(`/api/profiles/${id}`, { method: 'DELETE' });
      await props.onRefreshAll();
      props.onNotify(`Removed ${name} from your workspace.`);
    } catch (err) {
      props.onNotify(err instanceof Error ? err.message : 'Could not delete profile.');
    }
  }

  async function handleRunMissingConnections() {
    if (!isPremium) {
      props.onSectionChange('subscription');
      return;
    }
    setMissingError(null);
    setLoadingMissing(true);
    try {
      await apiRequest('/api/ai/missing-connections', { method: 'POST' });
      await props.onRefreshAll();
      props.onNotify('Missing connections analysis updated.');
    } catch (err) {
      setMissingError(err instanceof Error ? err.message : 'Failed to analyse gaps.');
    } finally {
      setLoadingMissing(false);
    }
  }

  async function handleStartCheckout(plan: SubscriptionPlan) {
    setBillingError(null);
    setBillingBusy(true);
    try {
      const res = await apiRequest<{
        payment: PaymentItem;
        checkoutInstructions: string;
      }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id, provider: selectedProvider }),
      });
      setPendingPayment({ payment: res.payment, instructions: res.checkoutInstructions });
      await loadBilling();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not initiate checkout.';
      setBillingError(msg);
      props.onNotify(msg);
    } finally {
      setBillingBusy(false);
    }
  }

  async function handleVerifyWebhookTest(outcome: 'payment.succeeded' | 'payment.failed') {
    if (!pendingPayment) return;
    setBillingError(null);
    setBillingBusy(true);
    try {
      await apiRequest('/api/billing/test-webhook', {
        method: 'POST',
        body: JSON.stringify({ paymentId: pendingPayment.payment.id, outcome }),
      });
      setPendingPayment(null);
      await loadBilling();
      await props.onRefreshAll();
      props.onNotify(
        outcome === 'payment.succeeded'
          ? 'Verified webhook received — Pro subscription activated.'
          : 'Webhook recorded payment failure.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook verification failed.';
      setBillingError(msg);
      props.onNotify(msg);
    } finally {
      setBillingBusy(false);
    }
  }

  async function handleSimulateExpiry() {
    setBillingError(null);
    try {
      await apiRequest('/api/billing/simulate-expiry', { method: 'POST' });
      await loadBilling();
      await props.onRefreshAll();
      props.onNotify('Subscription marked expired. Normal browsing remains open while AI tools are locked.');
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'Unable to simulate expiry.');
    }
  }

  async function handleExportReport(format: 'json' | 'csv') {
    const filename = `linki-network-report.${format}`;
    let blob: Blob;
    if (format === 'json') {
      blob = new Blob(
        [
          JSON.stringify(
            {
              generatedAt: new Date().toISOString(),
              businessProfile: me.businessProfile,
              recommendations,
              missingConnections,
              pipeline,
              reminders,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      );
    } else {
      const headers = ['Member', 'Company', 'Category', 'Score', 'Confidence', 'Stage', 'Location', 'Opportunity'];
      const rows = recommendations.map((r) => [
        r.member?.memberName || '',
        r.member?.companyName || '',
        r.category,
        String(r.compatibilityScore),
        r.confidenceLabel,
        r.pipelineStage,
        r.member?.location || '',
        `"${(r.potentialOpportunity || '').replace(/"/g, '""')}"`,
      ]);
      blob = new Blob([[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')], {
        type: 'text/csv',
      });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    props.onRecordDownload(filename, 'AI Reports', `${Math.max(1, Math.round(blob.size / 1024))} KB`);
    props.onNotify(`Exported ${filename}`);
  }

  const filteredRecommendations = useMemo(() => {
    const list = recommendations.filter((r) => {
      if (catFilter !== 'all' && r.category !== catFilter) return false;
      if (recSearch.trim()) {
        const q = recSearch.toLowerCase();
        const hay = `${r.member?.memberName || ''} ${r.member?.companyName || ''} ${r.category} ${r.member?.industry || ''} ${r.explanation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'score') return b.compatibilityScore - a.compatibilityScore;
      if (sortBy === 'industry') return (a.member?.industry || '').localeCompare(b.member?.industry || '');
      if (sortBy === 'location') return (a.member?.location || '').localeCompare(b.member?.location || '');
      const rank = { High: 3, Medium: 2, Emerging: 1 };
      return rank[b.confidenceLabel] - rank[a.confidenceLabel];
    });
  }, [recommendations, catFilter, recSearch, sortBy]);

  const filteredPipeline = useMemo(() => {
    if (stageFilter === 'all') return pipeline;
    return pipeline.filter((p) => p.stage === stageFilter);
  }, [pipeline, stageFilter]);

  const navItems: Array<{ id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: Globe },
    { id: 'profile', label: 'My Business Profile', icon: UserCheck },
    { id: 'analyse', label: 'Analyse My Network', icon: Network },
    { id: 'recommendations', label: 'Recommended Connections', icon: Users },
    { id: 'missing', label: 'My Missing Connections', icon: Search },
    { id: 'pipeline', label: 'Saved & Follow-ups', icon: Sparkles },
    { id: 'reports', label: 'AI Reports', icon: FileText },
    { id: 'chats', label: 'Chat History', icon: RefreshCw },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    { id: 'payments', label: 'Payment History', icon: Receipt },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const aiLimit = me.subscription.plan?.aiRequestsLimit || 0;

  const currentNavLabel = navItems.find((i) => i.id === section)?.label || 'Dashboard';

  return (
    <div className="flex h-full flex-col bg-[#F7F8FA] lg:flex-row dark:bg-[#0B0F17]">
      {/* Mobile Top Header Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 lg:hidden dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
            {currentNavLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={props.onToggleTheme}
            aria-label="Toggle theme"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={props.onBackToBrowser}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
          >
            <ArrowLeft className="h-3 w-3" />
            Browser
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Left Navigation Sidebar (Drawer on mobile, static on desktop) */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } fixed inset-y-0 left-0 z-50 h-[100dvh] w-64 shrink-0 flex-col border-r border-slate-200 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl lg:static lg:z-auto lg:flex lg:h-full lg:w-60 lg:pt-0 lg:pb-0 lg:shadow-none dark:border-slate-800 dark:bg-[#111827]`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
              <Globe className="h-3.5 w-3.5" />
            </div>
            <span className="font-display text-sm font-semibold text-slate-900 whitespace-nowrap dark:text-white">
              Linki
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={props.onToggleTheme}
              aria-label="Toggle theme"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  props.onSectionChange(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              props.onBackToBrowser();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Browser
          </button>
          <button
            type="button"
            onClick={() => void props.onLogout()}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-7 lg:px-10">
        {isExpired && section !== 'subscription' && section !== 'payments' && section !== 'settings' && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <span>
              Your subscription has expired. Saved connections and browser features remain active; renew to re-enable AI analysis.
            </span>
            <button
              type="button"
              onClick={() => props.onSectionChange('subscription')}
              className="rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 whitespace-nowrap"
            >
              Renew Subscription
            </button>
          </div>
        )}

        {/* OVERVIEW */}
        {section === 'overview' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  Welcome, {me.user.fullName}
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Your business intelligence, subscription status, and networking pipeline in one place.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={props.onOpenAiSidebar}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Open AI Assistant
                </button>
                <button
                  type="button"
                  onClick={() => props.onSectionChange('analyse')}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Analyse My Network
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">Subscription</div>
                <div className="mt-1.5 font-display text-lg font-semibold capitalize text-slate-900 dark:text-white">
                  {me.subscription.status}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {me.subscription.plan?.name || 'Free Browser'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">AI usage (month)</div>
                <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                  {me.aiUsage.aiRequests}
                  <span className="text-sm font-normal text-slate-400"> / {aiLimit || '—'}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {me.aiUsage.totalTokens.toLocaleString()} tokens used
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">Recommendations</div>
                <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                  {recommendations.length}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {me.stats.savedCount} saved to pipeline
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">Pending follow-ups</div>
                <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                  {reminders.filter((r) => !r.completed).length}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Expiry: {formatDate(me.subscription.subscription?.expiryDate)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Workspace readiness checklist
                </h2>
                <div className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-600 dark:text-slate-300">Email OTP verified</span>
                    <span className="font-medium text-emerald-600 dark:text-emerald-400">Verified</span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-600 dark:text-slate-300">Business profile completed</span>
                    <button
                      type="button"
                      onClick={() => props.onSectionChange('profile')}
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {me.businessProfile?.companyName ? 'Update profile' : 'Complete now'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-600 dark:text-slate-300">Premium AI access</span>
                    <button
                      type="button"
                      onClick={() => props.onSectionChange('subscription')}
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {isPremium ? 'Active' : 'Upgrade / Renew'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-slate-600 dark:text-slate-300">Authorised network analysed</span>
                    <button
                      type="button"
                      onClick={() => props.onSectionChange('analyse')}
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {recommendations.length > 0 ? `${recommendations.length} matches` : 'Run analysis'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Upcoming follow-ups
                </h2>
                {reminders.filter((r) => !r.completed).length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                    No follow-up reminders scheduled yet. Save a connection to track meetings and outreach.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    {reminders
                      .filter((r) => !r.completed)
                      .slice(0, 5)
                      .map((r) => (
                        <div key={r.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <div className="font-medium text-slate-900 dark:text-white">{r.memberName}</div>
                            <div className="text-slate-500">{r.note}</div>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-slate-500">{r.dueDate}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MY BUSINESS PROFILE */}
        {section === 'profile' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  My Business Profile
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  The AI engine uses this profile for two-way compatibility matching and personalised messages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBpDraft((prev) => ({ ...prev, ...SAMPLE_BUSINESS_PROFILE }))}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Fill sample automation profile
              </button>
            </div>

            {bpError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {bpError}
              </div>
            )}

            <form
              onSubmit={handleSaveBusinessProfile}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {(
                  [
                    ['name', 'Your name', 'Maya Deshmukh'],
                    ['companyName', 'Company name', 'AxisFlow Industrial Automation'],
                    ['businessCategory', 'Business category', 'Industrial Automation'],
                    ['industry', 'Industry', 'Manufacturing Technology'],
                    ['geographicServiceArea', 'Geographic service area', 'India, Singapore'],
                    ['products', 'Products', 'PLC/SCADA panels, conveyor cells'],
                    ['services', 'Services', 'Factory automation, robotics retrofits'],
                    ['targetCustomers', 'Target customers', 'Factory owners, plant directors'],
                  ] as Array<[keyof BusinessProfile, string, string]>
                ).map(([key, label, placeholder]) => (
                  <div key={key}>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={String(bpDraft[key] || '')}
                      onChange={(e) => setBpDraft((d) => ({ ...d, [key]: e.target.value }))}
                      placeholder={placeholder}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>

              {(
                [
                  ['description', 'Business description'],
                  ['idealCustomerProfile', 'Ideal customer profile'],
                  ['customerProblemsSolved', 'Customer problems solved'],
                  ['businessObjectives', 'Business objectives'],
                  ['preferredReferrals', 'Preferred referrals'],
                  ['requiredIntroductions', 'Required introductions'],
                  ['partnershipRequirements', 'Partnership requirements'],
                ] as Array<[keyof BusinessProfile, string]>
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {label}
                  </label>
                  <textarea
                    rows={2}
                    value={String(bpDraft[key] || '')}
                    onChange={(e) => setBpDraft((d) => ({ ...d, [key]: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleStructureProfile}
                  disabled={structuringBp}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {structuringBp ? 'Analysing…' : isPremium ? 'Generate AI Profile Summary' : 'Upgrade to Analyse Profile'}
                </button>
                <button
                  type="submit"
                  disabled={savingBp}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingBp ? 'Saving…' : 'Save Business Profile'}
                </button>
              </div>
            </form>

            {me.businessProfile?.structuredRepresentation && (
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  AI Structured Business Representation
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {me.businessProfile.structuredRepresentation.summary}
                </p>
                <div className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Complementary industries</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      {me.businessProfile.structuredRepresentation.complementaryIndustries.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Referral triggers</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      {me.businessProfile.structuredRepresentation.referralTriggers.join(' · ')}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ANALYSE MY NETWORK */}
        {section === 'analyse' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                Analyse My Network
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Two-way compatibility analysis runs strictly across selected authorised sources and user-supplied profiles.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Coverage transparency</div>
                  <div className="mt-1 font-display text-lg font-semibold text-slate-900 tabular-nums dark:text-white">
                    {profiles.filter((p) => selectedSources.includes(p.sourceId)).length} authorised profiles selected
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Last analysis: {props.lastAnalyzedAt ? formatDateTime(props.lastAnalyzedAt) : 'Not run yet'}
                  </p>
                </div>

                {isPremium ? (
                  <button
                    type="button"
                    onClick={() => props.onRunNetworkAnalysis(selectedSources)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    <Network className="h-4 w-4" />
                    ANALYSE MY NETWORK
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => props.onSectionChange('subscription')}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {isExpired ? 'Renew Subscription to Analyse' : 'Upgrade to Analyse'}
                  </button>
                )}
              </div>

              <div className="mt-6 space-y-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Authorised data sources
                </div>
                {sources.map((src) => {
                  const checked = selectedSources.includes(src.id);
                  return (
                    <label
                      key={src.id}
                      className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 p-3.5 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedSources((prev) =>
                              prev.includes(src.id) ? prev.filter((id) => id !== src.id) : [...prev, src.id],
                            )
                          }
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <div>
                          <div className="text-sm font-medium text-slate-900 dark:text-white">
                            {src.name}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {src.description}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">
                        {src.profileCount} profiles
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Import Authorised Profiles (Paste & Extract / CSV Batch / Manual Form) */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Import authorised profiles
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Paste profile text you are authorised to use, upload a permitted CSV export, or enter details manually. Nothing is saved or scraped without your review.
                  </p>
                </div>
                <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setImportTab('paste')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      importTab === 'paste'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Paste &amp; Extract
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTab('csv')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      importTab === 'csv'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    CSV Import
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTab('manual')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      importTab === 'manual'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Single Form
                  </button>
                </div>
              </div>

              {importTab === 'paste' && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <textarea
                    rows={5}
                    value={rawPasteText}
                    onChange={(e) => setRawPasteText(e.target.value)}
                    placeholder="Paste one or more member bios, About sections, or directory entries here…"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs leading-relaxed outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  {extractError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      {extractError}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Up to 20 profiles per extract · Only literal URLs in your text are kept.
                    </span>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={() => void handleExtractFromText()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {isPremium ? <Sparkles className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      {extracting
                        ? 'Extracting profiles…'
                        : isPremium
                          ? 'Extract Profiles with AI'
                          : 'Upgrade to Extract'}
                    </button>
                  </div>
                </div>
              )}

              {importTab === 'csv' && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center dark:border-slate-700 dark:bg-slate-900/40">
                    <Upload className="h-6 w-6 text-slate-400" />
                    <p className="mt-2 text-xs font-medium text-slate-900 dark:text-white">
                      Upload a permitted CSV directory export
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Requires at least <span className="font-mono">name</span> and <span className="font-mono">company</span> columns · Max 50 rows per batch (2 MB).
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700">
                        <Upload className="h-3.5 w-3.5" />
                        Choose CSV File
                        <input
                          type="file"
                          accept=".csv,text/csv"
                          onChange={(e) => void handleCsvFileChange(e)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleDownloadCsvTemplate}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Template
                      </button>
                    </div>
                  </div>
                  {csvError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      {csvError}
                    </div>
                  )}
                </div>
              )}

              {importTab === 'manual' && (
                <form onSubmit={handleImportProfile} className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
                  <input
                    required
                    placeholder="Member full name *"
                    value={importDraft.memberName}
                    onChange={(e) => setImportDraft({ ...importDraft, memberName: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Company name *"
                    value={importDraft.companyName}
                    onChange={(e) => setImportDraft({ ...importDraft, companyName: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Business category *"
                    value={importDraft.businessCategory}
                    onChange={(e) => setImportDraft({ ...importDraft, businessCategory: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Industry"
                    value={importDraft.industry}
                    onChange={(e) => setImportDraft({ ...importDraft, industry: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Location"
                    value={importDraft.location}
                    onChange={(e) => setImportDraft({ ...importDraft, location: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Verified profile URL (https://...)"
                    value={importDraft.verifiedProfileUrl}
                    onChange={(e) => setImportDraft({ ...importDraft, verifiedProfileUrl: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Services / Products"
                    value={importDraft.services}
                    onChange={(e) => setImportDraft({ ...importDraft, services: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder="Business description & target customers"
                    value={importDraft.description}
                    onChange={(e) => setImportDraft({ ...importDraft, description: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <div className="flex justify-end sm:col-span-2">
                    <button
                      type="submit"
                      disabled={importing}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {importing ? 'Adding…' : 'Save Authorised Profile'}
                    </button>
                  </div>
                </form>
              )}

              {/* Shared Review Table for Paste & Extract / CSV Batch Import */}
              {previewDrafts.length > 0 && importTab !== 'manual' && (
                <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                        Review {previewDrafts.length} profile{previewDrafts.length === 1 ? '' : 's'} before saving
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Edit any field or remove rows you don&apos;t want to include.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewDrafts([])}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={batchImporting}
                        onClick={() => void handleImportBatch()}
                        className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {batchImporting
                          ? 'Saving…'
                          : `Save ${previewDrafts.length} Authorised Profile${previewDrafts.length === 1 ? '' : 's'}`}
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
                        <tr>
                          <th className="px-2.5 py-2 font-medium">Name *</th>
                          <th className="px-2.5 py-2 font-medium">Company *</th>
                          <th className="px-2.5 py-2 font-medium">Category *</th>
                          <th className="px-2.5 py-2 font-medium">Location</th>
                          <th className="px-2.5 py-2 font-medium">Services / Needs</th>
                          <th className="px-2 py-2" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewDrafts.map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.memberName}
                                onChange={(e) => updateDraftField(idx, 'memberName', e.target.value)}
                                className="w-full min-w-[120px] rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.companyName}
                                onChange={(e) => updateDraftField(idx, 'companyName', e.target.value)}
                                className="w-full min-w-[130px] rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.businessCategory}
                                onChange={(e) => updateDraftField(idx, 'businessCategory', e.target.value)}
                                className="w-full min-w-[120px] rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.location}
                                onChange={(e) => updateDraftField(idx, 'location', e.target.value)}
                                className="w-full min-w-[100px] rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.services}
                                onChange={(e) => updateDraftField(idx, 'services', e.target.value)}
                                placeholder="Services"
                                className="w-full min-w-[140px] rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => removeDraftRow(idx)}
                                aria-label="Remove row"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Saved User-Supplied Profiles */}
              {profiles.some((p) => !p.isDemonstration) && (
                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Your imported profiles ({profiles.filter((p) => !p.isDemonstration).length})
                  </div>
                  <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                    {profiles
                      .filter((p) => !p.isDemonstration)
                      .map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-medium text-slate-900 dark:text-white">{p.memberName}</span>
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="text-slate-600 dark:text-slate-300">{p.companyName}</span>
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="text-slate-500">{p.businessCategory}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteUserProfile(p.id, p.memberName)}
                            aria-label={`Remove ${p.memberName}`}
                            className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* RECOMMENDED CONNECTIONS */}
        {section === 'recommendations' && (
          <div className="mx-auto max-w-5xl space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  Recommended Connections
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Ranked by two-way business compatibility across {props.availableProfilesCount} authorised profiles.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {recommendations.length > 0 && (
                  <button
                    type="button"
                    onClick={props.onOpenTopMatches}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Top Matches Popup
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => props.onSectionChange('analyse')}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Re-run Analysis
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={recSearch}
                  onChange={(e) => setRecSearch(e.target.value)}
                  placeholder="Search member, company, industry…"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#111827] dark:text-white"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-white"
              >
                <option value="all">All categories</option>
                {RECOMMENDATION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-white"
              >
                <option value="score">Sort: Match relevance</option>
                <option value="confidence">Sort: Confidence</option>
                <option value="industry">Sort: Industry</option>
                <option value="location">Sort: Location</option>
              </select>
            </div>

            {recommendations.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#111827]">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  No recommendations generated yet
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Complete your Business Profile and click Analyse My Network to generate evidence-based two-way matches and personalised messages.
                </p>
                <button
                  type="button"
                  onClick={() => props.onSectionChange('analyse')}
                  className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Go to Analyse My Network
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredRecommendations.map((rec) => (
                  <RecommendationCard
                    key={rec.id}
                    recommendation={rec}
                    isPremium={isPremium}
                    onCopyMessage={() => props.onNotify('Message copied to clipboard.')}
                    onRegenerate={async (id: string, style: MessageStyle) => {
                      await apiRequest(`/api/ai/recommendations/${id}/regenerate-message`, {
                        method: 'POST',
                        body: JSON.stringify({ style }),
                      });
                      await props.onRefreshAll();
                      props.onNotify(`Generated new ${style} message.`);
                    }}
                    onSaveEditedMessage={async (id: string, content: string) => {
                      await apiRequest(`/api/recommendations/${id}/message`, {
                        method: 'PATCH',
                        body: JSON.stringify({ content }),
                      });
                      await props.onRefreshAll();
                    }}
                    onViewProfile={props.onOpenProfileInBrowser}
                    onToggleSave={async (target) => {
                      if (target.isSaved) {
                        await apiRequest(`/api/connections/save/${target.profileId}`, { method: 'DELETE' });
                        props.onNotify('Removed from saved list.');
                      } else {
                        await apiRequest('/api/connections/save', {
                          method: 'POST',
                          body: JSON.stringify({ recommendationId: target.id, profileId: target.profileId }),
                        });
                        props.onNotify('Connection saved to pipeline.');
                      }
                      await props.onRefreshAll();
                    }}
                    onMarkContacted={async (target) => {
                      await apiRequest('/api/pipeline', {
                        method: 'POST',
                        body: JSON.stringify({
                          recommendationId: target.id,
                          profileId: target.profileId,
                          category: target.category,
                          stage: 'Contacted',
                          note: 'User marked connection as contacted manually.',
                        }),
                      });
                      await props.onRefreshAll();
                      props.onNotify(`${target.member?.memberName || 'Member'} marked as contacted.`);
                    }}
                    onRequireUpgrade={() => props.onSectionChange('subscription')}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* MY MISSING CONNECTIONS */}
        {section === 'missing' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  My Missing Connections
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Identifies underrepresented industries and decision-maker relationships in your current authorised network.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingMissing}
                onClick={handleRunMissingConnections}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loadingMissing ? 'Analysing gaps…' : isPremium ? 'Refresh Gap Analysis' : 'Upgrade to Analyse'}
              </button>
            </div>

            {missingError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {missingError}
              </div>
            )}

            {!missingConnections ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Run gap analysis to discover high-value industries and roles missing from your authorised network.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {missingConnections.items.map((gap, idx) => (
                  <div
                    key={`${gap.missingCategory}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {gap.missingCategory}
                      </h3>
                      <span
                        className={`text-xs font-medium ${
                          gap.priority === 'High'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {gap.priority} priority · {gap.relationshipType}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{gap.missingIndustry}</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {gap.whyItMatters}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      <strong className="font-medium text-slate-700 dark:text-slate-300">Authorised discovery:</strong>{' '}
                      {gap.howToFindAuthorised}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SAVED CONNECTIONS & FOLLOW-UP PIPELINE */}
        {section === 'pipeline' && (
          <div className="mx-auto max-w-5xl space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  Connection Pipeline & Follow-ups
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Track every networking stage, meeting date, note, and reminder manually.
                </p>
              </div>
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-white"
              >
                <option value="all">All stages ({pipeline.length})</option>
                {PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st} ({pipeline.filter((p) => p.stage === st).length})
                  </option>
                ))}
              </select>
            </div>

            {filteredPipeline.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#111827]">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No connections in this stage yet. Save a recommendation or mark a member as contacted.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPipeline.map((item) => {
                  const itemReminders = reminders.filter((r) => r.pipelineId === item.id);
                  const draft = reminderDraft[item.id] || { dueDate: '', note: '' };
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            {item.memberName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {item.companyName} · {item.category}
                          </p>
                        </div>
                        <select
                          value={item.stage}
                          onChange={async (e) => {
                            await apiRequest(`/api/pipeline/${item.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ stage: e.target.value as PipelineStage }),
                            });
                            await props.onRefreshAll();
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {PIPELINE_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <input
                          type="date"
                          defaultValue={item.meetingDate || ''}
                          onBlur={async (e) => {
                            await apiRequest(`/api/pipeline/${item.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ meetingDate: e.target.value || null }),
                            });
                            await props.onRefreshAll();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                        <input
                          placeholder="Opportunity value (optional)"
                          defaultValue={item.opportunityValue}
                          onBlur={async (e) => {
                            await apiRequest(`/api/pipeline/${item.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ opportunityValue: e.target.value }),
                            });
                            await props.onRefreshAll();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <textarea
                        rows={2}
                        placeholder="Personal notes from conversation or meeting…"
                        defaultValue={item.notes}
                        onBlur={async (e) => {
                          await apiRequest(`/api/pipeline/${item.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ notes: e.target.value }),
                          });
                        }}
                        className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />

                      {/* Follow-up Reminders */}
                      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="mb-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          Follow-up reminders
                        </div>
                        {itemReminders.map((rem) => (
                          <div key={rem.id} className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={rem.completed}
                                onChange={async (e) => {
                                  await apiRequest(`/api/reminders/${rem.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ completed: e.target.checked }),
                                  });
                                  await props.onRefreshAll();
                                }}
                              />
                              <span className={rem.completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'}>
                                {rem.dueDate} — {rem.note}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/reminders/${rem.id}`, { method: 'DELETE' });
                                await props.onRefreshAll();
                              }}
                              className="text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <input
                            type="date"
                            value={draft.dueDate}
                            onChange={(e) =>
                              setReminderDraft((prev) => ({
                                ...prev,
                                [item.id]: { ...draft, dueDate: e.target.value },
                              }))
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <input
                            placeholder="Follow-up note"
                            value={draft.note}
                            onChange={(e) =>
                              setReminderDraft((prev) => ({
                                ...prev,
                                [item.id]: { ...draft, note: e.target.value },
                              }))
                            }
                            className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (!draft.dueDate || !draft.note) return;
                              await apiRequest('/api/reminders', {
                                method: 'POST',
                                body: JSON.stringify({ pipelineId: item.id, ...draft }),
                              });
                              setReminderDraft((prev) => ({ ...prev, [item.id]: { dueDate: '', note: '' } }));
                              await props.onRefreshAll();
                            }}
                            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            Add reminder
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* AI REPORTS */}
        {section === 'reports' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              AI Reports & Weekly Summary
            </h1>
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">Recommendations</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {recommendations.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Contacted</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {pipeline.filter((p) => p.stage === 'Contacted').length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Meetings</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {pipeline.filter((p) => p.stage === 'Meeting Scheduled').length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Converted</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {pipeline.filter((p) => p.stage === 'Converted').length}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleExportReport('csv')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV Report
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportReport('json')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON Intelligence
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CHAT HISTORY */}
        {section === 'chats' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              AI Conversation History
            </h1>
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-[#111827] dark:divide-slate-800">
              {conversations.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No conversations recorded yet.</p>
              ) : (
                conversations.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-4 p-4 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900 dark:text-white">{c.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(c.updatedAt)} {c.contextUrl ? `· ${c.contextUrl}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={props.onOpenAiSidebar}
                      className="shrink-0 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open in sidebar
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SUBSCRIPTION */}
        {section === 'subscription' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  Subscription & Plans
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Subscriptions activate exclusively through server-verified payment gateway webhooks.
                </p>
              </div>
              {isPremium && (
                <button
                  type="button"
                  onClick={handleSimulateExpiry}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                >
                  Simulate Expiry (Sandbox Test)
                </button>
              )}
            </div>

            {billingError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {billingError}
              </div>
            )}

            {/* Payment Provider Toggle */}
            <div className="flex items-center gap-3 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">Payment provider:</span>
              <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                {(['stripe', 'razorpay'] as PaymentProvider[]).map((prov) => {
                  const gw = gateways.find((g) => g.provider === prov);
                  return (
                    <button
                      key={prov}
                      type="button"
                      disabled={gw ? !gw.enabled : false}
                      onClick={() => setSelectedProvider(prov)}
                      className={`rounded-md px-3.5 py-1.5 font-medium capitalize transition-colors ${
                        selectedProvider === prov
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {prov} {gw?.mode === 'test' ? '(Sandbox)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {pendingPayment && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
                <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wider text-blue-600 dark:text-blue-400">
                        Sandbox Checkout ({pendingPayment.payment.provider})
                      </div>
                      <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                        Complete Test Payment
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={() => setPendingPayment(null)}
                      aria-label="Cancel checkout"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
                    <div className="font-medium text-slate-900 dark:text-white">
                      {pendingPayment.payment.description}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Order: {pendingPayment.payment.providerOrderId} · {formatMoney(pendingPayment.payment.amountCents, pendingPayment.payment.currency)}
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {pendingPayment.instructions}
                  </p>

                  {billingError && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                      {billingError}
                    </div>
                  )}

                  <div className="mt-5 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={() => void handleVerifyWebhookTest('payment.succeeded')}
                      className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {billingBusy ? 'Verifying webhook…' : 'Complete Test Payment & Activate Pro'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={billingBusy}
                        onClick={() => void handleVerifyWebhookTest('payment.failed')}
                        className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300"
                      >
                        Simulate Failure
                      </button>
                      <button
                        type="button"
                        disabled={billingBusy}
                        onClick={() => setPendingPayment(null)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {plans.map((plan) => {
                const isCurrent = me.subscription.plan?.id === plan.id && (plan.billingCycle === 'free' ? !isPremium : isPremium);
                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col justify-between rounded-xl border p-6 ${
                      plan.billingCycle === 'monthly'
                        ? 'border-blue-500 bg-white dark:border-blue-600 dark:bg-[#111827]'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {plan.audience}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      <div className="mt-4 flex items-baseline gap-1">
                        <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
                          {plan.priceCents === 0 ? 'Free' : formatMoney(plan.priceCents, plan.currency)}
                        </span>
                        {plan.billingCycle !== 'free' && (
                          <span className="text-xs text-slate-500">/{plan.billingCycle === 'annual' ? 'year' : 'month'}</span>
                        )}
                      </div>
                      {plan.trialDays > 0 && (
                        <p className="mt-1 text-xs text-blue-600 dark:text-blue-400">
                          {plan.trialDays}-day trial · {plan.aiRequestsLimit} AI requests/mo
                        </p>
                      )}
                      <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                        {plan.features.map((f) => (
                          <li key={f}>· {f}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6">
                      {isCurrent ? (
                        <div className="rounded-lg bg-slate-100 py-2 text-center text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          Current active plan
                        </div>
                      ) : plan.billingCycle === 'free' ? (
                        <div className="rounded-lg border border-slate-200 py-2 text-center text-xs text-slate-500 dark:border-slate-700">
                          Always included
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={billingBusy}
                          onClick={() => void handleStartCheckout(plan)}
                          className="w-full rounded-lg bg-blue-600 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                        >
                          {isExpired ? 'Renew with ' : 'Subscribe via '}
                          {selectedProvider === 'stripe' ? 'Stripe' : 'Razorpay'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PAYMENT HISTORY & INVOICES */}
        {section === 'payments' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Payment History & Invoices
            </h1>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Description</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        No payment transactions yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{p.description}</td>
                        <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-300">
                          {p.provider} ({p.mode})
                        </td>
                        <td className="px-4 py-3 capitalize font-medium text-slate-700 dark:text-slate-200">
                          {p.status}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(p.amountCents, p.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                          {formatDate(p.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {invoices.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Invoices</h2>
                <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <span className="font-mono font-medium text-slate-900 dark:text-white">{inv.invoiceNumber}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{inv.planName}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {formatMoney(inv.amountCents, inv.currency)} · {formatDate(inv.issuedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SETTINGS */}
        {section === 'settings' && (
          <div className="mx-auto max-w-3xl space-y-6">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Account & Privacy Settings
            </h1>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-[#111827]">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Data consents & authorised integrations
              </h2>
              <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {consents.map((c) => (
                  <label key={c.consentKey} className="flex items-center justify-between py-3">
                    <span className="capitalize text-slate-700 dark:text-slate-200">
                      {c.consentKey.replace(/_/g, ' ')}
                    </span>
                    <input
                      type="checkbox"
                      checked={c.granted}
                      onChange={async (e) => {
                        await apiRequest('/api/consents', {
                          method: 'PUT',
                          body: JSON.stringify({ consentKey: c.consentKey, granted: e.target.checked }),
                        });
                        await loadConsents();
                      }}
                    />
                  </label>
                ))}
                {integrations.map((int) => (
                  <label key={int.id} className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-white">{int.name}</div>
                      <div className="text-slate-500">{int.domain} · {int.adapterType.replace(/_/g, ' ')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={int.userConsented}
                      onChange={async (e) => {
                        await apiRequest('/api/consents', {
                          method: 'PUT',
                          body: JSON.stringify({ integrationId: int.id, consented: e.target.checked }),
                        });
                        await loadConsents();
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 dark:border-slate-800 dark:bg-[#111827]">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Data portability
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Download a complete copy of your business profile, recommendations, pipeline, and invoices.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const data = await apiRequest<Record<string, unknown>>('/api/auth/export');
                  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'linki-export.json';
                  a.click();
                  URL.revokeObjectURL(url);
                  props.onRecordDownload('linki-export.json', 'Account Export', `${Math.max(1, Math.round(blob.size / 1024))} KB`);
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Export my account data (JSON)
              </button>
            </div>

            <div className="rounded-xl border border-red-200 bg-white p-6 space-y-3 dark:border-red-900/50 dark:bg-[#111827]">
              <h2 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
                Delete account
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Type <strong>DELETE</strong> below to permanently delete your account and associated workspace data.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder="Type DELETE"
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={deleteConfirm !== 'DELETE'}
                  onClick={async () => {
                    await apiRequest('/api/auth/account', { method: 'DELETE' });
                    await props.onLogout();
                  }}
                  className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-40"
                >
                  Permanently Delete Account
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
