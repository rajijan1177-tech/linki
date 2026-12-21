import type { BusinessProfile } from '../types.ts';
import { extractTargetKeywords } from './keywordQueue.ts';

export interface GridCandidateMatch {
  id: string;
  name: string;
  category: string;
  chapter: string;
  score: number;
  confidenceLabel: 'Strong Fit' | 'Good Fit' | 'Worth Checking';
  reason: string;
  draftMessage: string;
}

const NOISE_EXACT = new Set([
  'connect',
  'connected',
  'pending',
  'sent',
  'view profile',
  'search',
  'search bni directory',
  'add connection',
  'add connections',
  'my connections',
  'my network',
  'connections',
  'sent requests',
  'received requests',
  'submit',
  'cancel',
  'close',
  'back',
  'next',
  'previous',
  'home',
  'network',
  'groups',
  'testimonials',
  'picture gallery',
  'regional website',
  'load more',
  'show more',
  'filter',
  'filters',
  'results',
  'menu',
  'message',
  'follow',
]);

function isNoiseLine(line: string): boolean {
  const clean = line.trim();
  if (!clean) return true;
  if (clean.length <= 2) return true;
  const lower = clean.toLowerCase();
  if (NOISE_EXACT.has(lower)) return true;
  if (/^https?:\/\//i.test(clean)) return true;
  if (/^\d{1,2}:\d{2}/.test(clean)) return true;
  if (/^showing \d+/i.test(lower) || /^\d+ results?$/i.test(lower)) return true;
  if (/^(page|step)\s+\d+/i.test(lower)) return true;
  if (/^(my connections|sent requests|received requests)\s*\(\d+\)$/i.test(lower)) return true;
  if (/^hello\s+\w+/i.test(lower)) return true;
  if (/^renew now/i.test(lower)) return true;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return true;
  return false;
}

function isCategoryLine(line: string): boolean {
  return line.includes('|') || /\b(construction|interior|retail|software|finance|insurance|marketing|real estate|education|school|college|restaurant|food|jewellery|jewelry|ecommerce|e-commerce|boutique|fashion|logistics|manufacturing|architect|hospital|dental|clinic|consulting|legal|accounting|trading|wood|merchants|mortgages|media|design|travel|event|wellness|fitness|auto|energy|solar|it\b|tech)/i.test(line);
}

function isLikelyName(line: string): boolean {
  const clean = line.trim();
  if (clean.length < 3 || clean.length > 52) return false;
  if (clean.includes('|') || clean.includes('@') || clean.includes('://')) return false;
  if (/^\+?\d[\d\s\-()]{5,}$/.test(clean)) return false;
  // Ignore generic single-word navigation words
  if (!clean.includes(' ') && /^[A-Z][a-z]+$/.test(clean) && isNoiseLine(clean)) return false;
  const lower = clean.toLowerCase();
  if (lower.startsWith('search ') || lower.startsWith('add ') || lower.startsWith('bni ')) return false;
  // Contains letters and reasonable word count (1-5 words)
  const words = clean.split(/\s+/);
  if (words.length < 1 || words.length > 6) return false;
  if (!/[A-Za-z]/.test(clean)) return false;
  return true;
}

interface RawParsedCard {
  name: string;
  category: string;
  chapter: string;
}

function mergeWrappedCategoryLines(lines: string[]): string[] {
  const merged: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^connect$/i.test(line)) {
      merged.push('Connect');
      continue;
    }
    if (isNoiseLine(line)) continue;

    if (merged.length > 0 && merged[merged.length - 1] !== 'Connect') {
      const prev = merged[merged.length - 1];
      const prevEndsOpen = /[|\-–&/,]$/.test(prev);
      const isParenContinuation = prev.includes('|') && /^\([^)]+\)$/.test(line);
      if (prevEndsOpen || isParenContinuation) {
        const joiner = prev.endsWith('-') || prev.endsWith('–') ? ' ' : ' ';
        merged[merged.length - 1] = `${prev}${joiner}${line}`.replace(/\s+/g, ' ').trim();
        continue;
      }
    }
    merged.push(line);
  }
  return merged;
}

function extractNameAndCategory(lines: string[]): {
  name: string;
  category: string;
  rest: string[];
} | null {
  if (lines.length === 0) return null;

  // Anchor on the first category line (strongest signal is pipe "|")
  const pipeIdx = lines.findIndex((l) => l.includes('|'));
  const catIdx = pipeIdx >= 0 ? pipeIdx : lines.findIndex((l) => isCategoryLine(l));

  if (catIdx >= 1) {
    // Walk backwards from catIdx to find the nearest valid name
    for (let i = catIdx - 1; i >= 0; i -= 1) {
      if (isLikelyName(lines[i])) {
        const rest = lines.slice(catIdx + 1).filter((r) => r.length >= 2 && r.length <= 60);
        return { name: lines[i], category: lines[catIdx], rest };
      }
    }
  }

  // Fallback: first valid name line followed by remaining fields
  const nameIdx = lines.findIndex((l) => isLikelyName(l) && !isCategoryLine(l));
  if (nameIdx >= 0 && nameIdx + 1 < lines.length) {
    const rest = lines.slice(nameIdx + 1);
    const category = rest.find((r) => isCategoryLine(r)) || rest[0] || '';
    const extra = rest.filter((r) => r !== category && r.length >= 2 && r.length <= 60);
    return { name: lines[nameIdx], category, rest: extra };
  }

  return null;
}

function parseDirectoryCards(rawText: string): RawParsedCard[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const lines = mergeWrappedCategoryLines(rawLines);
  const cards: RawParsedCard[] = [];
  const seenNames = new Set<string>();

  const pushCard = (name: string, category: string, chapter: string) => {
    const cleanName = name.trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seenNames.has(key)) return;
    if (!category && !chapter) return;
    seenNames.add(key);
    cards.push({
      name: cleanName,
      category: category.trim(),
      chapter: chapter.trim(),
    });
  };

  // Strategy A: Split on "Connect" button markers (supports all 3 real-world DOM orders)
  const connectIndices: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i] === 'Connect') connectIndices.push(i);
  }

  if (connectIndices.length >= 2) {
    const segments: string[][] = [];
    segments.push(lines.slice(0, connectIndices[0]));
    for (let i = 0; i < connectIndices.length; i += 1) {
      const start = connectIndices[i] + 1;
      const end = i + 1 < connectIndices.length ? connectIndices[i + 1] : lines.length;
      segments.push(lines.slice(start, end));
    }

    const beforeFirst = segments[0];
    const afterEach = segments.slice(1);
    const afterLast = afterEach[afterEach.length - 1] || [];

    const firstSegHasCard = extractNameAndCategory(beforeFirst) !== null;
    const afterFirstHasCard = afterEach[0] ? extractNameAndCategory(afterEach[0]) !== null : false;
    const lastSegIsJustChapter =
      afterLast.length === 1 && !afterLast[0].includes('|') && !isCategoryLine(afterLast[0]);

    // Check if Layout 1: Name / Category / Connect / Chapter
    // Signature: beforeFirst has a card (name + category, no chapter after category)
    // AND trailing segments either end with a lone chapter line OR start with a chapter before the next name+category.
    const firstParsed = extractNameAndCategory(beforeFirst);
    const isConnectBeforeChapter =
      firstSegHasCard &&
      (firstParsed?.rest.length ?? 0) === 0 &&
      (lastSegIsJustChapter ||
        afterEach.some((seg) => {
          if (seg.length < 3) return false;
          const hasPipeAtTwo = seg[2]?.includes('|') || isCategoryLine(seg[2] || '');
          return hasPipeAtTwo && !seg[0].includes('|');
        }));

    if (!firstSegHasCard && afterFirstHasCard) {
      // Layout 2: Connect / Name / Category / Chapter (flushes ALL cards including the final one)
      for (const seg of afterEach) {
        const parsed = extractNameAndCategory(seg);
        if (parsed) {
          pushCard(parsed.name, parsed.category, parsed.rest[0] || '');
        }
      }
    } else if (isConnectBeforeChapter) {
      // Layout 1: Name / Category / Connect / Chapter
      let pending: { name: string; category: string } | null = firstParsed
        ? { name: firstParsed.name, category: firstParsed.category }
        : null;

      for (const seg of afterEach) {
        if (pending) {
          let chapter = '';
          let remainder = seg;
          if (seg.length > 0 && !seg[0].includes('|') && !isCategoryLine(seg[0])) {
            const p0 = extractNameAndCategory(seg);
            // Only peel seg[0] as previous card's chapter if it's NOT the name directly above category
            if (!p0 || p0.name !== seg[0] || seg.length === 1) {
              chapter = seg[0];
              remainder = seg.slice(1);
            }
          }
          pushCard(pending.name, pending.category, chapter);
          pending = null;

          const nextParsed = extractNameAndCategory(remainder);
          if (nextParsed) {
            pending = { name: nextParsed.name, category: nextParsed.category };
          }
        } else {
          const nextParsed = extractNameAndCategory(seg);
          if (nextParsed) {
            pending = { name: nextParsed.name, category: nextParsed.category };
          }
        }
      }
      if (pending) {
        pushCard(pending.name, pending.category, '');
      }
    } else {
      // Layout 3: Name / Category / Chapter / Connect
      for (const seg of segments.slice(0, -1)) {
        const parsed = extractNameAndCategory(seg);
        if (parsed) {
          pushCard(parsed.name, parsed.category, parsed.rest[0] || '');
        }
      }
    }
  }

  // Strategy B: Fallback pipe-based scanning (e.g. "Category | Subcategory") even without "Connect" markers
  if (cards.length === 0) {
    const filtered = lines.filter((l) => l !== 'Connect');
    for (let i = 0; i < filtered.length; i += 1) {
      const line = filtered[i];
      if (!line.includes('|')) continue;
      const prev = filtered[i - 1] || '';
      const next = filtered[i + 1] || '';
      if (!isLikelyName(prev)) continue;
      pushCard(prev, line, next && !next.includes('|') && next.length <= 50 ? next : '');
    }
  }

  // Strategy C: Look for 3-line repeating card groups (Name / Category / Chapter)
  if (cards.length === 0) {
    const filtered = lines.filter((l) => l !== 'Connect');
    for (let i = 0; i < filtered.length - 1; i += 1) {
      const maybeName = filtered[i];
      const maybeCat = filtered[i + 1];
      if (isLikelyName(maybeName) && isCategoryLine(maybeCat) && maybeName !== maybeCat) {
        const maybeChapter = filtered[i + 2] || '';
        pushCard(
          maybeName,
          maybeCat,
          maybeChapter && !isCategoryLine(maybeChapter) && maybeChapter.length <= 50
            ? maybeChapter
            : '',
        );
      }
    }
  }

  return cards.slice(0, 30);
}

function buildShortlistMessage(
  card: RawParsedCard,
  userProfile: Partial<BusinessProfile> | null,
  matchedKeyword: string | null,
): string {
  const firstName = card.name.split(/\s+/)[0].replace(/[^A-Za-z0-9'-]/g, '') || card.name;
  const senderName = (userProfile?.name || '').trim() || 'Your Name';
  const company = (userProfile?.companyName || '').trim();
  const rawOffering = (userProfile?.services || userProfile?.description || userProfile?.products || userProfile?.businessCategory || '').trim();
  const shortOffering = rawOffering.split(/[|.\n]/)[0].trim().slice(0, 90);
  const categoryLabel = card.category.replace(/\s*\|\s*/g, ' — ').trim();
  const chapterLine = card.chapter ? ` (${card.chapter})` : '';

  const intro = company
    ? `Hi ${firstName},\n\nI came across your profile in ${categoryLabel || 'your business category'}${chapterLine}. I run ${company}${shortOffering ? `, where we work on ${shortOffering}` : ''}.`
    : `Hi ${firstName},\n\nI came across your profile in ${categoryLabel || 'your business category'}${chapterLine} and would love to connect.`;

  const synergy = matchedKeyword
    ? `\n\nWe actively look to collaborate and exchange referrals with ${matchedKeyword.toLowerCase()} businesses, so I thought it would be great to add you to my network.`
    : `\n\nI think our networks could complement each other well and would be glad to connect and explore mutual referral opportunities.`;

  return `${intro}${synergy}\n\nBest regards,\n${senderName}`;
}

export function shortlistCardsFromScreenText(
  rawText: string,
  userProfile: Partial<BusinessProfile> | null,
  activeKeyword?: string,
): GridCandidateMatch[] {
  const cards = parseDirectoryCards(rawText);
  if (cards.length === 0) return [];

  const targetKeywords = extractTargetKeywords(userProfile);
  const allTargetTokens = new Set<string>(
    [
      ...(activeKeyword ? [activeKeyword] : []),
      ...targetKeywords,
      userProfile?.preferredReferrals || '',
      userProfile?.targetCustomers || '',
      userProfile?.idealCustomerProfile || '',
      userProfile?.industry || '',
    ]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );

  const cityTokens = (userProfile?.geographicServiceArea || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const ranked = cards.map((card, idx) => {
    const haystack = `${card.name} ${card.category} ${card.chapter}`.toLowerCase();
    let score = 52;
    let matchedKeyword: string | null = null;
    const reasons: string[] = [];

    if (activeKeyword && activeKeyword.trim().length >= 3) {
      const kwLower = activeKeyword.toLowerCase();
      if (haystack.includes(kwLower)) {
        score += 24;
        matchedKeyword = activeKeyword;
        reasons.push(`Directly matches "${activeKeyword}"`);
      }
    }

    for (const kw of targetKeywords) {
      const kwLower = kw.toLowerCase();
      const parts = kwLower.split(/\s+/).filter((p) => p.length >= 3);
      if (parts.some((p) => haystack.includes(p))) {
        score += 18;
        if (!matchedKeyword) matchedKeyword = kw;
        reasons.push(`Aligns with your ideal referral: ${kw}`);
        break;
      }
    }

    let tokenHits = 0;
    for (const token of allTargetTokens) {
      if (haystack.includes(token)) tokenHits += 1;
    }
    score += Math.min(18, tokenHits * 6);

    if (cityTokens.some((ct) => haystack.includes(ct))) {
      score += 10;
      reasons.push('Same target city / region');
    }

    if (/commercial|corporate|b2b|director|founder|owner|construction|interior/i.test(card.category)) {
      score += 5;
    }

    // Penalise obvious off-target retail/mortgage cards unless explicitly in user's referrals
    if (/mortgage|insurance|travel/i.test(card.category) && !allTargetTokens.has('mortgage') && !allTargetTokens.has('insurance')) {
      score -= 10;
    }

    const clamped = Math.max(42, Math.min(97, score));
    const confidenceLabel: GridCandidateMatch['confidenceLabel'] =
      clamped >= 80 ? 'Strong Fit' : clamped >= 65 ? 'Good Fit' : 'Worth Checking';

    const reasonText =
      reasons.length > 0
        ? reasons.join(' · ')
        : card.category
          ? `Visible directory match in ${card.category.replace(/\s*\|\s*/g, ' / ')}`
          : 'Visible profile captured from current screen';

    return {
      id: `grid_${idx}_${card.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`,
      name: card.name,
      category: card.category,
      chapter: card.chapter,
      score: clamped,
      confidenceLabel,
      reason: reasonText,
      draftMessage: buildShortlistMessage(card, userProfile, matchedKeyword),
    };
  });

  return ranked.sort((a, b) => b.score - a.score);
}
