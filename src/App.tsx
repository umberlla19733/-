import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  ShoppingBasket,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { apiFetch, clearSessionToken, setSessionToken } from './lib/api';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from './i18n';
import type {
  CatalogItem,
  Expense,
  Hostel,
  Language,
  MealLog,
  Payment,
  Person,
  TabId,
} from './types';
import { ChartsSection } from './components/ChartsSection';
import { CatalogSection } from './components/CatalogSection';
import { ExpensesSection } from './components/ExpensesSection';
import { MealsSection } from './components/MealsSection';
import { PeoplePaymentsSection } from './components/PeoplePaymentsSection';
import { InvoiceSection } from './components/InvoiceSection';

interface LedgerStateResponse {
  settings: { exchangeRateToToman: number };
  hostels: Hostel[];
  people: Person[];
  catalogItems: CatalogItem[];
  expenses: Expense[];
  payments: Payment[];
  mealLogs: MealLog[];
}

export default function App() {
  const [lang, setLang] = useState<Language>('fa');
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Passcode Auth state
  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Currency display preferences
  const [showToman, setShowToman] = useState(true);
  const [exchangeRateToToman, setExchangeRateToToman] = useState<number>(175);

  // Ledger state
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('all');
  const [people, setPeople] = useState<Person[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [mealLogs, setMealLogs] = useState<MealLog[]>([]);

  // Add Hostel modal
  const [showHostelModal, setShowHostelModal] = useState(false);
  const [savingHostel, setSavingHostel] = useState(false);
  const [newHostelName, setNewHostelName] = useState('');
  const [newHostelNameEn, setNewHostelNameEn] = useState('');
  const [newHostelAddress, setNewHostelAddress] = useState('');
  const [newHostelNotes, setNewHostelNotes] = useState('');

  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  const loadLedger = useCallback(async () => {
    const resp = await apiFetch('/api/ledger/state');
    if (resp.status === 401) {
      clearSessionToken();
      setAuthenticated(false);
      return;
    }
    if (!resp.ok) {
      throw new Error('Failed to load ledger state');
    }
    const data = (await resp.json()) as LedgerStateResponse;
    setExchangeRateToToman(data.settings?.exchangeRateToToman ?? 175);
    setHostels(Array.isArray(data.hostels) ? data.hostels : []);
    setPeople(Array.isArray(data.people) ? data.people : []);
    setCatalogItems(Array.isArray(data.catalogItems) ? data.catalogItems : []);
    setExpenses(Array.isArray(data.expenses) ? data.expenses : []);
    setPayments(Array.isArray(data.payments) ? data.payments : []);
    setMealLogs(Array.isArray(data.mealLogs) ? data.mealLogs : []);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const resp = await apiFetch('/api/auth/session');
        const data = (await resp.json()) as { authenticated?: boolean };
        if (data.authenticated) {
          setAuthenticated(true);
          await loadLedger();
        }
      } catch {
        setAuthenticated(false);
      } finally {
        setAuthReady(true);
      }
    })();
  }, [loadLedger]);

  // Scoped records by selected hostel
  const scopedPeople = useMemo(
    () =>
      selectedHostelId === 'all'
        ? people
        : people.filter((p) => p.hostelId === selectedHostelId),
    [people, selectedHostelId],
  );
  const scopedExpenses = useMemo(
    () =>
      selectedHostelId === 'all'
        ? expenses
        : expenses.filter((e) => e.hostelId === selectedHostelId),
    [expenses, selectedHostelId],
  );
  const scopedPayments = useMemo(
    () =>
      selectedHostelId === 'all'
        ? payments
        : payments.filter((p) => p.hostelId === selectedHostelId),
    [payments, selectedHostelId],
  );
  const scopedMeals = useMemo(
    () =>
      selectedHostelId === 'all'
        ? mealLogs
        : mealLogs.filter((m) => m.hostelId === selectedHostelId),
    [mealLogs, selectedHostelId],
  );

  // KPIs
  const kpis = useMemo(() => {
    const totalExpenses = scopedExpenses.reduce((s, e) => s + e.totalAmountAmd, 0);
    const foodExpenses = scopedExpenses
      .filter((e) => e.category === 'food' || e.category === 'groceries')
      .reduce((s, e) => s + e.totalAmountAmd, 0);
    const totalMealsCost = scopedMeals.reduce((s, m) => s + m.costAmd, 0);
    const totalPayments = scopedPayments
      .filter((p) => p.direction === 'inflow')
      .reduce((s, p) => s + p.amountAmd, 0);
    return {
      totalExpenses,
      foodExpenses,
      totalMealsCost,
      totalPayments,
      activePeople: scopedPeople.filter((p) => p.active).length,
      catalogCount: catalogItems.length,
    };
  }, [scopedExpenses, scopedMeals, scopedPayments, scopedPeople, catalogItems.length]);

  const handlePasscodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessCode.trim()) return;
    setAuthError('');
    setSigningIn(true);
    try {
      const resp = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: accessCode.trim() }),
      });
      const data = (await resp.json()) as {
        authenticated?: boolean;
        token?: string;
        error?: string;
      };
      if (!resp.ok || !data.authenticated) {
        setAuthError(resp.status === 401 ? t.invalidCodeError : data.error || t.invalidCodeError);
        return;
      }
      if (data.token) {
        setSessionToken(data.token);
      }
      setAuthenticated(true);
      setAccessCode('');
      await loadLedger();
    } catch {
      setAuthError(t.invalidCodeError);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    clearSessionToken();
    setAuthenticated(false);
  };

  const handleUpdateExchangeRate = async (val: number) => {
    const clamped = Math.max(1, Math.min(1000000, Math.round(val || 175)));
    setExchangeRateToToman(clamped);
    await apiFetch('/api/ledger/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exchangeRateToToman: clamped }),
    });
  };

  const handleCreateHostel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHostelName.trim()) return;
    setSavingHostel(true);
    try {
      const resp = await apiFetch('/api/ledger/hostels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newHostelName.trim().slice(0, 120),
          nameEn: newHostelNameEn.trim().slice(0, 120),
          address: newHostelAddress.trim().slice(0, 240),
          notes: newHostelNotes.trim().slice(0, 500),
        }),
      });
      if (!resp.ok) throw new Error('Failed to create hostel');
      const created = (await resp.json()) as Hostel;
      setHostels((prev) => [...prev, created]);
      setSelectedHostelId(created.id);
      setShowHostelModal(false);
      setNewHostelName('');
      setNewHostelNameEn('');
      setNewHostelAddress('');
      setNewHostelNotes('');
    } finally {
      setSavingHostel(false);
    }
  };

  const saveCatalogItem = async (
    data: Omit<CatalogItem, 'id' | 'ownerId'>,
    existingId?: string,
  ) => {
    if (existingId) {
      const resp = await apiFetch(`/api/ledger/catalog/${existingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (resp.ok) {
        const updated = (await resp.json()) as CatalogItem;
        setCatalogItems((prev) => prev.map((c) => (c.id === existingId ? updated : c)));
      }
    } else {
      const resp = await apiFetch('/api/ledger/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (resp.ok) {
        const created = (await resp.json()) as CatalogItem;
        setCatalogItems((prev) => [created, ...prev]);
      }
    }
  };

  const deleteCatalogItem = async (id: string) => {
    const resp = await apiFetch(`/api/ledger/catalog/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setCatalogItems((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const saveExpense = async (data: Omit<Expense, 'id' | 'ownerId'>) => {
    const resp = await apiFetch('/api/ledger/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (resp.ok) {
      const created = (await resp.json()) as Expense;
      setExpenses((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
      );
    }
  };

  const deleteExpense = async (id: string) => {
    const resp = await apiFetch(`/api/ledger/expenses/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setExpenses((prev) => prev.filter((e) => e.id !== id));
    }
  };

  const savePerson = async (data: Omit<Person, 'id' | 'ownerId'>) => {
    const resp = await apiFetch('/api/ledger/people', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (resp.ok) {
      const created = (await resp.json()) as Person;
      setPeople((prev) => [...prev, created]);
    }
  };

  const togglePersonActive = async (person: Person) => {
    const resp = await apiFetch(`/api/ledger/people/${person.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !person.active }),
    });
    if (resp.ok) {
      const updated = (await resp.json()) as Person;
      setPeople((prev) => prev.map((p) => (p.id === person.id ? updated : p)));
    }
  };

  const deletePerson = async (id: string) => {
    const resp = await apiFetch(`/api/ledger/people/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setPeople((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const savePayment = async (data: Omit<Payment, 'id' | 'ownerId'>) => {
    const resp = await apiFetch('/api/ledger/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (resp.ok) {
      const created = (await resp.json()) as Payment;
      setPayments((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
      );
    }
  };

  const deletePayment = async (id: string) => {
    const resp = await apiFetch(`/api/ledger/payments/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setPayments((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const saveMeal = async (data: Omit<MealLog, 'id' | 'ownerId'>) => {
    const resp = await apiFetch('/api/ledger/meals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (resp.ok) {
      const created = (await resp.json()) as MealLog;
      setMealLogs((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)),
      );
    }
  };

  const deleteMeal = async (id: string) => {
    const resp = await apiFetch(`/api/ledger/meals/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setMealLogs((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t.nav.overview, icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'expenses', label: t.nav.expenses, icon: <Receipt className="w-4 h-4" /> },
    { id: 'meals', label: t.nav.meals, icon: <Utensils className="w-4 h-4" /> },
    { id: 'catalog', label: t.nav.catalog, icon: <ShoppingBasket className="w-4 h-4" /> },
    { id: 'people', label: t.nav.people, icon: <Users className="w-4 h-4" /> },
    { id: 'invoices', label: t.nav.invoices, icon: <FileSpreadsheet className="w-4 h-4" /> },
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900">{t.appName}</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setLang('fa')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  lang === 'fa' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                فارسی
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">{t.signInTitle}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{t.signInDesc}</p>
          </div>

          <form onSubmit={handlePasscodeLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.accessCodeLabel}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  required
                  dir="ltr"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder={t.accessCodePlaceholder}
                  className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
            </div>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn || !accessCode.trim()}
              className="w-full py-2.5 px-4 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {signingIn ? '...' : t.signInBtn}
            </button>
          </form>

          <p className="text-xs text-slate-400 text-center">{t.gregorianNote}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 w-64 bg-white border-e border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen
            ? 'translate-x-0'
            : lang === 'fa'
              ? 'translate-x-full lg:translate-x-0'
              : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              {t.appName}
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Hostel Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t.expenses.hostel}</span>
              <button
                type="button"
                onClick={() => setShowHostelModal(true)}
                className="text-teal-700 hover:underline font-medium inline-flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                <span>{t.add}</span>
              </button>
            </div>
            <select
              value={selectedHostelId}
              onChange={(e) => setSelectedHostelId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 font-medium focus:outline-none focus:border-teal-700"
            >
              <option value="all">{t.allHostels}</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {lang === 'fa' ? h.name : h.nameEn || h.name}
                </option>
              ))}
            </select>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Language, Currency Rate, Account */}
        <div className="p-4 border-t border-slate-200 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Language</span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setLang('fa')}
                className={`px-2 py-1 rounded text-xs font-medium ${
                  lang === 'fa' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                فارسی
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded text-xs font-medium ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                EN
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-500">{t.exchangeRateLabel}</label>
              <input
                type="checkbox"
                checked={showToman}
                onChange={(e) => setShowToman(e.target.checked)}
                aria-label="Show Toman equivalent"
              />
            </div>
            <input
              type="number"
              min="1"
              value={exchangeRateToToman}
              onChange={(e) => handleUpdateExchangeRate(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-slate-600 truncate max-w-[140px]">{t.adminLabel}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.signOut}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header Bar */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-slate-900 truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </div>
          </div>

          <div className="hidden md:block text-xs text-slate-500 font-mono-nums whitespace-nowrap">
            {formatGregorianDate(todayGregorian(), lang)}
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setShowHostelModal(true)}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{t.addHostel}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Prompt to create first hostel if none exists */}
          {hostels.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900">{t.hostelModal.title}</h2>
                <p className="text-xs text-slate-500">{t.gregorianNote}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowHostelModal(true)}
                className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                + {t.addHostel}
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.totalExpenses}</div>
                  <div className="text-base font-bold text-slate-900 font-mono-nums">
                    {formatMoney(kpis.totalExpenses, { lang, showToman: false })}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.foodExpenses}</div>
                  <div className="text-base font-bold text-teal-800 font-mono-nums">
                    {formatMoney(kpis.foodExpenses, { lang, showToman: false })}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.totalMealsCost}</div>
                  <div className="text-base font-bold text-amber-700 font-mono-nums">
                    {formatMoney(kpis.totalMealsCost, { lang, showToman: false })}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.totalPayments}</div>
                  <div className="text-base font-bold text-emerald-700 font-mono-nums">
                    {formatMoney(kpis.totalPayments, { lang, showToman: false })}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.peopleCount}</div>
                  <div className="text-base font-bold text-slate-900 font-mono-nums">
                    {kpis.activePeople}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">{t.kpi.catalogCount}</div>
                  <div className="text-base font-bold text-slate-900 font-mono-nums">
                    {kpis.catalogCount}
                  </div>
                </div>
              </div>

              <ChartsSection
                lang={lang}
                expenses={scopedExpenses}
                payments={scopedPayments}
                mealLogs={scopedMeals}
                people={scopedPeople}
              />
            </div>
          )}

          {activeTab === 'expenses' && (
            <ExpensesSection
              lang={lang}
              showToman={showToman}
              exchangeRateToToman={exchangeRateToToman}
              hostels={hostels}
              selectedHostelId={selectedHostelId}
              people={scopedPeople}
              catalogItems={catalogItems}
              expenses={scopedExpenses}
              onSaveExpense={saveExpense}
              onDeleteExpense={deleteExpense}
            />
          )}

          {activeTab === 'meals' && (
            <MealsSection
              lang={lang}
              showToman={showToman}
              exchangeRateToToman={exchangeRateToToman}
              hostels={hostels}
              selectedHostelId={selectedHostelId}
              people={scopedPeople}
              mealLogs={scopedMeals}
              onSaveMeal={saveMeal}
              onDeleteMeal={deleteMeal}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogSection
              lang={lang}
              showToman={showToman}
              exchangeRateToToman={exchangeRateToToman}
              savedItems={catalogItems}
              onSaveItem={saveCatalogItem}
              onDeleteItem={deleteCatalogItem}
            />
          )}

          {activeTab === 'people' && (
            <PeoplePaymentsSection
              lang={lang}
              showToman={showToman}
              exchangeRateToToman={exchangeRateToToman}
              hostels={hostels}
              selectedHostelId={selectedHostelId}
              people={scopedPeople}
              expenses={scopedExpenses}
              payments={scopedPayments}
              mealLogs={scopedMeals}
              onSavePerson={savePerson}
              onTogglePersonActive={togglePersonActive}
              onDeletePerson={deletePerson}
              onSavePayment={savePayment}
              onDeletePayment={deletePayment}
            />
          )}

          {activeTab === 'invoices' && (
            <InvoiceSection
              lang={lang}
              showToman={showToman}
              exchangeRateToToman={exchangeRateToToman}
              hostels={hostels}
              selectedHostelId={selectedHostelId}
              people={scopedPeople}
              expenses={scopedExpenses}
              payments={scopedPayments}
              mealLogs={scopedMeals}
            />
          )}
        </main>
      </div>

      {/* Add Hostel Modal */}
      {showHostelModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{t.hostelModal.title}</h3>
            <form onSubmit={handleCreateHostel} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">{t.hostelName} *</label>
                <input
                  required
                  type="text"
                  placeholder={t.hostelModal.placeholderFa}
                  value={newHostelName}
                  onChange={(e) => setNewHostelName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.hostelNameEn}</label>
                <input
                  type="text"
                  placeholder={t.hostelModal.placeholderEn}
                  value={newHostelNameEn}
                  onChange={(e) => setNewHostelNameEn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.address}</label>
                <input
                  type="text"
                  placeholder={t.hostelModal.placeholderAddr}
                  value={newHostelAddress}
                  onChange={(e) => setNewHostelAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.expenses.notes}</label>
                <input
                  type="text"
                  value={newHostelNotes}
                  onChange={(e) => setNewHostelNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowHostelModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingHostel}
                  className="px-5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800"
                >
                  {savingHostel ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
