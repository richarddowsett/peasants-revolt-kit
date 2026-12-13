'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bold,
  CheckCircle2,
  Columns2,
  Edit3,
  Eye,
  Heading2,
  History,
  Italic,
  Link2,
  List,
  Loader2,
  Mail,
  Search,
  Send,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import {
  applyRecipientPersonalization,
  ClubEventWithStats,
  EventBroadcastEmailPreview,
  EventBroadcastEmailRecord,
  EventEmailRecipient,
  formatRecipientGreetingName,
  RECIPIENT_NAME_PLACEHOLDER,
  SendEventBroadcastEmailResponse,
} from '@/domain/models/ClubEvent';
import {
  fetchEventBroadcastEmails,
  fetchEventBroadcastRecipients,
  fetchEvents,
  previewEventBroadcastEmail,
  sendEventBroadcastEmail,
} from '@/lib/api';
import { isUnauthorizedError, notifyAdminUnauthorized } from '@/lib/adminSession';
import MarkdownPreview from './MarkdownPreview';

type WizardStep = 'compose' | 'preview' | 'recipients' | 'sent';
type MarkdownEditorMode = 'write' | 'preview' | 'split';

interface EventBulkEmailComposerProps {
  initialEventId?: string | null;
}

export default function EventBulkEmailComposer({
  initialEventId,
}: EventBulkEmailComposerProps) {
  const confirmDialogTitleId = useId();
  const subjectInputId = useId();
  const replyToInputId = useId();
  const includeDetailsInputId = useId();
  const bodyTextareaId = useId();

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);

  const [events, setEvents] = useState<ClubEventWithStats[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId || '');
  const [recipients, setRecipients] = useState<EventEmailRecipient[]>([]);
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [sentHistory, setSentHistory] = useState<EventBroadcastEmailRecord[]>([]);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingEventData, setLoadingEventData] = useState(false);

  // Wizard & Draft State
  const [step, setStep] = useState<WizardStep>('compose');
  const [subject, setSubject] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [includeEventDetails, setIncludeEventDetails] = useState(true);
  const [markdownBody, setMarkdownBody] = useState('');
  const [editorMode, setEditorMode] = useState<MarkdownEditorMode>('write');
  const [preview, setPreview] = useState<EventBroadcastEmailPreview | null>(null);
  const [recipientSearch, setRecipientSearch] = useState('');

  // Async Action States
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSendResult, setLastSendResult] =
    useState<SendEventBroadcastEmailResponse | null>(null);

  const loadDataForEvent = async (eventId: string, resetSelections: boolean) => {
    if (!eventId) {
      setRecipients([]);
      setSelectedEmails(new Set());
      setSentHistory([]);
      return;
    }

    setLoadingEventData(true);
    try {
      const [recipientList, historyList] = await Promise.all([
        fetchEventBroadcastRecipients(eventId),
        fetchEventBroadcastEmails(eventId),
      ]);
      const safeRecipients: EventEmailRecipient[] = Array.isArray(recipientList)
        ? recipientList
        : [];
      const safeHistory: EventBroadcastEmailRecord[] = Array.isArray(historyList)
        ? historyList
        : [];

      setRecipients(safeRecipients);
      setSentHistory(safeHistory);

      if (resetSelections) {
        setSelectedEmails(new Set(safeRecipients.map((r) => r.email)));
      }
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        notifyAdminUnauthorized();
        return;
      }
      setErrorMessage(
        (err as Error).message || 'Failed to load event recipients and email history.'
      );
    } finally {
      setLoadingEventData(false);
    }
  };

  useEffect(() => {
    let active = true;

    const init = async () => {
      setLoadingInitial(true);
      setErrorMessage(null);
      try {
        const list: ClubEventWithStats[] = await fetchEvents(true);
        if (!active) return;
        const safeEvents = Array.isArray(list) ? list : [];
        setEvents(safeEvents);

        const resolvedEventId =
          initialEventId && safeEvents.some((e) => e.event.id === initialEventId)
            ? initialEventId
            : safeEvents[0]?.event.id || '';

        setSelectedEventId(resolvedEventId);
        if (resolvedEventId) {
          await loadDataForEvent(resolvedEventId, true);
        }
      } catch (err: unknown) {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          notifyAdminUnauthorized();
          return;
        }
        setErrorMessage((err as Error).message || 'Failed to load club events.');
      } finally {
        if (active) {
          setLoadingInitial(false);
        }
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [initialEventId]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.event.id === selectedEventId)?.event || null,
    [events, selectedEventId]
  );

  const filteredRecipients = useMemo(() => {
    const query = recipientSearch.trim().toLowerCase();
    if (!query) return recipients;
    return recipients.filter(
      (r) =>
        r.email.toLowerCase().includes(query) ||
        r.attendeeNames.some((name) => name.toLowerCase().includes(query))
    );
  }, [recipients, recipientSearch]);

  // Sample attendee name used to preview the {{name}} placeholder before sending
  const sampleRecipientName = useMemo(() => {
    const firstSelected = recipients.find((r) => selectedEmails.has(r.email));
    const sample = firstSelected || recipients[0];
    return sample ? formatRecipientGreetingName(sample.attendeeNames) : 'Jane Runner';
  }, [recipients, selectedEmails]);

  const hasNamePlaceholder = /\{\{\s*name\s*\}\}/i.test(`${subject}\n${markdownBody}`);
  const personalizedMarkdownPreview = applyRecipientPersonalization(
    markdownBody,
    sampleRecipientName
  );

  const handleEventSwitch = async (nextEventId: string) => {
    setSelectedEventId(nextEventId);
    setStep('compose');
    setEditorMode('write');
    setPreview(null);
    setLastSendResult(null);
    setErrorMessage(null);
    setRecipientSearch('');

    if (typeof window !== 'undefined' && nextEventId) {
      const url = new URL(window.location.href);
      url.searchParams.set('eventId', nextEventId);
      window.history.replaceState({}, '', url.toString());
    }

    await loadDataForEvent(nextEventId, true);
  };

  const applyMarkdownFormatting = (
    type: 'heading' | 'bold' | 'italic' | 'list' | 'link' | 'name'
  ) => {
    const textarea = textareaRef.current;
    const start = textarea ? textarea.selectionStart : markdownBody.length;
    const end = textarea ? textarea.selectionEnd : markdownBody.length;
    const selectedText = markdownBody.slice(start, end);

    let replacement = '';
    let selectionOffsetStart = 0;
    let selectionOffsetEnd = 0;

    switch (type) {
      case 'heading': {
        const text = selectedText || 'Section Heading';
        const needsLeadingNewline = start > 0 && markdownBody[start - 1] !== '\n';
        const prefix = `${needsLeadingNewline ? '\n' : ''}## `;
        replacement = `${prefix}${text}`;
        selectionOffsetStart = prefix.length;
        selectionOffsetEnd = prefix.length + text.length;
        break;
      }
      case 'bold': {
        const text = selectedText || 'bold text';
        replacement = `**${text}**`;
        selectionOffsetStart = 2;
        selectionOffsetEnd = 2 + text.length;
        break;
      }
      case 'italic': {
        const text = selectedText || 'italic text';
        replacement = `*${text}*`;
        selectionOffsetStart = 1;
        selectionOffsetEnd = 1 + text.length;
        break;
      }
      case 'list': {
        const text = selectedText || 'List item';
        const needsLeadingNewline = start > 0 && markdownBody[start - 1] !== '\n';
        const prefix = `${needsLeadingNewline ? '\n' : ''}- `;
        replacement = `${prefix}${text}`;
        selectionOffsetStart = prefix.length;
        selectionOffsetEnd = prefix.length + text.length;
        break;
      }
      case 'link': {
        const text = selectedText || 'link text';
        replacement = `[${text}](https://)`;
        selectionOffsetStart = text.length + 3;
        selectionOffsetEnd = replacement.length - 1;
        break;
      }
      case 'name': {
        replacement = RECIPIENT_NAME_PLACEHOLDER;
        selectionOffsetStart = replacement.length;
        selectionOffsetEnd = replacement.length;
        break;
      }
    }

    const nextBody =
      markdownBody.slice(0, start) + replacement + markdownBody.slice(end);
    setMarkdownBody(nextBody);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(
          start + selectionOffsetStart,
          start + selectionOffsetEnd
        );
      }
    });
  };

  const handleContinueToPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;

    setErrorMessage(null);
    setGeneratingPreview(true);
    try {
      const generated = await previewEventBroadcastEmail(selectedEventId, {
        subject: subject.trim(),
        markdownBody,
        includeEventDetails,
        ...(replyTo.trim() ? { replyTo: replyTo.trim() } : {}),
        sampleRecipientName,
      });
      setPreview(generated);
      setStep('preview');
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        notifyAdminUnauthorized();
        return;
      }
      setErrorMessage((err as Error).message || 'Failed to generate email preview.');
    } finally {
      setGeneratingPreview(false);
    }
  };

  const handleToggleRecipient = (email: string) => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (next.has(email)) {
        next.delete(email);
      } else {
        next.add(email);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedEmails(new Set(recipients.map((r) => r.email)));
  };

  const handleDeselectAll = () => {
    setSelectedEmails(new Set());
  };

  const openSendConfirmationDialog = () => {
    if (selectedEmails.size === 0 || sendingEmail) return;
    setErrorMessage(null);
    const dialog = confirmDialogRef.current;
    if (dialog && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  };

  const closeSendConfirmationDialog = () => {
    const dialog = confirmDialogRef.current;
    if (dialog && dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  };

  const handleConfirmAndSend = async () => {
    if (!selectedEventId || selectedEmails.size === 0 || sendingEmail) return;

    closeSendConfirmationDialog();
    setSendingEmail(true);
    setErrorMessage(null);

    try {
      const response = await sendEventBroadcastEmail(selectedEventId, {
        subject: subject.trim(),
        markdownBody,
        includeEventDetails,
        ...(replyTo.trim() ? { replyTo: replyTo.trim() } : {}),
        recipientEmails: Array.from(selectedEmails),
      });

      setLastSendResult(response);
      const updatedHistory = await fetchEventBroadcastEmails(selectedEventId).catch(
        () => null
      );
      if (Array.isArray(updatedHistory)) {
        setSentHistory(updatedHistory);
      } else {
        setSentHistory((prev) => [response.record, ...prev]);
      }
      setStep('sent');
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        notifyAdminUnauthorized();
        return;
      }
      setErrorMessage((err as Error).message || 'Failed to send bulk email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleStartNewEmail = () => {
    setSubject('');
    setMarkdownBody('');
    setEditorMode('write');
    setReplyTo('');
    setIncludeEventDetails(true);
    setPreview(null);
    setLastSendResult(null);
    setErrorMessage(null);
    setRecipientSearch('');
    setSelectedEmails(new Set(recipients.map((r) => r.email)));
    setStep('compose');
  };

  const backHref = selectedEventId
    ? `/admin/events?eventId=${encodeURIComponent(selectedEventId)}`
    : '/admin/events';

  if (loadingInitial) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-10 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#525e3e] mx-auto mb-3" />
        <p className="text-sm font-bold text-slate-600">
          Loading event bulk email composer...
        </p>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-slate-700">
          No club events have been created yet.
        </p>
        <Link
          href="/admin/events"
          className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-[#525e3e] text-white text-xs font-extrabold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Manage Events</span>
        </Link>
      </div>
    );
  }

  const stepsMeta: Array<{ id: Exclude<WizardStep, 'sent'>; num: number; label: string }> = [
    { id: 'compose', num: 1, label: 'Compose Message' },
    { id: 'preview', num: 2, label: 'Preview Branded Email' },
    { id: 'recipients', num: 3, label: 'Recipients & Send' },
  ];

  const currentStepIndex =
    step === 'compose' ? 0 : step === 'preview' ? 1 : step === 'recipients' ? 2 : 3;

  return (
    <div className="space-y-8">
      {/* Top Navigation & Event Picker Card */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <Link
              href={backHref}
              className="inline-flex items-center space-x-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Events &amp; Tickets</span>
            </Link>
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#f2f5ec] text-[#525e3e] flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-slate-900">
                  Send Bulk Event Email
                </h1>
                <p className="text-xs text-slate-500">
                  Compose in Markdown, preview with the club header, and send each ticket holder
                  their own individual email.
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-[240px]">
            <label
              htmlFor="bulk-email-event-selector"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1"
            >
              Target Event
            </label>
            <select
              id="bulk-email-event-selector"
              value={selectedEventId}
              onChange={(e) => handleEventSwitch(e.target.value)}
              disabled={sendingEmail || generatingPreview}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
            >
              {events.map((item) => (
                <option key={item.event.id} value={item.event.id}>
                  {item.event.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Selected Event Quick Summary & Step Progress Indicator */}
        {selectedEvent && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50 rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center space-x-3">
              <img
                src={selectedEvent.logoUrl?.trim() ? selectedEvent.logoUrl : '/logo.png'}
                alt={selectedEvent.title}
                className="w-11 h-11 rounded-full border border-slate-200 bg-white p-1 object-contain flex-shrink-0"
              />
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  {selectedEvent.title}
                </div>
                <div className="text-xs text-slate-500">
                  {new Date(selectedEvent.startDate).toLocaleDateString('en-GB', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}{' '}
                  &bull; {selectedEvent.address}
                </div>
              </div>
            </div>

            <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 self-start md:self-auto">
              <Users className="w-4 h-4 text-[#525e3e]" />
              <span>
                {loadingEventData
                  ? 'Loading recipients...'
                  : `${recipients.length} confirmed ticket ${
                      recipients.length === 1 ? 'holder' : 'holders'
                    }`}
              </span>
            </div>
          </div>
        )}

        {/* 3-Step Progress Bar */}
        <ol
          aria-label="Bulk email steps"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {stepsMeta.map((s, idx) => {
            const isActive = idx === currentStepIndex;
            const isCompleted = idx < currentStepIndex;
            return (
              <li
                key={s.id}
                className={`flex items-center space-x-3 px-4 py-3 rounded-2xl border text-xs font-extrabold transition-all ${
                  isActive
                    ? 'border-[#525e3e] bg-[#f2f5ec] text-[#525e3e]'
                    : isCompleted
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-400'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black flex-shrink-0 ${
                    isActive
                      ? 'bg-[#525e3e] text-white'
                      : isCompleted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {isCompleted ? '✓' : s.num}
                </span>
                <span>{s.label}</span>
              </li>
            );
          })}
        </ol>

        {errorMessage && (
          <div
            role="alert"
            data-testid="bulk-email-error"
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start space-x-3"
          >
            <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-extrabold text-red-900 text-xs uppercase tracking-wider">
                Action Required
              </p>
              <p className="text-xs text-red-700 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* =========================================================
           STEP 1: COMPOSE EMAIL (SUBJECT & MARKDOWN BODY)
           ========================================================= */}
        {step === 'compose' && (
          <form
            data-testid="bulk-email-compose-step"
            onSubmit={handleContinueToPreview}
            className="space-y-5 pt-2"
          >
            {!loadingEventData && recipients.length === 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start space-x-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <span>
                  This event currently has <strong>0 confirmed ticket holders</strong>. You
                  can still compose and preview the formatted email, and send once tickets
                  are confirmed.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor={subjectInputId}
                  className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                >
                  Email Subject *
                </label>
                <input
                  id={subjectInputId}
                  data-testid="bulk-email-subject-input"
                  type="text"
                  required
                  maxLength={200}
                  placeholder={
                    selectedEvent
                      ? `e.g. Important details for ${selectedEvent.title}`
                      : 'Enter email subject...'
                  }
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
                />
              </div>

              <div>
                <label
                  htmlFor={replyToInputId}
                  className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                >
                  Reply-To Email (Optional)
                </label>
                <input
                  id={replyToInputId}
                  data-testid="bulk-email-reply-to-input"
                  type="email"
                  placeholder="Defaults to event sender address"
                  value={replyTo}
                  onChange={(e) => setReplyTo(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
                />
              </div>

              <div className="flex items-end">
                <label
                  htmlFor={includeDetailsInputId}
                  className="w-full flex items-center space-x-2.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer select-none"
                >
                  <input
                    id={includeDetailsInputId}
                    data-testid="bulk-email-include-details-checkbox"
                    type="checkbox"
                    checked={includeEventDetails}
                    onChange={(e) => setIncludeEventDetails(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#525e3e] focus:ring-[#525e3e]"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    Include Event Date &amp; Venue summary card
                  </span>
                </label>
              </div>
            </div>

            <div>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 mb-2">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor={bodyTextareaId}
                    className="block text-xs font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Email Body (Markdown) *
                  </label>

                  {/* Write / Preview / Split View Tabs */}
                  <div
                    role="tablist"
                    aria-label="Markdown editor view"
                    className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorMode === 'write'}
                      data-testid="markdown-tab-write"
                      onClick={() => setEditorMode('write')}
                      className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-extrabold transition ${
                        editorMode === 'write'
                          ? 'bg-white text-[#525e3e] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Write</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorMode === 'preview'}
                      data-testid="markdown-tab-preview"
                      onClick={() => setEditorMode('preview')}
                      className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-extrabold transition ${
                        editorMode === 'preview'
                          ? 'bg-white text-[#525e3e] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorMode === 'split'}
                      data-testid="markdown-tab-split"
                      onClick={() => setEditorMode('split')}
                      className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-extrabold transition ${
                        editorMode === 'split'
                          ? 'bg-white text-[#525e3e] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>Split</span>
                    </button>
                  </div>
                </div>

                {/* Quick Markdown Formatting Toolbar (shown in Write & Split modes) */}
                {editorMode !== 'preview' && (
                  <div
                    role="toolbar"
                    aria-label="Markdown formatting"
                    className="inline-flex flex-wrap items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1"
                  >
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormatting('heading')}
                      aria-label="Insert Heading"
                      title="Heading (## )"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold transition"
                    >
                      <Heading2 className="w-3.5 h-3.5" />
                      <span>Heading</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormatting('bold')}
                      aria-label="Insert Bold"
                      title="Bold (**text**)"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold transition"
                    >
                      <Bold className="w-3.5 h-3.5" />
                      <span>Bold</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormatting('italic')}
                      aria-label="Insert Italic"
                      title="Italic (*text*)"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold transition"
                    >
                      <Italic className="w-3.5 h-3.5" />
                      <span>Italic</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormatting('list')}
                      aria-label="Insert Bullet List"
                      title="Bullet List (- item)"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold transition"
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormatting('link')}
                      aria-label="Insert Link"
                      title="Link ([text](https://...))"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-white text-slate-700 text-xs font-bold transition"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Link</span>
                    </button>
                    <button
                      type="button"
                      data-testid="markdown-insert-name-btn"
                      onClick={() => applyMarkdownFormatting('name')}
                      aria-label="Insert recipient name placeholder"
                      title="Insert {{name}} — replaced with each recipient's ticket name"
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#f2f5ec] hover:bg-white text-[#525e3e] text-xs font-extrabold transition"
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>{'{{name}}'}</span>
                    </button>
                  </div>
                )}
              </div>

              {editorMode === 'write' ? (
                <textarea
                  id={bodyTextareaId}
                  ref={textareaRef}
                  data-testid="bulk-email-body-textarea"
                  required
                  rows={11}
                  placeholder={`Hi everyone,\n\nWe're looking forward to seeing you! Here are a few key details:\n\n- **Arrival:** Please arrive 15 minutes early with your QR ticket ready\n- **Dress code:** Club kit or festive gear\n\nSee you there,\n**Peasants Revolt Running Club**`}
                  value={markdownBody}
                  onChange={(e) => setMarkdownBody(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-slate-300 bg-white text-sm font-mono leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
                />
              ) : editorMode === 'preview' ? (
                <MarkdownPreview
                  markdown={personalizedMarkdownPreview}
                  data-testid="markdown-text-preview"
                  emptyPlaceholder="Nothing to preview yet — switch to Write to enter your Markdown message."
                  className="min-h-[268px]"
                />
              ) : (
                <div
                  data-testid="markdown-split-container"
                  className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
                >
                  <textarea
                    id={bodyTextareaId}
                    ref={textareaRef}
                    data-testid="bulk-email-body-textarea"
                    required
                    rows={11}
                    placeholder={`Hi everyone,\n\nWe're looking forward to seeing you! Here are a few key details:\n\n- **Arrival:** Please arrive 15 minutes early with your QR ticket ready\n- **Dress code:** Club kit or festive gear\n\nSee you there,\n**Peasants Revolt Running Club**`}
                    value={markdownBody}
                    onChange={(e) => setMarkdownBody(e.target.value)}
                    className="w-full h-full min-h-[268px] px-4 py-3 rounded-2xl border border-slate-300 bg-white text-sm font-mono leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
                  />
                  <MarkdownPreview
                    markdown={personalizedMarkdownPreview}
                    data-testid="markdown-text-preview"
                    emptyPlaceholder="Live Markdown preview will appear here as you type..."
                    className="min-h-[268px] h-full"
                  />
                </div>
              )}

              {editorMode !== 'write' && hasNamePlaceholder && (
                <p
                  data-testid="name-placeholder-preview-note"
                  className="text-[11px] text-[#525e3e] font-semibold mt-1.5"
                >
                  Previewing <code>{'{{name}}'}</code> as &ldquo;{sampleRecipientName}&rdquo; —
                  each recipient sees their own ticket name.
                </p>
              )}

              <p className="text-[11px] text-slate-500 mt-1.5">
                Supports GitHub-Flavored Markdown: <code>**bold**</code>,{' '}
                <code>*italic*</code>, <code>## headings</code>, <code>- bullet lists</code>,{' '}
                <code>&gt; quotes</code>, <code>[links](https://...)</code>, tables, and{' '}
                <code>![alt](https://...)</code> images. Raw HTML is sanitized. Use{' '}
                <code>{'{{name}}'}</code> in the subject or body to personalise each email with
                the recipient&apos;s ticket name.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                data-testid="bulk-email-preview-btn"
                disabled={generatingPreview || !subject.trim() || !markdownBody.trim()}
                className="inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-[#525e3e] hover:bg-[#414b31] disabled:opacity-50 text-white font-extrabold text-sm shadow-sm transition-all"
              >
                {generatingPreview ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Rendering Preview...</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Preview Branded Email</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* =========================================================
           STEP 2: FULL EMAIL PREVIEW WITH CLUB HEADER
           ========================================================= */}
        {step === 'preview' && preview && (
          <div data-testid="bulk-email-preview-step" className="space-y-6 pt-2">
            {/* Envelope Metadata Summary */}
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span className="font-extrabold uppercase text-slate-500 w-24">From:</span>
                <span className="font-mono font-bold text-slate-900">
                  {preview.fromAddress}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span className="font-extrabold uppercase text-slate-500 w-24">To:</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-slate-700">{preview.toAddress}</span>
                  <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase">
                    <ShieldCheck className="w-3 h-3" />
                    <span>One Private Email Per Recipient</span>
                  </span>
                </div>
              </div>
              {preview.replyTo && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span className="font-extrabold uppercase text-slate-500 w-24">
                    Reply-To:
                  </span>
                  <span className="font-mono text-slate-800">{preview.replyTo}</span>
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span className="font-extrabold uppercase text-slate-500 w-24">
                  Subject:
                </span>
                <span className="font-extrabold text-sm text-slate-900">
                  {preview.subject}
                </span>
              </div>
              {hasNamePlaceholder && (
                <p
                  data-testid="preview-name-sample-note"
                  className="text-[11px] text-[#525e3e] font-semibold pt-1"
                >
                  Showing <code>{'{{name}}'}</code> as &ldquo;{sampleRecipientName}&rdquo; —
                  each recipient sees their own ticket name.
                </p>
              )}
            </div>

            {/* Sandboxed Full Branded Email Preview */}
            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-100 shadow-inner">
              <div className="bg-slate-800 text-slate-200 px-4 py-2.5 text-xs font-bold flex items-center justify-between">
                <span>Full Email Preview (with Club Header &amp; Footer)</span>
                <span className="text-[11px] text-slate-400">Sandboxed HTML Render</span>
              </div>
              <iframe
                data-testid="bulk-email-preview-iframe"
                title="Branded Club Email Preview"
                sandbox=""
                srcDoc={preview.html}
                className="w-full h-[580px] bg-[#f8fafc] border-0 block"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <button
                type="button"
                data-testid="bulk-email-back-to-compose-btn"
                onClick={() => {
                  setErrorMessage(null);
                  setStep('compose');
                }}
                className="inline-flex items-center justify-center space-x-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-sm"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Edit Message</span>
              </button>

              <button
                type="button"
                data-testid="bulk-email-confirm-format-btn"
                onClick={() => {
                  setErrorMessage(null);
                  setStep('recipients');
                }}
                className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl bg-[#525e3e] hover:bg-[#414b31] text-white font-extrabold text-sm shadow-sm transition-all"
              >
                <span>Confirm Format &amp; Choose Recipients</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* =========================================================
           STEP 3: RECIPIENT SELECTION & INDIVIDUAL SEND
           ========================================================= */}
        {step === 'recipients' && (
          <div data-testid="bulk-email-recipients-step" className="space-y-5 pt-2">
            {/* Individual Delivery Privacy Notice */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start space-x-3">
              <ShieldCheck className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950 space-y-0.5">
                <p className="font-extrabold text-emerald-900">
                  Individual Private Delivery
                </p>
                <p className="text-emerald-800">
                  Each selected ticket holder receives their <strong>own separate email</strong>{' '}
                  addressed only to them, so no attendee&apos;s email address is ever disclosed
                  to anyone else.
                </p>
              </div>
            </div>

            {/* Search & Bulk Selection Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  data-testid="bulk-email-recipient-search"
                  aria-label="Filter recipients by name or email"
                  placeholder="Search by attendee name or email..."
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#9ba582]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="bulk-email-selected-count"
                  className="text-xs font-extrabold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200"
                >
                  {selectedEmails.size} of {recipients.length} selected
                </span>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  disabled={recipients.length === 0 || selectedEmails.size === recipients.length}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  disabled={selectedEmails.size === 0}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* Recipient Checkbox List */}
            {loadingEventData ? (
              <div className="py-12 text-center text-xs font-semibold text-slate-500">
                Loading confirmed ticket holders...
              </div>
            ) : recipients.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                No confirmed ticket holders found for this event yet.
              </div>
            ) : filteredRecipients.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-600">
                No ticket holders match &ldquo;{recipientSearch}&rdquo;.
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200 max-h-[420px] overflow-y-auto bg-white">
                {filteredRecipients.map((recipient) => {
                  const isChecked = selectedEmails.has(recipient.email);
                  return (
                    <label
                      key={recipient.email}
                      data-testid={`recipient-row-${recipient.email}`}
                      className={`flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer transition-colors ${
                        isChecked ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 opacity-70'
                      }`}
                    >
                      <div className="flex items-center space-x-3.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleRecipient(recipient.email)}
                          className="w-4 h-4 rounded border-slate-300 text-[#525e3e] focus:ring-[#525e3e] flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate font-mono">
                            {recipient.email}
                          </div>
                          {recipient.attendeeNames.length > 0 && (
                            <div className="text-xs text-slate-500 truncate">
                              {recipient.attendeeNames.join(', ')}
                            </div>
                          )}
                        </div>
                      </div>

                      {recipient.ticketCount > 1 && (
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#f2f5ec] text-[#525e3e] border border-[#d5dec2] flex-shrink-0">
                          {recipient.ticketCount} tickets
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <button
                type="button"
                data-testid="bulk-email-back-to-preview-btn"
                disabled={sendingEmail}
                onClick={() => {
                  setErrorMessage(null);
                  setStep('preview');
                }}
                className="inline-flex items-center justify-center space-x-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-sm"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Email Preview</span>
              </button>

              <button
                type="button"
                data-testid="bulk-email-open-confirm-btn"
                disabled={selectedEmails.size === 0 || sendingEmail}
                onClick={openSendConfirmationDialog}
                className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl bg-[#525e3e] hover:bg-[#414b31] disabled:opacity-50 text-white font-extrabold text-sm shadow-sm transition-all"
              >
                {sendingEmail ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending Individual Emails...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>
                      Send {selectedEmails.size} Individual{' '}
                      {selectedEmails.size === 1 ? 'Email' : 'Emails'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* =========================================================
           STEP 4: SENT CONFIRMATION SUMMARY
           ========================================================= */}
        {step === 'sent' && lastSendResult && (
          <div
            data-testid="bulk-email-sent-step"
            className={`rounded-2xl border p-6 sm:p-8 text-center space-y-4 ${
              lastSendResult.delivery.status === 'sent'
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-amber-200 bg-amber-50'
            }`}
          >
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                lastSendResult.delivery.status === 'sent'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {lastSendResult.delivery.status === 'sent' ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <AlertTriangle className="w-7 h-7" />
              )}
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">
                {lastSendResult.delivery.status === 'sent'
                  ? 'Individual Emails Sent!'
                  : 'Emails Partially Delivered'}
              </h2>
              <p className="text-sm text-slate-700">
                <strong>&ldquo;{lastSendResult.record.subject}&rdquo;</strong> was sent as an
                individual email to{' '}
                <strong>
                  {lastSendResult.delivery.sentCount}{' '}
                  {lastSendResult.delivery.sentCount === 1
                    ? 'ticket holder'
                    : 'ticket holders'}
                </strong>
                .
              </p>
              {lastSendResult.delivery.failureReason && (
                <p className="text-xs text-amber-800 font-semibold pt-1">
                  Note: {lastSendResult.delivery.failureReason}
                </p>
              )}
            </div>

            {lastSendResult.delivery.failedRecipients &&
              lastSendResult.delivery.failedRecipients.length > 0 && (
                <div
                  data-testid="bulk-email-failed-recipients"
                  className="text-left rounded-2xl border border-amber-300 bg-white p-4 space-y-2"
                >
                  <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                    Not delivered ({lastSendResult.delivery.failedRecipients.length})
                  </p>
                  <ul className="space-y-1.5">
                    {lastSendResult.delivery.failedRecipients.map((failed) => (
                      <li
                        key={failed.email}
                        className="text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5"
                      >
                        <span className="font-mono font-bold text-slate-900">
                          {failed.email}
                        </span>
                        <span className="text-amber-800">{failed.reason}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-slate-500">
                    These addresses are shown here only and are not saved to the email history.
                  </p>
                </div>
              )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleStartNewEmail}
                className="px-5 py-2.5 rounded-xl bg-[#525e3e] hover:bg-[#414b31] text-white text-xs font-extrabold shadow-sm"
              >
                Compose Another Email
              </button>
              <Link
                href={backHref}
                className="px-5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
              >
                Return to Events &amp; Tickets
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================
         READ-ONLY SENT EMAILS HISTORY FOR THIS EVENT
         ========================================================= */}
      <div
        data-testid="bulk-email-history-section"
        className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center space-x-2.5">
            <History className="w-5 h-5 text-[#525e3e]" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Sent Emails History{selectedEvent ? ` — ${selectedEvent.title}` : ''}
              </h2>
              <p className="text-xs text-slate-500">
                Audit log of past event announcements (stores recipient counts only, no
                attendee email PII).
              </p>
            </div>
          </div>
          <span className="text-xs font-extrabold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
            {sentHistory.length} {sentHistory.length === 1 ? 'email' : 'emails'}
          </span>
        </div>

        {loadingEventData ? (
          <p className="text-xs text-slate-500 py-4">Loading sent email history...</p>
        ) : sentHistory.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No bulk emails have been sent for this event yet.
          </p>
        ) : (
          <div className="space-y-3">
            {sentHistory.map((item) => (
              <details
                key={item.id}
                data-testid={`sent-email-history-item-${item.id}`}
                className="group rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <summary className="cursor-pointer list-none flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900">
                        {item.subject}
                      </span>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                          item.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {item.status === 'sent' ? 'Sent' : 'Partially Sent'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Sent{' '}
                      {new Date(item.sentAt).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      &bull; {item.recipientCount} individual{' '}
                      {item.recipientCount === 1 ? 'email' : 'emails'} delivered
                      {item.failedCount ? ` • ${item.failedCount} failed` : ''}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#525e3e] group-open:underline">
                    View Message
                  </span>
                </summary>

                <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
                  <div className="text-[11px] text-slate-500 font-mono">
                    From: {item.fromEmail}
                    {item.replyTo ? ` • Reply-To: ${item.replyTo}` : ''}
                  </div>
                  <MarkdownPreview
                    markdown={item.markdownBody}
                    data-testid={`sent-email-history-preview-${item.id}`}
                    className="p-3.5 text-sm"
                  />
                </div>
              </details>
            ))}
          </div>
        )}
      </div>

      {/* Native Modal Confirmation Dialog (follows modern-web-guidance <dialog> best practices) */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby={confirmDialogTitleId}
        data-testid="bulk-email-confirm-dialog"
        className="rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl max-w-md w-[calc(100%-2rem)] backdrop:bg-slate-900/60"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#f2f5ec] text-[#525e3e] flex items-center justify-center flex-shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <h1
              id={confirmDialogTitleId}
              className="text-lg font-extrabold text-slate-900"
            >
              Send {selectedEmails.size} Individual{' '}
              {selectedEmails.size === 1 ? 'Email' : 'Emails'}?
            </h1>
          </div>

          <div className="text-xs text-slate-600 space-y-2 bg-slate-50 rounded-2xl border border-slate-200 p-4">
            <div>
              <span className="font-bold text-slate-500 uppercase block text-[10px]">
                Event
              </span>
              <span className="font-extrabold text-slate-900">
                {selectedEvent?.title}
              </span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase block text-[10px]">
                Subject
              </span>
              <span className="font-bold text-slate-900">{subject.trim()}</span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase block text-[10px]">
                Recipients (1 email each)
              </span>
              <span className="font-extrabold text-[#525e3e]">
                {selectedEmails.size} confirmed ticket{' '}
                {selectedEmails.size === 1 ? 'holder' : 'holders'}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Each selected ticket holder receives their own separate email addressed only to
            them, so no attendee sees anyone else&apos;s email address.
          </p>

          <form method="dialog" className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="submit"
              value="cancel"
              autoFocus
              className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="bulk-email-confirm-send-btn"
              onClick={handleConfirmAndSend}
              className="px-5 py-2.5 rounded-xl bg-[#525e3e] hover:bg-[#414b31] text-white text-xs font-extrabold shadow-sm"
            >
              Confirm &amp; Send Now
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
