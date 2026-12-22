import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Cloud,
  CloudOff,
  Copy,
  Database,
  ExternalLink,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { BusinessProfile } from '../types.ts';
import {
  PORTAL_PRESETS,
  type PortalPresetId,
  buildPortalSearchUrl,
  detectPortalPresetFromUrl,
  extractTargetKeywords,
  parseOwnProfileInput,
} from '../lib/keywordQueue.ts';
import {
  type GridCandidateMatch,
  shortlistCardsFromScreenText,
} from '../lib/gridShortlist.ts';
import {
  isNativeAndroidBrowser,
  openNativeBrowser,
  returnToNativeBrowser,
} from '../lib/nativeAndroid.ts';
import { useFirebase } from './FirebaseContext.tsx';
import {
  loadCloudBusinessProfile,
  loadCloudMatchQueue,
  loadDemoCatalogCounts,
  logUserCloudActivity,
  saveCloudBusinessProfile,
  saveCloudMatchQueue,
} from '../lib/firestoreStore.ts';

export interface CapturedScreenPayload {
  url: string;
  title: string;
  text: string;
  capturedAt: string;
}

interface GuidedMatchPanelProps {
  activeTabUrl: string;
  businessProfile: Partial<BusinessProfile> | null;
  capturedScreen: CapturedScreenPayload | null;
  isSignedIn: boolean;
  isPremium: boolean;
  onUpdateLocalProfile: (draft: Partial<BusinessProfile>) => void;
  onSaveProfileToAccount: (draft: Partial<BusinessProfile>) => Promise<void>;
  onOpenPortalUrl: (url: string, title?: string) => void;
  onSetCapturedScreen: (payload: CapturedScreenPayload | null) => void;
  onRefineWithAi: (customText: string) => void;
  onNotify: (msg: string) => void;
}

const QUEUE_STORAGE_KEY = 'uab_match_queue_state_v1';

interface PersistedQueueState {
  portalId?: PortalPresetId;
  customKeywords?: string[];
  completedUrls?: string[];
  sentNames?: string[];
}

function loadQueueState(): PersistedQueueState {
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedQueueState;
  } catch {
    return {};
  }
}

function saveQueueState(state: PersistedQueueState): void {
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function extractKeywordFromUrl(url: string | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return (
      u.searchParams.get('search') ||
      u.searchParams.get('keywords') ||
      u.searchParams.get('q') ||
      ''
    );
  } catch {
    return '';
  }
}

export function cleanPersonSearchName(name: string): string {
  return name.replace(/(?:\.{2,}|…)+$/g, '').replace(/\s+/g, ' ').trim();
}

function formatCompactUrl(url: string): string {
  if (url.startsWith('demo://')) return url;
  return url.replace(/^https?:\/\/(www\.)?/i, '');
}

export function GuidedMatchPanel(props: GuidedMatchPanelProps) {
  const {
    activeTabUrl,
    businessProfile,
    capturedScreen,
    isSignedIn,
    isPremium,
    onUpdateLocalProfile,
    onSaveProfileToAccount,
    onOpenPortalUrl,
    onSetCapturedScreen,
    onRefineWithAi,
    onNotify,
  } = props;

  const initialState = useMemo(() => loadQueueState(), []);

  const [portalId, setPortalId] = useState<PortalPresetId>(
    () => initialState.portalId || detectPortalPresetFromUrl(capturedScreen?.url || activeTabUrl),
  );
  const [customKeywords, setCustomKeywords] = useState<string[]>(
    () => initialState.customKeywords || [],
  );
  const [completedUrls, setCompletedUrls] = useState<string[]>(
    () => initialState.completedUrls || [],
  );
  const [sentNames, setSentNames] = useState<string[]>(() => initialState.sentNames || []);

  const [newKeyword, setNewKeyword] = useState('');
  const [activeKeyword, setActiveKeyword] = useState<string>(() =>
    extractKeywordFromUrl(capturedScreen?.url || activeTabUrl),
  );

  const [showProfileImport, setShowProfileImport] = useState(false);
  const [profileImportText, setProfileImportText] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [showGuide, setShowGuide] = useState(true);

  const [showGridPaste, setShowGridPaste] = useState(false);
  const [gridPasteText, setGridPasteText] = useState('');

  const [editedMessages, setEditedMessages] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [minScore, setMinScore] = useState<number>(0);

  const isNativeAndroid = isNativeAndroidBrowser();
  const { authReady, firebaseUser, isCloudAdmin, signInWithGoogle, signOutCloud, seedDemoData } =
    useFirebase();
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudSyncedAt, setCloudSyncedAt] = useState<string | null>(null);
  const [demoCounts, setDemoCounts] = useState<{
    directories: number;
    profiles: number;
    plans: number;
    activity: number;
  } | null>(null);
  const lastSavedCloudJsonRef = useRef<string>('');
  const hydratedUidRef = useRef<string | null>(null);

  // Persist URL checklist progress, custom keywords, and sent status locally
  useEffect(() => {
    saveQueueState({ portalId, customKeywords, completedUrls, sentNames });
  }, [portalId, customKeywords, completedUrls, sentNames]);

  // One-time load from Cloud Firestore when user signs in with Google
  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified) {
      hydratedUidRef.current = null;
      return;
    }
    const uid = firebaseUser.uid;
    if (hydratedUidRef.current === uid) return;
    hydratedUidRef.current = uid;

    void (async () => {
      try {
        const [cloudProfile, cloudQueue, counts] = await Promise.all([
          loadCloudBusinessProfile(uid),
          loadCloudMatchQueue(uid),
          loadDemoCatalogCounts(),
        ]);
        if (cloudProfile && (cloudProfile.companyName || cloudProfile.preferredReferrals)) {
          onUpdateLocalProfile(cloudProfile);
        }
        if (cloudQueue) {
          setPortalId(cloudQueue.portalId);
          setCustomKeywords((prev) => Array.from(new Set([...cloudQueue.customKeywords, ...prev])));
          setCompletedUrls((prev) => Array.from(new Set([...cloudQueue.completedUrls, ...prev])));
          setSentNames((prev) => Array.from(new Set([...cloudQueue.sentNames, ...prev])));
          lastSavedCloudJsonRef.current = JSON.stringify(cloudQueue);
        }
        setDemoCounts({
          directories: counts.directories,
          profiles: counts.profiles,
          plans: counts.plans,
          activity: counts.activities.length,
        });
        setCloudSyncedAt('Synced');
      } catch {
        setCloudSyncedAt(null);
      }
    })();
  }, [authReady, firebaseUser, onUpdateLocalProfile]);

  // Debounced cloud sync of Match Queue checklist (>= 1.5s, skips no-op writes)
  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified) return;
    const payload = { portalId, customKeywords, completedUrls, sentNames };
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedCloudJsonRef.current) return;

    const timer = window.setTimeout(() => {
      void saveCloudMatchQueue(firebaseUser.uid, payload)
        .then(() => {
          lastSavedCloudJsonRef.current = serialized;
          setCloudSyncedAt('Synced');
        })
        .catch(() => {
          // Keep local state working smoothly if offline or rate-limited
        });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [authReady, firebaseUser, portalId, customKeywords, completedUrls, sentNames]);

  const handleCloudSignIn = async () => {
    setCloudBusy(true);
    try {
      await signInWithGoogle();
      onNotify('Signed in — syncing your profile & checklist to Cloud Firestore.');
    } catch (err) {
      onNotify(
        err instanceof Error && err.message.includes('popup')
          ? 'Google sign-in popup was closed or blocked (use Chrome/web browser if inside Android WebView).'
          : 'Could not sign in with Google right now.',
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSeedDemoData = async () => {
    setCloudBusy(true);
    try {
      const res = await seedDemoData();
      const counts = await loadDemoCatalogCounts();
      setDemoCounts({
        directories: counts.directories,
        profiles: counts.profiles,
        plans: counts.plans,
        activity: counts.activities.length,
      });
      if (res.seeded) {
        onNotify(`Seeded ${res.count} demo records & activity logs to Firestore.`);
      } else {
        onNotify('Demo data is already seeded in Firestore.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not seed demo data.');
    } finally {
      setCloudBusy(false);
    }
  };

  const keywords = useMemo(() => {
    const extracted = extractTargetKeywords(businessProfile);
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const kw of [...customKeywords, ...extracted]) {
      const key = kw.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      combined.push(kw.trim());
    }
    return combined;
  }, [businessProfile, customKeywords]);

  const urlChecklist = useMemo(
    () =>
      keywords.map((kw) => {
        const url = buildPortalSearchUrl(portalId, kw);
        return {
          keyword: kw,
          url,
          displayUrl: formatCompactUrl(url),
          done: completedUrls.includes(url),
        };
      }),
    [keywords, portalId, completedUrls],
  );

  const doneCount = urlChecklist.filter((item) => item.done).length;
  const progressPct =
    urlChecklist.length > 0 ? Math.round((doneCount / urlChecklist.length) * 100) : 0;

  const effectiveKeyword = activeKeyword || extractKeywordFromUrl(capturedScreen?.url || '');

  const matches = useMemo<GridCandidateMatch[]>(() => {
    if (!capturedScreen?.text) return [];
    const list = shortlistCardsFromScreenText(
      capturedScreen.text,
      businessProfile,
      effectiveKeyword,
    );
    return minScore > 0 ? list.filter((m) => m.score >= minScore) : list;
  }, [capturedScreen, businessProfile, effectiveKeyword, minScore]);

  const handleLaunchChecklistItem = (kw: string, targetUrl: string) => {
    setActiveKeyword(kw);
    setCompletedUrls((prev) => (prev.includes(targetUrl) ? prev : [...prev, targetUrl]));
    onOpenPortalUrl(targetUrl, `Search: ${kw}`);
    if (isNativeAndroid && /^https?:\/\//i.test(targetUrl)) {
      openNativeBrowser(targetUrl);
      onNotify(`Opening "${kw}" — tap Analyse Screen when cards load.`);
    }
  };

  const handleToggleUrlDone = (targetUrl: string) => {
    setCompletedUrls((prev) =>
      prev.includes(targetUrl) ? prev.filter((u) => u !== targetUrl) : [...prev, targetUrl],
    );
  };

  const handleResetChecklist = () => {
    const currentSet = new Set(urlChecklist.map((i) => i.url));
    setCompletedUrls((prev) => prev.filter((u) => !currentSet.has(u)));
    onNotify('URL checklist progress reset.');
  };

  const handleAddKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newKeyword.trim();
    if (!cleaned) return;
    setCustomKeywords((prev) => (prev.includes(cleaned) ? prev : [cleaned, ...prev]));
    setNewKeyword('');
  };

  const handleRemoveCustomKeyword = (kw: string) => {
    setCustomKeywords((prev) => prev.filter((item) => item.toLowerCase() !== kw.toLowerCase()));
  };

  const handleImportProfile = async () => {
    const parsed = parseOwnProfileInput(profileImportText);
    if (!parsed) {
      onNotify('Paste your profile JSON or business bio first.');
      return;
    }
    const merged: Partial<BusinessProfile> = {
      name: parsed.name || businessProfile?.name || '',
      companyName: parsed.companyName || businessProfile?.companyName || '',
      businessCategory: parsed.businessCategory || businessProfile?.businessCategory || '',
      industry: parsed.industry || businessProfile?.industry || '',
      products: parsed.products || businessProfile?.products || '',
      services: parsed.services || businessProfile?.services || '',
      description: parsed.description || businessProfile?.description || '',
      targetCustomers: parsed.targetCustomers || businessProfile?.targetCustomers || '',
      preferredReferrals: parsed.preferredReferrals || businessProfile?.preferredReferrals || '',
      geographicServiceArea:
        parsed.geographicServiceArea || businessProfile?.geographicServiceArea || '',
    };
    onUpdateLocalProfile(merged);
    if (firebaseUser?.emailVerified) {
      setSavingProfile(true);
      try {
        await saveCloudBusinessProfile(firebaseUser.uid, merged);
        await logUserCloudActivity(
          firebaseUser.uid,
          'profile',
          'Profile imported',
          `Saved ${merged.companyName || 'business profile'} to Cloud Firestore.`,
        );
        setCloudSyncedAt('Synced');
      } catch {
        // Non-blocking fallback to localStorage / account API
      } finally {
        setSavingProfile(false);
      }
    }
    if (isSignedIn) {
      setSavingProfile(true);
      try {
        await onSaveProfileToAccount(merged);
        onNotify('Profile saved & search URL checklist built.');
      } catch {
        onNotify('Profile saved to Cloud/device (server session sync skipped).');
      } finally {
        setSavingProfile(false);
      }
    } else {
      onNotify(
        firebaseUser?.emailVerified
          ? 'Profile saved to Cloud Firestore & URL checklist built.'
          : 'Profile loaded locally & URL checklist built.',
      );
    }
    setProfileImportText('');
    setShowProfileImport(false);
  };

  const handleParsePastedGrid = () => {
    const text = gridPasteText.trim();
    if (text.length < 15) {
      onNotify('Paste the visible directory search results first.');
      return;
    }
    onSetCapturedScreen({
      url: buildPortalSearchUrl(portalId, activeKeyword || 'directory'),
      title: 'Pasted Directory Results',
      text,
      capturedAt: new Date().toISOString(),
    });
    setGridPasteText('');
    setShowGridPaste(false);
  };

  const handleCopyMessage = async (match: GridCandidateMatch) => {
    const msg = editedMessages[match.id] ?? match.draftMessage;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(match.id);
      onNotify(`Copied intro for ${match.name}. Tap Connect & paste.`);
      setTimeout(() => setCopiedId((prev) => (prev === match.id ? null : prev)), 2200);
    } catch {
      onNotify('Could not copy automatically — select text and copy.');
    }
  };

  const toggleSentStatus = (name: string) => {
    const key = cleanPersonSearchName(name).toLowerCase();
    setSentNames((prev) => (prev.includes(key) ? prev.filter((n) => n !== key) : [...prev, key]));
  };

  const returnPortalUrl =
    capturedScreen?.url && /^https?:\/\//i.test(capturedScreen.url)
      ? capturedScreen.url
      : effectiveKeyword
        ? buildPortalSearchUrl(portalId, effectiveKeyword)
        : buildPortalSearchUrl(portalId, keywords[0] || '');

  const getDirectPersonUrl = (match: GridCandidateMatch): string => {
    const searchName = cleanPersonSearchName(match.name);
    return buildPortalSearchUrl(portalId, searchName || match.name);
  };

  const handleReturnToLivePage = () => {
    if (returnToNativeBrowser(returnPortalUrl)) return;
    if (returnPortalUrl) {
      onOpenPortalUrl(returnPortalUrl, capturedScreen?.title || 'Portal');
    }
  };

  const handleCopyAndOpenPerson = (match: GridCandidateMatch) => {
    const directUrl = getDirectPersonUrl(match);
    void handleCopyMessage(match);
    onOpenPortalUrl(directUrl, match.name);
    if (isNativeAndroid && /^https?:\/\//i.test(directUrl)) {
      openNativeBrowser(directUrl);
    }
  };

  const hasProfile = Boolean(
    businessProfile?.companyName ||
      businessProfile?.preferredReferrals ||
      businessProfile?.targetCustomers,
  );

  const step1Done = hasProfile;
  const step2Done = urlChecklist.length > 0 && doneCount > 0;
  const step3Done = Boolean(capturedScreen) && (sentNames.length > 0 || matches.length > 0);
  const customKeywordSet = new Set(customKeywords.map((k) => k.toLowerCase()));

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-3.5 space-y-3.5">
      {/* CLOUD DATABASE STATUS & ONE-TIME DEMO SEED */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900/60">
        {firebaseUser?.emailVerified ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <Cloud className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-semibold">
                  Cloud DB {cloudSyncedAt || 'connected'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void signOutCloud()}
                className="shrink-0 text-[10px] font-medium text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Sign out
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="truncate">{firebaseUser.email}</span>
              {demoCounts && (
                <span className="shrink-0 font-mono">
                  {demoCounts.directories}d · {demoCounts.profiles}p · {demoCounts.activity}a
                </span>
              )}
            </div>
            {isCloudAdmin && (
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleSeedDemoData()}
                className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <Database className="h-3 w-3" />
                {cloudBusy
                  ? 'Seeding…'
                  : demoCounts && demoCounts.profiles > 0
                    ? 'Demo Data Seeded in Firestore'
                    : 'Seed Demo Directories & Activity to DB'}
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <CloudOff className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Saved on device only</span>
            </div>
            <button
              type="button"
              disabled={cloudBusy}
              onClick={() => void handleCloudSignIn()}
              className="shrink-0 rounded-md bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              {cloudBusy ? 'Opening…' : 'Sync with Google'}
            </button>
          </div>
        )}
      </div>

      {/* HOW TO USE — Live 3-step checklist with strike-through */}
      {showGuide ? (
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 dark:border-blue-900/40 dark:bg-blue-950/25">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-blue-900 dark:text-blue-200">
              How to use (3 quick steps)
            </span>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Hide guide"
              className="rounded p-0.5 text-blue-500 hover:bg-blue-100 dark:hover:bg-blue-900/50"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <ol className="mt-2 space-y-1.5 text-[11px]">
            {[
              { done: step1Done, label: '1. Import your profile once (JSON or bio)' },
              {
                done: step2Done,
                label:
                  urlChecklist.length > 0
                    ? `2. Open each search URL (${doneCount}/${urlChecklist.length} done)`
                    : '2. Open each generated search URL',
              },
              {
                done: step3Done,
                label: '3. Tap Analyse Screen → Copy & Open → Send',
              },
            ].map((step) => (
              <li key={step.label} className="flex items-center gap-2">
                {step.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-blue-400 dark:text-blue-500" />
                )}
                <span
                  className={
                    step.done
                      ? 'font-medium text-emerald-700 line-through dark:text-emerald-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }
                >
                  {step.label}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="self-start text-[10px] font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          Show how to use steps
        </button>
      )}

      {/* STEP 1 · Set Profile */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              Step 1 · Set your profile
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
              {hasProfile
                ? businessProfile?.companyName || 'Business Profile Loaded'
                : 'Add your business & referral goals'}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {hasProfile
                ? `${businessProfile?.geographicServiceArea || 'Global'} · ${
                    isSignedIn ? 'Saved to account & device' : 'Saved on this device'
                  }`
                : 'Paste your exported profile JSON or business bio once'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowProfileImport((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Upload className="h-3 w-3" />
            {showProfileImport ? 'Close' : hasProfile ? 'Update' : 'Import'}
          </button>
        </div>

        {showProfileImport && (
          <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
            <textarea
              rows={4}
              value={profileImportText}
              onChange={(e) => setProfileImportText(e.target.value)}
              placeholder='Paste your exported profile JSON or write: "Ideal Referral: schools, restaurants, construction companies, jewellery..."'
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              disabled={!profileImportText.trim() || savingProfile}
              onClick={() => void handleImportProfile()}
              className="w-full rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingProfile ? 'Saving…' : 'Save Profile & Build URL Checklist'}
            </button>
          </div>
        )}
      </div>

      {/* STEP 2 · Generated Search URL Checklist */}
      <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              Step 2 · Complete your URLs
            </div>
            <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
              {urlChecklist.length > 0
                ? `${doneCount} of ${urlChecklist.length} URLs completed`
                : 'No URLs yet'}
            </div>
          </div>
          {doneCount > 0 && (
            <button
              type="button"
              onClick={handleResetChecklist}
              title="Reset completed checkmarks"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset
            </button>
          )}
        </div>

        {/* Thin Progress Bar */}
        {urlChecklist.length > 0 && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* Portal Preset Switcher */}
        <div className="flex flex-wrap gap-1">
          {PORTAL_PRESETS.map((preset) => {
            const active = portalId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPortalId(preset.id)}
                className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Ready-to-Open Keyword URL Checklist */}
        {urlChecklist.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Tap <strong>Import</strong> in Step 1 to generate your keyword URLs automatically, or add a keyword below.
          </p>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
            {urlChecklist.map((item) => {
              const isCurrent = effectiveKeyword.toLowerCase() === item.keyword.toLowerCase();
              return (
                <div
                  key={item.url}
                  className={`flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                    isCurrent
                      ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : item.done
                        ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={item.done ? `Mark ${item.keyword} incomplete` : `Mark ${item.keyword} done`}
                    onClick={() => handleToggleUrlDone(item.url)}
                    className="shrink-0 text-slate-400 hover:text-emerald-600 dark:text-slate-500"
                  >
                    {item.done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-[11px] font-semibold ${
                        item.done
                          ? 'text-emerald-800 line-through dark:text-emerald-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {item.keyword}
                    </div>
                    <div className="truncate font-mono text-[9.5px] text-slate-400">
                      {item.displayUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchChecklistItem(item.keyword, item.url)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
                  >
                    Open
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                  {customKeywordSet.has(item.keyword.toLowerCase()) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomKeyword(item.keyword)}
                      aria-label={`Remove ${item.keyword}`}
                      className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={handleAddKeyword} className="flex items-center gap-1.5">
          <input
            type="text"
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            placeholder="Add custom keyword (e.g. construction)…"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            aria-label="Add keyword"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>

      {/* STEP 3 · Analyse & Send Connections */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              Step 3 · Analyse &amp; send
            </div>
            <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
              Shortlisted matches ({matches.length})
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGridPaste((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            <ClipboardPaste className="h-3 w-3" />
            Paste cards
          </button>
        </div>

        {showGridPaste && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900/60">
            <textarea
              rows={4}
              value={gridPasteText}
              onChange={(e) => setGridPasteText(e.target.value)}
              placeholder="Paste copied search result cards here to rank all visible profiles at once…"
              className="w-full resize-none rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={handleParsePastedGrid}
              className="w-full rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Rank Visible Profiles
            </button>
          </div>
        )}

        {!capturedScreen ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-3.5 text-center dark:border-slate-700 dark:bg-slate-900/40">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Ready for your next search page
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Tap <strong>Open</strong> on a URL in Step 2, tap <strong>Analyse Screen</strong> once cards load, then tap <strong>Copy &amp; Open</strong> to search that exact person and send your intro.
            </p>
          </div>
        ) : matches.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-medium">No repeating directory cards detected on that screen.</p>
            <p className="opacity-90">
              Capture a search results grid showing member names &amp; categories, or run AI analysis below.
            </p>
            {isSignedIn && isPremium && (
              <button
                type="button"
                onClick={() => onRefineWithAi(capturedScreen.text)}
                className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-800"
              >
                <Sparkles className="h-3 w-3" />
                Analyse raw screen with AI
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Compact Filter + Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1">
                {[0, 70, 80].map((threshold) => (
                  <button
                    key={threshold}
                    type="button"
                    onClick={() => setMinScore(threshold)}
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      minScore === threshold
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {threshold === 0 ? 'All' : `${threshold}%+`}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {isSignedIn && isPremium && (
                  <button
                    type="button"
                    onClick={() => onRefineWithAi(capturedScreen.text)}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Sparkles className="h-3 w-3" />
                    Deep AI
                  </button>
                )}
                {isNativeAndroid && (
                  <button
                    type="button"
                    onClick={handleReturnToLivePage}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    ← Back to live page
                  </button>
                )}
              </div>
            </div>

            {/* Ranked Match Cards */}
            <div className="space-y-2.5">
              {matches.map((match) => {
                const value = editedMessages[match.id] ?? match.draftMessage;
                const isCopied = copiedId === match.id;
                const sentKey = cleanPersonSearchName(match.name).toLowerCase();
                const isSent = sentNames.includes(sentKey);
                const directUrl = getDirectPersonUrl(match);
                return (
                  <div
                    key={match.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      isSent
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/15'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F172A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate text-xs font-semibold ${
                              isSent
                                ? 'text-emerald-800 line-through dark:text-emerald-300'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {match.name}
                          </span>
                          {isSent && (
                            <span className="shrink-0 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Sent
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {match.category || 'Member'}
                        </div>
                        {match.chapter && (
                          <div className="truncate text-[10px] text-slate-400">
                            {match.chapter}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {match.score}%
                        </div>
                        <div className="text-[10px] text-slate-400">{match.confidenceLabel}</div>
                      </div>
                    </div>

                    <p className="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {match.reason}
                    </p>

                    <textarea
                      rows={4}
                      value={value}
                      onChange={(e) =>
                        setEditedMessages((prev) => ({ ...prev, [match.id]: e.target.value }))
                      }
                      aria-label={`Intro message for ${match.name}`}
                      className="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-800 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />

                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(match)}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white hover:bg-blue-700'
                        }`}
                      >
                        {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {isCopied ? 'Copied!' : 'Copy'}
                      </button>

                      {isNativeAndroid || directUrl.startsWith('demo://') ? (
                        <button
                          type="button"
                          onClick={() => handleCopyAndOpenPerson(match)}
                          title={`Copy intro & search "${cleanPersonSearchName(match.name)}" directly`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Copy &amp; Open
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      ) : (
                        <a
                          href={directUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => void handleCopyMessage(match)}
                          title={`Copy intro & search "${cleanPersonSearchName(match.name)}" directly`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Copy &amp; Open
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleSentStatus(match.name)}
                        title={isSent ? 'Undo sent status' : 'Mark connection request sent'}
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          isSent
                            ? 'border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'border-slate-200 text-slate-400 hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-500'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
