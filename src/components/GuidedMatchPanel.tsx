import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  Upload,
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
import { isNativeAndroidBrowser, openNativeBrowser } from '../lib/nativeAndroid.ts';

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

function extractKeywordFromUrl(url: string | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return u.searchParams.get('search') || u.searchParams.get('keywords') || u.searchParams.get('q') || '';
  } catch {
    return '';
  }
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

  const [portalId, setPortalId] = useState<PortalPresetId>(() =>
    detectPortalPresetFromUrl(capturedScreen?.url || activeTabUrl),
  );
  const [customKeywords, setCustomKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState('');
  const [visitedKeywords, setVisitedKeywords] = useState<string[]>([]);
  const [activeKeyword, setActiveKeyword] = useState<string>(() =>
    extractKeywordFromUrl(capturedScreen?.url || activeTabUrl),
  );

  const [showProfileImport, setShowProfileImport] = useState(false);
  const [profileImportText, setProfileImportText] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [showGridPaste, setShowGridPaste] = useState(false);
  const [gridPasteText, setGridPasteText] = useState('');

  const [editedMessages, setEditedMessages] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [minScore, setMinScore] = useState<number>(0);

  const isNativeAndroid = isNativeAndroidBrowser();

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

  const handleLaunchKeyword = (kw: string) => {
    const targetUrl = buildPortalSearchUrl(portalId, kw);
    setActiveKeyword(kw);
    setVisitedKeywords((prev) => (prev.includes(kw) ? prev : [...prev, kw]));
    if (isNativeAndroid && /^https?:\/\//i.test(targetUrl)) {
      openNativeBrowser(targetUrl);
      onNotify(`Opening "${kw}" search — tap Analyse Screen when cards load.`);
      return;
    }
    onOpenPortalUrl(targetUrl, `Search: ${kw}`);
  };

  const handleAddKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newKeyword.trim();
    if (!cleaned) return;
    setCustomKeywords((prev) => (prev.includes(cleaned) ? prev : [cleaned, ...prev]));
    setNewKeyword('');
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
    if (isSignedIn) {
      setSavingProfile(true);
      try {
        await onSaveProfileToAccount(merged);
        onNotify('Profile imported & keyword queue updated.');
      } catch {
        onNotify('Keywords updated locally (could not sync profile yet).');
      } finally {
        setSavingProfile(false);
      }
    } else {
      onNotify('Profile loaded & keyword queue generated.');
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

  const returnPortalUrl =
    capturedScreen?.url && /^https?:\/\//i.test(capturedScreen.url)
      ? capturedScreen.url
      : effectiveKeyword
        ? buildPortalSearchUrl(portalId, effectiveKeyword)
        : buildPortalSearchUrl(portalId, keywords[0] || '');

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-3.5 space-y-4">
      {/* 1. Profile Status & Quick Import */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
              {businessProfile?.companyName
                ? `${businessProfile.companyName}`
                : 'Set up your profile once'}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {businessProfile?.companyName
                ? `${businessProfile.geographicServiceArea || 'Global'} · ${keywords.length} target keywords`
                : 'Paste your profile bio or JSON to auto-build keywords'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowProfileImport((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Upload className="h-3 w-3" />
            {showProfileImport ? 'Close' : 'Import'}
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
              {savingProfile ? 'Saving…' : 'Load Profile & Build Keywords'}
            </button>
          </div>
        )}
      </div>

      {/* 2. Smart Keyword Queue */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
            1. Tap a target keyword
          </span>
          <span className="text-[10px] text-slate-400">Opens search directly</span>
        </div>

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

        {/* One-Tap Keyword Chips */}
        {keywords.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Click <strong>Import</strong> above to extract keywords from your business profile, or add one manually below.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {keywords.map((kw) => {
              const visited = visitedKeywords.includes(kw);
              const isCurrent = effectiveKeyword.toLowerCase() === kw.toLowerCase();
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => handleLaunchKeyword(kw)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    isCurrent
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : visited
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {visited ? <Check className="h-3 w-3" /> : <Search className="h-3 w-3 opacity-60" />}
                  <span>{kw}</span>
                </button>
              );
            })}
          </div>
        )}

        <form onSubmit={handleAddKeyword} className="flex items-center gap-1.5">
          <input
            type="text"
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            placeholder="Add keyword (e.g. construction)…"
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

      {/* 3. Ranked Screen Shortlist */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
            2. Shortlisted matches ({matches.length})
          </span>
          <button
            type="button"
            onClick={() => setShowGridPaste((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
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
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center dark:border-slate-700 dark:bg-slate-900/40">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              No screen captured yet
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Tap a keyword above to open the search results, then tap <strong>Analyse Screen</strong> at the bottom of the browser. Linki ranks every visible card at once without clicking into each profile.
            </p>
          </div>
        ) : matches.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-medium">No repeating directory cards detected on that screen.</p>
            <p className="opacity-90">
              Make sure you capture the search results grid (with names &amp; categories), or run AI page analysis below.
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
                    onClick={() => openNativeBrowser(returnPortalUrl)}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300"
                  >
                    Return to portal
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Ranked Match Cards */}
            <div className="space-y-2.5">
              {matches.map((match) => {
                const value = editedMessages[match.id] ?? match.draftMessage;
                const isCopied = copiedId === match.id;
                return (
                  <div
                    key={match.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F172A]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {match.name}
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
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white hover:bg-blue-700'
                        }`}
                      >
                        {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {isCopied ? 'Copied!' : 'Copy Message'}
                      </button>
                      {isNativeAndroid && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyMessage(match);
                            openNativeBrowser(returnPortalUrl);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Copy &amp; Open
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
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
