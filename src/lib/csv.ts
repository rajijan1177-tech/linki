export interface ParsedProfileDraft {
  memberName: string;
  companyName: string;
  roleTitle: string;
  businessCategory: string;
  industry: string;
  location: string;
  products: string;
  services: string;
  description: string;
  targetCustomers: string;
  referralNeeds: string;
  verifiedProfileUrl: string;
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, escaped quotes, and CRLF/LF newlines.
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

const HEADER_ALIASES: Record<keyof ParsedProfileDraft, string[]> = {
  memberName: ['membername', 'name', 'fullname', 'member', 'contact', 'person'],
  companyName: ['companyname', 'company', 'business', 'businessname', 'organization', 'organisation', 'firm'],
  roleTitle: ['roletitle', 'role', 'title', 'position', 'jobtitle', 'designation'],
  businessCategory: ['businesscategory', 'category', 'specialty', 'classification', 'trade', 'sector'],
  industry: ['industry', 'domain', 'vertical'],
  location: ['location', 'city', 'region', 'country', 'area'],
  products: ['products', 'product', 'offerings'],
  services: ['services', 'service', 'skills'],
  description: ['description', 'bio', 'about', 'summary', 'notes'],
  targetCustomers: ['targetcustomers', 'customers', 'audience', 'idealclient', 'icp'],
  referralNeeds: ['referralneeds', 'referrals', 'lookingfor', 'needs', 'preferredreferrals'],
  verifiedProfileUrl: ['verifiedprofileurl', 'profileurl', 'url', 'website', 'link', 'linkedin'],
};

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseProfilesCsv(csvText: string): { drafts: ParsedProfileDraft[]; error?: string } {
  const rows = parseCsvRows(csvText.replace(/^\uFEFF/, ''));
  if (rows.length < 2) {
    return { drafts: [], error: 'CSV must include a header row and at least one profile row.' };
  }
  const headers = rows[0].map(normalizeHeader);
  const colIndex = {} as Record<keyof ParsedProfileDraft, number>;

  (Object.keys(HEADER_ALIASES) as Array<keyof ParsedProfileDraft>).forEach((field) => {
    const aliases = HEADER_ALIASES[field];
    const idx = headers.findIndex((h) => aliases.includes(h));
    colIndex[field] = idx;
  });

  if (colIndex.memberName === -1 || colIndex.companyName === -1) {
    return {
      drafts: [],
      error: 'CSV header must include at least "name" (or memberName) and "company" (or companyName) columns.',
    };
  }

  const get = (row: string[], field: keyof ParsedProfileDraft) => {
    const idx = colIndex[field];
    return idx >= 0 && idx < row.length ? row[idx].trim() : '';
  };

  const drafts: ParsedProfileDraft[] = rows
    .slice(1, 51)
    .map((row) => {
      const cat = get(row, 'businessCategory') || get(row, 'industry') || get(row, 'roleTitle');
      return {
        memberName: get(row, 'memberName'),
        companyName: get(row, 'companyName'),
        roleTitle: get(row, 'roleTitle'),
        businessCategory: cat,
        industry: get(row, 'industry') || cat,
        location: get(row, 'location'),
        products: get(row, 'products'),
        services: get(row, 'services'),
        description: get(row, 'description'),
        targetCustomers: get(row, 'targetCustomers'),
        referralNeeds: get(row, 'referralNeeds'),
        verifiedProfileUrl: get(row, 'verifiedProfileUrl'),
      };
    })
    .filter((d) => d.memberName && d.companyName);

  if (drafts.length === 0) {
    return { drafts: [], error: 'No valid rows with both name and company were found.' };
  }
  return { drafts };
}

export const CSV_TEMPLATE_CONTENT = [
  'name,company,role,category,industry,location,services,products,description,targetCustomers,referralNeeds,profileUrl',
  '"Ananya Rao","Skyline MEP Engineers","Partner","MEP Engineering","Construction & Engineering","Bengaluru, India","Factory electrical & HVAC design","Industrial MEP blueprints","Designs utilities for manufacturing plants and warehouses","Factory owners, commercial architects","Industrial automation integrators and plant builders",""',
  '"Vikram Shah","PulsePack Machinery","Director","Packaging Automation","Manufacturing Equipment","Pune, India","End-of-line packaging consulting","Automated cartoning & palletising machines","Supplies automated packaging lines to food and pharma plants","FMCG and pharmaceutical manufacturers","PLC/SCADA control specialists and cold-chain operators",""',
].join('\n');
