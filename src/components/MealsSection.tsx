import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Utensils } from 'lucide-react';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from '../i18n';
import type { Hostel, Language, MealLog, MealType, Person } from '../types';

interface MealsSectionProps {
  lang: Language;
  showToman: boolean;
  exchangeRateToToman: number;
  hostels: Hostel[];
  selectedHostelId: string;
  people: Person[];
  mealLogs: MealLog[];
  onSaveMeal: (data: Omit<MealLog, 'id' | 'ownerId'>) => Promise<void>;
  onDeleteMeal: (id: string) => Promise<void>;
}

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const MealsSection: React.FC<MealsSectionProps> = ({
  lang,
  showToman,
  exchangeRateToToman,
  hostels,
  selectedHostelId,
  people,
  mealLogs,
  onSaveMeal,
  onDeleteMeal,
}) => {
  const t = TEXT[lang];
  const [personFilter, setPersonFilter] = useState('all');
  const [mealFilter, setMealFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [hostelId, setHostelId] = useState('');
  const [personId, setPersonId] = useState('');
  const [date, setDate] = useState(todayGregorian());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [dishName, setDishName] = useState('');
  const [costAmd, setCostAmd] = useState('');
  const [notes, setNotes] = useState('');

  const openModal = () => {
    const defaultHostel =
      selectedHostelId !== 'all' ? selectedHostelId : hostels[0]?.id ?? '';
    setHostelId(defaultHostel);
    setPersonId(people[0]?.id ?? '');
    setDate(todayGregorian());
    setMealType('lunch');
    setDishName('');
    setCostAmd('');
    setNotes('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const person = people.find((p) => p.id === personId);
    if (!hostelId || !person || !dishName.trim()) return;
    setSaving(true);
    try {
      await onSaveMeal({
        hostelId,
        personId: person.id,
        personName: person.fullName,
        date,
        mealType,
        dishName: dishName.trim().slice(0, 140),
        costAmd: Math.max(0, Number(costAmd) || 0),
        catalogItemIds: [],
        notes: notes.trim().slice(0, 300),
      });
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const personSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        personId: string;
        personName: string;
        breakfast: number;
        lunch: number;
        dinner: number;
        snack: number;
        totalCostAmd: number;
      }
    >();
    for (const p of people) {
      map.set(p.id, {
        personId: p.id,
        personName: p.fullName,
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        snack: 0,
        totalCostAmd: 0,
      });
    }
    for (const m of mealLogs) {
      const row = map.get(m.personId) ?? {
        personId: m.personId,
        personName: m.personName,
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        snack: 0,
        totalCostAmd: 0,
      };
      row[m.mealType] += 1;
      row.totalCostAmd += m.costAmd;
      map.set(m.personId, row);
    }
    return Array.from(map.values());
  }, [people, mealLogs]);

  const filteredLogs = useMemo(() => {
    return mealLogs.filter((m) => {
      if (personFilter !== 'all' && m.personId !== personFilter) return false;
      if (mealFilter !== 'all' && m.mealType !== mealFilter) return false;
      return true;
    });
  }, [mealLogs, personFilter, mealFilter]);

  return (
    <div className="space-y-6">
      {/* Per-Person Meal Breakdown Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Utensils className="w-4 h-4 text-teal-700" />
            <span>{t.meals.personSummaryTitle}</span>
          </h3>
          <button
            type="button"
            onClick={openModal}
            disabled={people.length === 0 || hostels.length === 0}
            className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.meals.newBtn}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-start font-medium">{t.meals.person}</th>
                <th className="py-2 text-center font-medium">{t.mealTypes.breakfast}</th>
                <th className="py-2 text-center font-medium">{t.mealTypes.lunch}</th>
                <th className="py-2 text-center font-medium">{t.mealTypes.dinner}</th>
                <th className="py-2 text-center font-medium">{t.mealTypes.snack}</th>
                <th className="py-2 text-end font-medium">{t.meals.costAmd}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {personSummary.map((row) => (
                <tr key={row.personId} className="hover:bg-slate-50">
                  <td className="py-2.5 font-medium text-slate-900">{row.personName}</td>
                  <td className="py-2.5 text-center font-mono-nums text-slate-700">
                    {row.breakfast}
                  </td>
                  <td className="py-2.5 text-center font-mono-nums text-slate-700">{row.lunch}</td>
                  <td className="py-2.5 text-center font-mono-nums text-slate-700">{row.dinner}</td>
                  <td className="py-2.5 text-center font-mono-nums text-slate-700">{row.snack}</td>
                  <td className="py-2.5 text-end font-mono-nums font-semibold text-slate-900">
                    {formatMoney(row.totalCostAmd, { lang, showToman, exchangeRateToToman })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Meal Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">{t.meals.title}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={personFilter}
              onChange={(e) => setPersonFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">{t.invoices.allPeople}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
            <select
              value={mealFilter}
              onChange={(e) => setMealFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">{t.catalog.allCategories}</option>
              {MEAL_TYPES.map((mt) => (
                <option key={mt} value={mt}>
                  {t.mealTypes[mt]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">{t.meals.empty}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-start font-medium">{t.meals.date}</th>
                  <th className="py-2 text-start font-medium">{t.meals.person}</th>
                  <th className="py-2 text-start font-medium">{t.meals.mealType}</th>
                  <th className="py-2 text-start font-medium">{t.meals.dishName}</th>
                  <th className="py-2 text-end font-medium">{t.meals.costAmd}</th>
                  <th className="py-2 text-end font-medium">{t.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-mono-nums text-slate-600">
                      {formatGregorianDate(m.date, lang)}
                    </td>
                    <td className="py-2.5 font-medium text-slate-900">{m.personName}</td>
                    <td className="py-2.5 text-slate-700">{t.mealTypes[m.mealType]}</td>
                    <td className="py-2.5">
                      <span className="text-slate-900">{m.dishName}</span>
                      {m.notes ? <span className="text-slate-500"> · {m.notes}</span> : null}
                    </td>
                    <td className="py-2.5 text-end font-mono-nums font-semibold text-slate-900">
                      {formatMoney(m.costAmd, { lang, showToman, exchangeRateToToman })}
                    </td>
                    <td className="py-2.5 text-end">
                      <button
                        type="button"
                        onClick={() => onDeleteMeal(m.id)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Meal Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{t.meals.newBtn}</h3>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <label className="block text-slate-600 mb-1">{t.meals.person} *</label>
                  <select
                    required
                    value={personId}
                    onChange={(e) => setPersonId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.meals.date} *</label>
                  <input
                    required
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.meals.mealType}</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as MealType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {MEAL_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {t.mealTypes[mt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.meals.dishName} *</label>
                  <input
                    required
                    type="text"
                    value={dishName}
                    onChange={(e) => setDishName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.meals.costAmd} *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={costAmd}
                    onChange={(e) => setCostAmd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.meals.notes}</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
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
