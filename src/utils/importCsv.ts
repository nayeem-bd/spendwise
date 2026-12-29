import { parseTaka, type Poisha } from './money';

export type ImportRow = {
  date: string; // 'YYYY-MM-DD'
  type: 'expense' | 'income' | 'transfer';
  amount: Poisha;
  category: string;
  account: string;
  toAccount: string;
  note: string;
};

export type DateOrder = 'dmy' | 'mdy';
export type ParsedImport = {
  rows: ImportRow[];
  /** Lines (1 = the header) that couldn't be read. */
  badLines: number[];
  /** Set when dates like 03/04/2026 could be read either way: the order that was used. */
  ambiguousDates: DateOrder | null;
};

/** Splits CSV text into fields: quotes, doubled quotes, line breaks inside quotes, and `,` `;` or tab as the separator. */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, '');
  const firstLine = body.slice(0, body.search(/[\r\n]|$/));
  const separator = [',', ';', '\t'].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best));
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = '';
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (body[i + 1] === '"') field += body[++i];
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === separator) {
      row.push(field);
      field = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') field += c;
  }
  if (field || row.length) endRow();
  return rows;
}

// Column names used by this app's export, Money Manager, Wallet, Spendee and bank statements.
const COLUMNS = {
  date: ['date', 'transaction date', 'time', 'period'],
  type: ['type', 'income/expense', 'transaction type'],
  amount: ['amount (bdt)', 'amount', 'bdt', 'value', 'sum'],
  income: ['income', 'credit', 'deposit', 'inflow'],
  expense: ['expense', 'debit', 'withdrawal', 'outflow'],
  category: ['category', 'category name'],
  account: ['account', 'wallet', 'from account'],
  toAccount: ['to account', 'transfer account'],
  note: ['note', 'notes', 'description', 'memo', 'payee', 'details'],
} as const;
type Column = keyof typeof COLUMNS;

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const latinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** "-1,250.50", "(300)", "৳ 45" → signed poisha. */
function parseAmount(value: string): number | null {
  const s = latinDigits(value).replace(/BDT|Tk\.?|৳|\s/gi, '');
  const negative = /^[-−(]/.test(s);
  const amount = parseTaka(s.replace(/^[-−+(]|\)$/g, ''));
  return amount === null ? null : negative ? -amount : amount;
}

const pad = (s: string) => s.padStart(2, '0');

function parseDate(value: string, order: DateOrder): string | null {
  const s = latinDigits(value.trim());
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  const short = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  const [y, m, d] = iso ? [iso[1]!, iso[2]!, iso[3]!] : short ? (order === 'dmy' ? [short[3]!, short[2]!, short[1]!] : [short[3]!, short[1]!, short[2]!]) : [];
  if (!y || !m || !d) return null;
  const date = `${y}-${pad(m)}-${pad(d)}`;
  const check = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().startsWith(date) ? date : null;
}

const TYPES: Record<string, ImportRow['type']> = {
  expense: 'expense', exp: 'expense', 'exp.': 'expense', debit: 'expense',
  income: 'income', inc: 'income', 'inc.': 'income', credit: 'income',
  transfer: 'transfer', 'transfer-out': 'transfer',
};

/**
 * Reads a CSV of transactions: this app's own export, or any file with a date
 * and an amount (or separate income and expense) column. Without a type
 * column, negative amounts are expenses and positive ones income.
 */
export function parseImport(text: string, preferred: DateOrder = 'dmy'): ParsedImport {
  const [header = [], ...lines] = parseCsv(text);
  const names = header.map((h) => h.trim().toLowerCase());
  const at = Object.fromEntries(
    (Object.keys(COLUMNS) as Column[]).map((c) => [c, COLUMNS[c].map((n) => names.indexOf(n)).find((i) => i >= 0) ?? -1]),
  ) as Record<Column, number>;
  if (at.date < 0 || (at.amount < 0 && at.income < 0 && at.expense < 0)) throw new Error('This file needs a Date and an Amount column');

  const get = (line: string[], c: Column) => (at[c] >= 0 ? (line[at[c]] ?? '').trim() : '');
  // One day above 12 anywhere in the file settles the order for all of it.
  const parts = lines.map((l) => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/.exec(latinDigits(get(l, 'date')))).filter((m) => m !== null);
  const surely: DateOrder | null = parts.some((m) => Number(m[1]) > 12) ? 'dmy' : parts.some((m) => Number(m[2]) > 12) ? 'mdy' : null;
  const order = surely ?? preferred;

  const rows: ImportRow[] = [];
  const badLines: number[] = [];
  lines.forEach((line, i) => {
    if (line.every((v) => !v.trim())) return;
    const date = parseDate(get(line, 'date'), order);
    let signed = parseAmount(get(line, 'amount'));
    if (at.amount < 0) {
      const income = parseAmount(get(line, 'income'));
      const expense = parseAmount(get(line, 'expense'));
      signed = income ? Math.abs(income) : expense ? -Math.abs(expense) : null;
    }
    const typeText = get(line, 'type').toLowerCase();
    const type = typeText ? TYPES[typeText] : signed !== null && signed < 0 ? 'expense' : 'income';
    const toAccount = get(line, 'toAccount');
    const account = get(line, 'account');
    if (!date || !signed || !type || (type === 'transfer' && (!toAccount || toAccount.toLowerCase() === account.toLowerCase()))) {
      badLines.push(i + 2);
      return;
    }
    // Our export puts an apostrophe before text a spreadsheet would run as a formula.
    const text = (c: Column) => get(line, c).replace(/^'(?=[=+\-@])/, '');
    rows.push({ date, type, amount: Math.abs(signed) as Poisha, category: text('category'), account: text('account'), toAccount: text('toAccount'), note: text('note') });
  });
  return { rows, badLines, ambiguousDates: parts.length > 0 && !surely ? order : null };
}
