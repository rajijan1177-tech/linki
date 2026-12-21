import { useState, useEffect, useCallback } from 'react';
import { apiRequest, getUserToken, setUserToken } from './lib/api.ts';
import type {
  AiConversation,
  AiMessage,
  AuthorisedDataSource,
  BrowserBookmark,
  BrowserDownloadItem,
  BrowserHistoryItem,
  BrowserTab,
  BusinessProfile,
  EnrichedRecommendation,
  FollowUpReminder,
  MePayload,
  MemberProfile,
  MissingConnectionGap,
  PipelineItem,
  PublicUser,
} from './types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { BrowserShell } from './components/BrowserShell.tsx';
import { AiSidebar, type AiSidebarTab } from './components/AiSidebar.tsx';
import type { CapturedScreenPayload } from './components/GuidedMatchPanel.tsx';
import { UserDashboard, type DashboardSection } from './components/UserDashboard.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
import { NetworkAnalysisModal, type AnalysisProgressState } from './components/NetworkAnalysisModal.tsx';
import { TopMatchesModal } from './components/TopMatchesModal.tsx';
import { detectPlatform } from './lib/platformContext.ts';
import {
  consumeNativeCapture,
  isNativeAndroidBrowser,
  returnToNativeBrowser,
} from './lib/nativeAndroid.ts';

type AppView = 'browser' | 'dashboard' | 'admin';

const INITIAL_TAB: BrowserTab = {
  id: 'tab_home',
  title: 'New Tab',
  url: 'demo://new-tab',
  history: ['demo://new-tab'],
  historyIndex: 0,
  loading: false,
};

const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  {
    id: 'bm_chapter',
    title: 'Business Chapter Directory (Demo)',
    url: 'demo://chapter-directory',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'bm_partner',
    title: 'Industrial Partner Directory (Demo)',
    url: 'demo://partner-directory',
    createdAt: new Date().toISOString(),
  },
];

function labelForUrl(url: string, profiles: MemberProfile[]): string {
  if (url === 'demo://new-tab') return 'New Tab';
  if (url === 'demo://chapter-directory') return 'Chapter Directory';
  if (url === 'demo://partner-directory') return 'Partner Directory';
  if (url.startsWith('demo://search')) {
    const idx = url.indexOf('?');
    const q = idx >= 0 ? new URLSearchParams(url.slice(idx + 1)).get('q') : '';
    return q ? `Search: ${q}` : 'Web Search';
  }
  if (url.startsWith('demo://profile/')) {
    const id = url.replace('demo://profile/', '');
    const m = profiles.find((p) => p.id === id);
    return m ? `${m.memberName} — ${m.companyName}` : 'Member Profile';
  }
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('browser');
  const [dashboardSection, setDashboardSection] = useState<DashboardSection>('overview');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem('uab_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('uab_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Browser state
  const [tabs, setTabs] = useState<BrowserTab[]>([INITIAL_TAB]);
  const [activeTabId, setActiveTabId] = useState<string>(INITIAL_TAB.id);
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() => {
    try {
      const saved = window.localStorage.getItem('uab_bookmarks');
      return saved ? (JSON.parse(saved) as BrowserBookmark[]) : DEFAULT_BOOKMARKS;
    } catch {
      return DEFAULT_BOOKMARKS;
    }
  });
  const [history, setHistory] = useState<BrowserHistoryItem[]>([]);
  const [downloads, setDownloads] = useState<BrowserDownloadItem[]>([]);
  const [aiSidebarOpen, setAiSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );
  const [aiSidebarTab, setAiSidebarTab] = useState<AiSidebarTab>('match');
  const [capturedScreen, setCapturedScreen] = useState<CapturedScreenPayload | null>(null);
  const [openedFromNativeCapture, setOpenedFromNativeCapture] = useState(false);
  const [localProfileDraft, setLocalProfileDraft] = useState<Partial<BusinessProfile> | null>(() => {
    try {
      const saved = window.localStorage.getItem('uab_local_profile_draft');
      return saved ? (JSON.parse(saved) as Partial<BusinessProfile>) : null;
    } catch {
      return null;
    }
  });

  // Public authorised directory sources
  const [sources, setSources] = useState<AuthorisedDataSource[]>([]);
  const [profiles, setProfiles] = useState<MemberProfile[]>([]);

  // Authenticated SaaS state
  const [me, setMe] = useState<MePayload | null>(null);
  const [recommendations, setRecommendations] = useState<EnrichedRecommendation[]>([]);
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<string | null>(null);
  const [availableProfilesCount, setAvailableProfilesCount] = useState(0);
  const [missingConnections, setMissingConnections] = useState<{ items: MissingConnectionGap[]; generatedAt: string } | null>(null);
  const [pipeline, setPipeline] = useState<PipelineItem[]>([]);
  const [reminders, setReminders] = useState<FollowUpReminder[]>([]);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<AiMessage[]>([]);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Network analysis modal state
  const [analysisModal, setAnalysisModal] = useState<AnalysisProgressState | null>(null);
  const [topMatchesOpen, setTopMatchesOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  const loadDirectories = useCallback(async () => {
    try {
      const res = await apiRequest<{ sources: AuthorisedDataSource[]; profiles: MemberProfile[] }>('/api/directories');
      setSources(res.sources);
      setProfiles(res.profiles);
    } catch {
      // ignore initial offline
    }
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async () => {
    try {
      const meRes = await apiRequest<MePayload>('/api/auth/me');
      setMe(meRes);
      const [recRes, pipeRes, missRes, convRes, dirRes] = await Promise.all([
        apiRequest<{
          recommendations: EnrichedRecommendation[];
          lastAnalyzedAt: string | null;
          availableProfilesCount: number;
        }>('/api/recommendations'),
        apiRequest<{ pipeline: PipelineItem[]; reminders: FollowUpReminder[] }>('/api/pipeline'),
        apiRequest<{ missingConnections: { items: MissingConnectionGap[]; generatedAt: string } | null }>('/api/missing-connections'),
        apiRequest<{ conversations: AiConversation[] }>('/api/ai/conversations'),
        apiRequest<{ sources: AuthorisedDataSource[]; profiles: MemberProfile[] }>('/api/directories'),
      ]);
      setRecommendations(recRes.recommendations);
      setLastAnalyzedAt(recRes.lastAnalyzedAt);
      setAvailableProfilesCount(recRes.availableProfilesCount);
      setPipeline(pipeRes.pipeline);
      setReminders(pipeRes.reminders);
      setMissingConnections(missRes.missingConnections);
      setConversations(convRes.conversations);
      setSources(dirRes.sources);
      setProfiles(dirRes.profiles);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    void loadDirectories();
    void loadAuthenticatedWorkspace();
  }, [loadDirectories, loadAuthenticatedWorkspace]);

  // Persist bookmarks UI preference
  useEffect(() => {
    try {
      window.localStorage.setItem('uab_bookmarks', JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const handleNewTab = (url = 'demo://new-tab', title?: string) => {
    const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tabTitle = title || labelForUrl(url, profiles);
    setTabs((prev) => [
      ...prev,
      { id, title: tabTitle, url, history: [url], historyIndex: 0, loading: false },
    ]);
    setActiveTabId(id);
    setView('browser');
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) setActiveTabId(next[next.length - 1].id);
      return next;
    });
  };

  const handleNavigate = (tabId: string, url: string, customTitle?: string) => {
    const title = customTitle || labelForUrl(url, profiles);
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId) return t;
        const sliced = t.history.slice(0, t.historyIndex + 1);
        return {
          ...t,
          url,
          title,
          history: [...sliced, url],
          historyIndex: sliced.length,
          loading: !url.startsWith('demo://'),
        };
      }),
    );
    if (url !== 'demo://new-tab') {
      setHistory((prev) => [
        { id: `h_${Date.now()}`, title, url, visitedAt: new Date().toISOString() },
        ...prev.slice(0, 49),
      ]);
    }
    if (!url.startsWith('demo://')) {
      setTimeout(() => {
        setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, loading: false } : t)));
      }, 650);
    }
  };

  const handleBack = (tabId: string) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId || t.historyIndex <= 0) return t;
        const idx = t.historyIndex - 1;
        const url = t.history[idx];
        return { ...t, historyIndex: idx, url, title: labelForUrl(url, profiles) };
      }),
    );
  };

  const handleForward = (tabId: string) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId || t.historyIndex >= t.history.length - 1) return t;
        const idx = t.historyIndex + 1;
        const url = t.history[idx];
        return { ...t, historyIndex: idx, url, title: labelForUrl(url, profiles) };
      }),
    );
  };

  const handleRefresh = (tabId: string) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, loading: true } : t)));
    setTimeout(() => {
      setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, loading: false } : t)));
    }, 350);
  };

  const handleToggleBookmark = (url: string, title: string) => {
    setBookmarks((prev) => {
      if (prev.some((b) => b.url === url)) {
        notify('Bookmark removed.');
        return prev.filter((b) => b.url !== url);
      }
      notify('Page bookmarked.');
      return [{ id: `bm_${Date.now()}`, title, url, createdAt: new Date().toISOString() }, ...prev];
    });
  };

  const getActiveTabPageContent = (): string => {
    if (!activeTab) return '';
    if (activeTab.url === 'demo://chapter-directory') {
      return profiles
        .filter((p) => p.sourceId === 'src_demo_chapter')
        .map((p) => `${p.memberName} (${p.roleTitle}, ${p.companyName}) — ${p.businessCategory} | ${p.location}\n${p.description}\nNeeds: ${p.referralNeeds}`)
        .join('\n\n');
    }
    if (activeTab.url === 'demo://partner-directory') {
      return profiles
        .filter((p) => p.sourceId === 'src_demo_partner')
        .map((p) => `${p.memberName} (${p.roleTitle}, ${p.companyName}) — ${p.businessCategory} | ${p.location}\n${p.description}\nNeeds: ${p.referralNeeds}`)
        .join('\n\n');
    }
    const platform = detectPlatform(activeTab.url);
    const platformHeader = `Platform mode: ${platform.name} (${platform.focusLabel})\nGuidance: ${platform.systemHint}`;
    if (activeTab.url.startsWith('demo://profile/')) {
      const id = activeTab.url.replace('demo://profile/', '');
      const p = profiles.find((m) => m.id === id);
      if (p) {
        return `${platformHeader}\n\n${p.memberName}\n${p.roleTitle} at ${p.companyName}\nCategory: ${p.businessCategory} (${p.industry})\nLocation: ${p.location}\nProducts: ${p.products}\nServices: ${p.services}\nAbout: ${p.description}\nTarget Customers: ${p.targetCustomers}\nReferral Needs: ${p.referralNeeds}`;
      }
    }
    if (activeTab.url.startsWith('demo://search')) {
      const idx = activeTab.url.indexOf('?');
      const q = idx >= 0 ? new URLSearchParams(activeTab.url.slice(idx + 1)).get('q') : '';
      return `${platformHeader}\n\nUser is viewing live in-app search results inside Linki for query: "${q || ''}".`;
    }
    if (activeTab.url === 'demo://new-tab') {
      return `${platformHeader}\n\nLinki Launchpad with authorised demonstration directories and networking shortcuts.`;
    }
    return `${platformHeader}\n\nExternal URL opened in Linki: ${activeTab.url}`;
  };

  const handleSendChat = async (message: string) => {
    if (!me) {
      setAuthModalOpen(true);
      return;
    }
    setChatError(null);
    setChatSending(true);
    const optimisticUser: AiMessage = {
      id: `tmp_${Date.now()}`,
      conversationId: activeConversationId || '',
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticUser]);
    try {
      const res = await apiRequest<{ conversation: AiConversation; reply: AiMessage }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId,
          message,
          pageContext: {
            url: activeTab?.url,
            title: activeTab?.title,
            content: getActiveTabPageContent(),
          },
        }),
      });
      setActiveConversationId(res.conversation.id);
      setChatMessages((prev) => [...prev, res.reply]);
      await loadAuthenticatedWorkspace();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setChatSending(false);
    }
  };

  const handleAnalyzeCurrentPage = useCallback(async (customContent?: string) => {
    setAiSidebarOpen(true);
    if (!me) {
      setAuthModalOpen(true);
      return;
    }
    if (!me.subscription.isPremium) {
      setDashboardSection('subscription');
      setView('dashboard');
      return;
    }
    setChatError(null);
    setChatSending(true);
    const platform = detectPlatform(activeTab?.url);
    const content = customContent
      ? `Platform mode: ${platform.name} (${platform.focusLabel})\nGuidance: ${platform.systemHint}\n\nUSER-SUPPLIED AUTHORISED TEXT:\n${customContent}`
      : getActiveTabPageContent();
    const userPrompt = customContent
      ? `Analyse captured ${platform.name} screen`
      : `Analyse current page: ${activeTab?.title || 'Active Tab'}`;
    setChatMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, conversationId: '', role: 'user', content: userPrompt, createdAt: new Date().toISOString() },
    ]);
    try {
      const res = await apiRequest<{ analysis: string; analyzedAt: string }>('/api/ai/analyze-page', {
        method: 'POST',
        body: JSON.stringify({
          url: activeTab?.url || '',
          title: activeTab?.title || platform.name,
          content,
        }),
      });
      setChatMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, conversationId: '', role: 'assistant', content: res.analysis, createdAt: res.analyzedAt },
      ]);
      await loadAuthenticatedWorkspace();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Page analysis failed.');
    } finally {
      setChatSending(false);
    }
  }, [activeTab, me, profiles, loadAuthenticatedWorkspace]);

  // Receive user-triggered screen captures from Linki's native Android WebView browser
  useEffect(() => {
    const processCapture = () => {
      const captured = consumeNativeCapture();
      if (!captured) return;
      const safeTitle = captured.title || labelForUrl(captured.url, profiles);
      setView('browser');
      if (captured.url && (captured.url.startsWith('https://') || captured.url.startsWith('http://'))) {
        handleNavigate(activeTabId, captured.url, safeTitle);
      }
      setCapturedScreen({
        url: captured.url,
        title: safeTitle,
        text: captured.text,
        capturedAt: new Date().toISOString(),
      });
      setOpenedFromNativeCapture(true);
      setAiSidebarTab('match');
      setAiSidebarOpen(true);
      notify(`Screen captured — shortlisted matches ready.`);
    };

    processCapture();
    window.addEventListener('linki-native-capture', processCapture);
    return () => window.removeEventListener('linki-native-capture', processCapture);
  }, [activeTabId, notify, profiles]);

  const effectiveBusinessProfile: Partial<BusinessProfile> | null =
    me?.businessProfile?.companyName || me?.businessProfile?.preferredReferrals
      ? me.businessProfile
      : localProfileDraft || me?.businessProfile || null;

  const handleUpdateLocalProfile = (draft: Partial<BusinessProfile>) => {
    setLocalProfileDraft(draft);
    try {
      window.localStorage.setItem('uab_local_profile_draft', JSON.stringify(draft));
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveProfileToAccount = async (draft: Partial<BusinessProfile>) => {
    await apiRequest('/api/business-profile', {
      method: 'PUT',
      body: JSON.stringify(draft),
    });
    await loadAuthenticatedWorkspace();
  };

  const handleRunNetworkAnalysis = async (sourceIds?: string[]) => {
    if (!me) {
      setAuthModalOpen(true);
      return;
    }
    if (!me.subscription.isPremium) {
      setDashboardSection('subscription');
      setView('dashboard');
      return;
    }
    if (!me.businessProfile?.companyName) {
      notify('Please complete your business profile first.');
      setDashboardSection('profile');
      setView('dashboard');
      return;
    }

    setAnalysisModal({
      running: true,
      step: 1,
      percent: 8,
      label: 'Understanding your business profile',
      availableCount: profiles.length,
      analyzedCount: 0,
      foundCount: 0,
      lastAnalyzedAt: null,
      error: null,
      done: false,
    });

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'UniversalAIBrowser',
      };
      const tok = getUserToken();
      if (tok) headers.Authorization = `Bearer ${tok}`;

      const res = await fetch('/api/ai/analyze-network', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ sourceIds: sourceIds || [] }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({ error: 'Network analysis failed.' }));
        setAnalysisModal((prev) =>
          prev ? { ...prev, running: false, error: errJson.error || 'Analysis failed.' } : null,
        );
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const chunk of events) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const evt = JSON.parse(jsonStr) as Partial<AnalysisProgressState> & { error?: string; done?: boolean };
          if (evt.error) {
            setAnalysisModal((prev) =>
              prev ? { ...prev, running: false, error: evt.error || 'Error during analysis.' } : null,
            );
            return;
          }
          setAnalysisModal((prev) =>
            prev
              ? {
                  ...prev,
                  step: evt.step ?? prev.step,
                  percent: evt.percent ?? prev.percent,
                  label: evt.label ?? prev.label,
                  availableCount: evt.availableCount ?? prev.availableCount,
                  analyzedCount: evt.analyzedCount ?? prev.analyzedCount,
                  foundCount: evt.foundCount ?? prev.foundCount,
                  lastAnalyzedAt: evt.lastAnalyzedAt ?? prev.lastAnalyzedAt,
                  done: Boolean(evt.done),
                  running: !evt.done,
                }
              : null,
          );
        }
      }

      await loadAuthenticatedWorkspace();
    } catch (err) {
      setAnalysisModal((prev) =>
        prev
          ? {
              ...prev,
              running: false,
              error: err instanceof Error ? err.message : 'Unable to reach analysis service.',
            }
          : null,
      );
    }
  };

  const handleOpenDashboard = (section?: string) => {
    if (!me) {
      setAuthModalOpen(true);
      return;
    }
    if (section) setDashboardSection(section as DashboardSection);
    setView('dashboard');
  };

  const handleAuthenticated = async (_user: PublicUser, redirectTo?: 'subscription' | 'browser') => {
    setAuthModalOpen(false);
    await loadAuthenticatedWorkspace();
    if (redirectTo === 'subscription') {
      setDashboardSection('subscription');
      setView('dashboard');
      notify('Email verified. Choose a plan to activate AI intelligence.');
    } else {
      notify('Signed in to Linki.');
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUserToken(null);
    setMe(null);
    setRecommendations([]);
    setPipeline([]);
    setReminders([]);
    setChatMessages([]);
    setView('browser');
    notify('Signed out.');
  };

  const handleSelectConversation = async (id: string) => {
    try {
      const res = await apiRequest<{ messages: AiMessage[] }>(`/api/ai/conversations/${id}`);
      setActiveConversationId(id);
      setChatMessages(res.messages);
    } catch {
      // ignore
    }
  };

  const handleRecordDownload = (filename: string, source: string, sizeLabel: string) => {
    setDownloads((prev) => [
      { id: `dl_${Date.now()}`, filename, source, sizeLabel, status: 'Completed', downloadedAt: new Date().toISOString() },
      ...prev,
    ]);
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#F7F8FA] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-[#0F172A] dark:bg-[#0B0F17] dark:text-[#F1F5F9]">
      {view === 'browser' && (
        <>
          <BrowserShell
            tabs={tabs}
            activeTabId={activeTabId}
            bookmarks={bookmarks}
            history={history}
            downloads={downloads}
            sources={sources}
            profiles={profiles}
            theme={theme}
            aiSidebarOpen={aiSidebarOpen}
            user={me?.user || null}
            subscriptionStatus={me?.subscription.status || 'free'}
            onSelectTab={setActiveTabId}
            onNewTab={handleNewTab}
            onCloseTab={handleCloseTab}
            onNavigate={handleNavigate}
            onBack={handleBack}
            onForward={handleForward}
            onRefresh={handleRefresh}
            onToggleBookmark={handleToggleBookmark}
            onClearHistory={() => {
              setHistory([]);
              notify('Browsing history cleared.');
            }}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onToggleAiSidebar={() => setAiSidebarOpen((o) => !o)}
            onOpenDashboard={(sec) => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) setAiSidebarOpen(false);
              handleOpenDashboard(sec);
            }}
            onOpenAdmin={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) setAiSidebarOpen(false);
              setView('admin');
            }}
            onOpenAuth={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) setAiSidebarOpen(false);
              setAuthModalOpen(true);
            }}
            onAnalyzeCurrentPage={(customText) => void handleAnalyzeCurrentPage(customText)}
            onRunNetworkAnalysis={() => void handleRunNetworkAnalysis()}
            onQuickPrompt={(prompt) => {
              setAiSidebarTab('chat');
              setAiSidebarOpen(true);
              void handleSendChat(prompt);
            }}
            onDownloadElectronGuide={() => handleOpenDashboard('settings')}
          />

          <AiSidebar
            open={aiSidebarOpen}
            activeTab={aiSidebarTab}
            onTabChange={setAiSidebarTab}
            isSignedIn={Boolean(me)}
            subscription={me?.subscription || null}
            businessProfile={effectiveBusinessProfile}
            capturedScreen={capturedScreen}
            activeTabTitle={activeTab?.title || 'New Tab'}
            activeTabUrl={activeTab?.url || 'demo://new-tab'}
            conversations={conversations}
            activeConversationId={activeConversationId}
            messages={chatMessages}
            sending={chatSending}
            error={chatError}
            onClose={() => {
              setAiSidebarOpen(false);
              if (openedFromNativeCapture && isNativeAndroidBrowser()) {
                setOpenedFromNativeCapture(false);
                returnToNativeBrowser(capturedScreen?.url || activeTab?.url);
              }
            }}
            onSendMessage={handleSendChat}
            onNewConversation={() => {
              setActiveConversationId(null);
              setChatMessages([]);
              setChatError(null);
            }}
            onSelectConversation={handleSelectConversation}
            onRunNetworkAnalysis={() => void handleRunNetworkAnalysis()}
            onAnalyzeCurrentPage={(customText) => {
              setAiSidebarTab('chat');
              void handleAnalyzeCurrentPage(customText);
            }}
            onUpdateLocalProfile={handleUpdateLocalProfile}
            onSaveProfileToAccount={handleSaveProfileToAccount}
            onOpenPortalUrl={(url, title) => {
              if (activeTab) {
                handleNavigate(activeTab.id, url, title);
              }
            }}
            onSetCapturedScreen={setCapturedScreen}
            onOpenDashboard={(sec) => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) setAiSidebarOpen(false);
              handleOpenDashboard(sec);
            }}
            onOpenAuth={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 1024) setAiSidebarOpen(false);
              setAuthModalOpen(true);
            }}
            onNotify={notify}
          />
        </>
      )}

      {view === 'dashboard' && me && (
        <div className="h-full w-full">
          <UserDashboard
            section={dashboardSection}
            me={me}
            sources={sources}
            profiles={profiles}
            recommendations={recommendations}
            lastAnalyzedAt={lastAnalyzedAt}
            availableProfilesCount={availableProfilesCount}
            missingConnections={missingConnections}
            pipeline={pipeline}
            reminders={reminders}
            conversations={conversations}
            theme={theme}
            onSectionChange={setDashboardSection}
            onBackToBrowser={() => setView('browser')}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onRefreshAll={loadAuthenticatedWorkspace}
            onRunNetworkAnalysis={(sourceIds) => void handleRunNetworkAnalysis(sourceIds)}
            onOpenProfileInBrowser={(url, title) => handleNewTab(url, title)}
            onOpenTopMatches={() => setTopMatchesOpen(true)}
            onOpenAiSidebar={() => {
              setView('browser');
              setAiSidebarOpen(true);
            }}
            onRecordDownload={handleRecordDownload}
            onLogout={handleLogout}
            onNotify={notify}
          />
        </div>
      )}

      {view === 'admin' && (
        <div className="h-full w-full">
          <AdminPortal onBackToBrowser={() => setView('browser')} />
        </div>
      )}

      {authModalOpen && (
        <AuthGate
          initialMode="register"
          onAuthenticated={handleAuthenticated}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {analysisModal && (
        <NetworkAnalysisModal
          state={analysisModal}
          dataSourceSummary="Analysis covers authorised demonstration directories and user-supplied profiles only."
          onClose={() => setAnalysisModal(null)}
          onViewResults={() => {
            setAnalysisModal(null);
            setDashboardSection('recommendations');
            setView('dashboard');
            setTopMatchesOpen(true);
          }}
        />
      )}

      {topMatchesOpen && recommendations.length > 0 && (
        <TopMatchesModal
          recommendations={recommendations}
          lastAnalyzedAt={lastAnalyzedAt}
          onClose={() => setTopMatchesOpen(false)}
          onViewAll={() => {
            setDashboardSection('recommendations');
            setView('dashboard');
          }}
          onViewProfile={(url, title) => {
            handleNewTab(url, title);
            setView('browser');
          }}
          onToggleSave={async (target) => {
            try {
              if (target.isSaved) {
                await apiRequest(`/api/connections/save/${target.profileId}`, { method: 'DELETE' });
                notify('Removed from saved list.');
              } else {
                await apiRequest('/api/connections/save', {
                  method: 'POST',
                  body: JSON.stringify({ recommendationId: target.id, profileId: target.profileId }),
                });
                notify('Connection saved to pipeline.');
              }
              await loadAuthenticatedWorkspace();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not update saved connection.');
            }
          }}
          onNotify={notify}
        />
      )}

      {toast && (
        <div className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
          {toast}
        </div>
      )}
    </div>
  );
}
