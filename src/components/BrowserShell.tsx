import { createElement, useState, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  History,
  Lock,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AuthorisedDataSource,
  BrowserBookmark,
  BrowserDownloadItem,
  BrowserHistoryItem,
  BrowserTab,
  MemberProfile,
  PublicUser,
} from '../types.ts';
import { formatDateTime } from '../lib/api.ts';
import {
  PLATFORM_LAUNCH_APPS,
  detectPlatform,
  extractHostname,
} from '../lib/platformContext.ts';
import { InAppSearchView } from './InAppSearchView.tsx';
import { isNativeAndroidBrowser, openNativeBrowser } from '../lib/nativeAndroid.ts';

interface BrowserShellProps {
  tabs: BrowserTab[];
  activeTabId: string;
  bookmarks: BrowserBookmark[];
  history: BrowserHistoryItem[];
  downloads: BrowserDownloadItem[];
  sources: AuthorisedDataSource[];
  profiles: MemberProfile[];
  theme: 'light' | 'dark';
  aiSidebarOpen: boolean;
  user: PublicUser | null;
  subscriptionStatus: string;
  onSelectTab: (tabId: string) => void;
  onNewTab: (url?: string, title?: string) => void;
  onCloseTab: (tabId: string) => void;
  onNavigate: (tabId: string, url: string, title?: string) => void;
  onBack: (tabId: string) => void;
  onForward: (tabId: string) => void;
  onRefresh: (tabId: string) => void;
  onToggleBookmark: (url: string, title: string) => void;
  onClearHistory: () => void;
  onToggleTheme: () => void;
  onToggleAiSidebar: () => void;
  onOpenDashboard: (section?: string) => void;
  onOpenAdmin: () => void;
  onOpenAuth: () => void;
  onAnalyzeCurrentPage: (customText?: string) => void;
  onRunNetworkAnalysis: () => void;
  onQuickPrompt: (prompt: string) => void;
  onDownloadElectronGuide: () => void;
}

type DrawerMode = 'none' | 'bookmarks' | 'history' | 'downloads' | 'settings';

function normalizeInputUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return 'demo://new-tab';
  if (trimmed.startsWith('demo://') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (/^[^\s]+\.[^\s]+$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `demo://search?q=${encodeURIComponent(trimmed)}`;
}

function extractSearchQuery(url: string): string {
  if (!url.startsWith('demo://search')) return '';
  const idx = url.indexOf('?');
  if (idx === -1) return '';
  const params = new URLSearchParams(url.slice(idx + 1));
  return params.get('q') || '';
}

export function BrowserShell(props: BrowserShellProps) {
  const {
    tabs,
    activeTabId,
    bookmarks,
    history,
    downloads,
    sources,
    profiles,
    theme,
    aiSidebarOpen,
    user,
    subscriptionStatus,
  } = props;

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const [addressInput, setAddressInput] = useState(activeTab?.url || 'demo://new-tab');
  const [drawer, setDrawer] = useState<DrawerMode>('none');
  const [searchTerm, setSearchTerm] = useState('');
  const [platformSearchInput, setPlatformSearchInput] = useState('');
  const [lastSyncedUrl, setLastSyncedUrl] = useState(activeTab?.url || '');
  const [forceIframeUrl, setForceIframeUrl] = useState<string | null>(null);

  const activePlatform = useMemo(
    () => detectPlatform(activeTab?.url),
    [activeTab?.url],
  );

  const activeSearchQuery = useMemo(
    () => extractSearchQuery(activeTab?.url || ''),
    [activeTab?.url],
  );

  const isDesktopElectron =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { linkiDesktop?: { isDesktopElectron?: boolean } }).linkiDesktop
        ?.isDesktopElectron,
    );

  const isNativeAndroid = isNativeAndroidBrowser();

  if (activeTab && activeTab.url !== lastSyncedUrl) {
    setLastSyncedUrl(activeTab.url);
    setPlatformSearchInput('');
    if (activeTab.url === 'demo://new-tab') {
      setAddressInput('');
    } else if (activeTab.url.startsWith('demo://search')) {
      setAddressInput(extractSearchQuery(activeTab.url));
    } else {
      setAddressInput(activeTab.url);
    }
  }

  const isBookmarked = activeTab
    ? bookmarks.some((b) => b.url === activeTab.url)
    : false;
  const canGoBack = activeTab ? activeTab.historyIndex > 0 : false;
  const canGoForward = activeTab ? activeTab.historyIndex < activeTab.history.length - 1 : false;

  const profileMatch = useMemo(() => {
    if (!activeTab?.url.startsWith('demo://profile/')) return null;
    const id = activeTab.url.replace('demo://profile/', '');
    return profiles.find((p) => p.id === id) || null;
  }, [activeTab?.url, profiles]);

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    const target = normalizeInputUrl(addressInput);
    if (isNativeAndroid && (target.startsWith('https://') || target.startsWith('http://'))) {
      openNativeBrowser(target);
      return;
    }
    props.onNavigate(activeTab.id, target);
  };

  const toggleDrawer = (mode: DrawerMode) => {
    setDrawer((prev) => (prev === mode ? 'none' : mode));
  };

  const isSecure =
    !activeTab ||
    activeTab.url.startsWith('demo://') ||
    activeTab.url.startsWith('https://');

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-white dark:bg-[#0F1520]">
      {/* Tab Strip */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-[#F1F3F6] px-2 sm:gap-2 sm:px-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {/* Compact Brand Mark */}
          <div className="mr-1 flex shrink-0 items-center gap-1.5 px-1 sm:mr-2 sm:px-1.5">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
              <Globe className="h-3.5 w-3.5" />
            </div>
            <span className="font-display text-xs font-semibold tracking-tight text-slate-900 whitespace-nowrap dark:text-white">
              Linki
            </span>
          </div>

          {tabs.map((tab) => {
            const active = tab.id === activeTab?.id;
            return (
              <div
                key={tab.id}
                onClick={() => props.onSelectTab(tab.id)}
                className={`group flex h-7 max-w-[160px] min-w-[88px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-md px-2 text-xs transition-colors sm:max-w-[210px] sm:min-w-[110px] sm:gap-2 sm:px-2.5 ${
                  active
                    ? 'border border-b-0 border-slate-200 bg-white font-medium text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-white'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                <Globe className="h-3 w-3 shrink-0 opacity-60" />
                <span className="truncate">{tab.title}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onCloseTab(tab.id);
                    }}
                    className="ml-auto shrink-0 rounded p-0.5 text-slate-400 opacity-60 hover:bg-slate-200 hover:text-slate-800 hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => props.onNewTab('demo://new-tab', 'New Tab')}
            title="New tab"
            aria-label="New tab"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right Top Utilities */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={() => props.onOpenDashboard('overview')}
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 whitespace-nowrap shrink-0 sm:px-2.5 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={props.onOpenAdmin}
            className="hidden rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 whitespace-nowrap shrink-0 sm:inline-flex dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Admin
          </button>
          <button
            type="button"
            onClick={props.onToggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="Toggle theme"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => props.onOpenDashboard('settings')}
              className="flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-2 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <User className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span className="hidden max-w-[100px] truncate sm:inline">{user.fullName.split(' ')[0]}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={props.onOpenAuth}
              className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Navigation & Address Toolbar */}
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-2 py-1.5 sm:flex-nowrap sm:gap-2 sm:px-3 sm:py-0 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => activeTab && props.onBack(activeTab.id)}
            aria-label="Back"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => activeTab && props.onForward(activeTab.id)}
            aria-label="Forward"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => activeTab && props.onRefresh(activeTab.id)}
            aria-label="Refresh"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${activeTab?.loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Address Bar */}
        <form onSubmit={handleAddressSubmit} className="relative order-last flex w-full min-w-0 items-center sm:order-none sm:w-auto sm:flex-1">
          <div className="pointer-events-none absolute left-3 flex items-center text-slate-400">
            {isSecure ? <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Globe className="h-3.5 w-3.5" />}
          </div>
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="Enter website URL or search…"
            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-9 font-mono text-xs text-slate-800 outline-none transition-colors focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-[#0B0F17]"
          />
          {activeTab && activeTab.url !== 'demo://new-tab' && (
            <button
              type="button"
              onClick={() => props.onToggleBookmark(activeTab.url, activeTab.title)}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              aria-label="Bookmark"
              className="absolute right-2 flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-blue-600 text-blue-600 dark:fill-blue-400 dark:text-blue-400' : ''}`} />
            </button>
          )}
        </form>

        {/* Browser Controls */}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:ml-0">
          <button
            type="button"
            onClick={() => toggleDrawer('bookmarks')}
            title="Bookmarks"
            aria-label="Bookmarks"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              drawer === 'bookmarks'
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleDrawer('history')}
            title="History"
            aria-label="History"
            className={`hidden h-8 w-8 items-center justify-center rounded-lg transition-colors sm:flex ${
              drawer === 'history'
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <History className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleDrawer('downloads')}
            title="Downloads"
            aria-label="Downloads"
            className={`hidden h-8 w-8 items-center justify-center rounded-lg transition-colors sm:flex ${
              drawer === 'downloads'
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleDrawer('settings')}
            title="Browser settings"
            aria-label="Browser settings"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              drawer === 'settings'
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-slate-200 sm:mx-1 dark:bg-slate-700" />

          <button
            type="button"
            onClick={props.onToggleAiSidebar}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-2.5 ${
              aiSidebarOpen
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {aiSidebarOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">AI Assistant</span>
            <span className="sm:hidden">AI</span>
          </button>
        </div>
      </div>

      {/* Subscription Expired Notice Banner (Browser keeps working normally!) */}
      {user && subscriptionStatus === 'expired' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <span>
            Your subscription has expired. Normal website browsing remains fully available — renew to restore AI analysis and connection recommendations.
          </span>
          <button
            type="button"
            onClick={() => props.onOpenDashboard('subscription')}
            className="rounded-md bg-red-600 px-3 py-1 font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0"
          >
            Renew Subscription
          </button>
        </div>
      )}

      {/* Optional Utility Drawer Overlay */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {drawer !== 'none' && (
          <div className="w-80 shrink-0 overflow-y-auto border-r border-slate-200 bg-[#FAFBFD] p-4 dark:border-slate-800 dark:bg-[#0D131D]">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold capitalize text-slate-900 dark:text-white">
                {drawer}
              </h3>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {drawer === 'bookmarks' && (
              <div className="space-y-1.5">
                {bookmarks.length === 0 ? (
                  <p className="text-xs text-slate-500">No bookmarks saved yet.</p>
                ) : (
                  bookmarks.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => {
                        activeTab && props.onNavigate(activeTab.id, bm.url, bm.title);
                        setDrawer('none');
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-100">{bm.title}</div>
                        <div className="truncate font-mono text-[11px] text-slate-400">{bm.url}</div>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </button>
                  ))
                )}
              </div>
            )}

            {drawer === 'history' && (
              <div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={props.onClearHistory}
                    className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear browsing history
                  </button>
                )}
                <div className="space-y-1.5">
                  {history.length === 0 ? (
                    <p className="text-xs text-slate-500">No browsing history recorded yet.</p>
                  ) : (
                    history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          activeTab && props.onNavigate(activeTab.id, item.url, item.title);
                          setDrawer('none');
                        }}
                        className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800"
                      >
                        <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                          {item.title}
                        </span>
                        <span className="truncate font-mono text-[11px] text-slate-400">
                          {item.url} · {formatDateTime(item.visitedAt)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {drawer === 'downloads' && (
              <div className="space-y-2.5">
                {downloads.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Exported AI reports, invoices, and data backups appear here.
                  </p>
                ) : (
                  downloads.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="font-medium text-slate-900 dark:text-white">{d.filename}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {d.source} · {d.sizeLabel} · {d.status}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawer === 'settings' && (
              <div className="space-y-4 text-xs">
                <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div className="font-medium text-slate-900 dark:text-white">Appearance</div>
                  <div className="mt-2 flex gap-1 rounded-lg bg-slate-200/60 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => theme === 'dark' && props.onToggleTheme()}
                      className={`flex-1 rounded-md py-1.5 font-medium ${
                        theme === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => theme === 'light' && props.onToggleTheme()}
                      className={`flex-1 rounded-md py-1.5 font-medium ${
                        theme === 'dark' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Dark
                    </button>
                  </div>
                </div>

                <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div className="font-medium text-slate-900 dark:text-white">Security & isolation</div>
                  <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
                    Third-party sites run inside isolated sandboxes with zero automatic script injection or credential interception.
                  </p>
                </div>

                <div>
                  <div className="font-medium text-slate-900 dark:text-white">Desktop Chromium build</div>
                  <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
                    Electron main/preload shell files are included in <code className="font-mono text-[11px]">electron/</code> for native unrestricted browsing.
                  </p>
                  <button
                    type="button"
                    onClick={props.onDownloadElectronGuide}
                    className="mt-2 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Open account & data settings
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Website Viewport */}
        <div className="min-w-0 flex-1 overflow-y-auto bg-[#F7F8FA] dark:bg-[#0B0F17]">
          {/* NEW TAB LAUNCHPAD */}
          {activeTab?.url === 'demo://new-tab' && (
            <div className="mx-auto max-w-4xl px-6 py-12">
              <div className="mb-8 text-center">
                <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance dark:text-white">
                  Linki
                </h1>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Browse any website normally. Open the AI Assistant to analyse authorised pages and discover high-value connections.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!activeTab) return;
                    const target = normalizeInputUrl(searchTerm);
                    if (isNativeAndroid && (target.startsWith('https://') || target.startsWith('http://'))) {
                      openNativeBrowser(target);
                      return;
                    }
                    props.onNavigate(activeTab.id, target);
                  }}
                  className="mx-auto mt-6 flex max-w-xl items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 dark:border-slate-800 dark:bg-[#111827]"
                >
                  <Search className="ml-2.5 h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Enter a website URL or search term…"
                    className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm text-slate-900 outline-none dark:text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    Go
                  </button>
                </form>

                {isNativeAndroid && (
                  <div className="mx-auto mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => openNativeBrowser('https://duckduckgo.com')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Open Live Browser (Log in to any site &amp; Analyse Screen)
                    </button>
                  </div>
                )}

                {/* App-specialised modes quick switcher */}
                <div className="mx-auto mt-5 flex max-w-2xl flex-wrap items-center justify-center gap-2 text-xs">
                  <span className="text-slate-400">App modes:</span>
                  {PLATFORM_LAUNCH_APPS.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => {
                        if (isNativeAndroid) {
                          openNativeBrowser(app.url);
                        } else if (activeTab) {
                          props.onNavigate(activeTab.id, app.url, app.name);
                        }
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-blue-800 dark:hover:text-blue-400"
                    >
                      {app.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Actions & Authorised Portals */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Authorised demonstration directories
                  </div>
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {sources.filter((s) => s.sourceType !== 'user_supplied').map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => activeTab && props.onNavigate(activeTab.id, src.baseUrl, src.name)}
                        className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {src.name}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {src.profileCount} sample profiles · Explicitly labelled demo data
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Networking intelligence shortcuts
                  </div>
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    <button
                      type="button"
                      onClick={props.onRunNetworkAnalysis}
                      className="flex w-full items-center justify-between py-3 text-left text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <span>Analyse My Network</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onOpenDashboard('profile')}
                      className="flex w-full items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      <span>Set up My Business Profile</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onOpenDashboard('recommendations')}
                      className="flex w-full items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      <span>View Recommended Connections</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onOpenDashboard('pipeline')}
                      className="flex w-full items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      <span>Open Connection Pipeline & Follow-ups</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:grid-cols-3 dark:border-slate-800 dark:text-slate-400">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Universal compatibility</div>
                  <p className="mt-1 leading-relaxed">
                    Designed for any networking site, directory, or company web portal using approved APIs or user-supplied data.
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Human in control</div>
                  <p className="mt-1 leading-relaxed">
                    The AI recommends connections and drafts messages. It never sends requests or messages automatically.
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Free browser guarantee</div>
                  <p className="mt-1 leading-relaxed">
                    Normal browsing, tabs, bookmarks, history, and downloads stay usable even if a subscription expires.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* IN-APP WEB SEARCH RESULTS VIEW */}
          {activeTab?.url.startsWith('demo://search') && (
            <InAppSearchView
              query={activeSearchQuery}
              onSearch={(nextQ) =>
                props.onNavigate(
                  activeTab.id,
                  `demo://search?q=${encodeURIComponent(nextQ)}`,
                  `Search: ${nextQ}`,
                )
              }
              onOpenUrl={(url, title) => props.onNavigate(activeTab.id, url, title)}
              onAnalyzeResults={(contextText) => props.onAnalyzeCurrentPage(contextText)}
            />
          )}

          {/* AUTHORISED DEMONSTRATION DIRECTORY VIEW */}
          {(activeTab?.url === 'demo://chapter-directory' || activeTab?.url === 'demo://partner-directory') && (
            <div className="mx-auto max-w-5xl px-6 py-8">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
                <div>
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Demonstration Data Source · Authorised sample profiles
                  </div>
                  <h1 className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
                    {activeTab.url === 'demo://chapter-directory'
                      ? 'Business Chapter Directory'
                      : 'Industrial & B2B Partner Directory'}
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Browse sample member profiles normally or trigger AI analysis to evaluate mutual business fit.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => props.onAnalyzeCurrentPage()}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Analyse this page
                  </button>
                  <button
                    type="button"
                    onClick={props.onRunNetworkAnalysis}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    Analyse My Network
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {profiles
                  .filter((p) =>
                    activeTab.url === 'demo://chapter-directory'
                      ? p.sourceId === 'src_demo_chapter'
                      : p.sourceId === 'src_demo_partner',
                  )
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700"
                    >
                      <div>
                        <div className="flex items-center gap-3">
                          {p.avatarUrl ? (
                            <img
                              src={p.avatarUrl}
                              alt={p.memberName}
                              referrerPolicy="no-referrer"
                              className="h-11 w-11 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                            />
                          ) : (
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 font-display text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {p.memberName
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((s) => s[0])
                                .join('')}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                              {p.memberName}
                            </h3>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {p.roleTitle} · {p.companyName}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-blue-600 dark:text-blue-400">{p.businessCategory}</span>
                          <span className="mx-1.5">·</span>
                          <span>{p.location}</span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {p.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400">Demonstration record</span>
                        <button
                          type="button"
                          onClick={() =>
                            props.onNavigate(
                              activeTab.id,
                              p.verifiedProfileUrl,
                              `${p.memberName} — ${p.companyName}`,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Open verified profile
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* INDIVIDUAL AUTHORISED PROFILE VIEW */}
          {profileMatch && (
            <div className="mx-auto max-w-3xl px-6 py-10">
              <div className="rounded-2xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-[#111827]">
                <div className="mb-4 text-xs text-amber-700 dark:text-amber-400">
                  Verified authorised profile URL · {profileMatch.isDemonstration ? 'Demonstration record' : 'User-supplied record'}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  {profileMatch.avatarUrl ? (
                    <img
                      src={profileMatch.avatarUrl}
                      alt={profileMatch.memberName}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 font-display text-lg font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {profileMatch.memberName
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((s) => s[0])
                        .join('')}
                    </div>
                  )}
                  <div>
                    <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                      {profileMatch.memberName}
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {profileMatch.roleTitle} at {profileMatch.companyName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {profileMatch.businessCategory} · {profileMatch.industry} · {profileMatch.location}
                    </p>
                  </div>
                </div>

                <div className="mt-6 space-y-4 border-t border-slate-100 pt-5 text-sm dark:border-slate-800">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">About the business</h3>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                      {profileMatch.description}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Products</h3>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{profileMatch.products || '—'}</p>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Services</h3>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{profileMatch.services || '—'}</p>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Target customers</h3>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{profileMatch.targetCustomers || '—'}</p>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Referral needs</h3>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{profileMatch.referralNeeds || '—'}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => props.onAnalyzeCurrentPage()}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Analyse this profile with AI
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onOpenDashboard('recommendations')}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Back to recommendations
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* EXTERNAL HTTP(S) WEBSITE VIEW */}
          {activeTab && !activeTab.url.startsWith('demo://') && (
            <div className="flex h-full min-h-[520px] flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    <strong className="font-medium text-slate-700 dark:text-slate-200">{activePlatform.name} mode</strong>
                    {' · '}
                    {activePlatform.focusLabel}
                  </span>
                </div>
                {isNativeAndroid ? (
                  <button
                    type="button"
                    onClick={() => openNativeBrowser(activeTab.url)}
                    className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline whitespace-nowrap dark:text-blue-400"
                  >
                    Open in Linki Browser
                    <ExternalLink className="h-3 w-3" />
                  </button>
                ) : (
                  <a
                    href={activeTab.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline whitespace-nowrap dark:text-blue-400"
                  >
                    Open {extractHostname(activeTab.url)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {isDesktopElectron ? (
                createElement('webview', {
                  key: activeTab.id,
                  src: activeTab.url,
                  partition: 'persist:linki-web',
                  className: 'w-full flex-1 bg-white',
                })
              ) : activePlatform.blocksIframe && forceIframeUrl !== activeTab.url ? (
                <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-10">
                  <div className="rounded-2xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-[#111827]">
                    <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {activePlatform.name} · App-specialised workspace
                    </div>
                    <h2 className="mt-1.5 font-display text-xl font-semibold text-slate-900 dark:text-white">
                      {extractHostname(activeTab.url)} cannot be embedded in a web preview
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      Major sites like Google, Instagram, LinkedIn, YouTube, and X block live login embedding inside web/mobile previews for security. You can still <strong className="font-medium text-slate-900 dark:text-white">search public {activePlatform.name} results right inside Linki</strong> below, or open the interactive site in an external tab (desktop `.exe` opens it natively in-tab).
                    </p>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const q = platformSearchInput.trim();
                        if (!q || !activeTab) return;
                        const host = extractHostname(activeTab.url).replace(/^www\./i, '');
                        const scoped = activePlatform.id === 'google' ? q : `site:${host} ${q}`;
                        props.onNavigate(
                          activeTab.id,
                          `demo://search?q=${encodeURIComponent(scoped)}`,
                          `Search: ${q}`,
                        );
                      }}
                      className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 focus-within:border-blue-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <Search className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
                      <input
                        type="text"
                        value={platformSearchInput}
                        onChange={(e) => setPlatformSearchInput(e.target.value)}
                        placeholder={`Search ${activePlatform.name} inside Linki…`}
                        className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm text-slate-900 outline-none dark:text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                      >
                        Search here
                      </button>
                    </form>

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      {isNativeAndroid ? (
                        <button
                          type="button"
                          onClick={() => openNativeBrowser(activeTab.url)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          Open {activePlatform.name} in Linki Browser
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <a
                          href={activeTab.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Open {extractHostname(activeTab.url)} externally
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => props.onOpenDashboard('analyse')}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Paste &amp; Extract Profile Text
                      </button>
                      <button
                        type="button"
                        onClick={() => setForceIframeUrl(activeTab.url)}
                        className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        Try iframe preview anyway
                      </button>
                    </div>

                    <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Tailored {activePlatform.name} intelligence prompts
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {activePlatform.summary}
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {activePlatform.quickPrompts.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => props.onQuickPrompt(q)}
                            className="rounded-lg border border-slate-200 px-3 py-2.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-700 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:bg-blue-950/30"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <iframe
                  title={activeTab.title}
                  src={activeTab.url}
                  sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
                  referrerPolicy="no-referrer"
                  className="w-full flex-1 bg-white"
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Quiet Browser Status Strip */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-slate-200 bg-[#F7F8FA] px-3 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
        <div className="flex min-w-0 items-center gap-3 truncate">
          <span>{activeTab?.loading ? 'Loading page…' : 'Ready'}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
            {isSecure ? 'Isolated session' : 'Standard HTTP'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="truncate max-w-[260px]">
            {activeTab?.url.startsWith('demo://')
              ? 'Authorised workspace page'
              : isDesktopElectron
                ? 'Native Chromium tab'
                : 'External sandboxed view'}
          </span>
        </div>
      </div>
    </div>
  );
}
