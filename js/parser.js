// parser.js — fil-parsing, klassifisering, laering

const TRANSACTION_TYPES = ['INCOME', 'TRANSFER', 'SAVINGS', 'REFUND', 'EXPENSE'];
const EXPENSE_CATEGORIES = [
  'Groceries', 'Dining', 'Transport', 'Travel', 'Sport & Health',
  'Subscriptions', 'Insurance', 'Education', 'Shopping', 'Entertainment',
  'Fees', 'Other'
];

const TYPE_LABELS = {
  INCOME: 'Inntekt',
  TRANSFER: 'Overføring',
  SAVINGS: 'Sparing',
  REFUND: 'Refusjon',
  EXPENSE: 'Utgift'
};

const CATEGORY_LABELS = {
  Groceries: 'Dagligvarer',
  Dining: 'Servering',
  Transport: 'Transport',
  Travel: 'Reise',
  'Sport & Health': 'Sport og helse',
  Subscriptions: 'Abonnementer',
  Insurance: 'Forsikring',
  Education: 'Utdanning',
  Shopping: 'Shopping',
  Entertainment: 'Underholdning',
  Fees: 'Gebyrer',
  Other: 'Annet'
};

const KEYWORDS = {
  income: ['lønn', 'lonn', 'lånekassen', 'lanekassen', 'stipend', 'salary', 'utbetaling lønn', 'refusjon skatt', 'skatteoppgjør'],
  transfer: ['overf', 'innbetaling', 'kortbetaling', 'kortinnbetaling'],
  savings: ['sparekonto', 'fond', 'aksjesparekonto', 'bsu', ' ask ']
};

const CATEGORY_KEYWORDS = {
  Groceries: ['rema', 'kiwi', 'extra', 'meny', 'coop', 'joker', 'bunnpris', 'spar ', 'spar,', 'spar-', 'spar mat', 'matkroken', 'europris', 'oda.com', 'kolonial', 'normal'],
  Dining: ['restaurant', 'cafe', 'kafé', 'kafe', 'bar ', 'bakeri', 'pizza', 'sushi', 'mc donalds', 'mcdonald', 'burger', 'kebab', 'foodora', 'wolt', 'starbucks', 'espresso', 'kaffe', 'justisen', 'becco'],
  Transport: ['ruter', 'vipps*ruter', 'airwallet', 'buss', 'tog', 't-bane', 'taxi', 'uber', 'parkering', 'bensin', 'uno-x', 'circle k', 'shell', 'esso', 'bilkollektivet', 'bompenger', 'autopass'],
  Travel: ['flybussen', 'lufthansa', 'sas ', 'norwegian', 'hotel', 'hotell', 'airbnb', 'booking', 'expedia', 'flytoget', 'finnair', 'klm', 'ryanair'],
  'Sport & Health': ['sats', 'fresh fitness', 'apotek', 'lege', 'tannlege', 'fysio', 'gym', 'evo fitness', 'treningssenter', 'vitusapotek', 'boots', 'bore surf'],
  Subscriptions: ['netflix', 'spotify', 'apple.com', 'apple ', 'google', 'adobe', 'github', 'canva', 'openai', 'audible', 'disney', 'hbo', 'youtube', 'icloud', 'dropbox', 'notion', 'storytel', 'viaplay', 'tv 2 play'],
  Insurance: ['gjensidige', 'storebrand', 'if skadeforsikring', 'tryg', 'fremtind', 'sparebank 1 forsikring'],
  Education: ['uio', 'ntnu', 'lånekassen', 'lanekassen', 'semesteravgift', 'oslomet', 'studentsamskipnaden', 'sit ', 'compass kanpla'],
  Shopping: ['zalando', 'h&m', 'hm.com', 'cubus', 'jernia', 'clas ohlson', 'biltema', 'ikea', 'elkjøp', 'elkjop', 'power', 'xxl', 'amazon', 'finn.no', 'nille'],
  Entertainment: ['kino', 'cinema', 'sf kino', 'teater', 'konsert', 'ticketmaster', 'steam', 'playstation', 'nintendo', 'tivoli'],
  Fees: ['gebyr', 'rente', 'omkostning', 'avgift', 'årsavgift', 'kortgebyr']
};

// Number / date parsing

function parseAmount(raw) {
  if (raw === null || raw === undefined || raw === '') return NaN;
  if (typeof raw === 'number') return raw;
  let s = String(raw).trim();
  if (!s) return NaN;
  // Avvis norske kontonumre (4-2-5 sifre med space eller punktum)
  if (/^\d{4}[\s.]\s*\d{2}[\s.]\s*\d{5}$/.test(s)) return NaN;
  s = s.replace(/\s+/g, '').replace(/(kr|nok|eur|usd|\$)/gi, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      // 1.234,56 → 1234.56
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // 1,234.56 → 1234.56
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length !== 3) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 && parts.every(p => /^-?\d+$/.test(p))) {
      // Tre eller flere deler: tusenskille (1.234.567)
      s = s.replace(/\./g, '');
    } else if (parts.length === 2 && parts[1].length === 3 && /^-?\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
      // 1.234 — kan være tusenskille hvis siste del er nøyaktig 3 sifre
      // Men 1.000 er tvetydig. Ikke slå sammen — la parseFloat ta seg av det.
    }
  }
  const n = parseFloat(s);
  return isNaN(n) ? NaN : n;
}

const DATE_DDMMYYYY = /^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/;
const DATE_YYYYMMDD = /^\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}$/;

function isDateString(v) {
  if (v === null || v === undefined || v === '') return false;
  if (v instanceof Date && !isNaN(v.getTime())) return true;
  if (typeof v === 'number') return v > 25569 && v < 60000;
  const s = String(v).trim();
  return DATE_DDMMYYYY.test(s) || DATE_YYYYMMDD.test(s);
}

function parseDate(raw) {
  if (!raw && raw !== 0) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'number') {
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return isNaN(d.getTime()) ? null : d;
  }
  const s = String(raw).trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let year = +m[3];
    if (year < 100) year += 2000;
    const d = new Date(Date.UTC(year, +m[2] - 1, +m[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  const fb = new Date(s);
  return isNaN(fb.getTime()) ? null : fb;
}

function formatDate(d) {
  if (!d) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthKey(d) {
  if (!d) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Format detection (innholdsbasert)

function normalizeHeader(h) {
  return String(h || '').toLowerCase().trim().replace(/[":]/g, '').replace(/\s+/g, ' ');
}

function findHeaderIndex(headers, ...needles) {
  for (let i = 0; i < headers.length; i++) {
    const norm = normalizeHeader(headers[i]);
    if (!norm) continue;
    if (needles.some(n => norm === n || norm.includes(n))) return i;
  }
  return -1;
}

// Eksakt eller substring-treff. Korte aliaser (f.eks. "inn", "ut", "beløp") matches
// kun eksakt slik at de ikke trigges av "Beløpet gjelder", "Innbetaling" osv.
function findHeader(headers, opts) {
  const exact = opts.exact || [];
  const contains = opts.contains || [];
  if (exact.length) {
    for (let i = 0; i < headers.length; i++) {
      const norm = normalizeHeader(headers[i]);
      if (norm && exact.includes(norm)) return i;
    }
  }
  if (contains.length) {
    for (let i = 0; i < headers.length; i++) {
      const norm = normalizeHeader(headers[i]);
      if (!norm) continue;
      if (contains.some(c => norm.includes(c))) return i;
    }
  }
  return -1;
}

const HEADER_TOKENS = [
  'dato', 'date', 'transaksjonsdato', 'bokført', 'rentedato',
  'forklaring', 'tekst', 'beskrivelse', 'description', 'text', 'melding',
  'beløp', 'beloep', 'belop', 'amount', 'sum',
  'ut fra konto', 'inn på konto', 'inn pa konto',
  'kreditt', 'debet', 'innbetalt', 'utbetalt'
];

function looksLikeHeaderRow(row) {
  if (!row) return false;
  const norm = row.map(normalizeHeader);
  return norm.some(c => c && HEADER_TOKENS.some(t => c === t || c.includes(t)));
}

function isDataRow(row) {
  if (!row) return false;
  let hasDate = false, hasNumber = false;
  for (const v of row) {
    if (isDateString(v)) hasDate = true;
    else {
      const n = parseAmount(v);
      if (!isNaN(n) && n !== 0) hasNumber = true;
    }
  }
  return hasDate && hasNumber;
}

function analyzeColumns(aoa, dataStart) {
  const sample = aoa.slice(dataStart, Math.min(aoa.length, dataStart + 100));
  let numCols = 0;
  for (const r of sample) if (r && r.length > numCols) numCols = r.length;

  const cols = [];
  for (let c = 0; c < numCols; c++) {
    let dates = 0, nums = 0, texts = 0, nonEmpty = 0, totalTextLen = 0;
    for (const r of sample) {
      const v = r ? r[c] : '';
      if (v === '' || v === null || v === undefined) continue;
      nonEmpty++;
      if (isDateString(v)) { dates++; continue; }
      const n = parseAmount(v);
      if (!isNaN(n)) { nums++; continue; }
      texts++;
      totalTextLen += String(v).length;
    }
    const avgTextLen = texts > 0 ? totalTextLen / texts : 0;
    cols.push({ index: c, dates, nums, texts, nonEmpty, totalTextLen, avgTextLen });
  }
  return cols;
}

function detectFormat(aoa) {
  if (!aoa.length) return null;

  // Finn første datarad — skipper preamble og headere
  let dataStart = -1;
  for (let i = 0; i < Math.min(aoa.length, 25); i++) {
    if (isDataRow(aoa[i])) { dataStart = i; break; }
  }
  if (dataStart === -1) return null;

  // Lete bakover etter en headerrad i radene før første datarad
  let headerRow = -1;
  for (let i = dataStart - 1; i >= 0; i--) {
    if (looksLikeHeaderRow(aoa[i])) { headerRow = i; break; }
  }

  const headers = headerRow >= 0 ? (aoa[headerRow] || []) : null;
  const stats = analyzeColumns(aoa, dataStart);
  if (!stats.length) return null;

  // Datokolonne
  let dateCol = -1;
  if (headers) {
    dateCol = findHeader(headers, {
      exact: ['dato', 'date', 'transaksjonsdato'],
      contains: ['utført dato', 'utfort dato', 'bokført dato', 'bokfort dato']
    });
  }
  if (dateCol === -1) {
    let max = 0;
    for (const c of stats) {
      if (c.nonEmpty > 0 && c.dates >= 0.5 * c.nonEmpty && c.dates > max) {
        max = c.dates;
        dateCol = c.index;
      }
    }
  }
  if (dateCol === -1) return null;

  // Beløpskolonner
  let creditCol = -1, debitCol = -1, amountCol = -1;
  if (headers) {
    creditCol = findHeader(headers, {
      exact: ['inn', 'kreditt', 'innbetalt', 'innskudd', 'beløp inn', 'beloep inn'],
      contains: ['inn på konto', 'inn pa konto', 'beløp inn', 'beloep inn']
    });
    debitCol = findHeader(headers, {
      exact: ['ut', 'debet', 'utbetalt', 'uttak', 'beløp ut', 'beloep ut'],
      contains: ['ut fra konto', 'beløp ut', 'beloep ut']
    });
    if (creditCol === -1 && debitCol === -1) {
      // Eksakt match kun for amount — unngår falsk treff på "Beløpet gjelder" og lignende.
      amountCol = findHeader(headers, {
        exact: ['beløp', 'beloep', 'belop', 'amount', 'sum']
      });
    }
  }

  if (creditCol === -1 && debitCol === -1 && amountCol === -1) {
    const numericCols = stats
      .filter(c => c.index !== dateCol && c.nums > 0 && c.nonEmpty > 0 && c.nums >= 0.4 * c.nonEmpty)
      .sort((a, b) => b.nums - a.nums);

    if (numericCols.length === 1) {
      amountCol = numericCols[0].index;
    } else if (numericCols.length >= 2) {
      const top2 = numericCols.slice(0, 2).sort((a, b) => a.index - b.index);
      // Heuristikk: kolonnen med færrest fylte rader er kreditt
      // (innbetalinger og refusjoner er sjeldnere enn utgifter)
      if (top2[0].nums <= top2[1].nums) {
        creditCol = top2[0].index;
        debitCol  = top2[1].index;
      } else {
        debitCol  = top2[0].index;
        creditCol = top2[1].index;
      }
    }
  }

  // Beskrivelseskolonne — lengste gjennomsnittlige tekstlengde
  let descCol = -1;
  if (headers) {
    descCol = findHeader(headers, {
      exact: ['tekst', 'description', 'text', 'melding'],
      contains: ['forklaring', 'beskrivelse', 'beløpet gjelder', 'beloepet gjelder']
    });
  }
  if (descCol === -1) {
    const used = new Set([dateCol, creditCol, debitCol, amountCol].filter(x => x !== -1));
    let bestScore = 0;
    for (const c of stats) {
      if (used.has(c.index)) continue;
      if (c.texts === 0) continue;
      // Score: gjennomsnittlig lengde × andel tekstrader
      const score = c.avgTextLen * (c.texts / Math.max(c.nonEmpty, 1));
      if (score > bestScore) { bestScore = score; descCol = c.index; }
    }
  }

  if (creditCol !== -1 || debitCol !== -1) {
    return {
      format: 'CREDIT_DEBIT',
      headerRow,
      dataStart,
      cols: { date: dateCol, desc: descCol, credit: creditCol, debit: debitCol }
    };
  }
  if (amountCol !== -1) {
    return {
      format: 'SINGLE',
      headerRow,
      dataStart,
      cols: { date: dateCol, desc: descCol, amount: amountCol }
    };
  }
  return null;
}

// Row parsing

function parseRow(row, fmt) {
  if (!row) return null;
  const date = parseDate(row[fmt.cols.date]);
  if (!date) return null;
  const desc = fmt.cols.desc !== -1 ? String(row[fmt.cols.desc] || '').trim() : '';

  // Hvis beskrivelseskolonne er funnet men feltet er tomt, er det nesten alltid
  // en sum/saldorad eller artefakt — ikke en ekte transaksjon.
  if (fmt.cols.desc !== -1 && !desc) return null;

  let amount = NaN;
  if (fmt.format === 'CREDIT_DEBIT') {
    const credit = fmt.cols.credit !== -1 ? parseAmount(row[fmt.cols.credit]) : NaN;
    const debit  = fmt.cols.debit  !== -1 ? parseAmount(row[fmt.cols.debit])  : NaN;
    if (!isNaN(credit) && credit !== 0) amount = Math.abs(credit);
    else if (!isNaN(debit) && debit !== 0) amount = -Math.abs(debit);
  } else {
    amount = parseAmount(row[fmt.cols.amount]);
  }
  if (isNaN(amount) || amount === 0) return null;
  return { date, description: desc, amount };
}

// Classification

function containsAny(haystack, needles) {
  const h = haystack.toLowerCase();
  return needles.some(n => h.includes(n));
}

function classifyType(description, amount) {
  const desc = (description || '').toLowerCase();
  if (containsAny(desc, KEYWORDS.savings)) return 'SAVINGS';
  if (containsAny(desc, KEYWORDS.income)) return 'INCOME';
  if (containsAny(desc, KEYWORDS.transfer)) return 'TRANSFER';
  if (amount > 0) return 'REFUND';
  return 'EXPENSE';
}

function classifyCategory(description, type) {
  if (type !== 'EXPENSE') return '';
  const desc = (description || '').toLowerCase();
  for (const cat of Object.keys(CATEGORY_KEYWORDS)) {
    if (containsAny(desc, CATEGORY_KEYWORDS[cat])) return cat;
  }
  return 'Other';
}

// Merchant normalization + rules

const CITY_NAMES = new Set([
  'oslo', 'bergen', 'stavanger', 'trondheim', 'kristiansand',
  'tromsø', 'tromso', 'drammen', 'fredrikstad', 'sandnes',
  'sarpsborg', 'sandefjord', 'ålesund', 'alesund', 'tønsberg',
  'tonsberg', 'moss', 'haugesund', 'arendal', 'bodø', 'bodo',
  'lillestrøm', 'lillestrom', 'porsgrunn', 'skien', 'asker',
  'bærum', 'baerum', 'lørenskog', 'lorenskog'
]);

const SUFFIX_TOKENS = new Set([
  'as', 'asa', 'sa', 'ba', 'ans', 'da', 'nuf', 'no', 'com', 'inc',
  'ltd', 'gmbh', 'ab', 'apl', 'app', 'appbeta'
]);

const COUNTRY_TOKENS = new Set(['usa', 'nor', 'norge', 'norway', 'swe', 'dk', 'fi']);

function normalizeMerchant(desc) {
  if (!desc) return '';
  let s = desc.toLowerCase();

  // Fjern tidsstempler: "12.01 kl 14.30", "kl 14:30", "kl. 14.30"
  s = s.replace(/\bkl\.?\s*\d{1,2}[:.]\d{2}\b/g, ' ');
  s = s.replace(/\b\d{1,2}\.\d{1,2}\s+kl\.?\s*\d{1,2}[:.]\d{2}\b/g, ' ');

  // Fjern terminalkoder: bokstav + 3+ sifre (S745, A1234), eller 3-6 sifre alene
  s = s.replace(/\b[a-zæøå]\d{3,}\b/g, ' ');

  // Fjern punktum og spesialtegn (men behold mellomrom)
  s = s.replace(/[.,;:!?_/\\()\[\]{}*"'`@#&+=]/g, ' ');
  s = s.replace(/[\-]/g, ' ');

  // Fjern tall (terminal-IDer, kortnumre, datoer)
  s = s.replace(/\b\d+\b/g, ' ');

  // Normaliser whitespace
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return '';

  let words = s.split(' ');

  // Fjern bynavn og land KUN på slutten
  while (words.length > 1) {
    const last = words[words.length - 1];
    if (CITY_NAMES.has(last) || COUNTRY_TOKENS.has(last)) words.pop();
    else break;
  }

  // Fjern suffikser og korte støy-tokens (overalt)
  words = words.filter(w => w.length >= 2 && !SUFFIX_TOKENS.has(w));

  return words.slice(0, 3).join(' ');
}

function fuzzyFindRule(merchantKey, rules, ruleKeys) {
  if (!merchantKey) return null;
  // Eksakt treff først
  if (rules[merchantKey]) return { key: merchantKey, rule: rules[merchantKey] };

  const mTokens = merchantKey.split(' ');
  const mFirst = mTokens[0];

  // Foretrekk regler hvor alle tokens i regelen finnes i merchant-tokens
  // Sorter etter lengste regel først (mer spesifikk vinner)
  const candidates = ruleKeys
    .filter(rk => rk && rk !== merchantKey)
    .map(rk => ({ rk, tokens: rk.split(' ') }))
    .sort((a, b) => b.tokens.length - a.tokens.length);

  for (const { rk, tokens } of candidates) {
    if (tokens.every(t => mTokens.includes(t))) {
      return { key: rk, rule: rules[rk] };
    }
  }

  // Fallback: regel hvor første token i merchant matcher første token i regel
  // (dekker "rema" → "rema majorstua" når regelen ble lagret som ren prefiks)
  for (const { rk, tokens } of candidates) {
    if (tokens[0] === mFirst && tokens.length === 1) {
      return { key: rk, rule: rules[rk] };
    }
  }

  return null;
}

const RULES_KEY = 'pengeflyt_rules';
const PERIODIZATION_KEY = 'pengeflyt_periodisering';

function loadPeriodization() {
  try {
    const raw = localStorage.getItem(PERIODIZATION_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function savePeriodization(p) {
  try {
    localStorage.setItem(PERIODIZATION_KEY, JSON.stringify(p || {}));
    return true;
  } catch { return false; }
}

function clearPeriodization() {
  try { localStorage.removeItem(PERIODIZATION_KEY); } catch {}
}

// Beregner gyldig dato i målmåneden — beholder originaldagen, men klipper til siste dag i måned.
function dateForMonth(monthKey, originalDate) {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return originalDate;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Math.min(originalDate.getUTCDate(), lastDay);
  return new Date(Date.UTC(y, m - 1, day));
}

function expandTransactions(rawTxs, periodization) {
  const out = [];
  for (const t of rawTxs) {
    const rule = periodization && periodization[t.id];
    if (!rule) { out.push(t); continue; }

    if (rule.type === 'move' && rule.targetMonth) {
      const newDate = dateForMonth(rule.targetMonth, t.date);
      out.push({
        ...t,
        date: newDate,
        dateStr: formatDate(newDate),
        monthKey: rule.targetMonth,
        _periodized: 'move',
        _originalMonthKey: monthKey(t.date),
        _originalId: t.id
      });
      continue;
    }

    if (rule.type === 'split' && Array.isArray(rule.parts) && rule.parts.length) {
      const valid = rule.parts.filter(p => p && p.month && Number(p.weight) > 0);
      const totalW = valid.reduce((s, p) => s + Number(p.weight), 0);
      if (!valid.length || totalW === 0) { out.push(t); continue; }
      const origMonth = monthKey(t.date);
      valid.forEach((part, i) => {
        const fraction = Number(part.weight) / totalW;
        const partAmt = t.amount * fraction;
        const newDate = dateForMonth(part.month, t.date);
        out.push({
          ...t,
          id: `${t.id}__split_${i}`,
          date: newDate,
          dateStr: formatDate(newDate),
          monthKey: part.month,
          amount: partAmt,
          description: `${t.description} (${i + 1}/${valid.length})`,
          _periodized: 'split',
          _splitIndex: i,
          _splitTotal: valid.length,
          _originalId: t.id,
          _originalMonthKey: origMonth
        });
      });
      continue;
    }

    out.push(t);
  }
  out.sort((a, b) => b.date - a.date);
  return out;
}

function isPeriodized(txOrId, periodization) {
  const id = typeof txOrId === 'string' ? txOrId : (txOrId._originalId || txOrId.id);
  return !!(periodization && periodization[id]);
}

function getRealId(id) {
  const i = String(id).indexOf('__split_');
  return i === -1 ? id : String(id).slice(0, i);
}

function loadRules() {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveRules(rules) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    return true;
  } catch {
    return false;
  }
}

function clearRules() {
  try { localStorage.removeItem(RULES_KEY); } catch {}
}

function applyRules(transactions, rules) {
  rules = rules || loadRules();
  const ruleKeys = Object.keys(rules);
  for (const t of transactions) {
    const key = normalizeMerchant(t.description);
    if (!key) continue;
    const found = fuzzyFindRule(key, rules, ruleKeys);
    if (!found) continue;
    const r = found.rule;
    if (r.type) {
      t.type = r.type;
      t.category = r.type === 'EXPENSE' ? (r.category || t.category || 'Other') : '';
    }
    if (r.category && t.type === 'EXPENSE') t.category = r.category;
    t.matchedRule = found.key;
  }
  return transactions;
}

function learnFromTransactions(transactions) {
  const rules = loadRules();
  let saved = 0;
  for (const t of transactions) {
    const key = normalizeMerchant(t.description);
    if (!key) continue;
    const cat = t.type === 'EXPENSE' ? (t.category || 'Other') : '';
    const prev = rules[key];
    if (!prev || prev.type !== t.type || prev.category !== cat) {
      rules[key] = { type: t.type, category: cat };
      saved++;
    }
  }
  saveRules(rules);
  return { rules, saved, total: Object.keys(rules).length };
}

// CSV → AOA

function detectDelimiter(line) {
  const cands = [';', ',', '\t', '|'];
  let best = ';';
  let bestCount = 0;
  for (const c of cands) {
    const count = (line.match(new RegExp(`\\${c}`, 'g')) || []).length;
    if (count > bestCount) { bestCount = count; best = c; }
  }
  return best;
}

function splitCsvLine(line, delim) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === delim && !inQuotes) {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map(c => c.trim());
}

function csvToAoa(text) {
  text = text.replace(/^﻿/, '');
  const lines = text.split(/\r?\n/).filter(l => l.length > 0);
  if (!lines.length) return [];
  const delim = detectDelimiter(lines[0]);
  return lines.map(l => splitCsvLine(l, delim));
}

// Build transaction row

function stableId(date, amount, description) {
  const desc = String(description || '').toLowerCase().trim().replace(/\s+/g, ' ');
  return `${date.getTime()}_${amount.toFixed(2)}_${desc}`;
}

function buildRow(raw, filename) {
  const type = classifyType(raw.description, raw.amount);
  const category = classifyCategory(raw.description, type);
  return {
    id: stableId(raw.date, raw.amount, raw.description),
    date: raw.date,
    dateStr: formatDate(raw.date),
    monthKey: monthKey(raw.date),
    description: raw.description,
    amount: raw.amount,
    type,
    category,
    utlegg: 'NORMAL',
    utleggWeight: 100,
    source: filename,
    matchedRule: null
  };
}

function parseAoa(aoa, filename) {
  const fmt = detectFormat(aoa);
  if (!fmt) return [];
  const out = [];
  for (let i = fmt.dataStart; i < aoa.length; i++) {
    const r = parseRow(aoa[i], fmt);
    if (r) out.push(buildRow(r, filename));
  }
  return out;
}

async function readCsvText(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // Prøv UTF-8 først (med fatal: kaster på ugyldige bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Fall tilbake til ISO-8859-1 (latin1) — vanlig i norske bank-eksporter
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
}

async function readFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await readCsvText(file);
    return parseAoa(csvToAoa(text), file.name);
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    if (typeof XLSX === 'undefined') {
      throw new Error('SheetJS er ikke lastet inn');
    }
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    const all = [];
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
      all.push(...parseAoa(aoa, file.name));
    }
    return all;
  }
  throw new Error(`Filtypen støttes ikke: ${file.name}`);
}

async function parseFiles(fileList) {
  const all = [];
  const filesMeta = [];
  for (const file of fileList) {
    try {
      const rows = await readFile(file);
      filesMeta.push({ name: file.name, count: rows.length });
      all.push(...rows);
    } catch (err) {
      console.error(`Kunne ikke lese ${file.name}:`, err);
      filesMeta.push({ name: file.name, count: 0, error: err.message });
    }
  }
  applyRules(all);
  all.sort((a, b) => b.date - a.date);
  all.filesMeta = filesMeta;
  return all;
}

const UTLEGG_TYPES = ['NORMAL', 'UTLEGG_JOBB', 'UTLEGG_PARTNER', 'REFUSJON_JOBB', 'REFUSJON_PARTNER'];
const UTLEGG_LABELS = {
  NORMAL: 'Normal',
  UTLEGG_JOBB: 'Utlegg (Jobb)',
  UTLEGG_PARTNER: 'Utlegg (Partner)',
  REFUSJON_JOBB: 'Refusjon (Jobb)',
  REFUSJON_PARTNER: 'Refusjon (Partner)'
};

// ─── Config (custom parties + categories) ───

const CONFIG_KEY = 'pengeflyt_config';

const DEFAULT_PARTIES = [
  { id: 'JOBB', label: 'Jobb', defaultWeight: 100 },
  { id: 'PARTNER', label: 'Partner', defaultWeight: 50 }
];

function defaultConfig() {
  return {
    parties: DEFAULT_PARTIES.map(p => ({ ...p })),
    categories: EXPENSE_CATEGORIES.map(id => ({ id, label: CATEGORY_LABELS[id] || id }))
  };
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return defaultConfig();
    const parsed = JSON.parse(raw);
    const cfg = defaultConfig();
    if (Array.isArray(parsed.parties) && parsed.parties.length) {
      cfg.parties = parsed.parties.map(p => ({
        id: String(p.id || '').toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'X',
        label: String(p.label || p.id || ''),
        defaultWeight: Math.max(0, Math.min(100, Number(p.defaultWeight ?? 100)))
      }));
    }
    if (Array.isArray(parsed.categories) && parsed.categories.length) {
      cfg.categories = parsed.categories.map(c => ({
        id: String(c.id || c.label || '').trim() || 'Other',
        label: String(c.label || c.id || '').trim() || 'Annet'
      }));
    }
    return cfg;
  } catch {
    return defaultConfig();
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    return true;
  } catch { return false; }
}

function resetConfig() {
  try { localStorage.removeItem(CONFIG_KEY); } catch {}
  return defaultConfig();
}

function parseUtlegg(value) {
  if (!value || value === 'NORMAL') return { kind: 'NORMAL', partyId: null };
  const m = String(value).match(/^(UTLEGG|REFUSJON)_(.+)$/);
  if (!m) return { kind: 'NORMAL', partyId: null };
  return { kind: m[1], partyId: m[2] };
}

function utleggOptionsForType(txType, config) {
  const opts = ['NORMAL'];
  const parties = (config && config.parties) || DEFAULT_PARTIES;
  if (txType === 'EXPENSE') {
    for (const p of parties) opts.push('UTLEGG_' + p.id);
  } else if (txType === 'INCOME' || txType === 'REFUND') {
    for (const p of parties) opts.push('REFUSJON_' + p.id);
  }
  return opts;
}

function utleggDynamicLabel(value, config) {
  if (value === 'NORMAL') return 'Normal';
  const p = parseUtlegg(value);
  if (p.kind === 'NORMAL') return value;
  const parties = (config && config.parties) || DEFAULT_PARTIES;
  const party = parties.find(x => x.id === p.partyId);
  const lbl = party ? party.label : p.partyId;
  return p.kind === 'UTLEGG' ? `Utlegg (${lbl})` : `Refusjon (${lbl})`;
}

function partyDefaultWeight(partyId, config) {
  const parties = (config && config.parties) || DEFAULT_PARTIES;
  const p = parties.find(x => x.id === partyId);
  return p ? p.defaultWeight : 100;
}

function personalExpenseSigned(t) {
  if (t.type !== 'EXPENSE') return 0;
  const p = parseUtlegg(t.utlegg);
  if (p.kind === 'NORMAL') return t.amount;
  if (p.kind === 'UTLEGG') {
    const w = (typeof t.utleggWeight === 'number' ? t.utleggWeight : 100) / 100;
    return t.amount * (1 - w);
  }
  return t.amount;
}

function categoryLabelDynamic(catId, config) {
  if (!catId) return '';
  const cats = (config && config.categories) || [];
  const c = cats.find(x => x.id === catId);
  return c ? c.label : (CATEGORY_LABELS[catId] || catId);
}

window.Parser = {
  parseFiles,
  parseAmount,
  parseDate,
  formatDate,
  monthKey,
  stableId,
  classifyType,
  classifyCategory,
  normalizeMerchant,
  applyRules,
  learnFromTransactions,
  loadRules,
  saveRules,
  clearRules,
  detectFormat,
  parseAoa,
  csvToAoa,
  TRANSACTION_TYPES,
  EXPENSE_CATEGORIES,
  TYPE_LABELS,
  CATEGORY_LABELS,
  UTLEGG_TYPES,
  UTLEGG_LABELS,
  loadConfig,
  saveConfig,
  resetConfig,
  defaultConfig,
  parseUtlegg,
  utleggOptionsForType,
  utleggDynamicLabel,
  partyDefaultWeight,
  personalExpenseSigned,
  categoryLabelDynamic,
  loadPeriodization,
  savePeriodization,
  clearPeriodization,
  expandTransactions,
  isPeriodized,
  getRealId,
  dateForMonth
};
