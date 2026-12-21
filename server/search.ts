export interface PublicSearchResultItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'DuckDuckGo' | 'Wikipedia';
}

export interface PublicSearchResponse {
  query: string;
  summary: string;
  summarySource: string | null;
  summaryUrl: string | null;
  results: PublicSearchResultItem[];
  provider: 'public_web';
  searchedAt: string;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSiteCleanQuery(rawQuery: string): string {
  return rawQuery.replace(/\bsite:\S+\s*/gi, '').trim() || rawQuery.trim();
}

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'LinkiBrowser/1.0 (https://linki-app.ai.studio)',
        Accept: 'application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

interface DdgTopic {
  Text?: string;
  FirstURL?: string;
  Topics?: DdgTopic[];
}

interface DdgPayload {
  Heading?: string;
  Abstract?: string;
  AbstractText?: string;
  AbstractSource?: string;
  AbstractURL?: string;
  RelatedTopics?: DdgTopic[];
}

interface WikiSearchItem {
  title?: string;
  pageid?: number;
  snippet?: string;
}

interface WikiPayload {
  query?: {
    search?: WikiSearchItem[];
  };
}

function flattenDdgTopics(topics: DdgTopic[] | undefined, out: DdgTopic[] = []): DdgTopic[] {
  if (!Array.isArray(topics)) return out;
  for (const t of topics) {
    if (Array.isArray(t.Topics)) {
      flattenDdgTopics(t.Topics, out);
    } else if (t.FirstURL && t.Text) {
      out.push(t);
    }
  }
  return out;
}

export async function searchPublicWebApis(rawQuery: string): Promise<PublicSearchResponse> {
  const cleanQuery = extractSiteCleanQuery(rawQuery).slice(0, 200);
  if (!cleanQuery) {
    throw new Error('Please enter a search query.');
  }

  const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`;
  const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=8&format=json&utf8=1&srsearch=${encodeURIComponent(cleanQuery)}`;

  const [ddgRes, wikiRes] = await Promise.allSettled([
    fetchWithTimeout(ddgUrl),
    fetchWithTimeout(wikiUrl),
  ]);

  const seen = new Set<string>();
  const results: PublicSearchResultItem[] = [];
  let summary = '';
  let summarySource: string | null = null;
  let summaryUrl: string | null = null;

  if (ddgRes.status === 'fulfilled' && ddgRes.value.ok) {
    try {
      const ddg = (await ddgRes.value.json()) as DdgPayload;
      const abstractText = (ddg.AbstractText || ddg.Abstract || '').trim();
      if (abstractText) {
        summary = abstractText;
        summarySource = (ddg.AbstractSource || 'DuckDuckGo').trim();
        summaryUrl = ddg.AbstractURL && isSafeHttpUrl(ddg.AbstractURL) ? ddg.AbstractURL : null;
      }

      if (ddg.AbstractURL && isSafeHttpUrl(ddg.AbstractURL)) {
        seen.add(ddg.AbstractURL);
        results.push({
          title: (ddg.Heading || cleanQuery).trim().slice(0, 140),
          url: ddg.AbstractURL,
          domain: extractDomain(ddg.AbstractURL),
          snippet: abstractText.slice(0, 260) || `Instant result from ${summarySource || 'DuckDuckGo'}.`,
          source: 'DuckDuckGo',
        });
      }

      const flatTopics = flattenDdgTopics(ddg.RelatedTopics);
      for (const topic of flatTopics) {
        const url = topic.FirstURL?.trim() || '';
        const text = (topic.Text || '').trim();
        if (!url || !text || !isSafeHttpUrl(url) || seen.has(url)) continue;
        seen.add(url);
        const dashIdx = text.indexOf(' - ');
        const title = dashIdx > 0 && dashIdx < 90 ? text.slice(0, dashIdx).trim() : text.slice(0, 72).trim();
        const snippet = dashIdx > 0 ? text.slice(dashIdx + 3).trim() : text;
        results.push({
          title: title || extractDomain(url),
          url,
          domain: extractDomain(url),
          snippet: snippet.slice(0, 260),
          source: 'DuckDuckGo',
        });
        if (results.length >= 10) break;
      }
    } catch {
      // ignore malformed DDG payload
    }
  }

  if (wikiRes.status === 'fulfilled' && wikiRes.value.ok) {
    try {
      const wiki = (await wikiRes.value.json()) as WikiPayload;
      const items = wiki.query?.search || [];
      for (const item of items) {
        const title = (item.title || '').trim();
        if (!title) continue;
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        if (seen.has(url)) continue;
        seen.add(url);
        const snippet = stripHtmlTags(item.snippet || '').slice(0, 260);
        results.push({
          title,
          url,
          domain: 'en.wikipedia.org',
          snippet: snippet || 'Wikipedia reference article.',
          source: 'Wikipedia',
        });
        if (results.length >= 12) break;
      }
      if (!summary && items[0]?.snippet) {
        summary = `${items[0].title}: ${stripHtmlTags(items[0].snippet)}`;
        summarySource = 'Wikipedia';
        summaryUrl = items[0].title
          ? `https://en.wikipedia.org/wiki/${encodeURIComponent(items[0].title.replace(/ /g, '_'))}`
          : null;
      }
    } catch {
      // ignore malformed Wiki payload
    }
  }

  return {
    query: rawQuery.trim(),
    summary,
    summarySource,
    summaryUrl,
    results: results.slice(0, 12),
    provider: 'public_web',
    searchedAt: new Date().toISOString(),
  };
}
