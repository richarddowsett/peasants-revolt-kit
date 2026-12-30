'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import StoreHeader from '@/components/StoreHeader';
import StoreFooter from '@/components/StoreFooter';
import { Product } from '@/domain/models/Product';
import { categorizeProductSizes, CategorizedSizeItem } from '@/domain/models/SizeGuide';
import {
  CreateSwapResult,
  formatGenderFitLabel,
  formatMatchForWhatsApp,
  SwapGenderFit,
  SwapMatch,
  SwapRequest,
} from '@/domain/models/KitSwap';
import { createKitSwap, fetchProducts, fetchPublicSwaps } from '@/lib/api';

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea fallback
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

function getAvailableFitsForProduct(product: Product | undefined): {
  fits: SwapGenderFit[];
  sizesByFit: Record<SwapGenderFit, CategorizedSizeItem[]>;
} {
  if (!product) {
    return {
      fits: [],
      sizesByFit: { men: [], women: [], unisex: [] },
    };
  }
  const categorized = categorizeProductSizes(product.sizes || [], product.sizeGuideRows || []);
  const fits: SwapGenderFit[] = [];
  if (categorized.men.length > 0) fits.push('men');
  if (categorized.women.length > 0) fits.push('women');
  if (categorized.unisex.length > 0) fits.push('unisex');
  return {
    fits,
    sizesByFit: {
      men: categorized.men,
      women: categorized.women,
      unisex: categorized.unisex,
    },
  };
}

export default function KitSwapsPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [openSwaps, setOpenSwaps] = useState<SwapRequest[]>([]);
  const [confirmedMatches, setConfirmedMatches] = useState<SwapMatch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add Swap form state
  const [memberName, setMemberName] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedFit, setSelectedFit] = useState<SwapGenderFit>('unisex');
  const [haveSize, setHaveSize] = useState<string>('');
  const [wantSize, setWantSize] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmitResult, setLastSubmitResult] = useState<CreateSwapResult | null>(null);

  // Filter & Copy UI state
  const [productFilter, setProductFilter] = useState<string>('all');
  const [copiedMatchId, setCopiedMatchId] = useState<string | null>(null);

  const loadBoardData = useCallback(async (showSpinner: boolean = true) => {
    if (showSpinner) setLoading(true);
    try {
      const [productsData, swapsBoard] = await Promise.all([
        fetchProducts(false),
        fetchPublicSwaps(),
      ]);
      const publishedProducts: Product[] = Array.isArray(productsData) ? productsData : [];
      setProducts(publishedProducts);
      setOpenSwaps(Array.isArray(swapsBoard?.openSwaps) ? swapsBoard.openSwaps : []);
      setConfirmedMatches(
        Array.isArray(swapsBoard?.confirmedMatches) ? swapsBoard.confirmedMatches : []
      );
      setLoadError(null);

      setSelectedProductId((prev) => {
        if (prev && publishedProducts.some((p) => p.id === prev)) {
          return prev;
        }
        return publishedProducts[0]?.id || '';
      });
    } catch (err: unknown) {
      setLoadError((err as Error).message || 'Unable to load kit swaps right now.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoardData(true);
  }, [loadBoardData]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId),
    [products, selectedProductId]
  );

  const { fits: availableFits, sizesByFit } = useMemo(
    () => getAvailableFitsForProduct(selectedProduct),
    [selectedProduct]
  );

  // Keep selectedFit valid whenever product changes
  useEffect(() => {
    if (availableFits.length === 0) return;
    if (!availableFits.includes(selectedFit)) {
      setSelectedFit(availableFits[0]);
    }
  }, [availableFits, selectedFit]);

  const sizesForSelectedFit = useMemo(
    () => sizesByFit[selectedFit] || [],
    [sizesByFit, selectedFit]
  );

  // Reset size picks if they no longer belong to the active product/fit
  useEffect(() => {
    const validSet = new Set(sizesForSelectedFit.map((s) => s.fullSize));
    if (haveSize && !validSet.has(haveSize)) {
      setHaveSize('');
    }
    if (wantSize && !validSet.has(wantSize)) {
      setWantSize('');
    }
  }, [sizesForSelectedFit, haveSize, wantSize]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastSubmitResult(null);

    const trimmedName = memberName.trim();
    if (!trimmedName) {
      setFormError('Please enter your name so other club members know who to swap with.');
      return;
    }
    if (!selectedProductId) {
      setFormError('Please select a kit item.');
      return;
    }
    if (!haveSize) {
      setFormError('Please select the size you currently have.');
      return;
    }
    if (!wantSize) {
      setFormError('Please select the size you are looking for.');
      return;
    }
    if (haveSize === wantSize) {
      setFormError('The size you want must be different from the size you have.');
      return;
    }

    setSubmitting(true);
    try {
      const result: CreateSwapResult = await createKitSwap({
        memberName: trimmedName,
        productId: selectedProductId,
        genderFit: selectedFit,
        haveSize,
        wantSize,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });

      setLastSubmitResult(result);
      setMemberName('');
      setHaveSize('');
      setWantSize('');
      setNotes('');
      await loadBoardData(false);
    } catch (err: unknown) {
      setFormError((err as Error).message || 'Could not submit your swap request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyWhatsApp = async (match: SwapMatch) => {
    const summary = formatMatchForWhatsApp(match);
    const copied = await copyTextToClipboard(summary);
    if (copied) {
      setCopiedMatchId(match.id);
      setTimeout(() => {
        setCopiedMatchId((prev) => (prev === match.id ? null : prev));
      }, 2500);
    }
  };

  const filterProductOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      map.set(p.id, p.name);
    }
    for (const s of openSwaps) {
      if (!map.has(s.productId)) map.set(s.productId, s.productName);
    }
    for (const m of confirmedMatches) {
      if (!map.has(m.productId)) map.set(m.productId, m.productName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [products, openSwaps, confirmedMatches]);

  const filteredMatches = useMemo(() => {
    if (productFilter === 'all') return confirmedMatches;
    return confirmedMatches.filter((m) => m.productId === productFilter);
  }, [confirmedMatches, productFilter]);

  const filteredOpenSwaps = useMemo(() => {
    if (productFilter === 'all') return openSwaps;
    return openSwaps.filter((s) => s.productId === productFilter);
  }, [openSwaps, productFilter]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col selection:bg-[rgb(155,165,130)] selection:text-slate-900">
      <StoreHeader onOpenCart={() => router.push('/store')} />

      {/* Hero Banner */}
      <section className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 bg-[rgb(82,94,62)] text-[rgb(228,236,214)] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full mb-3">
                <ArrowLeftRight size={13} />
                <span>Peasants Revolt Running Club</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2">
                Kit &amp; Jacket Swap Board
              </h1>
              <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                Ordered the wrong size? List what you have and what you need — no login required.
                We automatically pair up <strong>2-way swaps</strong> and{' '}
                <strong>3-way swap loops</strong> so everyone gets the right fit.
              </p>
            </div>

            <div className="flex gap-3 shrink-0">
              <div className="bg-slate-800/80 border border-slate-700 rounded-2xl px-4 py-3 text-center min-w-[104px]">
                <div
                  data-testid="confirmed-matches-count"
                  className="text-2xl font-black text-[rgb(185,198,155)]"
                >
                  {confirmedMatches.length}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Matches
                </div>
              </div>
              <div className="bg-slate-800/80 border border-slate-700 rounded-2xl px-4 py-3 text-center min-w-[104px]">
                <div
                  data-testid="open-swaps-count"
                  className="text-2xl font-black text-white"
                >
                  {openSwaps.length}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Open Swaps
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 py-8 w-full flex-1 space-y-8">
        {loadError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm"
          >
            <div className="flex items-center gap-2">
              <AlertCircle size={18} className="text-red-600 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => loadBoardData(true)}
              className="text-xs font-bold bg-white border border-red-200 px-3 py-1.5 rounded-xl hover:bg-red-100 transition shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Submit Swap Card */}
        <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2">
                <Plus size={20} className="text-[rgb(82,94,62)]" />
                <span>Add Your Swap Request</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Enter your name, kit item, and sizes. If your swap completes a 2-way or 3-way
                match, it will be confirmed immediately!
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadBoardData(false)}
              title="Refresh Swap Board"
              className="p-2.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition"
            >
              <RefreshCw size={16} />
            </button>
          </div>

          {lastSubmitResult && (
            <div
              data-testid="swap-feedback-banner"
              aria-live="polite"
              className={`mb-6 rounded-2xl p-4 border text-sm ${
                lastSubmitResult.createdMatches.length > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-[rgb(242,245,236)] border-[rgb(205,215,185)] text-slate-900'
              }`}
            >
              {lastSubmitResult.createdMatches.length > 0 ? (
                <div className="space-y-2">
                  <div className="font-extrabold flex items-center gap-2 text-emerald-800">
                    <Sparkles size={18} className="shrink-0" />
                    <span>
                      Instant Match Found! Your {lastSubmitResult.createdMatches[0].cycleLength}-way
                      swap has been confirmed!
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs sm:text-sm pl-6 list-disc">
                    {lastSubmitResult.createdMatches[0].transfers.map((step, idx) => (
                      <li key={idx}>
                        <strong>{step.fromMemberName}</strong> gives{' '}
                        <span className="font-bold">{step.size}</span> →{' '}
                        <strong>{step.toMemberName}</strong>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-emerald-800">
                    Use the WhatsApp copy button in Confirmed Matches below to coordinate the
                    handoff in the club chat.
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 size={18} className="text-[rgb(82,94,62)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-extrabold">
                      Swap added for {lastSubmitResult.swap.memberName}!
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Listed as <strong>{lastSubmitResult.swap.haveSize}</strong> →{' '}
                      <strong>{lastSubmitResult.swap.wantSize}</strong> ({lastSubmitResult.swap.productName}).
                      As soon as matching club members add their sizes, you&apos;ll be paired up automatically.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500 text-sm gap-2">
              <Loader2 size={18} className="animate-spin text-[rgb(82,94,62)]" />
              <span>Loading kit catalogue...</span>
            </div>
          ) : products.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-600">
              No published kit items are currently available in the catalogue to list swaps against.
            </div>
          ) : (
            <form onSubmit={handleSubmit} data-testid="swap-form" className="space-y-5" noValidate>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="swap-member-name"
                    className="block text-xs font-extrabold text-slate-700 mb-1.5"
                  >
                    Your Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="swap-member-name"
                    data-testid="swap-member-name"
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="name"
                    placeholder="e.g. Joe Smith"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)] font-medium text-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="swap-product-select"
                    className="block text-xs font-extrabold text-slate-700 mb-1.5"
                  >
                    Kit Item / Jacket <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="swap-product-select"
                    data-testid="swap-product-select"
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)] font-semibold text-slate-900"
                  >
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedProduct && availableFits.length > 1 && (
                <div>
                  <span className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    Fit <span className="text-red-500">*</span>
                  </span>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Fit selection">
                    {availableFits.map((fit) => {
                      const active = selectedFit === fit;
                      return (
                        <button
                          key={fit}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`swap-fit-${fit}`}
                          onClick={() => setSelectedFit(fit)}
                          className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition ${
                            active
                              ? 'bg-[rgb(82,94,62)] text-white border-[rgb(82,94,62)] shadow-sm'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {formatGenderFitLabel(fit)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="swap-have-size"
                    className="block text-xs font-extrabold text-slate-700 mb-1.5"
                  >
                    Size You Currently Have <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="swap-have-size"
                    data-testid="swap-have-size"
                    value={haveSize}
                    onChange={(e) => setHaveSize(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)] font-semibold text-slate-900"
                  >
                    <option value="">Select size you have...</option>
                    {sizesForSelectedFit.map((s) => (
                      <option key={s.fullSize} value={s.fullSize}>
                        {s.fullSize}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="swap-want-size"
                    className="block text-xs font-extrabold text-slate-700 mb-1.5"
                  >
                    Size You Want Instead <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="swap-want-size"
                    data-testid="swap-want-size"
                    value={wantSize}
                    onChange={(e) => setWantSize(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)] font-semibold text-slate-900"
                  >
                    <option value="">Select size you want...</option>
                    {sizesForSelectedFit.map((s) => (
                      <option
                        key={s.fullSize}
                        value={s.fullSize}
                        disabled={s.fullSize === haveSize}
                      >
                        {s.fullSize}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="swap-notes"
                  className="block text-xs font-extrabold text-slate-700 mb-1.5"
                >
                  Short Note <span className="text-slate-400 font-semibold">(Optional)</span>
                </label>
                <input
                  id="swap-notes"
                  data-testid="swap-notes"
                  type="text"
                  maxLength={240}
                  placeholder="e.g. Unworn with tags, usually at Tuesday runs"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)] text-slate-900"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  aria-live="polite"
                  data-testid="swap-form-error"
                  className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-4 py-3 rounded-xl flex items-center gap-2"
                >
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-500">
                  No email or phone is collected — matches are paired here so you can coordinate at
                  club runs or on WhatsApp.
                </p>
                <button
                  type="submit"
                  data-testid="swap-submit-button"
                  disabled={submitting}
                  className="bg-[rgb(82,94,62)] hover:bg-[rgb(68,78,50)] disabled:opacity-60 text-white text-sm font-extrabold px-6 py-3 rounded-xl shadow-sm transition inline-flex items-center justify-center gap-2 shrink-0"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <ArrowLeftRight size={16} />
                      <span>Post Swap Request</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Filter Bar */}
        {filterProductOptions.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700">
              <Filter size={15} className="text-[rgb(82,94,62)]" />
              <span>Filter by Kit Item:</span>
            </div>
            <select
              aria-label="Filter swaps by kit item"
              data-testid="swaps-product-filter"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[rgb(155,165,130)]"
            >
              <option value="all">All Kit Items</option>
              {filterProductOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Confirmed Matches Section */}
        <section data-testid="confirmed-matches-section" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                <Users size={20} className="text-emerald-700" />
                <span>Confirmed Matches ({filteredMatches.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                These swaps are ready to go! Follow the handoff steps below and coordinate in the
                club WhatsApp group.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 flex justify-center">
              <Loader2 size={24} className="animate-spin text-[rgb(82,94,62)]" />
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
              <Users size={32} className="text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No confirmed swap matches yet</p>
              <p className="text-xs text-slate-500 mt-1">
                As soon as 2 or 3 open swaps form a matching loop, the confirmed swap group will
                appear right here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredMatches.map((match) => (
                <article
                  key={match.id}
                  data-testid={`confirmed-match-card-${match.id}`}
                  className="bg-white rounded-3xl border-2 border-emerald-200 shadow-sm p-5 sm:p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            {match.cycleLength}-Way Swap
                          </span>
                          <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            {formatGenderFitLabel(match.genderFit)}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {match.productName}
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {formatShortDate(match.createdAt)}
                      </span>
                    </div>

                    {/* Explicit Handoff Steps */}
                    <ol className="space-y-2">
                      {match.transfers.map((step, idx) => (
                        <li
                          key={`${match.id}-step-${idx}`}
                          className="bg-emerald-50/70 border border-emerald-100 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="w-5 h-5 rounded-full bg-emerald-700 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-extrabold text-slate-900">
                              {step.fromMemberName}
                            </span>
                            <span className="text-slate-600">gives</span>
                            <span className="bg-white border border-emerald-200 text-emerald-900 font-black px-2 py-0.5 rounded-lg text-xs">
                              {step.size}
                            </span>
                            <ArrowRight size={14} className="text-emerald-700 shrink-0" />
                            <span className="font-extrabold text-slate-900">
                              {step.toMemberName}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ol>

                    {match.participantNotes && match.participantNotes.length > 0 && (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                          <MessageSquare size={11} />
                          <span>Member Notes</span>
                        </div>
                        {match.participantNotes.map((pn) => (
                          <p key={pn.swapId} className="text-xs text-slate-600">
                            <strong className="text-slate-800">{pn.memberName}:</strong> {pn.notes}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Everyone gets their requested size!
                    </span>
                    <button
                      type="button"
                      data-testid={`copy-whatsapp-${match.id}`}
                      onClick={() => handleCopyWhatsApp(match)}
                      className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white transition shrink-0"
                    >
                      {copiedMatchId === match.id ? (
                        <>
                          <Check size={14} className="text-emerald-400" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={14} />
                          <span>Copy for WhatsApp</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Open Swaps Waiting for a Match Section */}
        <section data-testid="open-swaps-section" className="space-y-4">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
              <ArrowLeftRight size={20} className="text-[rgb(82,94,62)]" />
              <span>Open Swaps Waiting for a Match ({filteredOpenSwaps.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              See someone who has the size you need? Add your swap above to automatically trigger a
              match!
            </p>
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 flex justify-center">
              <Loader2 size={24} className="animate-spin text-[rgb(82,94,62)]" />
            </div>
          ) : filteredOpenSwaps.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
              <ArrowLeftRight size={32} className="text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No open swaps right now</p>
              <p className="text-xs text-slate-500 mt-1">
                Be the first to list a kit item above if you need a different size.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredOpenSwaps.map((swap) => (
                <article
                  key={swap.id}
                  data-testid={`open-swap-card-${swap.id}`}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {swap.memberName}
                        </h3>
                        <p className="text-xs font-semibold text-slate-500">
                          {swap.productName}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                        {formatGenderFitLabel(swap.genderFit)}
                      </span>
                    </div>

                    <div className="bg-[rgb(242,245,236)] border border-[rgb(215,223,198)] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-[10px] uppercase font-bold text-slate-500">
                          Has
                        </span>
                        <span className="text-xs sm:text-sm font-black text-slate-900">
                          {swap.haveSize}
                        </span>
                      </div>
                      <ArrowRight size={16} className="text-[rgb(82,94,62)] shrink-0" />
                      <div className="text-right">
                        <span className="block text-[10px] uppercase font-bold text-slate-500">
                          Wants
                        </span>
                        <span className="text-xs sm:text-sm font-black text-[rgb(82,94,62)]">
                          {swap.wantSize}
                        </span>
                      </div>
                    </div>

                    {swap.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                        &ldquo;{swap.notes}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    <span>Open &amp; waiting</span>
                    <span>{formatShortDate(swap.createdAt)}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <StoreFooter />
    </div>
  );
}
