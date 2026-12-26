import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TEXT } from '../i18n';
import type { Expense, Language, MealLog, Payment, Person } from '../types';

interface ChartsSectionProps {
  lang: Language;
  expenses: Expense[];
  payments: Payment[];
  mealLogs: MealLog[];
  people: Person[];
}

const CATEGORY_COLORS = [
  '#0F766E',
  '#0284C7',
  '#D97706',
  '#4F46E5',
  '#059669',
  '#DC2626',
  '#64748B',
];

export const ChartsSection: React.FC<ChartsSectionProps> = ({
  lang,
  expenses,
  payments,
  mealLogs,
  people,
}) => {
  const t = TEXT[lang];

  const dailyTrendData = useMemo(() => {
    const map = new Map<string, { date: string; expenses: number; payments: number; meals: number }>();
    for (const exp of expenses) {
      const entry = map.get(exp.date) ?? { date: exp.date, expenses: 0, payments: 0, meals: 0 };
      entry.expenses += exp.totalAmountAmd;
      map.set(exp.date, entry);
    }
    for (const pay of payments) {
      const entry = map.get(pay.date) ?? { date: pay.date, expenses: 0, payments: 0, meals: 0 };
      entry.payments += pay.amountAmd;
      map.set(pay.date, entry);
    }
    for (const meal of mealLogs) {
      const entry = map.get(meal.date) ?? { date: meal.date, expenses: 0, payments: 0, meals: 0 };
      entry.meals += meal.costAmd;
      map.set(meal.date, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [expenses, payments, mealLogs]);

  const categoryData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const exp of expenses) {
      totals.set(exp.category, (totals.get(exp.category) ?? 0) + exp.totalAmountAmd);
    }
    return Array.from(totals.entries())
      .map(([key, value]) => ({
        key,
        name: t.expenseCategories[key as keyof typeof t.expenseCategories] ?? key,
        value,
      }))
      .sort((a, b) => b.value - a.value);
  }, [expenses, t]);

  const personMealData = useMemo(() => {
    const byPerson = new Map<
      string,
      { name: string; breakfast: number; lunch: number; dinner: number; snack: number; totalCost: number }
    >();
    for (const p of people) {
      byPerson.set(p.id, {
        name: p.fullName,
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        snack: 0,
        totalCost: 0,
      });
    }
    for (const m of mealLogs) {
      const row = byPerson.get(m.personId) ?? {
        name: m.personName,
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        snack: 0,
        totalCost: 0,
      };
      row[m.mealType] += 1;
      row.totalCost += m.costAmd;
      byPerson.set(m.personId, row);
    }
    return Array.from(byPerson.values()).filter(
      (r) => r.breakfast + r.lunch + r.dinner + r.snack > 0,
    );
  }, [mealLogs, people]);

  const personFinancialData = useMemo(() => {
    const map = new Map<string, { name: string; paid: number; meals: number }>();
    for (const p of people) {
      map.set(p.id, { name: p.fullName, paid: 0, meals: 0 });
    }
    for (const pay of payments) {
      const entry = map.get(pay.personId) ?? { name: pay.personName, paid: 0, meals: 0 };
      if (pay.direction === 'inflow') {
        entry.paid += pay.amountAmd;
      }
      map.set(pay.personId, entry);
    }
    for (const exp of expenses) {
      if (exp.paidByPersonId) {
        const entry = map.get(exp.paidByPersonId);
        if (entry) entry.paid += exp.totalAmountAmd;
      }
    }
    for (const m of mealLogs) {
      const entry = map.get(m.personId) ?? { name: m.personName, paid: 0, meals: 0 };
      entry.meals += m.costAmd;
      map.set(m.personId, entry);
    }
    return Array.from(map.values()).filter((r) => r.paid > 0 || r.meals > 0);
  }, [people, payments, expenses, mealLogs]);

  const hasAnyData =
    dailyTrendData.length > 0 || categoryData.length > 0 || personMealData.length > 0;

  if (!hasAnyData) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-500">{t.charts.noChartData}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* Daily Trend Area Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">{t.charts.trendTitle}</h3>
          <span className="text-xs text-slate-500 font-mono-nums">AMD</span>
        </div>
        <div className="h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0F766E" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="payGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284C7" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#0284C7" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area
                type="monotone"
                dataKey="expenses"
                name={t.charts.expensesSeries}
                stroke="#0F766E"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#expGrad)"
              />
              <Area
                type="monotone"
                dataKey="payments"
                name={t.charts.paymentsSeries}
                stroke="#0284C7"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#payGrad)"
              />
              <Area
                type="monotone"
                dataKey="meals"
                name={t.charts.mealsCostSeries}
                stroke="#D97706"
                strokeWidth={2}
                fillOpacity={0}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Breakdown Donut Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">{t.charts.categoryTitle}</h3>
          <span className="text-xs text-slate-500 font-mono-nums">AMD</span>
        </div>
        {categoryData.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-sm text-slate-400">
            {t.expenses.empty}
          </div>
        ) : (
          <div className="h-72 w-full grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.key}
                        fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => `${Math.round(Number(val) || 0).toLocaleString('en-US')} AMD`}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5 text-xs">
              {categoryData.map((entry, idx) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between border-b border-slate-100 pb-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                    />
                    <span className="text-slate-700 truncate">{entry.name}</span>
                  </div>
                  <span className="font-mono-nums font-medium text-slate-900 shrink-0">
                    {Math.round(entry.value).toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Person Meals Stacked Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">{t.charts.mealsByPersonTitle}</h3>
          <span className="text-xs text-slate-500">{t.meals.mealsCount}</span>
        </div>
        {personMealData.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-sm text-slate-400">
            {t.meals.empty}
          </div>
        ) : (
          <div className="h-72 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={personMealData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="breakfast" stackId="m" name={t.mealTypes.breakfast} fill="#0F766E" />
                <Bar dataKey="lunch" stackId="m" name={t.mealTypes.lunch} fill="#0284C7" />
                <Bar dataKey="dinner" stackId="m" name={t.mealTypes.dinner} fill="#4F46E5" />
                <Bar dataKey="snack" stackId="m" name={t.mealTypes.snack} fill="#D97706" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Person Payments vs Meals Balance Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">{t.charts.balanceByPersonTitle}</h3>
          <span className="text-xs text-slate-500 font-mono-nums">AMD</span>
        </div>
        {personFinancialData.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-sm text-slate-400">
            {t.people.emptyPayments}
          </div>
        ) : (
          <div className="h-72 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={personFinancialData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  formatter={(val) => `${Math.round(Number(val) || 0).toLocaleString('en-US')} AMD`}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="paid" name={t.charts.paidSeries} fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="meals"
                  name={t.charts.mealsCostSeries}
                  fill="#DC2626"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};
