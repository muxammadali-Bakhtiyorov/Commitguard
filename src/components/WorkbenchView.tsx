import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Inbox,
  Info,
  Lock,
  Mail,
  MessageSquare,
  PenLine,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Star,
  Unlock,
  X,
} from 'lucide-react';
import { saveUserApprovalRecord } from '../lib/firestoreStore.ts';
import {
  createGmailDraft,
  GmailAuthError,
  listInboxMessages,
  sendGmailReply,
  type GmailMessageItem,
} from '../lib/gmailClient.ts';
import type {
  ChannelId,
  DraftResponsePayload,
  GoldenScenario,
  PmTask,
  PolicyDocument,
  SlopMetrics,
} from '../shared/types.ts';

type InboxFilter = 'all' | 'high' | 'unread' | 'starred';
type InboxSort = 'priority' | 'newest';
type QuickPlatform = 'WhatsApp / Telegram' | 'SMS / Text' | 'Social / DM';

interface WorkbenchViewProps {
  workspaceMode: ChannelId;
  user: User;
  gmailAccessToken: string | null;
  onConnectGmail: () => Promise<void>;
  onTokenExpired: () => void;
  policies: PolicyDocument[];
  tasks: PmTask[];
  scenarios: GoldenScenario[];
  selectedScenarioId: string | null;
  onSelectScenario: (scenario: GoldenScenario) => void;
  onClearScenario: () => void;
}

interface PendingGmailAction {
  mode: 'send' | 'draft';
  to: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  workspaceMode,
  user,
  gmailAccessToken,
  onConnectGmail,
  onTokenExpired,
  policies,
  tasks,
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  onClearScenario,
}) => {
  const isEmailMode = workspaceMode === 'email';

  const [showInbox, setShowInbox] = useState(true);
  const [showExamples, setShowExamples] = useState(false);
  const [quickPlatform, setQuickPlatform] = useState<QuickPlatform>('WhatsApp / Telegram');

  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [inboxSort, setInboxSort] = useState<InboxSort>('priority');

  const clientInputRef = useRef<HTMLTextAreaElement | null>(null);
  const intentInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [inboxMessages, setInboxMessages] = useState<GmailMessageItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [inboxSearch, setInboxSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<GmailMessageItem | null>(null);

  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');

  const [threadContext, setThreadContext] = useState<string>('');
  const [userIntent, setUserIntent] = useState<string>('');

  const [isDrafting, setIsDrafting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draftResult, setDraftResult] = useState<DraftResponsePayload | null>(null);

  const [editableReply, setEditableReply] = useState<string>('');
  const [liveSlopMetrics, setLiveSlopMetrics] = useState<SlopMetrics | null>(null);
  const [checkedPromises, setCheckedPromises] = useState<Record<string, boolean>>({});
  const [contradictionResolved, setContradictionResolved] = useState(false);
  const [managerName, setManagerName] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [pendingGmailAction, setPendingGmailAction] = useState<PendingGmailAction | null>(null);
  const [isExecutingGmail, setIsExecutingGmail] = useState(false);
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [forceShowReply, setForceShowReply] = useState(false);

  // Reset transient draft output when switching cleanly between Email Replies and Quick Messages
  useEffect(() => {
    setDraftResult(null);
    setEditableReply('');
    setLiveSlopMetrics(null);
    setErrorMsg(null);
    setActionNotice(null);
    setCopied(false);
    setAlertModalOpen(false);
    setForceShowReply(false);
    setShowExamples(false);
    if (workspaceMode === 'email') {
      setShowInbox(true);
    } else {
      setSelectedEmail(null);
    }
  }, [workspaceMode]);

  const fetchInbox = useCallback(
    async (queryText = '') => {
      if (!gmailAccessToken) return;
      setInboxLoading(true);
      setInboxError(null);
      try {
        const items = await listInboxMessages(gmailAccessToken, queryText, 18);
        setInboxMessages(items);
      } catch (err) {
        if (err instanceof GmailAuthError) {
          onTokenExpired();
          setInboxError(err.message);
        } else {
          setInboxError(err instanceof Error ? err.message : 'Could not load Gmail inbox.');
        }
      } finally {
        setInboxLoading(false);
      }
    },
    [gmailAccessToken, onTokenExpired]
  );

  useEffect(() => {
    if (isEmailMode && gmailAccessToken) {
      void fetchInbox();
    } else if (!gmailAccessToken) {
      setInboxMessages([]);
    }
  }, [isEmailMode, gmailAccessToken, fetchInbox]);

  useEffect(() => {
    if (!selectedScenarioId) return;
    const found = scenarios.find((s) => s.id === selectedScenarioId);
    if (found) {
      setSelectedEmail(null);
      setRecipientEmail('');
      setEmailSubject(found.title);
      setThreadContext(found.threadContext);
      setUserIntent(found.userIntent);
      setDraftResult(null);
      setEditableReply('');
      setLiveSlopMetrics(null);
      setActionNotice(null);
      setErrorMsg(null);
      setCopied(false);
    }
  }, [selectedScenarioId, scenarios]);

  const filteredSortedInbox = useMemo(() => {
    const filtered = inboxMessages.filter((msg) => {
      if (inboxFilter === 'high') return msg.priority === 'high';
      if (inboxFilter === 'unread') return msg.unread;
      if (inboxFilter === 'starred') return msg.starred || msg.important;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (inboxSort === 'priority') {
        if (b.priorityScore !== a.priorityScore) {
          return b.priorityScore - a.priorityScore;
        }
      }
      return b.internalDateMs - a.internalDateMs;
    });
  }, [inboxMessages, inboxFilter, inboxSort]);

  const filterCounts = useMemo(
    () => ({
      all: inboxMessages.length,
      high: inboxMessages.filter((m) => m.priority === 'high').length,
      unread: inboxMessages.filter((m) => m.unread).length,
      starred: inboxMessages.filter((m) => m.starred || m.important).length,
    }),
    [inboxMessages]
  );

  const visibleScenarios = useMemo(() => {
    const matching = scenarios.filter((s) => s.channel === workspaceMode);
    return matching.length > 0 ? matching : scenarios;
  }, [scenarios, workspaceMode]);

  function handleSelectInboxEmail(msg: GmailMessageItem) {
    onClearScenario();
    setSelectedEmail(msg);
    setRecipientEmail(msg.replyToEmail);
    setEmailSubject(msg.subject);
    setThreadContext(
      `From: ${msg.from}\nSubject: ${msg.subject}\n\n${msg.bodyText || msg.snippet}`
    );
    setUserIntent('');
    setDraftResult(null);
    setEditableReply('');
    setLiveSlopMetrics(null);
    setActionNotice(null);
    setErrorMsg(null);
    setCopied(false);
    setTimeout(() => {
      intentInputRef.current?.focus();
    }, 140);
  }

  function handleWriteYourOwn() {
    setShowInbox(false);
    setShowExamples(false);
    onClearScenario();
    setSelectedEmail(null);
    setRecipientEmail('');
    setEmailSubject('');
    setThreadContext('');
    setUserIntent('');
    setDraftResult(null);
    setEditableReply('');
    setLiveSlopMetrics(null);
    setActionNotice(null);
    setErrorMsg(null);
    setCopied(false);
    setTimeout(() => {
      clientInputRef.current?.focus();
    }, 180);
  }

  async function handleGenerate(e?: React.FormEvent) {
    e?.preventDefault();
    if (!userIntent.trim()) {
      setErrorMsg('Type what you want to reply first.');
      return;
    }

    setIsDrafting(true);
    setErrorMsg(null);
    setActionNotice(null);
    setCopied(false);

    const effectiveThread = isEmailMode
      ? threadContext
      : `[Platform: ${quickPlatform}]\n${threadContext}`.trim();

    try {
      const response = await fetch('/api/v1/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: workspaceMode,
          mode: 'strict',
          tone: isEmailMode ? 'warm-firm' : 'direct',
          threadContext: effectiveThread,
          userIntent,
          userId: user.uid,
          policies,
          tasks,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not draft reply.');
      }

      const payload = data as DraftResponsePayload;
      setDraftResult(payload);
      setEditableReply(payload.assembled_reply);
      setLiveSlopMetrics(payload.slop_metrics);
      setContradictionResolved(payload.contradiction_check.verdict !== 'CONTRADICTION');
      setAlertModalOpen(false);
      setForceShowReply(false);

      const initialChecks: Record<string, boolean> = {};
      for (const item of payload.proposed_commitments) {
        initialChecks[item.id] = false;
      }
      setCheckedPromises(initialChecks);
      setManagerName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Server connection failed.');
    } finally {
      setIsDrafting(false);
    }
  }

  async function handleEditReply(nextText: string) {
    setEditableReply(nextText);
    setActionNotice(null);
    setCopied(false);
    try {
      const response = await fetch('/api/v1/slop-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: nextText }),
      });
      if (response.ok) {
        const data = (await response.json()) as { metrics: SlopMetrics };
        setLiveSlopMetrics(data.metrics);
      }
    } catch {
      // Ignore transient check errors while typing
    }
  }

  function handleUseSafeVersion() {
    if (!draftResult?.contradiction_check.safe_replacement) return;
    void handleEditReply(draftResult.contradiction_check.safe_replacement);
    setContradictionResolved(true);
  }

  const needsManager = useMemo(() => {
    if (!draftResult) return false;
    return draftResult.proposed_commitments.some((c) => c.requires_manager_signoff);
  }, [draftResult]);

  const allPromisesChecked = useMemo(() => {
    if (!draftResult) return false;
    if (draftResult.proposed_commitments.length === 0) return true;
    return draftResult.proposed_commitments.every((c) => checkedPromises[c.id]);
  }, [draftResult, checkedPromises]);

  const canUnlockReply = useMemo(() => {
    if (!draftResult || !editableReply.trim()) return false;
    if (!contradictionResolved) return false;
    if (!allPromisesChecked) return false;
    if (needsManager && !managerName.trim()) return false;
    return true;
  }, [
    draftResult,
    editableReply,
    contradictionResolved,
    allPromisesChecked,
    needsManager,
    managerName,
  ]);

  async function handleConfirmAndCopy() {
    if (!draftResult || !canUnlockReply) return;
    setIsApproving(true);
    setErrorMsg(null);
    try {
      await saveUserApprovalRecord(user.uid, {
        channel: workspaceMode,
        subject: isEmailMode
          ? emailSubject || selectedEmail?.subject || 'Email Reply'
          : `${quickPlatform} Reply`,
        replyText: editableReply,
        managerSigner: managerName.trim() || '',
      });
      await navigator.clipboard?.writeText(editableReply);
      setCopied(true);
      setActionNotice(
        isEmailMode
          ? 'Email reply approved and copied to your clipboard.'
          : 'Message approved and copied to your clipboard.'
      );
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setIsApproving(false);
    }
  }

  function openGmailConfirmation(mode: 'send' | 'draft') {
    if (!canUnlockReply) return;
    const to = (selectedEmail?.replyToEmail || recipientEmail).trim();
    if (!to) {
      setErrorMsg('Enter a recipient email address before sending or saving to Gmail.');
      return;
    }
    const rawSubject = (selectedEmail?.subject || emailSubject || 'Client Reply').trim();
    const formattedSubject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`;
    setErrorMsg(null);
    setPendingGmailAction({
      mode,
      to,
      subject: formattedSubject,
      body: editableReply,
      threadId: selectedEmail?.threadId,
      inReplyTo: selectedEmail?.messageIdHeader,
    });
  }

  async function handleConfirmGmailAction() {
    if (!pendingGmailAction || !gmailAccessToken) return;
    setIsExecutingGmail(true);
    setErrorMsg(null);
    try {
      if (pendingGmailAction.mode === 'send') {
        await sendGmailReply(gmailAccessToken, pendingGmailAction);
        setActionNotice(`Reply sent via Gmail to ${pendingGmailAction.to}.`);
      } else {
        await createGmailDraft(gmailAccessToken, pendingGmailAction);
        setActionNotice(`Draft saved to your Gmail account for ${pendingGmailAction.to}.`);
      }

      await saveUserApprovalRecord(user.uid, {
        channel: 'email',
        subject: pendingGmailAction.subject,
        replyText: pendingGmailAction.body,
        managerSigner: managerName.trim() || '',
      });

      setPendingGmailAction(null);
    } catch (err) {
      setPendingGmailAction(null);
      if (err instanceof GmailAuthError) {
        onTokenExpired();
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gmail action failed.');
      }
    } finally {
      setIsExecutingGmail(false);
    }
  }

  const metrics = liveSlopMetrics ?? draftResult?.slop_metrics ?? null;
  const hasSlopHits =
    metrics &&
    (metrics.tier1Hits.length > 0 ||
      metrics.tier2Hits.length > 0 ||
      metrics.openerHits.length > 0 ||
      metrics.negativeParallelismHits.length > 0);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Mode-Specific Header */}
      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
            {isEmailMode ? (
              <>
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gmail &amp; Business Email Workspace</span>
              </>
            ) : (
              <>
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Messaging &amp; Social DM Generator</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {isEmailMode ? 'Reply to client emails safely' : 'Write crisp quick messages'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isEmailMode
              ? 'Sort your inbox by priority, choose an email, and draft a rule-checked reply you can send through Gmail.'
              : 'Generate short, direct replies under 70 words for WhatsApp, Telegram, SMS, or DMs—checked against your saved rules.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {isEmailMode && (
            <button
              type="button"
              onClick={() => setShowInbox((v) => !v)}
              className="text-xs font-medium text-slate-600 underline-offset-4 hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
            >
              {showInbox ? 'Hide Gmail Inbox' : 'Show Gmail Inbox'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowExamples((v) => !v)}
            className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
          >
            {showExamples ? 'Hide examples' : 'Try an example'}
          </button>

          <button
            type="button"
            onClick={handleWriteYourOwn}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Write your own</span>
          </button>
        </div>
      </div>

      {/* Email Mode Only: Gmail Inbox Picker with Priority Filters & Sorting */}
      <AnimatePresence initial={false}>
        {isEmailMode && showInbox && (
          <motion.section
            key="gmail-inbox-panel"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mb-6 rounded-xl border border-slate-200 bg-white p-5"
          >
            {!gmailAccessToken ? (
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Connect your Gmail inbox (optional)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Connect Gmail to sort your inbox by priority and reply directly, or click &ldquo;Write your own&rdquo; to paste an email manually.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onConnectGmail()}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Connect Gmail Inbox</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Inbox className="h-4 w-4 text-slate-700" aria-hidden="true" />
                      <h2 className="text-sm font-semibold text-slate-900">Gmail Inbox</h2>
                    </div>

                    {/* Balanced 4-tab Importance Filter */}
                    <div
                      role="group"
                      aria-label="Filter emails by importance"
                      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
                    >
                      {(
                        [
                          { id: 'all', label: `All (${filterCounts.all})` },
                          { id: 'high', label: `High Priority (${filterCounts.high})` },
                          { id: 'unread', label: `Unread (${filterCounts.unread})` },
                          { id: 'starred', label: `Starred (${filterCounts.starred})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setInboxFilter(tab.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            inboxFilter === tab.id
                              ? 'bg-white text-slate-950 shadow-xs'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Sort Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setInboxSort((prev) => (prev === 'priority' ? 'newest' : 'priority'))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>
                        Sort: {inboxSort === 'priority' ? 'Priority First' : 'Newest First'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void fetchInbox(inboxSearch);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={inboxSearch}
                          onChange={(e) => setInboxSearch(e.target.value)}
                          placeholder="Search inbox..."
                          className="w-40 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none sm:w-52"
                        />
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Search
                      </button>
                    </form>

                    <button
                      type="button"
                      onClick={() => void fetchInbox(inboxSearch)}
                      disabled={inboxLoading}
                      aria-label="Refresh inbox"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${inboxLoading ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {inboxError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                  >
                    {inboxError}
                  </div>
                )}

                {inboxLoading && inboxMessages.length === 0 ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="h-24 animate-pulse rounded-lg border border-slate-200 bg-slate-50"
                      />
                    ))}
                  </div>
                ) : filteredSortedInbox.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    No emails match this filter.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredSortedInbox.map((msg) => {
                      const active = selectedEmail?.id === msg.id;
                      return (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => handleSelectInboxEmail(msg)}
                          className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-slate-950 bg-slate-950 text-white'
                              : 'border-slate-200 bg-slate-50/60 text-slate-900 hover:border-slate-400 hover:bg-white'
                          }`}
                        >
                          <div className="w-full space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className={`truncate font-semibold ${
                                  active
                                    ? 'text-slate-200'
                                    : msg.unread
                                      ? 'text-blue-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {msg.from.replace(/<[^>]+>/g, '').trim() || msg.replyToEmail}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(msg.starred || msg.important) && (
                                  <Star
                                    className={`h-3 w-3 ${
                                      active ? 'text-amber-300' : 'text-amber-500'
                                    }`}
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-mono text-slate-400">{msg.date}</span>
                              </div>
                            </div>
                            <div
                              className={`truncate text-xs ${
                                msg.unread ? 'font-bold' : 'font-semibold'
                              }`}
                            >
                              {msg.subject}
                            </div>
                            <p
                              className={`line-clamp-2 text-[11px] leading-relaxed ${
                                active ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {msg.snippet}
                            </p>
                            {msg.priority === 'high' && (
                              <div
                                className={`pt-0.5 text-[10px] font-semibold ${
                                  active ? 'text-amber-300' : 'text-amber-700'
                                }`}
                              >
                                High Priority{msg.priorityReason ? ` · ${msg.priorityReason}` : ''}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Quick Messages Mode: Dedicated Platform Selector */}
      {!isEmailMode && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Where are you sending this?</span>
            <div
              role="group"
              aria-label="Target messaging platform"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
            >
              {(['WhatsApp / Telegram', 'SMS / Text', 'Social / DM'] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setQuickPlatform(plat)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    quickPlatform === plat
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {plat}
                </button>
              ))}
            </div>
          </div>
          <span className="text-xs text-slate-500">
            Target length: under 70 words, no greetings fluff
          </span>
        </div>
      )}

      {/* Optional Dismissible Examples Row */}
      <AnimatePresence initial={false}>
        {showExamples && (
          <motion.div
            key="examples-strip"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Example scenarios:</span>
              {visibleScenarios.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSelectScenario(sc)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedScenarioId === sc.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {sc.title}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Two Clean Columns */}
      <motion.div layout className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Input */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          {isEmailMode && selectedEmail ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">
                    Replying to: {selectedEmail.replyToEmail}
                  </div>
                  <div className="truncate text-slate-500">
                    Subject: {selectedEmail.subject}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEmail(null);
                    setRecipientEmail('');
                    setEmailSubject('');
                  }}
                  aria-label="Clear selected email"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {/\b(?:no-?reply|noreply|do-?not-?reply|donotreply|mailer-daemon|notifications?@)/i.test(
                selectedEmail.replyToEmail
              ) && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    Automated no-reply address — usually does not accept or need replies.
                  </span>
                </div>
              )}
            </div>
          ) : (
            isEmailMode &&
            gmailAccessToken && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="to-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Recipient email (for Gmail)
                  </label>
                  <input
                    id="to-email"
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="email-subject"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Subject
                  </label>
                  <input
                    id="email-subject"
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Project schedule update"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            )
          )}

          <div>
            <label
              htmlFor="client-msg"
              className="mb-1.5 block text-sm font-semibold text-slate-900"
            >
              {isEmailMode ? 'What did their email say?' : 'What did they message you?'}
            </label>
            <textarea
              ref={clientInputRef}
              id="client-msg"
              rows={5}
              value={threadContext}
              onChange={(e) => setThreadContext(e.target.value)}
              placeholder={
                isEmailMode
                  ? 'Select an email above or paste their email here...'
                  : `Paste their ${quickPlatform} message here (optional)...`
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="your-intent"
              className="mb-1.5 block text-sm font-semibold text-slate-900"
            >
              What do you want to say?
            </label>
            <textarea
              ref={intentInputRef}
              id="your-intent"
              rows={3}
              value={userIntent}
              onChange={(e) => setUserIntent(e.target.value)}
              placeholder={
                isEmailMode
                  ? 'Example: Tell them Tuesday works, or +35% rush fee for Friday.'
                  : 'Example: Say we cannot waive the rush fee; Tuesday is standard.'
              }
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isDrafting}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDrafting
              ? 'Checking your rules...'
              : isEmailMode
                ? 'Write Safe Email Reply'
                : 'Generate Quick Message'}
          </button>

          {draftResult && draftResult.pii_scrub.maskedCount > 0 && (
            <p className="text-xs text-slate-500">
              Private details hidden automatically ({draftResult.pii_scrub.maskedCount} item
              {draftResult.pii_scrub.maskedCount === 1 ? '' : 's'} masked before AI processing).
            </p>
          )}
        </form>

        {/* Right: Output & Safety Check */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          {!draftResult ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
              <h2 className="text-base font-semibold text-slate-900">
                {isEmailMode ? 'Your email reply will appear here' : 'Your quick message will appear here'}
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                {isEmailMode
                  ? 'We keep emails concise and check every date, rate, and refund term against your saved rules.'
                  : 'We trim robotic phrasing and keep chat replies under 70 words while guarding your prices and dates.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Clickable Alert / Warning Pop-up Card when no reply is needed or something is wrong */}
              {((draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved) ||
                !draftResult.reply_needed ||
                draftResult.user_notice ||
                draftResult.unanswerable_gaps.length > 0) &&
                (() => {
                  const isRuleConflict =
                    draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                    !contradictionResolved;
                  const isWarning =
                    isRuleConflict ||
                    draftResult.user_notice?.kind === 'warning' ||
                    draftResult.unanswerable_gaps.length > 0;

                  const title = isRuleConflict
                    ? 'Warning: Breaks your rules'
                    : draftResult.user_notice?.title ||
                      (draftResult.unanswerable_gaps.length > 0
                        ? 'Action needed: Missing info'
                        : 'No reply needed');

                  const summary = isRuleConflict
                    ? 'This draft conflicts with one of your saved rules.'
                    : draftResult.user_notice?.summary ||
                      'Some requested terms are not covered by your saved rules.';

                  return (
                    <motion.div
                      initial={{ opacity: 0, y: -8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      role="alert"
                    >
                      <button
                        type="button"
                        onClick={() => setAlertModalOpen(true)}
                        className={`group flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left shadow-xs transition-all ${
                          isWarning
                            ? 'border-red-200 bg-red-50 hover:border-red-300 hover:bg-red-100/70'
                            : 'border-amber-200 bg-amber-50 hover:border-amber-300 hover:bg-amber-100/70'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {isWarning ? (
                            <ShieldAlert
                              className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
                              aria-hidden="true"
                            />
                          ) : (
                            <Info
                              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-bold ${
                                isWarning ? 'text-red-950' : 'text-amber-950'
                              }`}
                            >
                              {title}
                            </div>
                            <p
                              className={`mt-0.5 text-xs ${
                                isWarning ? 'text-red-800' : 'text-amber-900'
                              }`}
                            >
                              {summary}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isWarning
                              ? 'bg-red-700 text-white group-hover:bg-red-800'
                              : 'bg-amber-800 text-white group-hover:bg-amber-900'
                          }`}
                        >
                          <span>See full info</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>
                    </motion.div>
                  );
                })()}

              {!draftResult.reply_needed && !forceShowReply ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    No outbound reply created
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Nothing will be sent. Click the notice above to read the full details.
                  </p>
                  <button
                    type="button"
                    onClick={() => setForceShowReply(true)}
                    className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Write a reply anyway
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="draft-output"
                        className="text-sm font-semibold text-slate-900"
                      >
                        {isEmailMode ? 'Suggested email reply' : `Suggested ${quickPlatform} reply`}
                      </label>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {metrics?.wordCount ?? 0} words ·{' '}
                        {hasSlopHits ? 'Contains AI buzzwords' : 'No robotic filler'}
                      </span>
                    </div>
                    <textarea
                      id="draft-output"
                      rows={isEmailMode ? 6 : 4}
                      value={editableReply}
                      onChange={(e) => void handleEditReply(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>

              {/* Promise Checklist & Actions */}
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  {canUnlockReply ? (
                    <Unlock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
                  )}
                  <span>
                    {draftResult.proposed_commitments.length > 0
                      ? 'Confirm promises before sending or copying'
                      : 'Ready to use'}
                  </span>
                </div>

                {draftResult.proposed_commitments.length > 0 && (
                  <div className="space-y-2">
                    {draftResult.proposed_commitments.map((item) => {
                      const checked = Boolean(checkedPromises[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setCheckedPromises((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                            checked
                              ? 'border-emerald-300 bg-emerald-50/60'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-emerald-700 bg-emerald-700 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                            </span>
                            <div className="text-xs text-slate-800">
                              <span className="font-semibold">{item.value}</span>
                              {item.deadline_iso ? ` (${item.deadline_iso})` : ''}
                              <span className="text-slate-500">
                                {' '}
                                · {item.source_doc_id || 'Unverified'}
                              </span>
                            </div>
                          </div>
                          <span className="text-xs font-medium text-slate-500">
                            {checked ? 'Confirmed' : 'Check'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {needsManager && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={managerName}
                      onChange={(e) => setManagerName(e.target.value)}
                      placeholder="Approver name for this rate/term..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setManagerName(user.displayName || user.email || 'Account Owner')
                      }
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Approve as me
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">
                    {!contradictionResolved
                      ? 'Fix the rule conflict above first'
                      : !allPromisesChecked
                        ? 'Check every promise above to unlock'
                        : needsManager && !managerName.trim()
                          ? 'Enter approver name to unlock'
                          : 'Verified against your rules'}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canUnlockReply || isApproving}
                      onClick={() => void handleConfirmAndCopy()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                        isEmailMode && gmailAccessToken
                          ? 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
                          : 'bg-slate-950 text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600'
                      }`}
                    >
                      {copied ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isApproving
                              ? 'Saving...'
                              : isEmailMode
                                ? 'Confirm & Copy'
                                : 'Confirm & Copy Message'}
                          </span>
                        </>
                      )}
                    </button>

                    {isEmailMode && gmailAccessToken && (
                      <>
                        <button
                          type="button"
                          disabled={!canUnlockReply}
                          onClick={() => openGmailConfirmation('draft')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save Gmail Draft</span>
                        </button>

                        <button
                          type="button"
                          disabled={!canUnlockReply}
                          onClick={() => openGmailConfirmation('send')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap shrink-0"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Send via Gmail</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {actionNotice && (
                <p className="text-xs font-medium text-emerald-700">
                  {actionNotice}
                </p>
              )}
                </>
              )}
            </div>
          )}
        </section>
      </motion.div>

      {/* Full Info Pop-up Modal when user clicks Alert / Warning */}
      {alertModalOpen && draftResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="alert-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved ? (
                  <ShieldAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
                ) : (
                  <Info className="h-5 w-5 text-amber-700" aria-hidden="true" />
                )}
                <h2 id="alert-modal-title" className="text-lg font-bold text-slate-950">
                  {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                  !contradictionResolved
                    ? 'Rule Conflict Details'
                    : draftResult.user_notice?.title || 'Notice Details'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                aria-label="Close details"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800">
              {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved && (
                  <>
                    <p className="font-semibold text-red-900">
                      {draftResult.contradiction_check.explanation}
                    </p>
                    {draftResult.contradiction_check.cited_rule && (
                      <p className="text-slate-700">
                        <span className="font-semibold">Rule broken: </span>
                        {draftResult.contradiction_check.cited_rule}
                      </p>
                    )}
                    {draftResult.contradiction_check.offending_span && (
                      <p className="text-slate-700">
                        <span className="font-semibold">Flagged phrasing: </span>
                        &ldquo;{draftResult.contradiction_check.offending_span}&rdquo;
                      </p>
                    )}
                  </>
                )}

              {draftResult.user_notice && (
                <p className="whitespace-pre-wrap text-slate-800">
                  {draftResult.user_notice.details}
                </p>
              )}

              {draftResult.unanswerable_gaps.length > 0 && (
                <div className="border-t border-slate-200 pt-2">
                  <div className="font-semibold text-slate-900">Missing info:</div>
                  <ul className="mt-1 list-disc pl-4 text-slate-700 space-y-1">
                    {draftResult.unanswerable_gaps.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved &&
                draftResult.contradiction_check.safe_replacement && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUseSafeVersion();
                      setAlertModalOpen(false);
                    }}
                    className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    Fix using my rules
                  </button>
                )}

              {!draftResult.reply_needed && !forceShowReply && (
                <button
                  type="button"
                  onClick={() => {
                    setForceShowReply(true);
                    setAlertModalOpen(false);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Write a reply anyway
                </button>
              )}

              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal Before Gmail Send or Draft Creation */}
      {pendingGmailAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 id="gmail-confirm-title" className="text-lg font-bold text-slate-950">
              {pendingGmailAction.mode === 'send'
                ? 'Send this email via Gmail?'
                : 'Save this reply as a Gmail draft?'}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {pendingGmailAction.mode === 'send'
                ? 'Please confirm the recipient, subject, and message below before sending.'
                : 'This will create a new draft in your Gmail account.'}
            </p>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <span className="font-semibold text-slate-700">To: </span>
                <span className="text-slate-900">{pendingGmailAction.to}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Subject: </span>
                <span className="text-slate-900">{pendingGmailAction.subject}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 whitespace-pre-wrap leading-relaxed text-slate-800">
                {pendingGmailAction.body}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isExecutingGmail}
                onClick={() => setPendingGmailAction(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecutingGmail}
                onClick={() => void handleConfirmGmailAction()}
                className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isExecutingGmail
                  ? pendingGmailAction.mode === 'send'
                    ? 'Sending...'
                    : 'Saving Draft...'
                  : pendingGmailAction.mode === 'send'
                    ? 'Confirm & Send'
                    : 'Confirm & Save Draft'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
