import { useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  History,
  RefreshCw,
  Send,
  UserCheck,
} from 'lucide-react';
import type { EnrichedRecommendation, MessageStyle } from '../types.ts';
import { MESSAGE_STYLES } from '../types.ts';

interface RecommendationCardProps {
  recommendation: EnrichedRecommendation;
  isPremium: boolean;
  onCopyMessage: (message: string) => void;
  onRegenerate: (id: string, style: MessageStyle) => Promise<void>;
  onSaveEditedMessage: (id: string, content: string) => Promise<void>;
  onViewProfile: (url: string, title: string) => void;
  onToggleSave: (rec: EnrichedRecommendation) => Promise<void>;
  onMarkContacted: (rec: EnrichedRecommendation) => Promise<void>;
  onRequireUpgrade: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
}

export function RecommendationCard({
  recommendation: rec,
  isPremium,
  onCopyMessage,
  onRegenerate,
  onSaveEditedMessage,
  onViewProfile,
  onToggleSave,
  onMarkContacted,
  onRequireUpgrade,
}: RecommendationCardProps) {
  const [selectedStyle, setSelectedStyle] = useState<MessageStyle>(rec.activeMessageStyle);
  const [draftMessage, setDraftMessage] = useState(rec.activeMessage);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [savingMsg, setSavingMsg] = useState(false);
  const [savedMsgConfirm, setSavedMsgConfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const member = rec.member;
  if (!member) return null;

  const isDirty = draftMessage !== rec.activeMessage;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftMessage);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = draftMessage;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    onCopyMessage(draftMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerateClick = async () => {
    if (!isPremium) {
      onRequireUpgrade();
      return;
    }
    setActionError(null);
    setRegenerating(true);
    try {
      await onRegenerate(rec.id, selectedStyle);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to regenerate message.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSaveEdit = async () => {
    setActionError(null);
    setSavingMsg(true);
    try {
      await onSaveEditedMessage(rec.id, draftMessage);
      setSavedMsgConfirm(true);
      setTimeout(() => setSavedMsgConfirm(false), 1800);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save edit.');
    } finally {
      setSavingMsg(false);
    }
  };

  // Sync draft when backend regenerates message
  if (rec.activeMessage !== draftMessage && !isDirty && !savingMsg) {
    setDraftMessage(rec.activeMessage);
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-6 transition-colors dark:border-slate-800 dark:bg-[#111827]">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3.5">
          {member.avatarUrl ? (
            <img
              src={member.avatarUrl}
              alt={member.memberName}
              referrerPolicy="no-referrer"
              className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 font-display text-sm font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
              {getInitials(member.memberName)}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-blue-600 dark:text-blue-400">{rec.category}</span>
              <span aria-hidden="true">·</span>
              <span>{rec.confidenceLabel} match confidence</span>
              {rec.isDemonstration && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Demonstration profile</span>
                </>
              )}
            </div>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-slate-900 dark:text-white">
              {member.memberName}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {member.roleTitle} at {member.companyName}
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                {member.businessCategory} · {member.location}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-5 sm:flex-col sm:items-end sm:gap-0.5">
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {rec.compatibilityScore}%
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Compatibility · {rec.pipelineStage}
          </span>
        </div>
      </div>

      {/* Evidence-based Two-Way Rationale */}
      <div className="mt-5 grid grid-cols-1 gap-5 border-t border-slate-100 pt-5 md:grid-cols-2 dark:border-slate-800/80">
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Why connect (evidence)
          </h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {rec.explanation}
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            <strong className="font-medium text-slate-700 dark:text-slate-300">Potential opportunity:</strong>{' '}
            {rec.potentialOpportunity}
          </p>
        </div>

        <div className="space-y-3 text-xs leading-relaxed">
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              How {member.memberName.split(' ')[0]} helps you:
            </span>{' '}
            <span className="text-slate-600 dark:text-slate-300">{rec.mutualValueForUser}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              How you help {member.memberName.split(' ')[0]}:
            </span>{' '}
            <span className="text-slate-600 dark:text-slate-300">{rec.mutualValueForMember}</span>
          </div>
          <div className="pt-1 text-slate-500 dark:text-slate-400">
            <strong className="font-medium text-slate-700 dark:text-slate-300">Suggested approach:</strong>{' '}
            {rec.suggestedApproach}
          </div>
        </div>
      </div>

      {/* Personalised Outreach Message Studio */}
      <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800/80">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Send className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Personalised introduction message
            </span>
            <span className="text-xs text-slate-400">· Manual send only</span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value as MessageStyle)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {MESSAGE_STYLES.map((style) => (
                <option key={style} value={style}>
                  {style}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRegenerateClick}
              disabled={regenerating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3 w-3 ${regenerating ? 'animate-spin' : ''}`} />
              {regenerating ? 'Writing…' : 'Regenerate'}
            </button>
            {rec.messageHistory.length > 1 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <History className="h-3 w-3" />
                Versions ({rec.messageHistory.length})
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={4}
          value={draftMessage}
          onChange={(e) => setDraftMessage(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 outline-none transition-colors focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100 dark:focus:bg-slate-900"
        />

        {showHistory && rec.messageHistory.length > 1 && (
          <div className="mt-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50 dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900/40">
            {rec.messageHistory.map((ver, idx) => (
              <div key={`${ver.createdAt}-${idx}`} className="flex items-start justify-between gap-3 p-3 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{ver.style}</span>
                  <p className="mt-0.5 line-clamp-2 text-slate-500 dark:text-slate-400">{ver.content}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDraftMessage(ver.content)}
                  className="shrink-0 font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}

        {actionError && (
          <p className="mt-2 text-xs text-red-600 dark:text-red-400">{actionError}</p>
        )}

        {/* Action Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Message'}
            </button>

            {isDirty && (
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={savingMsg}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {savingMsg ? 'Saving…' : 'Save Edit'}
              </button>
            )}
            {savedMsgConfirm && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">Saved</span>
            )}

            <button
              type="button"
              onClick={() => onViewProfile(member.verifiedProfileUrl, `${member.memberName} — ${member.companyName}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View Profile
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(rec)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                rec.isSaved
                  ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${rec.isSaved ? 'fill-current' : ''}`} />
              {rec.isSaved ? 'Saved' : 'Save Connection'}
            </button>
            <button
              type="button"
              onClick={() => onMarkContacted(rec)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {rec.pipelineStage === 'Contacted' ? 'Contacted' : 'Mark as Contacted'}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
        <span>Source: {rec.dataSourceLabel}</span>
        <span>Profile URL verified from authorised record</span>
      </div>
    </article>
  );
}
