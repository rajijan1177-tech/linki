import { useState, useMemo } from 'react';
import { Bookmark, Check, Copy, ExternalLink, X } from 'lucide-react';
import type { EnrichedRecommendation } from '../types.ts';

interface TopMatchesModalProps {
  recommendations: EnrichedRecommendation[];
  lastAnalyzedAt: string | null;
  onClose: () => void;
  onViewAll: () => void;
  onViewProfile: (url: string, title: string) => void;
  onToggleSave: (rec: EnrichedRecommendation) => Promise<void>;
  onNotify: (msg: string) => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
}

export function TopMatchesModal({
  recommendations,
  onClose,
  onViewAll,
  onViewProfile,
  onToggleSave,
  onNotify,
}: TopMatchesModalProps) {
  const [minScore, setMinScore] = useState<number>(75);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const topMatches = useMemo(() => {
    const sorted = [...recommendations].sort((a, b) => b.compatibilityScore - a.compatibilityScore);
    const qualified = sorted.filter((r) => r.compatibilityScore >= minScore);
    return (qualified.length > 0 ? qualified : sorted).slice(0, 5);
  }, [recommendations, minScore]);

  const qualifiedCount = recommendations.filter((r) => r.compatibilityScore >= minScore).length;

  const handleCopy = async (rec: EnrichedRecommendation) => {
    try {
      await navigator.clipboard.writeText(rec.activeMessage);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = rec.activeMessage;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(rec.id);
    onNotify(`Copied personalised message for ${rec.member?.memberName || 'member'}.`);
    setTimeout(() => setCopiedId((prev) => (prev === rec.id ? null : prev)), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Top Mutual Matches
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {qualifiedCount > 0
                ? `Showing the top ${topMatches.length} of ${qualifiedCount} matches scoring ${minScore}% or higher (out of ${recommendations.length} analysed).`
                : `No matches met ${minScore}% — showing your highest-ranked ${topMatches.length} connections instead.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close top matches popup"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Threshold Selector */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Minimum match score:</span>
            <div className="flex gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
              {[70, 75, 80, 85].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMinScore(val)}
                  className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                    minScore === val
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {val}%+
                </button>
              ))}
            </div>
          </div>
          <span className="text-[11px] text-slate-400">Manual send only · You stay in control</span>
        </div>

        {/* Match List */}
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-6 dark:divide-slate-800">
          {topMatches.map((rec) => {
            const member = rec.member;
            if (!member) return null;
            const isCopied = copiedId === rec.id;
            return (
              <div key={rec.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.memberName}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 font-display text-xs font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                        {getInitials(member.memberName)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-blue-600 dark:text-blue-400">{rec.category}</span>
                        <span className="mx-1.5">·</span>
                        <span>{rec.confidenceLabel} confidence</span>
                        {rec.isDemonstration && (
                          <>
                            <span className="mx-1.5">·</span>
                            <span>Demo</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {member.memberName}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {member.roleTitle} at {member.companyName} · {member.location}
                      </p>
                    </div>
                  </div>

                  <div className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {rec.compatibilityScore}%
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {rec.explanation}
                </p>

                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200">
                  <div className="line-clamp-3 whitespace-pre-wrap">{rec.activeMessage}</div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy(rec)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {isCopied ? 'Copied' : 'Copy Message'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onViewProfile(member.verifiedProfileUrl, `${member.memberName} — ${member.companyName}`);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleSave(rec)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                      rec.isSaved
                        ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${rec.isSaved ? 'fill-current' : ''}`} />
                    {rec.isSaved ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onViewAll();
            }}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            View All {recommendations.length} Recommendations
          </button>
        </div>
      </div>
    </div>
  );
}
