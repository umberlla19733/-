import React, { useMemo, useState } from 'react';
import { Plus, Trash2, UserPlus, Wallet } from 'lucide-react';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from '../i18n';
import type {
  Expense,
  Hostel,
  Language,
  MealLog,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentType,
  Person,
  PersonRole,
} from '../types';

interface PeoplePaymentsSectionProps {
  lang: Language;
  showToman: boolean;
  exchangeRateToToman: number;
  hostels: Hostel[];
  selectedHostelId: string;
  people: Person[];
  expenses: Expense[];
  payments: Payment[];
  mealLogs: MealLog[];
  onSavePerson: (data: Omit<Person, 'id' | 'ownerId'>) => Promise<void>;
  onTogglePersonActive: (person: Person) => Promise<void>;
  onDeletePerson: (id: string) => Promise<void>;
  onSavePayment: (data: Omit<Payment, 'id' | 'ownerId'>) => Promise<void>;
  onDeletePayment: (id: string) => Promise<void>;
}

const ROLES: PersonRole[] = ['guest', 'staff', 'partner', 'manager'];
const PAYMENT_TYPES: PaymentType[] = [
  'meal_settlement',
  'advance_deposit',
  'expense_reimbursement',
  'hostel_rent',
  'other',
];
const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card', 'bank_transfer', 'crypto'];

export const PeoplePaymentsSection: React.FC<PeoplePaymentsSectionProps> = ({
  lang,
  showToman,
  exchangeRateToToman,
  hostels,
  selectedHostelId,
  people,
  expenses,
  payments,
  mealLogs,
  onSavePerson,
  onTogglePersonActive,
  onDeletePerson,
  onSavePayment,
  onDeletePayment,
}) => {
  const t = TEXT[lang];

  // Person modal
  const [showPersonModal, setShowPersonModal] = useState(false);
  const [savingPerson, setSavingPerson] = useState(false);
  const [pHostelId, setPHostelId] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<PersonRole>('guest');
  const [phone, setPhone] = useState('');
  const [roomOrBed, setRoomOrBed] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayGregorian());
  const [pNotes, setPNotes] = useState('');

  // Payment modal
  const [showPayModal, setShowPayModal] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payHostelId, setPayHostelId] = useState('');
  const [payPersonId, setPayPersonId] = useState('');
  const [paymentType, setPaymentType] = useState<PaymentType>('meal_settlement');
  const [direction, setDirection] = useState<PaymentDirection>('inflow');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amountAmd, setAmountAmd] = useState('');
  const [payDate, setPayDate] = useState(todayGregorian());
  const [referenceNote, setReferenceNote] = useState('');

  const openPersonModal = () => {
    setPHostelId(selectedHostelId !== 'all' ? selectedHostelId : hostels[0]?.id ?? '');
    setFullName('');
    setRole('guest');
    setPhone('');
    setRoomOrBed('');
    setCheckInDate(todayGregorian());
    setPNotes('');
    setShowPersonModal(true);
  };

  const openPayModal = (preselectedPersonId?: string) => {
    setPayHostelId(selectedHostelId !== 'all' ? selectedHostelId : hostels[0]?.id ?? '');
    setPayPersonId(preselectedPersonId || people[0]?.id || '');
    setPaymentType('meal_settlement');
    setDirection('inflow');
    setMethod('cash');
    setAmountAmd('');
    setPayDate(todayGregorian());
    setReferenceNote('');
    setShowPayModal(true);
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pHostelId || !fullName.trim()) return;
    setSavingPerson(true);
    try {
      await onSavePerson({
        hostelId: pHostelId,
        fullName: fullName.trim().slice(0, 120),
        role,
        phone: phone.trim().slice(0, 40),
        roomOrBed: roomOrBed.trim().slice(0, 60),
        checkInDate,
        notes: pNotes.trim().slice(0, 400),
        active: true,
      });
      setShowPersonModal(false);
    } finally {
      setSavingPerson(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const person = people.find((p) => p.id === payPersonId);
    if (!payHostelId || !person) return;
    setSavingPay(true);
    try {
      await onSavePayment({
        hostelId: payHostelId,
        personId: person.id,
        personName: person.fullName,
        paymentType,
        direction,
        amountAmd: Math.max(0, Number(amountAmd) || 0),
        method,
        date: payDate,
        referenceNote: referenceNote.trim().slice(0, 300),
      });
      setShowPayModal(false);
    } finally {
      setSavingPay(false);
    }
  };

  const personBalances = useMemo(() => {
    return people.map((person) => {
      const mealCost = mealLogs
        .filter((m) => m.personId === person.id)
        .reduce((sum, m) => sum + m.costAmd, 0);
      const coveredExpenses = expenses
        .filter((e) => e.paidByPersonId === person.id)
        .reduce((sum, e) => sum + e.totalAmountAmd, 0);
      const inflowPayments = payments
        .filter((p) => p.personId === person.id && p.direction === 'inflow')
        .reduce((sum, p) => sum + p.amountAmd, 0);
      const outflowPayments = payments
        .filter((p) => p.personId === person.id && p.direction === 'outflow')
        .reduce((sum, p) => sum + p.amountAmd, 0);
      const totalPaidCredit = inflowPayments + coveredExpenses - outflowPayments;
      const netBalance = totalPaidCredit - mealCost;
      return {
        person,
        mealCost,
        coveredExpenses,
        totalPaidCredit,
        netBalance,
      };
    });
  }, [people, mealLogs, expenses, payments]);

  return (
    <div className="space-y-6">
      {/* People & Balance Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-teal-700" />
            <span>{t.people.title}</span>
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openPersonModal}
              disabled={hostels.length === 0}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.people.addPersonBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => openPayModal()}
              disabled={people.length === 0 || hostels.length === 0}
              className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{t.people.addPaymentBtn}</span>
            </button>
          </div>
        </div>

        {personBalances.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">{t.people.emptyPeople}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 text-start font-medium">{t.people.fullName}</th>
                  <th className="py-2.5 text-start font-medium">{t.people.role}</th>
                  <th className="py-2.5 text-start font-medium">{t.people.checkInDate}</th>
                  <th className="py-2.5 text-end font-medium">{t.people.mealCost}</th>
                  <th className="py-2.5 text-end font-medium">{t.people.sharedExpense}</th>
                  <th className="py-2.5 text-end font-medium">{t.people.totalPaid}</th>
                  <th className="py-2.5 text-end font-medium">{t.people.netBalance}</th>
                  <th className="py-2.5 text-end font-medium">{t.edit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {personBalances.map(
                  ({ person, mealCost, coveredExpenses, totalPaidCredit, netBalance }) => (
                    <tr key={person.id} className="hover:bg-slate-50">
                      <td className="py-2.5">
                        <div className="font-medium text-slate-900">{person.fullName}</div>
                        <div className="text-slate-500">
                          {person.roomOrBed ? `${person.roomOrBed}` : '—'}
                          {person.phone ? ` · ${person.phone}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 text-slate-700">
                        {t.roles[person.role]} ·{' '}
                        <button
                          type="button"
                          onClick={() => onTogglePersonActive(person)}
                          className={
                            person.active
                              ? 'text-emerald-700 font-medium hover:underline'
                              : 'text-slate-400 hover:underline'
                          }
                        >
                          {person.active ? t.people.active : t.people.inactive}
                        </button>
                      </td>
                      <td className="py-2.5 font-mono-nums text-slate-600">
                        {formatGregorianDate(person.checkInDate, lang)}
                      </td>
                      <td className="py-2.5 text-end font-mono-nums text-slate-800">
                        {formatMoney(mealCost, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td className="py-2.5 text-end font-mono-nums text-slate-800">
                        {formatMoney(coveredExpenses, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td className="py-2.5 text-end font-mono-nums font-medium text-emerald-700">
                        {formatMoney(totalPaidCredit, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td
                        className={`py-2.5 text-end font-mono-nums font-semibold ${
                          netBalance >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {netBalance > 0 ? '+' : ''}
                        {formatMoney(netBalance, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td className="py-2.5 text-end">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openPayModal(person.id)}
                            className="px-2.5 py-1 text-teal-700 hover:bg-teal-50 border border-slate-200 rounded-md whitespace-nowrap"
                          >
                            + {t.people.addPaymentBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePerson(person.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payments History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">{t.invoices.paymentsSection}</h3>
        {payments.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">{t.people.emptyPayments}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-start font-medium">{t.expenses.date}</th>
                  <th className="py-2 text-start font-medium">{t.meals.person}</th>
                  <th className="py-2 text-start font-medium">{t.people.paymentType}</th>
                  <th className="py-2 text-start font-medium">{t.people.direction}</th>
                  <th className="py-2 text-start font-medium">{t.people.method}</th>
                  <th className="py-2 text-end font-medium">{t.people.amountAmd}</th>
                  <th className="py-2 text-end font-medium">{t.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-mono-nums text-slate-600">
                      {formatGregorianDate(pay.date, lang)}
                    </td>
                    <td className="py-2.5 font-medium text-slate-900">{pay.personName}</td>
                    <td className="py-2.5 text-slate-700">
                      {t.paymentTypes[pay.paymentType]}
                      {pay.referenceNote ? ` · ${pay.referenceNote}` : ''}
                    </td>
                    <td
                      className={`py-2.5 font-medium ${
                        pay.direction === 'inflow' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {pay.direction === 'inflow' ? t.people.inflow : t.people.outflow}
                    </td>
                    <td className="py-2.5 text-slate-600">{t.paymentMethods[pay.method]}</td>
                    <td className="py-2.5 text-end font-mono-nums font-semibold text-slate-900">
                      {formatMoney(pay.amountAmd, { lang, showToman, exchangeRateToToman })}
                    </td>
                    <td className="py-2.5 text-end">
                      <button
                        type="button"
                        onClick={() => onDeletePayment(pay.id)}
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

      {/* Add Person Modal */}
      {showPersonModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{t.people.addPersonBtn}</h3>
            <form onSubmit={handleCreatePerson} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.hostel} *</label>
                  <select
                    required
                    value={pHostelId}
                    onChange={(e) => setPHostelId(e.target.value)}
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
                  <label className="block text-slate-600 mb-1">{t.people.fullName} *</label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.role}</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as PersonRole)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t.roles[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.checkInDate} *</label>
                  <input
                    required
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.phone}</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.roomOrBed}</label>
                  <input
                    type="text"
                    value={roomOrBed}
                    onChange={(e) => setRoomOrBed(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.expenses.notes}</label>
                <input
                  type="text"
                  value={pNotes}
                  onChange={(e) => setPNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPersonModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingPerson}
                  className="px-5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800"
                >
                  {savingPerson ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{t.people.addPaymentBtn}</h3>
            <form onSubmit={handleCreatePayment} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.hostel} *</label>
                  <select
                    required
                    value={payHostelId}
                    onChange={(e) => setPayHostelId(e.target.value)}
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
                    value={payPersonId}
                    onChange={(e) => setPayPersonId(e.target.value)}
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
                  <label className="block text-slate-600 mb-1">{t.people.paymentType}</label>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value as PaymentType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {PAYMENT_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {t.paymentTypes[pt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.direction}</label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as PaymentDirection)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="inflow">{t.people.inflow}</option>
                    <option value="outflow">{t.people.outflow}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.people.method}</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {t.paymentMethods[pm]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.expenses.date} *</label>
                  <input
                    required
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">{t.people.amountAmd} *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={amountAmd}
                    onChange={(e) => setAmountAmd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.people.referenceNote}</label>
                <input
                  type="text"
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="px-5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800"
                >
                  {savingPay ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
