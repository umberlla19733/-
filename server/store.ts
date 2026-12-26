import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  CatalogItem,
  Expense,
  Hostel,
  MealLog,
  Payment,
  Person,
} from '../src/types';

export interface LedgerDatabase {
  settings: {
    exchangeRateToToman: number;
  };
  hostels: Hostel[];
  people: Person[];
  catalogItems: CatalogItem[];
  expenses: Expense[];
  payments: Payment[];
  mealLogs: MealLog[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'ledger.json');
const SECRET_FILE = path.join(DATA_DIR, '.session_secret');

const DEFAULT_DB: LedgerDatabase = {
  settings: {
    exchangeRateToToman: 175,
  },
  hostels: [],
  people: [],
  catalogItems: [],
  expenses: [],
  payments: [],
  mealLogs: [],
};

let writeQueue: Promise<void> = Promise.resolve();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf-8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

export function readDatabase(): LedgerDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    return structuredClone(DEFAULT_DB);
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LedgerDatabase>;
    return {
      settings: {
        exchangeRateToToman:
          typeof parsed.settings?.exchangeRateToToman === 'number'
            ? parsed.settings.exchangeRateToToman
            : 175,
      },
      hostels: Array.isArray(parsed.hostels) ? parsed.hostels : [],
      people: Array.isArray(parsed.people) ? parsed.people : [],
      catalogItems: Array.isArray(parsed.catalogItems) ? parsed.catalogItems : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : [],
    };
  } catch {
    return structuredClone(DEFAULT_DB);
  }
}

export async function mutateDatabase<T>(
  mutator: (db: LedgerDatabase) => T,
): Promise<T> {
  let result!: T;
  writeQueue = writeQueue.then(() => {
    const db = readDatabase();
    result = mutator(db);
    ensureDataDir();
    const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  });
  await writeQueue;
  return result;
}

export function newId(): string {
  return crypto.randomBytes(10).toString('hex');
}
