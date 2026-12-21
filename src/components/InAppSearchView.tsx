import { useEffect, useState, useCallback, type FormEvent } from 'react';
import {
  AlertCircle,
  ChevronRight,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { MemberProfile } from '../types.ts';
import { getUserToken } from '../lib/api.ts';
import { extractDirectUrl, extractHostname } from '../lib/platformContext.ts';

interface WebSearchResultItem {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  source?: string;
}

interface SearchApiResponse {
  query: string;
  summary: string;
  summarySource?: string | null;
  summaryUrl?: string | null;
  provider?: 'public_web' | 'ai_grounded';
  results: WebSearchResultItem[];
  workspaceMatches: MemberProfile[];
  searchedAt: string;
}

interface InAppSearchViewProps {
  query: string;
  onSearch: (nextQuery: string) => void;
  onOpenUrl: (url: string, title?: string) => void;
  onAnalyzeResults: (contextText: string) => void;
}

const SCOPE_OPTIONS = [
  { id: 'web', label: 'All web', site: '' },
  { id: 'instagram', label: 'Instagram', site: 'instagram.com' },
  { id: 'linkedin', label: 'LinkedIn', site: 'linkedin.com' },
  { id: 'youtube', label: 'YouTube', site: 'youtube.com' },
  { id: 'x', label: 'X', site: 'x.com' },
] as const;

function buildDirectPlatformSearchUrl(site: string, baseQuery: string): { label: string; url: string } | null {
  const q = encodeURIComponent(baseQuery || 'business');
  if (site.endsWith('instagram.com')) {
    return { label: 'Search on Instagram', url: `https://www.instagram.com/explore/search/keyword/?q=${q}` };
  }
  if (site.endsWith('linkedin.com')) {
    return { label: 'Search on LinkedIn', url: `https://www.linkedin.com/search/results/all/?keywords=${q}` };
  }
  if (site.endsWith('youtube.com')) {
    return { label: 'Search on YouTube', url: `https://www.youtube.com/results?search_query=${q}` };
  }
  if (site.endsWith('x.com')) {
    return { label: 'Search on X', url: `https://x.com/search?q=${q}` };
  }
  return null;
}

function renderFormattedLine(text: string, keyPrefix: string) {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={`${keyPrefix}_${idx}`} className="font-semibold text-slate-900 dark:text-white">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}_${idx}`}>{seg}</span>;
  });
}

function renderSummaryBlocks(summary: string) {
  const lines = summary
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: Array<{ type: 'heading' | 'bullet' | 'paragraph'; text: string }> = [];
  for (const line of lines) {
    if (/^#{1,3}\s+/.test(line)) {
      blocks.push({ type: 'heading', text: line.replace(/^#{1,3}\s+/, '') });
    } else if (/^[-*•]\s+/.test(line)) {
      blocks.push({ type: 'bullet', text: line.replace(/^[-*•]\s+/, '') });
    } else {
      blocks.push({ type: 'paragraph', text: line });
    }
  }

  return blocks.map((block, i) => {
    if (block.type === 'heading') {
      return (
        <h3
          key={`blk_${i}`}
          className="pt-2 font-display text-sm font-semibold text-slate-900 first:pt-0 dark:text-white"
        >
          {renderFormattedLine(block.text, `h_${i}`)}
        </h3>
      );
    }
    if (block.type === 'bullet') {
      return (
        <div key={`blk_${i}`} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" />
          <p className="min-w-0 flex-1">{renderFormattedLine(block.text, `b_${i}`)}</p>
        </div>
      );
    }
    return (
      <p key={`blk_${i}`} className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        {renderFormattedLine(block.text, `p_${i}`)}
      </p>
    );
  });
}

function stripSiteOperator(q: string): string {
  return q.replace(/\bsite:\S+\s*/gi, '').trim();
}

function detectActiveSite(q: string): string {
  const match = q.match(/\bsite:(\S+)/i);
  if (!match) return '';
  return match[1].toLowerCase().replace(/^www\./, '');
}

export function InAppSearchView({
  query,
  onSearch,
  onOpenUrl,
  onAnalyzeResults,
}: InAppSearchViewProps) {
  const [input, setInput] = useState(query);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [data, setData] = useState<SearchApiResponse | null>(null);
  const [fallbackWorkspaceMatches, setFallbackWorkspaceMatches] = useState<MemberProfile[]>([]);

  useEffect(() => {
    setInput(query);
  }, [query]);

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setData(null);
      setError('Enter at least 2 characters to search inside Linki.');
      setAiNotice(null);
      setFallbackWorkspaceMatches([]);
      return;
    }
    setLoading(true);
    setError(null);
    setAiNotice(null);
    setFallbackWorkspaceMatches([]);
    try {
      const token = getUserToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        headers,
        credentials: 'include',
      });
      const json = (await resp.json().catch(() => null)) as
        | (SearchApiResponse & { error?: string })
        | null;
      if (!resp.ok) {
        setData(null);
        setFallbackWorkspaceMatches(json?.workspaceMatches || []);
        setError(json?.error || 'Unable to complete web search right now.');
        return;
      }
      if (json) {
        setData(json);
      } else {
        setData(null);
        setError('Search returned an unexpected response.');
      }
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to reach search service right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  const runAiOverview = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || aiLoading) return;
    setAiLoading(true);
    setAiNotice(null);
    try {
      const token = getUserToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&mode=ai`, {
        headers,
        credentials: 'include',
      });
      const json = (await resp.json().catch(() => null)) as
        | (SearchApiResponse & { error?: string })
        | null;
      if (!resp.ok) {
        setAiNotice(
          json?.error || 'AI Search Grounding is unavailable right now. Showing direct web results below.',
        );
        return;
      }
      if (json) {
        setData(json);
      }
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'Could not fetch AI overview right now.');
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    void runSearch(query);
  }, [query, runSearch]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    const directUrl = extractDirectUrl(trimmed);
    if (directUrl && !directUrl.startsWith('demo://')) {
      onOpenUrl(directUrl, extractHostname(directUrl));
      return;
    }
    if (trimmed === query.trim()) {
      void runSearch(trimmed);
    } else {
      onSearch(trimmed);
    }
  };

  const queryDirectUrl = extractDirectUrl(query);
  const directWebsiteUrl =
    queryDirectUrl && !queryDirectUrl.startsWith('demo://') ? queryDirectUrl : null;

  const activeSite = detectActiveSite(query);
  const baseQuery = stripSiteOperator(query);
  const directPlatformLink = activeSite ? buildDirectPlatformSearchUrl(activeSite, baseQuery) : null;

  const handleScopeClick = (site: string) => {
    const next = site ? `site:${site} ${baseQuery || 'business networking'}`.trim() : baseQuery;
    if (!next) return;
    onSearch(next);
  };

  const workspaceMatches = data?.workspaceMatches || fallbackWorkspaceMatches;

  const handleAnalyzeClick = () => {
    if (!data) return;
    const sourcesText = data.results
      .map((r, i) => `${i + 1}. ${r.title} (${r.domain}) — ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`)
      .join('\n');
    const matchesText = data.workspaceMatches
      .map((p) => `- ${p.memberName} (${p.roleTitle}, ${p.companyName}) — ${p.businessCategory}`)
      .join('\n');
    onAnalyzeResults(
      [
        `In-app web search query: ${data.query}`,
        '',
        data.summary ? `SEARCH OVERVIEW:\n${data.summary}` : '',
        sourcesText ? `\nSOURCE LINKS:\n${sourcesText}` : '',
        matchesText ? `\nAUTHORISED WORKSPACE MATCHES:\n${matchesText}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top In-App Search Bar */}
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Search className="h-3.5 w-3.5" />
            <span>Linki In-App Search</span>
          </div>
          {data && (
            <div className="flex flex-wrap items-center gap-1.5">
              {data.provider !== 'ai_grounded' && (
                <button
                  type="button"
                  onClick={() => void runAiOverview()}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-blue-800 dark:hover:text-blue-400"
                >
                  {aiLoading ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  AI Overview
                </button>
              )}
              <button
                type="button"
                onClick={handleAnalyzeClick}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
              >
                <Sparkles className="h-3 w-3" />
                Analyse in AI Sidebar
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 dark:border-slate-700 dark:bg-[#111827]"
        >
          <Search className="ml-2.5 h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search businesses, websites, people, or topics…"
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm text-slate-900 outline-none dark:text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : null}
            Search
          </button>
        </form>

        {/* Platform Scopes */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {SCOPE_OPTIONS.map((scope) => {
            const isActive =
              scope.site === '' ? activeSite === '' : activeSite.endsWith(scope.site);
            return (
              <button
                key={scope.id}
                type="button"
                onClick={() => handleScopeClick(scope.site)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:border-blue-800 dark:hover:text-blue-400'
                }`}
              >
                {scope.label}
              </button>
            );
          })}

          {directPlatformLink && (
            <a
              href={directPlatformLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 whitespace-nowrap dark:border-slate-700 dark:bg-[#111827] dark:text-blue-400 dark:hover:bg-blue-950/40"
            >
              {directPlatformLink.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Direct Website Match when a URL is pasted into Search */}
      {directWebsiteUrl && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-blue-700 dark:text-blue-300">
              Website URL detected
            </div>
            <div className="mt-0.5 truncate font-mono text-xs text-slate-700 dark:text-slate-200">
              {directWebsiteUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenUrl(directWebsiteUrl, extractHostname(directWebsiteUrl))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Open {extractHostname(directWebsiteUrl)}
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Non-blocking notice if optional AI Overview hit quota */}
      {aiNotice && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="min-w-0 flex-1 leading-relaxed">{aiNotice}</p>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Searching web &amp; authorised workspace for “{query}”…</span>
            </div>
            <div className="mt-4 space-y-2.5 animate-pulse">
              <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      )}

      {/* Authorised Workspace Matches */}
      {!loading && workspaceMatches.length > 0 && (
        <div className="mt-6">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Authorised Workspace Matches ({workspaceMatches.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {workspaceMatches.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  onOpenUrl(p.verifiedProfileUrl, `${p.memberName} — ${p.companyName}`)
                }
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-blue-800"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {p.memberName}
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {p.companyName} · {p.businessCategory}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-amber-700 dark:text-amber-400">
                    {p.isDemonstration ? 'Demo record' : 'Your imported profile'} · {p.location}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Web search could not finish</div>
              <p className="mt-1 text-xs leading-relaxed opacity-90">{error}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runSearch(query)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry search
                </button>
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-transparent dark:text-red-200"
                >
                  Open in external browser
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Web Overview & Source Results */}
      {!loading && data && (
        <div className="mt-6 space-y-6">
          {data.summary && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  {data.provider === 'ai_grounded' ? (
                    <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>
                    {data.provider === 'ai_grounded' ? 'AI Web Overview' : 'Instant Answer'}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {data.summarySource || 'Web'} · {data.results.length} results
                </span>
              </div>
              <div className="space-y-2.5">{renderSummaryBlocks(data.summary)}</div>
              {data.summaryUrl && (
                <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenUrl(data.summaryUrl!, data.summarySource || data.query)}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Read in Linki
                  </button>
                  <a
                    href={data.summaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 dark:text-slate-400"
                  >
                    Open source
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>
                  {data.provider === 'ai_grounded' ? 'Web Citations' : 'Web Results'} ({data.results.length})
                </span>
              </div>
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(data.query)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
              >
                Also view on Google
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {data.results.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
                No direct reference results found for “{data.query}”. Try broader keywords or tap <strong>AI Overview</strong> / <strong>Also view on Google</strong>.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.results.map((item) => (
                  <div
                    key={item.url}
                    className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{item.domain}</span>
                          {item.source ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0 font-sans text-slate-400">{item.source}</span>
                            </>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenUrl(item.url, item.title)}
                          className="mt-0.5 block text-left text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          {item.title}
                        </button>
                        {item.snippet && (
                          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {item.snippet}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenUrl(item.url, item.title)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-600 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:text-blue-400"
                        >
                          Open in Linki
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${item.title} in external tab`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:text-blue-600 dark:border-slate-700 dark:text-slate-400 dark:hover:text-blue-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
