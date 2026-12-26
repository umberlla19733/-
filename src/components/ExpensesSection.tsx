import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import { YEREVAN_CITY_REFERENCE_CATALOG } from '../data/yerevanCityCatalog';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from '../i18n';
import type {
  CatalogItem,
  CatalogUnit,
  Expense,
  ExpenseCategory,
  ExpenseLineItem,
  Hostel,
  Language,
  Person,
} from '../types';

interface ExpensesSectionProps {
  lang: Language;
  showToman: boolean;
  exchangeRateToToman: number;
  hostels: Hostel[];
  selectedHostelId: string;
  people: Person[];
  catalogItems: CatalogItem[];
  expenses: Expense[];
  onSaveExpense: (data: Omit<Expense, 'id' | 'ownerId'>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'food',
  'groceries',
  'utilities',
  'rent',
  'supplies',
  'maintenance',
  'other',
];

const UNITS: CatalogUnit[] = ['kg', 'g', 'liter', 'ml', 'pack', 'piece', 'bottle', 'box'];

export const ExpensesSection: React.FC<ExpensesSectionProps> = ({
  lang,
  showToman,
  exchangeRateToToman,
  hostels,
  selectedHostelId,
  people,
  catalogItems,
  expenses,
  onSaveExpense,
  onDeleteExpense,
}) => {
  const t = TEXT[lang];
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [hostelId, setHostelId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('groceries');
  const [vendor, setVendor] = useState('Yerevan City');
  const [date, setDate] = useState(todayGregorian());
  const [paidByPersonId, setPaidByPersonId] = useState('');
  const [manualTotal, setManualTotal] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ExpenseLineItem[]>([]);
  const [catalogPickId, setCatalogPickId] = useState('');

  const allCatalogOptions = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const r of YEREVAN_CITY_REFERENCE_CATALOG) {
      map.set(r.id, { ...r, ownerId: 'ref' });
    }
    for (const s of catalogItems) {
      map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [catalogItems]);

  const openNewExpense = () => {
    const defaultHostel =
      selectedHostelId !== 'all' ? selectedHostelId : hostels[0]?.id ?? '';
    setHostelId(defaultHostel);
    setTitle('');
    setCategory('groceries');
    setVendor('Yerevan City');
    setDate(todayGregorian());
    setPaidByPersonId(people[0]?.id ?? '');
    setManualTotal('');
    setNotes('');
    setItems([]);
    setCatalogPickId(allCatalogOptions[0]?.id ?? '');
    setShowModal(true);
  };

  const addCatalogLineItem = () => {
    const found = allCatalogOptions.find((c) => c.id === catalogPickId);
    if (!found || items.length >= 30) return;
    const itemName = lang === 'fa' ? found.nameFa : found.nameEn;
    setItems((prev) => [
      ...prev,
      {
        catalogItemId: found.id,
        name: itemName,
        quantity: 1,
        unit: found.unit,
        unitPriceAmd: found.priceAmd,
        lineTotalAmd: found.priceAmd,
      },
    ]);
  };

  const addManualLineItem = () => {
    if (items.length >= 30) return;
    setItems((prev) => [
      ...prev,
      {
        catalogItemId: '',
        name: '',
        quantity: 1,
        unit: 'piece',
        unitPriceAmd: 0,
        lineTotalAmd: 0,
      },
    ]);
  };

  const updateLineItem = (idx: number, patch: Partial<ExpenseLineItem>) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        next.lineTotalAmd = Math.round(
          Math.max(0, Number(next.quantity) || 0) * Math.max(0, Number(next.unitPriceAmd) || 0),
        );
        return next;
      }),
    );
  };

  const removeLineItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const computedItemsTotal = useMemo(
    () => items.reduce((acc, row) => acc + (Number(row.lineTotalAmd) || 0), 0),
    [items],
  );

  const effectiveTotal = items.length > 0 ? computedItemsTotal : Math.max(0, Number(manualTotal) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostelId || !title.trim()) return;
    setSaving(true);
    try {
      const payer = people.find((p) => p.id === paidByPersonId);
      await onSaveExpense({
        hostelId,
        title: title.trim().slice(0, 160),
        category,
        vendor: vendor.trim().slice(0, 120),
        date,
        paidByPersonId: payer ? payer.id : '',
        paidByName: payer ? payer.fullName : '',
        totalAmountAmd: effectiveTotal,
        items: items.slice(0, 30),
        notes: notes.trim().slice(0, 500),
      });
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        e.title.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.paidByName.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q)
      );
    });
  }, [expenses, categoryFilter, search]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t.expenses.title}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">{t.catalog.allCategories}</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t.expenseCategories[c]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={openNewExpense}
              disabled={hostels.length === 0}
              className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.expenses.newBtn}</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-slate-500">{t.expenses.empty}</p>
            {hostels.length > 0 && (
              <button
                type="button"
                onClick={openNewExpense}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg"
              >
                {t.expenses.newBtn}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 text-start font-medium">{t.expenses.date}</th>
                  <th className="py-2.5 text-start font-medium">{t.expenses.expenseTitle}</th>
                  <th className="py-2.5 text-start font-medium">{t.expenses.category}</th>
                  <th className="py-2.5 text-start font-medium">{t.expenses.vendor}</th>
                  <th className="py-2.5 text-start font-medium">{t.expenses.paidBy}</th>
                  <th className="py-2.5 text-end font-medium">{t.expenses.totalAmount}</th>
                  <th className="py-2.5 text-end font-medium">{t.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((exp) => {
                  const hostelName = hostels.find((h) => h.id === exp.hostelId)?.name ?? '';
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 font-mono-nums text-slate-600">
                        {formatGregorianDate(exp.date, lang)}
                      </td>
                      <td className="py-2.5">
                        <div className="font-medium text-slate-900">{exp.title}</div>
                        <div className="text-slate-500">
                          {hostelName}
                          {exp.items.length > 0 ? ` · ${exp.items.length} items` : ''}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 text-slate-700">{t.expenseCategories[exp.category]}</td>
                      <td className="py-2.5 text-slate-600">{exp.vendor || '—'}</td>
                      <td className="py-2.5 text-slate-700">{exp.paidByName || '—'}</td>
                      <td className="py-2.5 text-end font-mono-nums font-semibold text-slate-900">
                        {formatMoney(exp.totalAmountAmd, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td className="py-2.5 text-end">
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                          title={t.delete}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-semibold text-slate-900">{t.expenses.newBtn}</h3>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.hostel} *</label>
                  <select
                    required
                    value={hostelId}
                    onChange={(e) => setHostelId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {hostels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {lang === 'fa' ? h.name : h.nameEn || h.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.expenseTitle} *</label>
                  <input
                    required
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.category}</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t.expenseCategories[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.vendor}</label>
                  <input
                    type="text"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.date} *</label>
                  <input
                    required
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.paidBy}</label>
                  <select
                    value={paidByPersonId}
                    onChange={(e) => setPaidByPersonId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">—</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line Items Builder */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{t.expenses.addItemRow}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={catalogPickId}
                      onChange={(e) => setCatalogPickId(e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white max-w-xs"
                    >
                      {allCatalogOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {(lang === 'fa' ? c.nameFa : c.nameEn)} — {c.priceAmd} AMD
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={addCatalogLineItem}
                      className="px-3 py-1.5 bg-teal-50 text-teal-800 rounded-lg hover:bg-teal-100 font-medium"
                    >
                      + {t.expenses.pickFromCatalog}
                    </button>
                    <button
                      type="button"
                      onClick={addManualLineItem}
                      className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 font-medium"
                    >
                      + {t.expenses.customManualItem}
                    </button>
                  </div>
                </div>

                {items.length > 0 && (
                  <div className="space-y-2">
                    {items.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center border-b border-slate-100 pb-2"
                      >
                        <input
                          type="text"
                          placeholder={t.expenses.itemName}
                          value={row.name}
                          onChange={(e) => updateLineItem(idx, { name: e.target.value })}
                          className="col-span-4 px-2.5 py-1.5 border border-slate-200 rounded-md"
                        />
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          value={row.quantity}
                          onChange={(e) =>
                            updateLineItem(idx, { quantity: Number(e.target.value) })
                          }
                          className="col-span-2 px-2 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                        />
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            updateLineItem(idx, { unit: e.target.value as CatalogUnit })
                          }
                          className="col-span-2 px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {t.units[u]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          value={row.unitPriceAmd}
                          onChange={(e) =>
                            updateLineItem(idx, { unitPriceAmd: Number(e.target.value) })
                          }
                          className="col-span-2 px-2 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                        />
                        <div className="col-span-1 text-end font-mono-nums font-semibold text-slate-800">
                          {row.lineTotalAmd}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLineItem(idx)}
                          className="col-span-1 text-red-600 hover:bg-red-50 p-1 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5 mx-auto" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-slate-600 mb-1">{t.expenses.totalAmount}</label>
                    {items.length > 0 ? (
                      <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono-nums font-semibold text-slate-900">
                        {formatMoney(computedItemsTotal, {
                          lang,
                          showToman,
                          exchangeRateToToman,
                        })}
                      </div>
                    ) : (
                      <input
                        required
                        type="number"
                        min="0"
                        value={manualTotal}
                        onChange={(e) => setManualTotal(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">{t.expenses.notes}</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800"
                >
                  {saving ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
