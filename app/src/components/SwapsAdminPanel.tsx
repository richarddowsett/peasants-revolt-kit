'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import {
  AdminSwapsBoard,
  formatGenderFitLabel,
  formatMatchForWhatsApp,
  SwapMatch,
} from '@/domain/models/KitSwap';
import {
  completeSwapMatch,
  deleteKitSwap,
  dissolveSwapMatch,
  fetchAdminSwaps,
  recalculateSwapMatches,
} from '@/lib/api';
import { isUnauthorizedError } from '@/lib/adminSession';

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function formatDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SwapsAdminPanel() {
  const [board, setBoard] = useState<AdminSwapsBoard>({
    openSwaps: [],
    confirmedMatches: [],
    completedMatches: [],
    completedSwaps: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedMatchId, setCopiedMatchId] = useState<string | null>(null);

  const loadData = useCallback(async (showSpinner: boolean = true) => {
    if (showSpinner) setLoading(true);
    try {
      const data: AdminSwapsBoard = await fetchAdminSwaps();
      setBoard({
        openSwaps: Array.isArray(data?.openSwaps) ? data.openSwaps : [],
        confirmedMatches: Array.isArray(data?.confirmedMatches) ? data.confirmedMatches : [],
        completedMatches: Array.isArray(data?.completedMatches) ? data.completedMatches : [],
        completedSwaps: Array.isArray(data?.completedSwaps) ? data.completedSwaps : [],
      });
      setError(null);
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) return;
      setError((err as Error).message || 'Failed to load kit swaps.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  const handleCompleteMatch = async (matchId: string) => {
    setBusyKey(`complete-${matchId}`);
    setError(null);
    setFeedback(null);
    try {
      await completeSwapMatch(matchId);
      setFeedback(`Marked swap match ${matchId} as completed.`);
      await loadData(false);
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) return;
      setError((err as Error).message || 'Failed to complete swap match.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDissolveMatch = async (matchId: string) => {
    if (
      !window.confirm(
        'Dissolve this confirmed match and return its participants to Open Swaps? (Matches will not automatically recalculate until another swap is added or you click Recalculate Matches.)'
      )
    ) {
      return;
    }

    setBusyKey(`dissolve-${matchId}`);
    setError(null);
    setFeedback(null);
    try {
      const res = await dissolveSwapMatch(matchId);
      setFeedback(
        `Dissolved match ${matchId} and returned ${res.reopenedSwaps?.length ?? 0} listing(s) to Open Swaps.`
      );
      await loadData(false);
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) return;
      setError((err as Error).message || 'Failed to dissolve swap match.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSwap = async (swapId: string, memberName: string) => {
    if (!window.confirm(`Delete ${memberName}'s swap request?`)) {
      return;
    }

    setBusyKey(`delete-${swapId}`);
    setError(null);
    setFeedback(null);
    try {
      const res = await deleteKitSwap(swapId);
      setFeedback(
        res.dissolvedMatchId
          ? `Deleted ${memberName}'s swap and dissolved match ${res.dissolvedMatchId}.`
          : `Deleted ${memberName}'s swap request.`
      );
      await loadData(false);
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) return;
      setError((err as Error).message || 'Failed to delete swap request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRecalculate = async () => {
    if (
      !window.confirm(
        'Recalculate all active swap matches? This will re-optimise all Open and Confirmed swaps (Completed swaps are untouched).'
      )
    ) {
      return;
    }

    setBusyKey('recalculate');
    setError(null);
    setFeedback(null);
    try {
      const res = await recalculateSwapMatches();
      setFeedback(
        `Recalculated matches: ${res.matchCount} confirmed match(es) covering ${res.totalMatchedSwaps} swap(s), with ${res.openSwaps.length} remaining open.`
      );
      await loadData(false);
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) return;
      setError((err as Error).message || 'Failed to recalculate swap matches.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyWhatsApp = async (match: SwapMatch) => {
    const ok = await copyText(formatMatchForWhatsApp(match));
    if (ok) {
      setCopiedMatchId(match.id);
      setTimeout(() => {
        setCopiedMatchId((prev) => (prev === match.id ? null : prev));
      }, 2500);
    }
  };

  return (
    <div data-testid="swaps-admin-panel" className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">Manage Kit Swaps</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Matches confirm automatically when open swaps complete a 2-way or 3-way cycle. Mark
            completed swaps, dissolve pairs, or force a fresh recalculation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/swaps"
            target="_blank"
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3.5 py-2.5 rounded-xl transition inline-flex items-center gap-1.5"
          >
            <ExternalLink size={14} />
            <span>Open Public Board</span>
          </Link>

          <button
            type="button"
            onClick={() => loadData(false)}
            disabled={loading || busyKey !== null}
            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold px-3.5 py-2.5 rounded-xl transition inline-flex items-center gap-1.5"
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            data-testid="admin-recalculate-swaps-button"
            onClick={handleRecalculate}
            disabled={loading || busyKey !== null}
            className="bg-[rgb(82,94,62)] hover:bg-[rgb(68,78,50)] disabled:opacity-60 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow-sm transition inline-flex items-center gap-1.5"
          >
            {busyKey === 'recalculate' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ArrowLeftRight size={14} />
            )}
            <span>Recalculate Matches</span>
          </button>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Confirmed Matches
          </div>
          <div
            data-testid="admin-confirmed-matches-count"
            className="text-2xl font-black text-emerald-700 mt-1"
          >
            {board.confirmedMatches.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Open Swaps
          </div>
          <div
            data-testid="admin-open-swaps-count"
            className="text-2xl font-black text-slate-900 mt-1"
          >
            {board.openSwaps.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Completed Matches
          </div>
          <div
            data-testid="admin-completed-matches-count"
            className="text-2xl font-black text-slate-500 mt-1"
          >
            {board.completedMatches.length}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          data-testid="admin-swaps-feedback"
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl px-4 py-3 text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          data-testid="admin-swaps-error"
          role="alert"
          aria-live="polite"
          className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-xs font-bold flex items-center gap-2"
        >
          <AlertCircle size={16} className="text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 flex justify-center">
          <Loader2 size={24} className="animate-spin text-[rgb(82,94,62)]" />
        </div>
      ) : (
        <>
          {/* Confirmed Matches */}
          <section className="space-y-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Users size={18} className="text-emerald-700" />
              <span>Confirmed Matches ({board.confirmedMatches.length})</span>
            </h3>

            {board.confirmedMatches.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                No confirmed swap matches waiting for handoff.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {board.confirmedMatches.map((match) => (
                  <div
                    key={match.id}
                    data-testid={`admin-match-card-${match.id}`}
                    className="bg-white rounded-2xl border-2 border-emerald-200 p-5 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              {match.cycleLength}-Way Swap
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {formatGenderFitLabel(match.genderFit)}
                            </span>
                          </div>
                          <h4 className="font-extrabold text-sm text-slate-900">
                            {match.productName}
                          </h4>
                          <span className="text-[11px] font-mono text-slate-400">
                            {match.id} • {formatDateTime(match.createdAt)}
                          </span>
                        </div>
                      </div>

                      <ol className="space-y-1.5">
                        {match.transfers.map((step, idx) => (
                          <li
                            key={`${match.id}-t-${idx}`}
                            className="bg-emerald-50/70 border border-emerald-100 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-black text-emerald-800">{idx + 1}.</span>
                              <span className="font-extrabold text-slate-900">
                                {step.fromMemberName}
                              </span>
                              <span className="text-slate-600">gives</span>
                              <span className="font-black text-emerald-900 bg-white border border-emerald-200 px-1.5 py-0.5 rounded">
                                {step.size}
                              </span>
                              <ArrowRight size={13} className="text-emerald-700" />
                              <span className="font-extrabold text-slate-900">
                                {step.toMemberName}
                              </span>
                            </div>

                            <button
                              type="button"
                              title={`Remove ${step.fromMemberName}'s listing`}
                              data-testid={`admin-delete-swap-${step.fromSwapId}`}
                              onClick={() => handleDeleteSwap(step.fromSwapId, step.fromMemberName)}
                              disabled={busyKey !== null}
                              className="text-slate-400 hover:text-red-600 p-1 rounded-lg hover:bg-red-50 transition shrink-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          </li>
                        ))}
                      </ol>

                      {match.participantNotes && match.participantNotes.length > 0 && (
                        <div className="bg-slate-50 rounded-xl p-2.5 text-xs text-slate-600 space-y-1">
                          {match.participantNotes.map((pn) => (
                            <p key={pn.swapId}>
                              <strong className="text-slate-800">{pn.memberName}:</strong>{' '}
                              {pn.notes}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid={`admin-complete-match-${match.id}`}
                        onClick={() => handleCompleteMatch(match.id)}
                        disabled={busyKey !== null}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 size={14} />
                        <span>Mark Completed</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`admin-dissolve-match-${match.id}`}
                        onClick={() => handleDissolveMatch(match.id)}
                        disabled={busyKey !== null}
                        className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-60 text-xs font-bold px-3 py-2 rounded-xl transition inline-flex items-center gap-1.5"
                      >
                        <Undo2 size={14} />
                        <span>Dissolve Match</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyWhatsApp(match)}
                        className="ml-auto bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl transition inline-flex items-center gap-1.5"
                      >
                        {copiedMatchId === match.id ? (
                          <>
                            <Check size={13} className="text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} />
                            <span>WhatsApp</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Open Swaps */}
          <section className="space-y-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <ArrowLeftRight size={18} className="text-[rgb(82,94,62)]" />
              <span>Open Swaps ({board.openSwaps.length})</span>
            </h3>

            {board.openSwaps.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                No unmatched open swap requests.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="divide-y divide-slate-100">
                  {board.openSwaps.map((swap) => (
                    <div
                      key={swap.id}
                      data-testid={`admin-open-swap-${swap.id}`}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">
                            {swap.memberName}
                          </span>
                          <span className="text-xs font-semibold text-slate-600">
                            {swap.productName}
                          </span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {formatGenderFitLabel(swap.genderFit)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="bg-slate-100 text-slate-800 font-bold px-2 py-0.5 rounded">
                            Has: {swap.haveSize}
                          </span>
                          <ArrowRight size={13} className="text-slate-400" />
                          <span className="bg-[rgb(242,245,236)] text-[rgb(82,94,62)] font-bold px-2 py-0.5 rounded">
                            Wants: {swap.wantSize}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {swap.id} • {formatDateTime(swap.createdAt)}
                          </span>
                        </div>
                        {swap.notes && (
                          <p className="text-xs text-slate-500 italic">&ldquo;{swap.notes}&rdquo;</p>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid={`admin-delete-swap-${swap.id}`}
                        onClick={() => handleDeleteSwap(swap.id, swap.memberName)}
                        disabled={busyKey !== null}
                        className="self-start sm:self-center bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 disabled:opacity-60 text-xs font-bold px-3 py-1.5 rounded-xl transition inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Completed History */}
          <section className="space-y-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <CheckCircle2 size={18} className="text-slate-500" />
              <span>Completed History ({board.completedMatches.length})</span>
            </h3>

            {board.completedMatches.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                No completed swaps recorded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {board.completedMatches.map((match) => (
                  <div
                    key={match.id}
                    data-testid={`admin-completed-match-${match.id}`}
                    className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 mr-1.5">
                          Completed • {match.cycleLength}-Way
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                          {formatGenderFitLabel(match.genderFit)}
                        </span>
                        <h4 className="font-extrabold text-sm text-slate-800 mt-1">
                          {match.productName}
                        </h4>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(match.completedAt || match.updatedAt)}
                      </span>
                    </div>

                    <ul className="space-y-1 text-xs text-slate-600">
                      {match.transfers.map((step, idx) => (
                        <li key={`${match.id}-c-${idx}`}>
                          {idx + 1}. <strong>{step.fromMemberName}</strong> gave{' '}
                          <strong>{step.size}</strong> → <strong>{step.toMemberName}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
