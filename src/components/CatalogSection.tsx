import React, { useMemo, useState } from 'react';
import { Globe, Plus, RefreshCw, Search, Trash2, Check, ExternalLink } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { YEREVAN_CITY_REFERENCE_CATALOG } from '../data/yerevanCityCatalog';
import { formatGregorianDate, formatMoney, TEXT, todayGregorian } from '../i18n';
import type {
  CatalogCategory,
  CatalogItem,
  CatalogSource,
  CatalogUnit,
  Language,
} from '../types';

interface CatalogSectionProps {
  lang: Language;
  showToman: boolean;
  exchangeRateToToman: number;
  savedItems: CatalogItem[];
  onSaveItem: (
    data: Omit<CatalogItem, 'id' | 'ownerId'>,
    existingId?: string,
  ) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

interface LiveInquiryResultItem {
  nameFa: string;
  nameEn: string;
  nameHy: string;
  brand: string;
  category: CatalogCategory;
  unit: CatalogUnit;
  priceAmd: number;
  notes: string;
  sourceUrl: string;
}

const CATEGORIES: CatalogCategory[] = [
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
];

const UNITS: CatalogUnit[] = ['kg', 'g', 'liter', 'ml', 'pack', 'piece', 'bottle', 'box'];

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  lang,
  showToman,
  exchangeRateToToman,
  savedItems,
  onSaveItem,
  onDeleteItem,
}) => {
  const t = TEXT[lang];
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Live inquiry state
  const [liveQuery, setLiveQuery] = useState('');
  const [inquiring, setInquiring] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveSummary, setLiveSummary] = useState('');
  const [liveResults, setLiveResults] = useState<LiveInquiryResultItem[]>([]);
  const [liveSources, setLiveSources] = useState<Array<{ url: string; title?: string }>>([]);
  const [liveCheckedAt, setLiveCheckedAt] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Manual modal state
  const [showModal, setShowModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | undefined>(undefined);
  const [form, setForm] = useState<{
    nameFa: string;
    nameEn: string;
    nameHy: string;
    brand: string;
    category: CatalogCategory;
    unit: CatalogUnit;
    priceAmd: string;
    source: CatalogSource;
    sourceUrl: string;
    barcodeOrSku: string;
    notes: string;
    lastPriceCheckedAt: string;
  }>({
    nameFa: '',
    nameEn: '',
    nameHy: '',
    brand: '',
    category: 'dairy',
    unit: 'pack',
    priceAmd: '',
    source: 'manual',
    sourceUrl: '',
    barcodeOrSku: '',
    notes: '',
    lastPriceCheckedAt: todayGregorian(),
  });

  const openNewModal = () => {
    setEditingItemId(undefined);
    setForm({
      nameFa: '',
      nameEn: '',
      nameHy: '',
      brand: '',
      category: 'dairy',
      unit: 'pack',
      priceAmd: '',
      source: 'manual',
      sourceUrl: '',
      barcodeOrSku: '',
      notes: '',
      lastPriceCheckedAt: todayGregorian(),
    });
    setShowModal(true);
  };

  const openEditModal = (item: CatalogItem) => {
    setEditingItemId(item.isReferenceOnly ? undefined : item.id);
    setForm({
      nameFa: item.nameFa,
      nameEn: item.nameEn,
      nameHy: item.nameHy,
      brand: item.brand,
      category: item.category,
      unit: item.unit,
      priceAmd: String(item.priceAmd),
      source: item.source,
      sourceUrl: item.sourceUrl,
      barcodeOrSku: item.barcodeOrSku,
      notes: item.notes,
      lastPriceCheckedAt: item.lastPriceCheckedAt || todayGregorian(),
    });
    setShowModal(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameFa.trim() && !form.nameEn.trim()) return;
    setSavingKey('modal');
    try {
      await onSaveItem(
        {
          nameFa: (form.nameFa || form.nameEn).trim().slice(0, 140),
          nameEn: (form.nameEn || form.nameFa).trim().slice(0, 140),
          nameHy: form.nameHy.trim().slice(0, 140),
          brand: (form.brand || 'Manual').trim().slice(0, 80),
          category: form.category,
          unit: form.unit,
          priceAmd: Math.max(0, Number(form.priceAmd) || 0),
          source: form.source,
          sourceUrl: form.sourceUrl.trim().slice(0, 300),
          barcodeOrSku: form.barcodeOrSku.trim().slice(0, 64),
          notes: form.notes.trim().slice(0, 300),
          lastPriceCheckedAt: form.lastPriceCheckedAt || todayGregorian(),
        },
        editingItemId,
      );
      setShowModal(false);
    } finally {
      setSavingKey(null);
    }
  };

  const runLiveInquiry = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;
    setLiveQuery(q);
    setInquiring(true);
    setLiveError('');
    try {
      const resp = await apiFetch('/api/yerevan-city/inquire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, lang }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Inquiry failed');
      }
      setLiveResults(Array.isArray(data.items) ? data.items : []);
      setLiveSources(Array.isArray(data.sources) ? data.sources : []);
      setLiveSummary(data.summary || '');
      setLiveCheckedAt(data.checkedAt || todayGregorian());
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setInquiring(false);
    }
  };

  const saveLiveItem = async (item: LiveInquiryResultItem, idx: number) => {
    const key = `live-${idx}`;
    setSavingKey(key);
    try {
      await onSaveItem({
        nameFa: item.nameFa || item.nameEn,
        nameEn: item.nameEn || item.nameFa,
        nameHy: item.nameHy || '',
        brand: item.brand || 'Yerevan City',
        category: item.category,
        unit: item.unit,
        priceAmd: Math.max(0, Number(item.priceAmd) || 0),
        source: 'live_inquiry',
        sourceUrl: item.sourceUrl || 'https://yerevancity.am',
        barcodeOrSku: '',
        notes: item.notes || '',
        lastPriceCheckedAt: liveCheckedAt || todayGregorian(),
      });
    } finally {
      setSavingKey(null);
    }
  };

  const saveReferenceItem = async (item: CatalogItem) => {
    setSavingKey(item.id);
    try {
      await onSaveItem({
        nameFa: item.nameFa,
        nameEn: item.nameEn,
        nameHy: item.nameHy,
        brand: item.brand,
        category: item.category,
        unit: item.unit,
        priceAmd: item.priceAmd,
        source: item.source,
        sourceUrl: item.sourceUrl,
        barcodeOrSku: item.barcodeOrSku,
        notes: item.notes,
        lastPriceCheckedAt: item.lastPriceCheckedAt || todayGregorian(),
      });
    } finally {
      setSavingKey(null);
    }
  };

  const combinedCatalog = useMemo(() => {
    const savedMap = new Map<string, CatalogItem>();
    for (const s of savedItems) {
      savedMap.set(s.nameEn.toLowerCase(), s);
    }
    const merged: CatalogItem[] = [...savedItems];
    for (const ref of YEREVAN_CITY_REFERENCE_CATALOG) {
      if (!savedMap.has(ref.nameEn.toLowerCase())) {
        merged.push({ ...ref, ownerId: 'reference' });
      }
    }
    return merged.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        item.nameFa.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.nameHy.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.barcodeOrSku.toLowerCase().includes(q)
      );
    });
  }, [savedItems, categoryFilter, search]);

  return (
    <div className="space-y-6">
      {/* Live Yerevan City Online Price Inquiry Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{t.catalog.liveInquiryTitle}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">{t.catalog.liveInquiryDesc}</p>
          </div>
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.catalog.manualAddBtn}</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLiveInquiry(liveQuery);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={liveQuery}
              onChange={(e) => setLiveQuery(e.target.value)}
              placeholder={t.catalog.liveQueryPlaceholder}
              className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <button
            type="submit"
            disabled={inquiring || !liveQuery.trim()}
            className="px-5 py-2.5 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${inquiring ? 'animate-spin' : ''}`} />
            <span>{inquiring ? t.catalog.inquiring : t.catalog.inquireBtn}</span>
          </button>
        </form>

        {liveError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {liveError}
          </div>
        )}

        {liveResults.length > 0 && (
          <div className="border-t border-slate-200 pt-4 space-y-3">
            {liveSummary && (
              <p className="text-xs text-slate-600">
                {liveSummary} · <span className="font-mono-nums">{liveCheckedAt}</span>
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start font-medium">{t.catalog.nameFa} / {t.catalog.nameEn}</th>
                    <th className="py-2 text-start font-medium">{t.catalog.brand}</th>
                    <th className="py-2 text-start font-medium">{t.catalog.unit}</th>
                    <th className="py-2 text-end font-medium">{t.catalog.priceAmd}</th>
                    <th className="py-2 text-end font-medium">{t.save}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveResults.map((item, idx) => (
                    <tr key={`${item.nameEn}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2.5 pe-3">
                        <div className="font-medium text-slate-900">
                          {lang === 'fa' ? item.nameFa : item.nameEn}
                        </div>
                        <div className="text-slate-500">
                          {lang === 'fa' ? item.nameEn : item.nameFa}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 text-slate-600">{item.brand}</td>
                      <td className="py-2.5 text-slate-600">{t.units[item.unit] ?? item.unit}</td>
                      <td className="py-2.5 text-end font-mono-nums font-semibold text-teal-800">
                        {formatMoney(item.priceAmd, { lang, showToman, exchangeRateToToman })}
                      </td>
                      <td className="py-2.5 text-end">
                        <button
                          type="button"
                          disabled={savingKey === `live-${idx}`}
                          onClick={() => saveLiveItem(item, idx)}
                          className="px-3 py-1.5 bg-teal-50 text-teal-800 hover:bg-teal-100 rounded-md font-medium transition-colors whitespace-nowrap"
                        >
                          {savingKey === `live-${idx}` ? '...' : t.catalog.saveToMyCatalog}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {liveSources.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-2">
                <span className="font-medium text-slate-700">{t.catalog.sourcesTitle}</span>
                {liveSources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-teal-700 hover:underline"
                  >
                    <span>{src.title || src.url}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Catalog Filter & Full Directory */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t.catalog.title} ({combinedCatalog.length})
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 w-56"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-700"
            >
              <option value="all">{t.catalog.allCategories}</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t.categories[cat]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 text-start font-medium">{t.catalog.nameFa} / {t.catalog.nameEn}</th>
                <th className="py-2.5 text-start font-medium">{t.catalog.category}</th>
                <th className="py-2.5 text-start font-medium">{t.catalog.brand}</th>
                <th className="py-2.5 text-start font-medium">{t.catalog.unit}</th>
                <th className="py-2.5 text-end font-medium">{t.catalog.priceAmd}</th>
                <th className="py-2.5 text-start font-medium">{t.catalog.checkedAt}</th>
                <th className="py-2.5 text-end font-medium">{t.edit}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {combinedCatalog.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pe-3">
                    <div className="font-medium text-slate-900">
                      {lang === 'fa' ? item.nameFa : item.nameEn}
                    </div>
                    <div className="text-slate-500">
                      {lang === 'fa' ? item.nameEn : item.nameFa}
                      {item.nameHy ? ` · ${item.nameHy}` : ''}
                      {item.isReferenceOnly ? ` · ${t.catalog.refBadge}` : ` · ${t.catalog.savedBadge}`}
                    </div>
                  </td>
                  <td className="py-2.5 text-slate-600">{t.categories[item.category]}</td>
                  <td className="py-2.5 text-slate-600">{item.brand || '—'}</td>
                  <td className="py-2.5 text-slate-600">{t.units[item.unit]}</td>
                  <td className="py-2.5 text-end font-mono-nums font-semibold text-slate-900">
                    {formatMoney(item.priceAmd, { lang, showToman, exchangeRateToToman })}
                  </td>
                  <td className="py-2.5 font-mono-nums text-slate-500">
                    {formatGregorianDate(item.lastPriceCheckedAt, lang)}
                  </td>
                  <td className="py-2.5 text-end">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => runLiveInquiry(`${item.nameEn} ${item.brand}`)}
                        title={t.catalog.updatePriceLive}
                        className="p-1.5 text-teal-700 hover:bg-teal-50 rounded-md transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      {item.isReferenceOnly ? (
                        <button
                          type="button"
                          disabled={savingKey === item.id}
                          onClick={() => saveReferenceItem(item)}
                          className="px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
                        >
                          <Check className="w-3 h-3 inline me-1" />
                          {t.save}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md"
                          >
                            {t.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            title={t.delete}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Item Entry / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-semibold text-slate-900">
              {editingItemId ? t.edit : t.catalog.manualAddBtn}
            </h3>
            <form onSubmit={handleSaveManual} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.nameFa} *</label>
                  <input
                    required
                    type="text"
                    value={form.nameFa}
                    onChange={(e) => setForm({ ...form, nameFa: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.nameEn} *</label>
                  <input
                    required
                    type="text"
                    value={form.nameEn}
                    onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.nameHy}</label>
                  <input
                    type="text"
                    value={form.nameHy}
                    onChange={(e) => setForm({ ...form, nameHy: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.brand}</label>
                  <input
                    type="text"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.category}</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as CatalogCategory })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t.categories[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.unit}</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value as CatalogUnit })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {t.units[u]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.priceAmd} *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={form.priceAmd}
                    onChange={(e) => setForm({ ...form, priceAmd: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.checkedAt}</label>
                  <input
                    required
                    type="date"
                    value={form.lastPriceCheckedAt}
                    onChange={(e) => setForm({ ...form, lastPriceCheckedAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t.catalog.sku}</label>
                  <input
                    type="text"
                    value={form.barcodeOrSku}
                    onChange={(e) => setForm({ ...form, barcodeOrSku: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">URL</label>
                  <input
                    type="text"
                    value={form.sourceUrl}
                    onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t.expenses.notes}</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  disabled={savingKey === 'modal'}
                  className="px-5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800"
                >
                  {savingKey === 'modal' ? '...' : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
