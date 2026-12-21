import { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  ClipboardPaste,
  History,
  Lock,
  Network,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { AiConversation, AiMessage, BusinessProfile, SubscriptionInfo } from '../types.ts';
import { detectPlatform } from '../lib/platformContext.ts';
import { GuidedMatchPanel, type CapturedScreenPayload } from './GuidedMatchPanel.tsx';

export type AiSidebarTab = 'match' | 'chat';

interface AiSidebarProps {
  open: boolean;
  activeTab: AiSidebarTab;
  onTabChange: (tab: AiSidebarTab) => void;
  isSignedIn: boolean;
  subscription: SubscriptionInfo | null;
  businessProfile: Partial<BusinessProfile> | null;
  capturedScreen: CapturedScreenPayload | null;
  activeTabTitle: string;
  activeTabUrl: string;
  conversations: AiConversation[];
  activeConversationId: string | null;
  messages: AiMessage[];
  sending: boolean;
  error: string | null;
  onClose: () => void;
  onSendMessage: (message: string) => Promise<void>;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => Promise<void>;
  onRunNetworkAnalysis: () => void;
  onAnalyzeCurrentPage: (customContent?: string) => void;
  onUpdateLocalProfile: (draft: Partial<BusinessProfile>) => void;
  onSaveProfileToAccount: (draft: Partial<BusinessProfile>) => Promise<void>;
  onOpenPortalUrl: (url: string, title?: string) => void;
  onSetCapturedScreen: (payload: CapturedScreenPayload | null) => void;
  onOpenDashboard: (section: string) => void;
  onOpenAuth: () => void;
  onNotify: (msg: string) => void;
}

export function AiSidebar(props: AiSidebarProps) {
  const { open, isSignedIn, subscription, messages, sending, error } = props;
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const platform = detectPlatform(props.activeTabUrl);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  if (!open) return null;

  const isPremium = Boolean(subscription?.isPremium);
  const isExpired = subscription?.status === 'expired';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    await props.onSendMessage(trimmed);
  };

  return (
    <>
      {/* Mobile backdrop — tap anywhere outside to close */}
      <div
        onClick={props.onClose}
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
      />
      <aside className="fixed inset-y-0 right-0 z-50 flex h-[100dvh] w-[min(360px,100vw)] shrink-0 flex-col border-l border-slate-200 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl lg:static lg:z-auto lg:h-full lg:w-[360px] lg:pt-0 lg:pb-0 lg:shadow-none dark:border-slate-800 dark:bg-[#111827]">
        {/* Header */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              AI Assistant
            </span>
          </div>
        <div className="flex items-center gap-1">
          {isPremium && (
            <>
              <button
                type="button"
                onClick={props.onNewConversation}
                title="New conversation"
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                title="Conversation history"
                className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                  showHistory
                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close AI sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Match | Chat Tab Switcher */}
      <div className="flex shrink-0 border-b border-slate-200 bg-slate-50/70 px-3 pt-2 dark:border-slate-800 dark:bg-slate-900/40">
        <button
          type="button"
          onClick={() => props.onTabChange('match')}
          className={`flex-1 border-b-2 pb-2 text-xs font-semibold transition-colors ${
            props.activeTab === 'match'
              ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Match Queue
        </button>
        <button
          type="button"
          onClick={() => props.onTabChange('chat')}
          className={`flex-1 border-b-2 pb-2 text-xs font-semibold transition-colors ${
            props.activeTab === 'chat'
              ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          AI Chat
        </button>
      </div>

      {/* MATCH QUEUE TAB — Instant zero-quota keyword queue & grid shortlist */}
      {props.activeTab === 'match' ? (
        <GuidedMatchPanel
          activeTabUrl={props.activeTabUrl}
          businessProfile={props.businessProfile}
          capturedScreen={props.capturedScreen}
          isSignedIn={isSignedIn}
          isPremium={isPremium}
          onUpdateLocalProfile={props.onUpdateLocalProfile}
          onSaveProfileToAccount={props.onSaveProfileToAccount}
          onOpenPortalUrl={props.onOpenPortalUrl}
          onSetCapturedScreen={props.onSetCapturedScreen}
          onRefineWithAi={(text) => {
            props.onTabChange('chat');
            props.onAnalyzeCurrentPage(text);
          }}
          onNotify={props.onNotify}
        />
      ) : !isSignedIn || !isPremium ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
            {!isSignedIn
              ? 'Sign in to unlock AI intelligence'
              : isExpired
                ? 'Subscription expired'
                : 'Premium AI Intelligence'}
          </h3>
          <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {!isSignedIn
              ? 'Normal browser tabs, bookmarks, and history remain free. Sign in and verify your email to activate AI networking tools.'
              : isExpired
                ? 'Your browser continues to work normally and your saved data is safe. Renew your subscription to restore AI analysis and connection recommendations.'
                : 'Activate a monthly or annual plan to unlock page summaries, two-way network matching, missing connections, and personalised messages.'}
          </p>

          <button
            type="button"
            onClick={() => (!isSignedIn ? props.onOpenAuth() : props.onOpenDashboard('subscription'))}
            className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            {!isSignedIn
              ? 'Sign in or Create Account'
              : isExpired
                ? 'Renew Subscription'
                : 'View Subscription Plans'}
          </button>
        </div>
      ) : (
        <>
          {/* Primary Action + Quick Tools */}
          <div className="shrink-0 space-y-2.5 border-b border-slate-100 p-3.5 dark:border-slate-800">
            <button
              type="button"
              onClick={props.onRunNetworkAnalysis}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <Network className="h-3.5 w-3.5" />
              <span>ANALYSE MY NETWORK</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => props.onAnalyzeCurrentPage()}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Search className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate">Analyse Page</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                  showPasteBox
                    ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <ClipboardPaste className="h-3 w-3 shrink-0 opacity-70" />
                <span className="truncate">Paste Bio / Text</span>
              </button>
              <button
                type="button"
                onClick={() => props.onOpenDashboard('profile')}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate">My Business</span>
              </button>
              <button
                type="button"
                onClick={() => props.onOpenDashboard('recommendations')}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="truncate">Connections</span>
              </button>
            </div>

            {showPasteBox && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-900/50">
                <textarea
                  rows={3}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder={platform.manualTip}
                  className="w-full resize-none rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={!pastedText.trim() || sending}
                  onClick={() => {
                    const text = pastedText.trim();
                    if (!text) return;
                    props.onAnalyzeCurrentPage(text);
                    setPastedText('');
                    setShowPasteBox(false);
                  }}
                  className="w-full rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
                >
                  Analyse Pasted Text for {platform.name}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="truncate">
                Mode: <strong className="font-medium text-slate-700 dark:text-slate-200">{platform.name}</strong>
              </span>
              <span className="truncate text-right text-[10px]">{platform.focusLabel}</span>
            </div>
          </div>

          {/* Conversation History Drawer */}
          {showHistory && (
            <div className="max-h-48 shrink-0 overflow-y-auto border-b border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="mb-1.5 px-1 text-[11px] font-medium text-slate-500">
                Past conversations
              </div>
              {props.conversations.length === 0 ? (
                <p className="px-1 text-xs text-slate-400">No saved conversations yet.</p>
              ) : (
                props.conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={async () => {
                      await props.onSelectConversation(conv.id);
                      setShowHistory(false);
                    }}
                    className={`mb-0.5 block w-full truncate rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      props.activeConversationId === conv.id
                        ? 'bg-white font-medium text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                        : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {conv.title}
                  </button>
                ))
              )}
            </div>
          )}

          {/* Chat Thread */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
            {messages.length === 0 ? (
              <div className="space-y-3 pt-2">
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Specialised for <strong className="font-medium text-slate-700 dark:text-slate-200">{platform.name}</strong> ({platform.focusLabel.toLowerCase()}).
                </p>
                <div className="space-y-1.5">
                  {platform.quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => props.onSendMessage(q)}
                      className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:text-slate-300 dark:hover:border-blue-900 dark:hover:bg-blue-950/30"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-6 bg-blue-600 text-white'
                      : 'mr-2 border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>
              ))
            )}

            {sending && (
              <div className="mr-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                Analysing authorised context…
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800"
          >
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 focus-within:border-blue-600 focus-within:bg-white dark:border-slate-700 dark:bg-slate-900 dark:focus-within:bg-[#0B0F17]">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="Ask about your network or this page…"
                className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-xs text-slate-900 outline-none dark:text-white"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400">
              AI assists with analysis and drafting only — you control every outreach action.
            </p>
          </form>
        </>
      )}
    </aside>
    </>
  );
}
