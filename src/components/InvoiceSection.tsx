import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from '../i18n';
import type { Expense, Hostel, Language, MealLog, Payment, Person } from '../types';

interface InvoiceSectionProps {
  lang: Language;
  showToman: boolean;
  exchangeRateToToman: number;
  hostels: Hostel[];
  selectedHostelId: string;
  people: Person[];
  expenses: Expense[];
  payments: Payment[];
  mealLogs: MealLog[];
}

export const InvoiceSection: React.FC<InvoiceSectionProps> = ({
  lang,
  showToman,
  exchangeRateToToman,
  hostels,
  selectedHostelId,
  people,
  expenses,
  payments,
  mealLogs,
}) => {
  const t = TEXT[lang];
  const [selectedPersonId, setSelectedPersonId] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('2026-01-01');
  const [dateTo, setDateTo] = useState<string>(todayGregorian());

  const activeHostel = useMemo(() => {
    if (selectedHostelId === 'all') return null;
    return hostels.find((h) => h.id === selectedHostelId) ?? null;
  }, [hostels, selectedHostelId]);

  const activePerson = useMemo(() => {
    if (selectedPersonId === 'all') return null;
    return people.find((p) => p.id === selectedPersonId) ?? null;
  }, [people, selectedPersonId]);

  const scopedMeals = useMemo(() => {
    return mealLogs.filter((m) => {
      if (selectedPersonId !== 'all' && m.personId !== selectedPersonId) return false;
      if (dateFrom && m.date < dateFrom) return false;
      if (dateTo && m.date > dateTo) return false;
      return true;
    });
  }, [mealLogs, selectedPersonId, dateFrom, dateTo]);

  const scopedExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedPersonId !== 'all' && e.paidByPersonId !== selectedPersonId) return false;
      if (dateFrom && e.date < dateFrom) return false;
      if (dateTo && e.date > dateTo) return false;
      return true;
    });
  }, [expenses, selectedPersonId, dateFrom, dateTo]);

  const scopedPayments = useMemo(() => {
    return payments.filter((p) => {
      if (selectedPersonId !== 'all' && p.personId !== selectedPersonId) return false;
      if (dateFrom && p.date < dateFrom) return false;
      if (dateTo && p.date > dateTo) return false;
      return true;
    });
  }, [payments, selectedPersonId, dateFrom, dateTo]);

  const totals = useMemo(() => {
    const mealsTotal = scopedMeals.reduce((s, m) => s + m.costAmd, 0);
    const expensesTotal = scopedExpenses.reduce((s, e) => s + e.totalAmountAmd, 0);
    const inflowTotal = scopedPayments
      .filter((p) => p.direction === 'inflow')
      .reduce((s, p) => s + p.amountAmd, 0);
    const outflowTotal = scopedPayments
      .filter((p) => p.direction === 'outflow')
      .reduce((s, p) => s + p.amountAmd, 0);
    const netCredits =
      selectedPersonId === 'all'
        ? inflowTotal - outflowTotal
        : inflowTotal + expensesTotal - outflowTotal;
    const balance =
      selectedPersonId === 'all'
        ? inflowTotal - (mealsTotal + expensesTotal + outflowTotal)
        : netCredits - mealsTotal;
    return {
      mealsTotal,
      expensesTotal,
      inflowTotal,
      outflowTotal,
      netCredits,
      balance,
    };
  }, [scopedMeals, scopedExpenses, scopedPayments, selectedPersonId]);

  const invoiceNumber = useMemo(() => {
    const suffix = selectedPersonId === 'all' ? 'ALL' : selectedPersonId.slice(0, 6).toUpperCase();
    return `INV-${todayGregorian().replace(/-/g, '')}-${suffix}`;
  }, [selectedPersonId]);

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['RecordType', 'Date(Gregorian)', 'Person', 'Title/Dish', 'Category/Method', 'Amount(AMD)'],
      ...scopedMeals.map((m) => [
        'Meal',
        m.date,
        m.personName,
        `${m.mealType} - ${m.dishName}`,
        m.mealType,
        String(m.costAmd),
      ]),
      ...scopedExpenses.map((e) => [
        'Expense',
        e.date,
        e.paidByName || 'Hostel',
        e.title,
        e.category,
        String(e.totalAmountAmd),
      ]),
      ...scopedPayments.map((p) => [
        `Payment(${p.direction})`,
        p.date,
        p.personName,
        p.paymentType,
        p.method,
        String(p.amountAmd),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoiceNumber}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Controls Bar (hidden when printing) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 no-print">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                {t.invoices.filterPerson}
              </label>
              <select
                value={selectedPersonId}
                onChange={(e) => setSelectedPersonId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">{t.invoices.allPeople}</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t.invoices.dateFrom}</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t.invoices.dateTo}</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 bg-slate-100 text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.invoices.exportCsv}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.invoices.printInvoice}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Formal Invoice Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t.appName}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {activeHostel
                ? `${activeHostel.name}${activeHostel.nameEn ? ` · ${activeHostel.nameEn}` : ''}`
                : t.allHostels}
            </p>
            {activeHostel?.address && (
              <p className="text-xs text-slate-500 mt-0.5">{activeHostel.address}</p>
            )}
          </div>
          <div className="text-xs space-y-1 sm:text-end">
            <div className="text-slate-500">
              {t.invoices.invoiceNo}:{' '}
              <span className="font-mono-nums font-semibold text-slate-900">{invoiceNumber}</span>
            </div>
            <div className="text-slate-500">
              {t.invoices.issueDate}:{' '}
              <span className="font-mono-nums text-slate-900">
                {formatGregorianDate(todayGregorian(), lang)}
              </span>
            </div>
            <div className="text-slate-500">
              {t.invoices.period}:{' '}
              <span className="font-mono-nums text-slate-900">
                {dateFrom} — {dateTo}
              </span>
            </div>
            <div className="text-slate-500">
              {t.invoices.billTo}:{' '}
              <span className="font-semibold text-slate-900">
                {activePerson ? activePerson.fullName : t.invoices.allPeople}
              </span>
            </div>
          </div>
        </div>

        {/* Meals Consumed */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">{t.invoices.mealsSection}</h3>
          {scopedMeals.length === 0 ? (
            <p className="text-xs text-slate-400">{t.meals.empty}</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-start font-medium">{t.meals.date}</th>
                  <th className="py-2 text-start font-medium">{t.meals.person}</th>
                  <th className="py-2 text-start font-medium">{t.meals.mealType}</th>
                  <th className="py-2 text-start font-medium">{t.meals.dishName}</th>
                  <th className="py-2 text-end font-medium">{t.meals.costAmd}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedMeals.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 font-mono-nums text-slate-600">{m.date}</td>
                    <td className="py-2 text-slate-900">{m.personName}</td>
                    <td className="py-2 text-slate-700">{t.mealTypes[m.mealType]}</td>
                    <td className="py-2 text-slate-800">{m.dishName}</td>
                    <td className="py-2 text-end font-mono-nums font-medium text-slate-900">
                      {formatMoney(m.costAmd, { lang, showToman, exchangeRateToToman })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Itemized Expenses */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">{t.invoices.expensesSection}</h3>
          {scopedExpenses.length === 0 ? (
            <p className="text-xs text-slate-400">{t.expenses.empty}</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-start font-medium">{t.expenses.date}</th>
                  <th className="py-2 text-start font-medium">{t.expenses.expenseTitle}</th>
                  <th className="py-2 text-start font-medium">{t.expenses.vendor}</th>
                  <th className="py-2 text-start font-medium">{t.expenses.paidBy}</th>
                  <th className="py-2 text-end font-medium">{t.expenses.totalAmount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedExpenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 font-mono-nums text-slate-600">{e.date}</td>
                    <td className="py-2 text-slate-900">
                      <div className="font-medium">{e.title}</div>
                      {e.items.length > 0 && (
                        <div className="text-slate-500 mt-0.5">
                          {e.items
                            .map((li) => `${li.name} (${li.quantity} × ${li.unitPriceAmd})`)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2 text-slate-600">{e.vendor || '—'}</td>
                    <td className="py-2 text-slate-700">{e.paidByName || '—'}</td>
                    <td className="py-2 text-end font-mono-nums font-medium text-slate-900">
                      {formatMoney(e.totalAmountAmd, { lang, showToman, exchangeRateToToman })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Payments */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">{t.invoices.paymentsSection}</h3>
          {scopedPayments.length === 0 ? (
            <p className="text-xs text-slate-400">{t.people.emptyPayments}</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-start font-medium">{t.expenses.date}</th>
                  <th className="py-2 text-start font-medium">{t.meals.person}</th>
                  <th className="py-2 text-start font-medium">{t.people.paymentType}</th>
                  <th className="py-2 text-start font-medium">{t.people.method}</th>
                  <th className="py-2 text-end font-medium">{t.people.amountAmd}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 font-mono-nums text-slate-600">{p.date}</td>
                    <td className="py-2 text-slate-900">{p.personName}</td>
                    <td className="py-2 text-slate-700">
                      {t.paymentTypes[p.paymentType]} ({p.direction === 'inflow' ? t.people.inflow : t.people.outflow})
                    </td>
                    <td className="py-2 text-slate-600">{t.paymentMethods[p.method]}</td>
                    <td className="py-2 text-end font-mono-nums font-medium text-emerald-700">
                      {formatMoney(p.amountAmd, { lang, showToman, exchangeRateToToman })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Summary & Final Balance */}
        <div className="border-t border-slate-200 pt-6 flex justify-end">
          <div className="w-full max-w-sm space-y-2 text-xs">
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              {t.invoices.summarySection}
            </h4>
            <div className="flex justify-between text-slate-600">
              <span>{t.invoices.totalMealsCharge}</span>
              <span className="font-mono-nums font-medium text-slate-900">
                {formatMoney(totals.mealsTotal, { lang, showToman, exchangeRateToToman })}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t.invoices.totalDirectExpenses}</span>
              <span className="font-mono-nums font-medium text-slate-900">
                {formatMoney(totals.expensesTotal, { lang, showToman, exchangeRateToToman })}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t.invoices.totalPaidCredits}</span>
              <span className="font-mono-nums font-medium text-emerald-700">
                {formatMoney(totals.netCredits, { lang, showToman, exchangeRateToToman })}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm font-bold">
              <span className="text-slate-900">{t.invoices.balanceDue}</span>
              <span
                className={`font-mono-nums ${
                  totals.balance >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {totals.balance > 0 ? '+' : ''}
                {formatMoney(totals.balance, { lang, showToman, exchangeRateToToman })}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
