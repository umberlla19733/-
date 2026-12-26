import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { getOrCreateSessionSecret, mutateDatabase, newId, readDatabase } from './server/store.ts';
import type {
  CatalogCategory,
  CatalogItem,
  CatalogSource,
  CatalogUnit,
  Expense,
  ExpenseCategory,
  Hostel,
  MealLog,
  MealType,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentType,
  Person,
  PersonRole,
} from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'hostel_ledger_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const SESSION_SECRET = getOrCreateSessionSecret();

// Rate limiter for login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getAccessCodeDigest(): Buffer {
  const code = process.env.HOSTEL_ACCESS_CODE || '14253600';
  return crypto.createHash('sha256').update(code).digest();
}

function verifyPasscode(candidate: string): boolean {
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = getAccessCodeDigest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

function signSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'hostel-admin',
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      exp?: number;
    };
    return typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

function extractToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface LivePriceItem {
  nameFa: string;
  nameEn: string;
  nameHy: string;
  brand: string;
  category: string;
  unit: string;
  priceAmd: number;
  notes: string;
  sourceUrl: string;
}

interface CitationSource {
  url: string;
  title?: string;
}

const VALID_CATEGORIES = new Set<CatalogCategory>([
  'dairy',
  'meat',
  'produce',
  'bakery',
  'grains',
  'beverages',
  'snacks',
  'spices',
  'cleaning',
  'other',
]);

const VALID_UNITS = new Set<CatalogUnit>([
  'kg',
  'g',
  'liter',
  'ml',
  'pack',
  'piece',
  'bottle',
  'box',
]);

const VALID_EXPENSE_CATS = new Set<ExpenseCategory>([
  'food',
  'groceries',
  'utilities',
  'rent',
  'supplies',
  'maintenance',
  'other',
]);

const VALID_ROLES = new Set<PersonRole>(['guest', 'staff', 'partner', 'manager']);
const VALID_MEALS = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack']);
const VALID_PAY_TYPES = new Set<PaymentType>([
  'expense_reimbursement',
  'advance_deposit',
  'meal_settlement',
  'hostel_rent',
  'other',
]);
const VALID_PAY_METHODS = new Set<PaymentMethod>(['cash', 'card', 'bank_transfer', 'crypto']);
const VALID_DIRECTIONS = new Set<PaymentDirection>(['inflow', 'outflow']);

function isValidDateStr(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const arrayStart = candidate.indexOf('[');
    const arrayEnd = candidate.lastIndexOf(']');
    if (arrayStart !== -1 && arrayEnd > arrayStart) {
      return JSON.parse(candidate.slice(arrayStart, arrayEnd + 1));
    }
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(candidate.slice(objStart, objEnd + 1));
    }
    throw new Error('Could not parse structured JSON from live market response.');
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Passcode Authentication Endpoints
  app.get('/api/auth/session', (req, res) => {
    const authenticated = verifySessionToken(extractToken(req));
    res.json({ authenticated });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(ip);
    if (record && record.resetAt > now && record.count >= 10) {
      res.status(429).json({
        error: 'Too many failed attempts. Please wait 5 minutes.',
      });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || !verifyPasscode(code)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttempts.set(ip, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
      res.status(401).json({ error: 'Invalid access code.' });
      return;
    }

    loginAttempts.delete(ip);
    const token = signSessionToken();
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: SESSION_TTL_MS,
      path: '/',
    });
    res.json({ authenticated: true, token });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    res.json({ authenticated: false });
  });

  // Ledger State & Settings
  app.get('/api/ledger/state', requireAuth, (_req, res) => {
    const db = readDatabase();
    res.json(db);
  });

  app.put('/api/ledger/settings', requireAuth, async (req, res) => {
    const rate = Math.max(
      1,
      Math.min(1000000, Math.round(Number(req.body?.exchangeRateToToman) || 175)),
    );
    const updated = await mutateDatabase((db) => {
      db.settings.exchangeRateToToman = rate;
      return db.settings;
    });
    res.json(updated);
  });

  // Hostels CRUD
  app.post('/api/ledger/hostels', requireAuth, async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 120);
    if (!name) {
      res.status(400).json({ error: 'Hostel name is required.' });
      return;
    }
    const item: Hostel = {
      id: newId(),
      ownerId: 'hostel-admin',
      name,
      nameEn: String(req.body?.nameEn || '').trim().slice(0, 120),
      address: String(req.body?.address || '').trim().slice(0, 240),
      currency: 'AMD',
      notes: String(req.body?.notes || '').trim().slice(0, 500),
    };
    await mutateDatabase((db) => {
      db.hostels.push(item);
    });
    res.status(201).json(item);
  });

  // People CRUD
  app.post('/api/ledger/people', requireAuth, async (req, res) => {
    const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
    const hostelId = String(req.body?.hostelId || '').trim();
    if (!fullName || !hostelId) {
      res.status(400).json({ error: 'Hostel and fullName are required.' });
      return;
    }
    const role = VALID_ROLES.has(req.body?.role) ? (req.body.role as PersonRole) : 'guest';
    const person: Person = {
      id: newId(),
      ownerId: 'hostel-admin',
      hostelId,
      fullName,
      role,
      phone: String(req.body?.phone || '').trim().slice(0, 40),
      roomOrBed: String(req.body?.roomOrBed || '').trim().slice(0, 60),
      checkInDate: isValidDateStr(req.body?.checkInDate)
        ? req.body.checkInDate
        : new Date().toISOString().slice(0, 10),
      notes: String(req.body?.notes || '').trim().slice(0, 400),
      active: req.body?.active !== false,
    };
    await mutateDatabase((db) => {
      db.people.push(person);
    });
    res.status(201).json(person);
  });

  app.patch('/api/ledger/people/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    const updated = await mutateDatabase((db) => {
      const target = db.people.find((p) => p.id === id);
      if (!target) return null;
      if (typeof req.body?.active === 'boolean') target.active = req.body.active;
      return target;
    });
    if (!updated) {
      res.status(404).json({ error: 'Person not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/ledger/people/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    await mutateDatabase((db) => {
      db.people = db.people.filter((p) => p.id !== id);
    });
    res.json({ deleted: true });
  });

  // Catalog CRUD
  app.post('/api/ledger/catalog', requireAuth, async (req, res) => {
    const nameFa = String(req.body?.nameFa || req.body?.nameEn || '').trim().slice(0, 140);
    const nameEn = String(req.body?.nameEn || req.body?.nameFa || '').trim().slice(0, 140);
    if (!nameFa || !nameEn) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    const item: CatalogItem = {
      id: newId(),
      ownerId: 'hostel-admin',
      nameFa,
      nameEn,
      nameHy: String(req.body?.nameHy || '').trim().slice(0, 140),
      category: VALID_CATEGORIES.has(req.body?.category)
        ? (req.body.category as CatalogCategory)
        : 'other',
      unit: VALID_UNITS.has(req.body?.unit) ? (req.body.unit as CatalogUnit) : 'piece',
      brand: String(req.body?.brand || '').trim().slice(0, 80),
      priceAmd: Math.max(0, Math.round(Number(req.body?.priceAmd) || 0)),
      source: (['yerevan_city', 'manual', 'live_inquiry'].includes(req.body?.source)
        ? req.body.source
        : 'manual') as CatalogSource,
      sourceUrl: String(req.body?.sourceUrl || '').trim().slice(0, 300),
      barcodeOrSku: String(req.body?.barcodeOrSku || '').trim().slice(0, 64),
      notes: String(req.body?.notes || '').trim().slice(0, 300),
      lastPriceCheckedAt: isValidDateStr(req.body?.lastPriceCheckedAt)
        ? req.body.lastPriceCheckedAt
        : new Date().toISOString().slice(0, 10),
    };
    await mutateDatabase((db) => {
      db.catalogItems.unshift(item);
    });
    res.status(201).json(item);
  });

  app.put('/api/ledger/catalog/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    const updated = await mutateDatabase((db) => {
      const idx = db.catalogItems.findIndex((c) => c.id === id);
      if (idx === -1) return null;
      const prev = db.catalogItems[idx];
      const next: CatalogItem = {
        ...prev,
        nameFa: String(req.body?.nameFa || prev.nameFa).trim().slice(0, 140),
        nameEn: String(req.body?.nameEn || prev.nameEn).trim().slice(0, 140),
        nameHy: String(req.body?.nameHy ?? prev.nameHy).trim().slice(0, 140),
        category: VALID_CATEGORIES.has(req.body?.category)
          ? (req.body.category as CatalogCategory)
          : prev.category,
        unit: VALID_UNITS.has(req.body?.unit) ? (req.body.unit as CatalogUnit) : prev.unit,
        brand: String(req.body?.brand ?? prev.brand).trim().slice(0, 80),
        priceAmd: Math.max(0, Math.round(Number(req.body?.priceAmd ?? prev.priceAmd) || 0)),
        source: (['yerevan_city', 'manual', 'live_inquiry'].includes(req.body?.source)
          ? req.body.source
          : prev.source) as CatalogSource,
        sourceUrl: String(req.body?.sourceUrl ?? prev.sourceUrl).trim().slice(0, 300),
        barcodeOrSku: String(req.body?.barcodeOrSku ?? prev.barcodeOrSku).trim().slice(0, 64),
        notes: String(req.body?.notes ?? prev.notes).trim().slice(0, 300),
        lastPriceCheckedAt: isValidDateStr(req.body?.lastPriceCheckedAt)
          ? req.body.lastPriceCheckedAt
          : prev.lastPriceCheckedAt,
      };
      db.catalogItems[idx] = next;
      return next;
    });
    if (!updated) {
      res.status(404).json({ error: 'Catalog item not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/ledger/catalog/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    await mutateDatabase((db) => {
      db.catalogItems = db.catalogItems.filter((c) => c.id !== id);
    });
    res.json({ deleted: true });
  });

  // Expenses CRUD
  app.post('/api/ledger/expenses', requireAuth, async (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 160);
    const hostelId = String(req.body?.hostelId || '').trim();
    if (!title || !hostelId) {
      res.status(400).json({ error: 'Hostel and expense title are required.' });
      return;
    }
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 30) : [];
    const items = rawItems.map((row: Record<string, unknown>) => ({
      catalogItemId: String(row?.catalogItemId || '').slice(0, 128),
      name: String(row?.name || '').slice(0, 140),
      quantity: Math.max(0, Number(row?.quantity) || 0),
      unit: VALID_UNITS.has(row?.unit as CatalogUnit)
        ? (row.unit as CatalogUnit)
        : ('piece' as CatalogUnit),
      unitPriceAmd: Math.max(0, Math.round(Number(row?.unitPriceAmd) || 0)),
      lineTotalAmd: Math.max(0, Math.round(Number(row?.lineTotalAmd) || 0)),
    }));
    const expense: Expense = {
      id: newId(),
      ownerId: 'hostel-admin',
      hostelId,
      title,
      category: VALID_EXPENSE_CATS.has(req.body?.category)
        ? (req.body.category as ExpenseCategory)
        : 'other',
      vendor: String(req.body?.vendor || '').trim().slice(0, 120),
      date: isValidDateStr(req.body?.date)
        ? req.body.date
        : new Date().toISOString().slice(0, 10),
      paidByPersonId: String(req.body?.paidByPersonId || '').trim().slice(0, 128),
      paidByName: String(req.body?.paidByName || '').trim().slice(0, 120),
      totalAmountAmd: Math.max(0, Math.round(Number(req.body?.totalAmountAmd) || 0)),
      items,
      notes: String(req.body?.notes || '').trim().slice(0, 500),
    };
    await mutateDatabase((db) => {
      db.expenses.unshift(expense);
      db.expenses.sort((a, b) => b.date.localeCompare(a.date));
    });
    res.status(201).json(expense);
  });

  app.delete('/api/ledger/expenses/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    await mutateDatabase((db) => {
      db.expenses = db.expenses.filter((e) => e.id !== id);
    });
    res.json({ deleted: true });
  });

  // Payments CRUD
  app.post('/api/ledger/payments', requireAuth, async (req, res) => {
    const hostelId = String(req.body?.hostelId || '').trim();
    const personId = String(req.body?.personId || '').trim();
    const personName = String(req.body?.personName || '').trim().slice(0, 120);
    if (!hostelId || !personId || !personName) {
      res.status(400).json({ error: 'Hostel and person are required.' });
      return;
    }
    const payment: Payment = {
      id: newId(),
      ownerId: 'hostel-admin',
      hostelId,
      personId,
      personName,
      paymentType: VALID_PAY_TYPES.has(req.body?.paymentType)
        ? (req.body.paymentType as PaymentType)
        : 'other',
      direction: VALID_DIRECTIONS.has(req.body?.direction)
        ? (req.body.direction as PaymentDirection)
        : 'inflow',
      amountAmd: Math.max(0, Math.round(Number(req.body?.amountAmd) || 0)),
      method: VALID_PAY_METHODS.has(req.body?.method)
        ? (req.body.method as PaymentMethod)
        : 'cash',
      date: isValidDateStr(req.body?.date)
        ? req.body.date
        : new Date().toISOString().slice(0, 10),
      referenceNote: String(req.body?.referenceNote || '').trim().slice(0, 300),
    };
    await mutateDatabase((db) => {
      db.payments.unshift(payment);
      db.payments.sort((a, b) => b.date.localeCompare(a.date));
    });
    res.status(201).json(payment);
  });

  app.delete('/api/ledger/payments/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    await mutateDatabase((db) => {
      db.payments = db.payments.filter((p) => p.id !== id);
    });
    res.json({ deleted: true });
  });

  // Meal Logs CRUD
  app.post('/api/ledger/meals', requireAuth, async (req, res) => {
    const hostelId = String(req.body?.hostelId || '').trim();
    const personId = String(req.body?.personId || '').trim();
    const personName = String(req.body?.personName || '').trim().slice(0, 120);
    const dishName = String(req.body?.dishName || '').trim().slice(0, 140);
    if (!hostelId || !personId || !personName || !dishName) {
      res.status(400).json({ error: 'Hostel, person, and dishName are required.' });
      return;
    }
    const meal: MealLog = {
      id: newId(),
      ownerId: 'hostel-admin',
      hostelId,
      personId,
      personName,
      date: isValidDateStr(req.body?.date)
        ? req.body.date
        : new Date().toISOString().slice(0, 10),
      mealType: VALID_MEALS.has(req.body?.mealType)
        ? (req.body.mealType as MealType)
        : 'lunch',
      dishName,
      costAmd: Math.max(0, Math.round(Number(req.body?.costAmd) || 0)),
      catalogItemIds: Array.isArray(req.body?.catalogItemIds)
        ? req.body.catalogItemIds.slice(0, 15).map(String)
        : [],
      notes: String(req.body?.notes || '').trim().slice(0, 300),
    };
    await mutateDatabase((db) => {
      db.mealLogs.unshift(meal);
      db.mealLogs.sort((a, b) => b.date.localeCompare(a.date));
    });
    res.status(201).json(meal);
  });

  app.delete('/api/ledger/meals/:id', requireAuth, async (req, res) => {
    const id = req.params.id;
    await mutateDatabase((db) => {
      db.mealLogs = db.mealLogs.filter((m) => m.id !== id);
    });
    res.json({ deleted: true });
  });

  // Live Yerevan City / Yerevan Supermarket Online Price Inquiry (Protected by Auth)
  app.post('/api/yerevan-city/inquire', requireAuth, async (req, res) => {
    try {
      const queryText = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const lang = req.body?.lang === 'en' ? 'en' : 'fa';

      if (!queryText || queryText.length > 200) {
        res.status(400).json({
          error:
            lang === 'fa'
              ? 'لطفاً نام کالا یا دسته‌بندی مورد نظر را وارد کنید (حداکثر ۲۰۰ کاراکتر).'
              : 'Please provide a valid item or category query (max 200 characters).',
        });
        return;
      }

      const todayGregorian = new Date().toISOString().slice(0, 10);

      // Map common Persian grocery words to English search terms for live Armenian store lookup
      const faToEnMap: Array<[RegExp, string]> = [
        [/شیر/g, 'milk'],
        [/تخم\s*مرغ/g, 'eggs'],
        [/مرغ/g, 'chicken'],
        [/گوشت/g, 'beef'],
        [/برنج/g, 'rice'],
        [/نان/g, 'bread'],
        [/لواش/g, 'lavash'],
        [/روغن/g, 'oil'],
        [/پنیر/g, 'cheese'],
        [/ماست/g, 'yogurt'],
        [/کره/g, 'butter'],
        [/شکر/g, 'sugar'],
        [/نمک/g, 'salt'],
        [/چای/g, 'tea'],
        [/قهوه/g, 'coffee'],
        [/سیب[\s‌]*زمینی/g, 'potato'],
        [/گوجه/g, 'tomato'],
        [/پیاز/g, 'onion'],
        [/خیار/g, 'cucumber'],
        [/سیب/g, 'apple'],
        [/موز/g, 'banana'],
        [/ماکارونی|پاستا/g, 'pasta'],
        [/عدس/g, 'lentils'],
        [/لوبیا/g, 'beans'],
        [/عسل/g, 'honey'],
        [/رب/g, 'tomato paste'],
        [/آب/g, 'water'],
        [/ماهی/g, 'fish'],
        [/سوسیس/g, 'sausage'],
        [/شکلات/g, 'chocolate'],
        [/مایع/g, 'detergent'],
      ];

      let searchTerm = queryText
        .replace(/قیمت|در|ایروان\s*سیتی|ایروان|نرخ|خرید|yerevan\s*city/gi, ' ')
        .trim();

      for (const [pattern, enWord] of faToEnMap) {
        if (pattern.test(searchTerm)) {
          searchTerm = enWord;
          break;
        }
      }

      // If still contains non-ASCII Persian text, ask Gemini to extract a concise English search term
      let ai: GoogleGenAI | null = null;
      if (process.env.GEMINI_API_KEY) {
        try {
          ai = getGeminiClient();
        } catch {
          ai = null;
        }
      }

      if (/[^\x00-\x7F]/.test(searchTerm) && ai) {
        try {
          const trans = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: `Translate this grocery item query into 1-2 plain English search keywords for an Armenian supermarket search box (reply with ONLY the keywords, nothing else): "${queryText}"`,
            store: false,
          });
          const extracted = (trans.output_text || '').replace(/[^\w\s-]/g, ' ').trim();
          if (extracted) searchTerm = extracted.split(/\s+/).slice(0, 2).join(' ');
        } catch (err) {
          console.warn(
            'Query keyword translation fallback:',
            err instanceof Error ? err.message : 'unavailable',
          );
        }
      }

      if (!searchTerm || /[^\x00-\x7F]/.test(searchTerm)) {
        searchTerm = 'milk';
      }

      const searchUrl = `https://www.sas.am/en/search/?q=${encodeURIComponent(searchTerm)}`;
      const sources: CitationSource[] = [
        { url: searchUrl, title: `Yerevan Live Market Search (${searchTerm})` },
      ];

      let scrapedRaw: Array<{ nameEn: string; priceAmd: number; href: string }> = [];
      try {
        const storeResp = await fetch(searchUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (storeResp.ok) {
          const html = await storeResp.text();
          const cardRegex =
            /<div class="product__name[^>]*>([\s\S]*?)<\/div>[\s\S]{0,1200}?<span class="price__text">([\d\s&nbsp;]+)/g;
          for (const match of html.matchAll(cardRegex)) {
            const rawName = match[1]
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            const priceNum = Number(match[2].replace(/&nbsp;|\s+/g, ''));
            if (rawName && Number.isFinite(priceNum) && priceNum > 0) {
              scrapedRaw.push({
                nameEn: rawName.slice(0, 140),
                priceAmd: Math.round(priceNum),
                href: searchUrl,
              });
            }
            if (scrapedRaw.length >= 10) break;
          }
        }
      } catch (fetchErr) {
        console.warn(
          'Live market fetch error:',
          fetchErr instanceof Error ? fetchErr.message : 'network error',
        );
      }

      if (scrapedRaw.length === 0) {
        res.status(404).json({
          error:
            lang === 'fa'
              ? `کالایی برای «${queryText}» در استعلام آنلاین یافت نشد. لطفاً با عبارت انگلیسی یا نام ساده کالا جستجو کنید.`
              : `No live market items found for "${queryText}". Try a simpler English product keyword.`,
        });
        return;
      }

      let summary =
        lang === 'fa'
          ? `تعداد ${scrapedRaw.length} نرخ آنلاین از بازار ایروان برای «${searchTerm}» دریافت شد.`
          : `Fetched ${scrapedRaw.length} live Yerevan retail prices for "${searchTerm}".`;

      let normalizedItems: LivePriceItem[] = scrapedRaw.slice(0, 8).map((r) => ({
        nameFa: r.nameEn,
        nameEn: r.nameEn,
        nameHy: '',
        brand: 'Yerevan Retail',
        category: 'other',
        unit: 'piece',
        priceAmd: r.priceAmd,
        notes: lang === 'fa' ? 'نرخ لحظه‌ای استعلام‌شده به درام' : 'Live Yerevan retail AMD rate',
        sourceUrl: r.href,
      }));

      // Use Gemini to enrich scraped items with Persian names, brand, category, and unit
      if (ai) {
        try {
          const enrichPrompt = `Convert these live Yerevan supermarket products into clean bilingual JSON. Keep the exact priceAmd numbers unchanged.
Input products:
${JSON.stringify(scrapedRaw.slice(0, 8))}

Return ONLY valid JSON:
{
  "summary": "1 concise sentence in ${lang === 'fa' ? 'Persian' : 'English'} summarizing the price range found",
  "items": [
    {
      "nameFa": "Natural Persian product name with weight/size",
      "nameEn": "Original English product name",
      "nameHy": "",
      "brand": "Extracted brand name",
      "category": "one of: dairy, meat, produce, bakery, grains, beverages, snacks, spices, cleaning, other",
      "unit": "one of: kg, g, liter, ml, pack, piece, bottle, box",
      "priceAmd": 990,
      "notes": "Short detail in ${lang === 'fa' ? 'Persian' : 'English'}"
    }
  ]
}`;
          const interaction = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: enrichPrompt,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
            },
          });
          if (interaction.output_text) {
            const parsed = extractJsonPayload(interaction.output_text) as {
              summary?: string;
              items?: Array<Partial<LivePriceItem>>;
            };
            if (typeof parsed?.summary === 'string' && parsed.summary.trim()) {
              summary = parsed.summary.trim();
            }
            if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
              normalizedItems = parsed.items.slice(0, 8).map((item, idx) => ({
                nameFa: String(item.nameFa || scrapedRaw[idx]?.nameEn || '').slice(0, 140),
                nameEn: String(item.nameEn || scrapedRaw[idx]?.nameEn || '').slice(0, 140),
                nameHy: String(item.nameHy || '').slice(0, 140),
                brand: String(item.brand || 'Yerevan Market').slice(0, 80),
                category: VALID_CATEGORIES.has(String(item.category) as CatalogCategory)
                  ? String(item.category)
                  : 'other',
                unit: VALID_UNITS.has(String(item.unit) as CatalogUnit)
                  ? String(item.unit)
                  : 'piece',
                priceAmd: Math.max(
                  0,
                  Math.round(Number(item.priceAmd ?? scrapedRaw[idx]?.priceAmd) || 0),
                ),
                notes: String(item.notes || '').slice(0, 300),
                sourceUrl: searchUrl.slice(0, 300),
              }));
            }
          }
        } catch (aiErr) {
          console.warn(
            'Gemini bilingual enrichment skipped:',
            aiErr instanceof Error ? aiErr.message : 'unavailable',
          );
        }
      }

      res.json({
        checkedAt: todayGregorian,
        summary,
        items: normalizedItems,
        sources,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Yerevan City live inquiry failed:', message);
      res.status(500).json({
        error: `Live inquiry failed: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) {
        return next();
      }
      try {
        const template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
