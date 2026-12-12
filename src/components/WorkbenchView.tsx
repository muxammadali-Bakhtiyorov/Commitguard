import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCircle2, Copy, Lock, PenLine, ShieldAlert, Unlock } from 'lucide-react';
import type {
  ChannelId,
  DraftResponsePayload,
  GoldenScenario,
  SlopMetrics,
} from '../shared/types.ts';

interface WorkbenchViewProps {
  scenarios: GoldenScenario[];
  selectedScenarioId: string | null;
  onSelectScenario: (scenario: GoldenScenario) => void;
  onClearScenario: () => void;
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  onClearScenario,
}) => {
  const [channel, setChannel] = useState<ChannelId>('email');
  const [showExamples, setShowExamples] = useState(true);
  const clientInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [threadContext, setThreadContext] = useState<string>(
    scenarios[0]?.threadContext ?? ''
  );
  const [userIntent, setUserIntent] = useState<string>(
    scenarios[0]?.userIntent ?? ''
  );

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
  const [approvedText, setApprovedText] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedScenarioId) return;
    const found = scenarios.find((s) => s.id === selectedScenarioId);
    if (found) {
      setChannel(found.channel);
      setThreadContext(found.threadContext);
      setUserIntent(found.userIntent);
      setDraftResult(null);
      setEditableReply('');
      setLiveSlopMetrics(null);
      setApprovedText(null);
      setErrorMsg(null);
      setCopied(false);
    }
  }, [selectedScenarioId, scenarios]);

  function handleWriteYourOwn() {
    setShowExamples(false);
    onClearScenario();
    setThreadContext('');
    setUserIntent('');
    setDraftResult(null);
    setEditableReply('');
    setLiveSlopMetrics(null);
    setApprovedText(null);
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
    setApprovedText(null);
    setCopied(false);

    try {
      const response = await fetch('/api/v1/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          mode: 'strict',
          tone: 'warm-firm',
          threadContext,
          userIntent,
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
    setApprovedText(null);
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
    handleEditReply(draftResult.contradiction_check.safe_replacement);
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
      const response = await fetch('/api/v1/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draft_id: draftResult.draft_id,
          manager_signer: managerName.trim() || undefined,
          edited_reply: editableReply,
          override_contradiction: contradictionResolved,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not approve reply.');
      }

      const finalText = data.auditEntry?.final_reply || editableReply;
      setApprovedText(finalText);
      await navigator.clipboard?.writeText(finalText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setIsApproving(false);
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
    <div className="mx-auto max-w-5xl px-6 py-8">
      {/* Simple Header + Channel Picker */}
      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Write a safe reply
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Get a short, natural reply checked against your prices, deadlines, and refund rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {!showExamples && (
            <button
              type="button"
              onClick={() => setShowExamples(true)}
              className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              Show examples
            </button>
          )}

          <div
            role="group"
            aria-label="Reply format"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
          >
            <button
              type="button"
              onClick={() => setChannel('email')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                channel === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Email
            </button>
            <button
              type="button"
              onClick={() => setChannel('message')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                channel === 'message'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Quick Message
            </button>
          </div>
        </div>
      </div>

      {/* Smoothly Dismissible Examples Row */}
      <AnimatePresence initial={false}>
        {showExamples && (
          <motion.div
            key="examples-strip"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Try an example:</span>
              {scenarios.map((sc) => (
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

            <button
              type="button"
              onClick={handleWriteYourOwn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Write your own</span>
            </button>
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
          <div>
            <label
              htmlFor="client-msg"
              className="mb-1.5 block text-sm font-semibold text-slate-900"
            >
              What did the client say?
            </label>
            <textarea
              ref={clientInputRef}
              id="client-msg"
              rows={5}
              value={threadContext}
              onChange={(e) => setThreadContext(e.target.value)}
              placeholder="Paste their email or client message (optional)..."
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
              id="your-intent"
              rows={3}
              value={userIntent}
              onChange={(e) => setUserIntent(e.target.value)}
              placeholder="Example: Tell them Tuesday works, or +35% rush fee for Friday."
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
            {isDrafting ? 'Checking your rules...' : 'Write Safe Reply'}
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
                Your reply will appear here
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                We remove robotic AI phrasing and block accidental price or deadline promises that break your rules.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Plain-English Rule Warning */}
              {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-red-900">
                          <ShieldAlert className="h-4 w-4 text-red-600" aria-hidden="true" />
                          <span>Blocked: Breaks your rules</span>
                        </div>
                        <p className="text-xs leading-relaxed text-red-800">
                          {draftResult.contradiction_check.explanation}
                        </p>
                      </div>
                      {draftResult.contradiction_check.safe_replacement && (
                        <button
                          type="button"
                          onClick={handleUseSafeVersion}
                          className="shrink-0 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800"
                        >
                          Fix using my rules
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* Draft Editor */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="draft-output"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Suggested {channel === 'message' ? 'message' : 'email'}
                  </label>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {metrics?.wordCount ?? 0} words ·{' '}
                    {hasSlopHits ? 'Contains AI buzzwords' : 'No robotic filler'}
                  </span>
                </div>
                <textarea
                  id="draft-output"
                  rows={6}
                  value={editableReply}
                  onChange={(e) => handleEditReply(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              {/* Simple Promise Checklist */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  {canUnlockReply ? (
                    <Unlock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
                  )}
                  <span>
                    {draftResult.proposed_commitments.length > 0
                      ? 'Confirm promises before copying'
                      : 'Ready to send'}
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
                      placeholder="Manager name approving this rate/term..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setManagerName('Elena Vance')}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Approve as Elena
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-xs text-slate-500">
                    {!contradictionResolved
                      ? 'Fix the rule conflict above first'
                      : !allPromisesChecked
                        ? 'Check every promise above to unlock Copy'
                        : needsManager && !managerName.trim()
                          ? 'Enter manager approval name to unlock'
                          : 'Verified against your rules'}
                  </span>

                  <button
                    type="button"
                    disabled={!canUnlockReply || isApproving}
                    onClick={handleConfirmAndCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isApproving ? 'Confirming...' : 'Confirm & Copy Reply'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {approvedText && (
                <p className="text-xs font-medium text-emerald-700">
                  Reply approved and copied to your clipboard.
                </p>
              )}
            </div>
          )}
        </section>
      </motion.div>
    </div>
  );
};
