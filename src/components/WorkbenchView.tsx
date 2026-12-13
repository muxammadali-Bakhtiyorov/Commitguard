import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  FolderPlus,
  Inbox,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Package,
  PenLine,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
import { tr, useI18n } from '../lib/i18n.tsx';
import { runDeterministicSlopGate } from '../shared/slopGate.ts';
import type {
  BusinessProfile,
  ChannelId,
  DraftResponsePayload,
  GoldenScenario,
  PmTask,
  PolicyDocument,
  ProductItem,
  ProjectStatus,
  SlopMetrics,
} from '../shared/types.ts';
import type { ActiveTab } from './TopBar.tsx';

type InboxFilter = 'all' | 'high' | 'unread' | 'starred';
type InboxSort = 'priority' | 'newest';
type QuickPlatformId = 'whatsapp' | 'sms' | 'social';

interface WorkbenchViewProps {
  workspaceMode: ChannelId;
  user: User;
  gmailAccessToken: string | null;
  gmailLinked: boolean;
  onConnectGmail: () => Promise<void>;
  onTokenExpired: () => void;
  businessProfile: BusinessProfile;
  policies: PolicyDocument[];
  tasks: PmTask[];
  products: ProductItem[];
  scenarios: GoldenScenario[];
  selectedScenarioId: string | null;
  onSelectScenario: (scenario: GoldenScenario) => void;
  onClearScenario: () => void;
  onAddProject: (input: Partial<PmTask>) => Promise<PmTask>;
  onNavigateTab: (tab: ActiveTab) => void;
}

interface PendingGmailAction {
  mode: 'send' | 'draft';
  to: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

interface ProjectPromptDraft {
  title: string;
  clientName: string;
  dueDate: string;
  notes: string;
  status: ProjectStatus;
}

type DraftStreamStage = 'pii_context' | 'ai_drafting' | 'guardrail_check';

interface DraftContextStats {
  maskedCount: number;
  rulesCount: number;
  productsCount: number;
  projectsCount: number;
  hasBusinessProfile: boolean;
}

interface StreamingPreviewState {
  text: string;
  wordCount: number;
  replyNeeded: boolean | null;
}

function defaultDueDateIso(days = 7): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  workspaceMode,
  user,
  gmailAccessToken,
  gmailLinked,
  onConnectGmail,
  onTokenExpired,
  businessProfile,
  policies,
  tasks,
  products,
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  onClearScenario,
  onAddProject,
  onNavigateTab,
}) => {
  const { lang } = useI18n();
  const isEmailMode = workspaceMode === 'email';

  const platformOptions: ReadonlyArray<{ id: QuickPlatformId; label: string }> = useMemo(
    () => [
      { id: 'whatsapp', label: 'WhatsApp / Telegram' },
      {
        id: 'sms',
        label: tr(lang, {
          en: 'SMS / Text',
          ru: 'SMS / Сообщения',
          uz: 'SMS / Xabarlar',
        }),
      },
      {
        id: 'social',
        label: tr(lang, {
          en: 'Social / DM',
          ru: 'Соцсети / ЛС',
          uz: 'Ijtimoiy tarmoq / DM',
        }),
      },
    ],
    [lang]
  );

  const [showInbox, setShowInbox] = useState(true);
  const [showExamples, setShowExamples] = useState(false);
  const [quickPlatform, setQuickPlatform] = useState<QuickPlatformId>('whatsapp');

  const quickPlatformLabel =
    platformOptions.find((p) => p.id === quickPlatform)?.label ?? 'WhatsApp / Telegram';

  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [inboxSort, setInboxSort] = useState<InboxSort>('priority');

  const clientInputRef = useRef<HTMLTextAreaElement | null>(null);
  const intentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const replySectionRef = useRef<HTMLElement | null>(null);

  const [inboxMessages, setInboxMessages] = useState<GmailMessageItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [inboxSearch, setInboxSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<GmailMessageItem | null>(null);

  // Batch AI inbox scan state
  const [scannedDrafts, setScannedDrafts] = useState<Record<string, DraftResponsePayload>>({});
  const [isScanningAll, setIsScanningAll] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);

  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');

  const [threadContext, setThreadContext] = useState<string>('');
  const [userIntent, setUserIntent] = useState<string>('');

  const [isDrafting, setIsDrafting] = useState(false);
  const [draftStreamStage, setDraftStreamStage] = useState<DraftStreamStage | null>(null);
  const [draftContextStats, setDraftContextStats] = useState<DraftContextStats | null>(null);
  const [streamingPreview, setStreamingPreview] = useState<StreamingPreviewState | null>(null);
  const draftAbortRef = useRef<AbortController | null>(null);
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

  // Post-reply "Add to Projects?" prompt state
  const [projectPrompt, setProjectPrompt] = useState<ProjectPromptDraft | null>(null);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [projectSavedNotice, setProjectSavedNotice] = useState<string | null>(null);

  const hasBusinessContext = Boolean(
    businessProfile.companyName.trim() ||
      businessProfile.aboutText.trim() ||
      businessProfile.servicesOverview.trim()
  );

  // Reset transient draft UI when switching between Email Replies and Quick Messages
  useEffect(() => {
    draftAbortRef.current?.abort();
    setIsDrafting(false);
    setDraftStreamStage(null);
    setDraftContextStats(null);
    setStreamingPreview(null);
    setDraftResult(null);
    setEditableReply('');
    setLiveSlopMetrics(null);
    setErrorMsg(null);
    setActionNotice(null);
    setCopied(false);
    setAlertModalOpen(false);
    setForceShowReply(false);
    setShowExamples(false);
    setProjectPrompt(null);
    setProjectSavedNotice(null);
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
        const items = await listInboxMessages(gmailAccessToken, queryText, 18, lang);
        setInboxMessages(items);
      } catch (err) {
        if (err instanceof GmailAuthError) {
          onTokenExpired();
          setInboxError(err.message);
        } else {
          setInboxError(
            err instanceof Error
              ? err.message
              : tr(lang, {
                  en: 'Failed to load Gmail inbox.',
                  ru: 'Не удалось загрузить входящие Gmail.',
                  uz: 'Gmail kiruvchi xatlarini yuklab bo‘lmadi.',
                })
          );
        }
      } finally {
        setInboxLoading(false);
      }
    },
    [gmailAccessToken, onTokenExpired, lang]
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
      setAlertModalOpen(false);
      setForceShowReply(false);
      setProjectPrompt(null);
      setProjectSavedNotice(null);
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

  function applyDraftPayload(payload: DraftResponsePayload) {
    setDraftResult(payload);
    setEditableReply(payload.assembled_reply);
    setLiveSlopMetrics(payload.slop_metrics);
    setContradictionResolved(payload.contradiction_check.verdict !== 'CONTRADICTION');
    setAlertModalOpen(false);
    setForceShowReply(false);
    setProjectPrompt(null);
    setProjectSavedNotice(null);

    const initialChecks: Record<string, boolean> = {};
    for (const item of payload.proposed_commitments) {
      initialChecks[item.id] = false;
    }
    setCheckedPromises(initialChecks);
    setManagerName('');
  }

  function handleSelectInboxEmail(msg: GmailMessageItem) {
    onClearScenario();
    setSelectedEmail(msg);
    setRecipientEmail(msg.replyToEmail);
    setEmailSubject(msg.subject);
    setThreadContext(
      `${tr(lang, { en: 'From', ru: 'От', uz: 'Kimdan' })}: ${msg.from}\n${tr(lang, {
        en: 'Subject',
        ru: 'Тема',
        uz: 'Mavzu',
      })}: ${msg.subject}\n\n${msg.bodyText || msg.snippet}`
    );
    setUserIntent('');
    setActionNotice(null);
    setErrorMsg(null);
    setCopied(false);

    const preScanned = scannedDrafts[msg.id];
    const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (isNarrowViewport) {
      setShowInbox(false);
    }

    if (preScanned) {
      applyDraftPayload(preScanned);
      if (isNarrowViewport) {
        requestAnimationFrame(() => {
          replySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    } else {
      setDraftResult(null);
      setEditableReply('');
      setLiveSlopMetrics(null);
      setAlertModalOpen(false);
      setForceShowReply(false);
      setProjectPrompt(null);
      setProjectSavedNotice(null);
      setTimeout(() => {
        intentInputRef.current?.focus();
      }, 140);
    }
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
    setAlertModalOpen(false);
    setForceShowReply(false);
    setProjectPrompt(null);
    setProjectSavedNotice(null);
    setTimeout(() => {
      clientInputRef.current?.focus();
    }, 180);
  }

  async function requestDraftFromServer(params: {
    effectiveThread: string;
    intent: string;
    signal?: AbortSignal;
    batch?: boolean;
  }): Promise<DraftResponsePayload> {
    const response = await fetch('/api/v1/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        channel: workspaceMode,
        mode: 'balanced',
        tone: isEmailMode ? 'warm-firm' : 'direct',
        lang,
        batch: Boolean(params.batch),
        threadContext: params.effectiveThread,
        userIntent: params.intent,
        userId: user.uid,
        businessProfile,
        policies,
        tasks,
        products,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        data.error ||
          tr(lang, {
            en: 'Failed to build a safe reply.',
            ru: 'Не удалось составить безопасный ответ.',
            uz: 'Xavfsiz javob tayyorlab bo‘lmadi.',
          })
      );
    }
    return data as DraftResponsePayload;
  }

  async function requestDraftStreamFromServer(params: {
    effectiveThread: string;
    intent: string;
    signal: AbortSignal;
  }): Promise<DraftResponsePayload> {
    const response = await fetch('/api/v1/draft/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        channel: workspaceMode,
        mode: 'balanced',
        tone: isEmailMode ? 'warm-firm' : 'direct',
        lang,
        threadContext: params.effectiveThread,
        userIntent: params.intent,
        userId: user.uid,
        businessProfile,
        policies,
        tasks,
        products,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(
        (errData as { error?: string }).error ||
          tr(lang, {
            en: 'Failed to build a safe reply.',
            ru: 'Не удалось составить безопасный ответ.',
            uz: 'Xavfsiz javob tayyorlab bo‘lmadi.',
          })
      );
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !response.body) {
      return requestDraftFromServer(params);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalPayload: DraftResponsePayload | null = null;

    const processEventBlock = (rawBlock: string) => {
      const lines = rawBlock.split('\n');
      let eventType = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;

      if (eventType === 'stage') {
        const stage = parsed.stage as DraftStreamStage | undefined;
        if (stage) {
          setDraftStreamStage(stage);
          if (stage === 'pii_context') {
            setDraftContextStats({
              maskedCount: Number(parsed.maskedCount ?? 0),
              rulesCount: Number(parsed.rulesCount ?? 0),
              productsCount: Number(parsed.productsCount ?? 0),
              projectsCount: Number(parsed.projectsCount ?? 0),
              hasBusinessProfile: Boolean(parsed.hasBusinessProfile),
            });
          }
        }
      } else if (eventType === 'preview') {
        setStreamingPreview({
          text: String(parsed.text ?? ''),
          wordCount: Number(parsed.wordCount ?? 0),
          replyNeeded:
            typeof parsed.replyNeeded === 'boolean' ? parsed.replyNeeded : null,
        });
      } else if (eventType === 'done') {
        finalPayload = parsed as unknown as DraftResponsePayload;
      } else if (eventType === 'error') {
        throw new Error(
          String(
            parsed.error ||
              tr(lang, {
                en: 'Failed to build a safe reply.',
                ru: 'Не удалось составить безопасный ответ.',
                uz: 'Xavfsiz javob tayyorlab bo‘lmadi.',
              })
          )
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (block.trim()) {
          processEventBlock(block);
        }
        boundary = buffer.indexOf('\n\n');
      }
    }

    buffer += decoder.decode().replace(/\r\n/g, '\n');
    if (buffer.trim()) {
      processEventBlock(buffer);
    }

    if (finalPayload) {
      return finalPayload;
    }

    return requestDraftFromServer(params);
  }

  async function handleGenerate(e?: React.FormEvent) {
    e?.preventDefault();
    if (!userIntent.trim() && !threadContext.trim()) {
      setErrorMsg(
        tr(lang, {
          en: 'Paste a client question or describe what you want to reply.',
          ru: 'Вставьте вопрос клиента или напишите, что вы хотите ответить.',
          uz: 'Mijoz savolini joylashtiring yoki nima javob berishni xohlayotganingizni yozing.',
        })
      );
      return;
    }

    draftAbortRef.current?.abort();
    const controller = new AbortController();
    draftAbortRef.current = controller;

    setIsDrafting(true);
    setDraftStreamStage('pii_context');
    setDraftContextStats(null);
    setStreamingPreview(null);
    setErrorMsg(null);
    setActionNotice(null);
    setCopied(false);

    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        replySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const platformTag = tr(lang, {
      en: 'Platform',
      ru: 'Площадка',
      uz: 'Platforma',
    });
    const effectiveThread = isEmailMode
      ? threadContext
      : `[${platformTag}: ${quickPlatformLabel}]\n${threadContext}`.trim();

    try {
      const payload = await requestDraftStreamFromServer({
        effectiveThread,
        intent: userIntent,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      applyDraftPayload(payload);
      if (selectedEmail) {
        setScannedDrafts((prev) => ({ ...prev, [selectedEmail.id]: payload }));
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Unable to reach CommitGuard server.',
              ru: 'Не удалось связаться с сервером.',
              uz: 'CommitGuard serveri bilan bog‘lanib bo‘lmadi.',
            })
      );
    } finally {
      if (draftAbortRef.current === controller) {
        setIsDrafting(false);
        setDraftStreamStage(null);
      }
    }
  }

  async function handleScanAllInbox() {
    if (filteredSortedInbox.length === 0 || isScanningAll) return;

    const unScanned = filteredSortedInbox.filter((m) => !scannedDrafts[m.id]).slice(0, 5);
    if (unScanned.length === 0) {
      const alreadyFocus =
        filteredSortedInbox.find((m) => scannedDrafts[m.id]?.reply_needed) ??
        filteredSortedInbox.find((m) => Boolean(scannedDrafts[m.id])) ??
        null;
      if (alreadyFocus) {
        handleSelectInboxEmail(alreadyFocus);
      }
      return;
    }

    setIsScanningAll(true);
    setScanProgress({ done: 0, total: unScanned.length });
    setErrorMsg(null);
    setInboxError(null);

    const results: Record<string, DraftResponsePayload> = { ...scannedDrafts };
    let completedCount = 0;
    let nextIndex = 0;
    let firstScanError: string | null = null;

    const concurrency = Math.min(3, unScanned.length);
    const workers = Array.from({ length: concurrency }, async () => {
      while (nextIndex < unScanned.length) {
        const currentIdx = nextIndex;
        nextIndex += 1;
        const msg = unScanned[currentIdx];

        const msgThread = `${tr(lang, { en: 'From', ru: 'От', uz: 'Kimdan' })}: ${msg.from}\n${tr(
          lang,
          { en: 'Subject', ru: 'Тема', uz: 'Mavzu' }
        )}: ${msg.subject}\n\n${msg.bodyText || msg.snippet}`;

        try {
          const payload = await requestDraftFromServer({
            effectiveThread: msgThread,
            intent: '',
            batch: true,
          });
          results[msg.id] = payload;
          setScannedDrafts((prev) => ({ ...prev, [msg.id]: payload }));
        } catch (err) {
          if (!firstScanError) {
            firstScanError =
              err instanceof Error
                ? err.message
                : tr(lang, {
                    en: 'Failed while scanning inbox.',
                    ru: 'Ошибка при сканировании входящих.',
                    uz: 'Kiruvchi xatlarni skanerlashda xatolik yuz berdi.',
                  });
          }
        } finally {
          completedCount += 1;
          setScanProgress({ done: completedCount, total: unScanned.length });
        }
      }
    });

    await Promise.all(workers);

    if (firstScanError) {
      setErrorMsg(firstScanError);
    }

    const focusMsg =
      unScanned.find((m) => results[m.id]?.reply_needed) ??
      unScanned.find((m) => Boolean(results[m.id])) ??
      null;

    if (focusMsg && results[focusMsg.id]) {
      setSelectedEmail(focusMsg);
      setRecipientEmail(focusMsg.replyToEmail);
      setEmailSubject(focusMsg.subject);
      setThreadContext(
        `${tr(lang, { en: 'From', ru: 'От', uz: 'Kimdan' })}: ${focusMsg.from}\n${tr(lang, {
          en: 'Subject',
          ru: 'Тема',
          uz: 'Mavzu',
        })}: ${focusMsg.subject}\n\n${focusMsg.bodyText || focusMsg.snippet}`
      );
      setUserIntent('');
      applyDraftPayload(results[focusMsg.id]);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setShowInbox(false);
        requestAnimationFrame(() => {
          replySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }

    setIsScanningAll(false);
    setScanProgress(null);
  }

  function handleEditReply(nextText: string) {
    setEditableReply(nextText);
    setActionNotice(null);
    setCopied(false);
    const result = runDeterministicSlopGate(nextText);
    setLiveSlopMetrics(result.metrics);
  }

  function handleUseSafeVersion() {
    if (!draftResult?.contradiction_check.safe_replacement) return;
    void handleEditReply(draftResult.contradiction_check.safe_replacement);
    setContradictionResolved(true);
  }

  function openPostReplyProjectPrompt() {
    const suggested = draftResult?.suggested_project;
    const fallbackTitle =
      (selectedEmail?.subject || emailSubject || '').replace(/^re:\s*/i, '').trim() ||
      tr(lang, {
        en: 'Client project',
        ru: 'Проект клиента',
        uz: 'Mijoz loyihasi',
      });
    const fallbackClient =
      selectedEmail?.from.replace(/<[^>]+>/g, '').trim() ||
      selectedEmail?.replyToEmail ||
      recipientEmail ||
      '';

    setProjectSavedNotice(null);
    setProjectPrompt({
      title: suggested?.title?.trim() || fallbackTitle,
      clientName: suggested?.clientName?.trim() || fallbackClient,
      dueDate: suggested?.dueDate || defaultDueDateIso(7),
      notes:
        suggested?.notes?.trim() ||
        editableReply.split(/\n+/)[0]?.slice(0, 280) ||
        '',
      status: suggested?.recommendedStatus || 'Working',
    });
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
      await saveUserApprovalRecord(
        user.uid,
        {
          channel: workspaceMode,
          subject: isEmailMode
            ? emailSubject ||
              selectedEmail?.subject ||
              tr(lang, { en: 'Email reply', ru: 'Ответ на письмо', uz: 'Email javobi' })
            : `${tr(lang, {
                en: 'Quick Message',
                ru: 'Сообщение',
                uz: 'Tezkor xabar',
              })} (${quickPlatformLabel})`,
          replyText: editableReply,
          managerSigner: managerName.trim() || '',
        },
        lang
      );
      await navigator.clipboard?.writeText(editableReply);
      setCopied(true);
      setActionNotice(
        isEmailMode
          ? tr(lang, {
              en: 'Reply approved and copied to clipboard.',
              ru: 'Ответ подтвержден и скопирован в буфер обмена.',
              uz: 'Javob tasdiqlandi va buferga nusxalandi.',
            })
          : tr(lang, {
              en: 'Message approved and copied to clipboard.',
              ru: 'Сообщение подтверждено и скопировано в буфер обмена.',
              uz: 'Xabar tasdiqlandi va buferga nusxalandi.',
            })
      );
      openPostReplyProjectPrompt();
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Approval failed.',
              ru: 'Не удалось подтвердить ответ.',
              uz: 'Tasdiqlash amalga oshmadi.',
            })
      );
    } finally {
      setIsApproving(false);
    }
  }

  function openGmailConfirmation(mode: 'send' | 'draft') {
    if (!canUnlockReply) return;
    const to = (selectedEmail?.replyToEmail || recipientEmail).trim();
    if (!to) {
      setErrorMsg(
        tr(lang, {
          en: 'Enter a recipient email address before sending or saving to Gmail.',
          ru: 'Укажите email получателя перед отправкой или сохранением в Gmail.',
          uz: 'Gmail orqali yuborish yoki saqlashdan oldin qabul qiluvchi emailini kiriting.',
        })
      );
      return;
    }
    const rawSubject = (
      selectedEmail?.subject ||
      emailSubject ||
      tr(lang, { en: 'Client reply', ru: 'Ответ клиенту', uz: 'Mijozga javob' })
    ).trim();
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
        await sendGmailReply(gmailAccessToken, pendingGmailAction, lang);
        setActionNotice(
          tr(lang, {
            en: `Email sent via Gmail to ${pendingGmailAction.to}.`,
            ru: `Письмо отправлено через Gmail на ${pendingGmailAction.to}.`,
            uz: `Xat Gmail orqali ${pendingGmailAction.to} manziliga yuborildi.`,
          })
        );
      } else {
        await createGmailDraft(gmailAccessToken, pendingGmailAction, lang);
        setActionNotice(
          tr(lang, {
            en: `Draft saved in your Gmail account for ${pendingGmailAction.to}.`,
            ru: `Черновик сохранен в вашем Gmail для ${pendingGmailAction.to}.`,
            uz: `Qoralama Gmail hisobingizda ${pendingGmailAction.to} uchun saqlandi.`,
          })
        );
      }

      await saveUserApprovalRecord(
        user.uid,
        {
          channel: 'email',
          subject: pendingGmailAction.subject,
          replyText: pendingGmailAction.body,
          managerSigner: managerName.trim() || '',
        },
        lang
      );

      setPendingGmailAction(null);
      openPostReplyProjectPrompt();
    } catch (err) {
      setPendingGmailAction(null);
      if (err instanceof GmailAuthError) {
        onTokenExpired();
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : tr(lang, {
                en: 'Gmail action failed.',
                ru: 'Не удалось выполнить действие в Gmail.',
                uz: 'Gmail amalini bajarib bo‘lmadi.',
              })
        );
      }
    } finally {
      setIsExecutingGmail(false);
    }
  }

  async function handleSavePromptedProject(e: React.FormEvent) {
    e.preventDefault();
    if (!projectPrompt || !projectPrompt.title.trim()) return;
    setIsSavingProject(true);
    setErrorMsg(null);
    try {
      const saved = await onAddProject({
        title: projectPrompt.title.trim(),
        clientName: projectPrompt.clientName.trim(),
        approved_due_date: projectPrompt.dueDate,
        notes: projectPrompt.notes.trim(),
        status: projectPrompt.status,
      });
      const statusText =
        saved.status === 'Pending'
          ? tr(lang, { en: 'Pending', ru: 'Ожидает', uz: 'Kutilmoqda' })
          : saved.status === 'Working'
            ? tr(lang, { en: 'Working', ru: 'В работе', uz: 'Jarayonda' })
            : tr(lang, { en: 'Done', ru: 'Готово', uz: 'Bajarildi' });

      setProjectSavedNotice(
        tr(lang, {
          en: `Added "${saved.title}" to Projects (${statusText}).`,
          ru: `Проект «${saved.title}» добавлен в список (${statusText}).`,
          uz: `«${saved.title}» Loyihalarga qo‘shildi (${statusText}).`,
        })
      );
      setProjectPrompt(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not save project.',
              ru: 'Не удалось сохранить проект.',
              uz: 'Loyihani saqlab bo‘lmadi.',
            })
      );
    } finally {
      setIsSavingProject(false);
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
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      {/* Mode Header */}
      <div className="mb-5 flex flex-col gap-3.5 border-b border-slate-200 pb-5 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
            {isEmailMode ? (
              <>
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {tr(lang, {
                    en: 'Gmail & Formal Email Replies',
                    ru: 'Gmail и деловая переписка',
                    uz: 'Gmail va rasmiy email javoblari',
                  })}
                </span>
              </>
            ) : (
              <>
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {tr(lang, {
                    en: 'Social & Messaging Generator',
                    ru: 'Генератор сообщений для мессенджеров и соцсетей',
                    uz: 'Messenjer va ijtimoiy tarmoqlar generatori',
                  })}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {isEmailMode
              ? tr(lang, {
                  en: 'Policy-Safe Email Replies',
                  ru: 'Безопасные ответы на письма',
                  uz: 'Qoidalarga mos email javoblari',
                })
              : tr(lang, {
                  en: 'Clear Quick Messages',
                  ru: 'Четкие быстрые сообщения',
                  uz: 'Aniq tezkor xabarlar',
                })}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isEmailMode
              ? tr(lang, {
                  en: 'Let AI scan your inbox into drafts, verify every commitment against your business info and rules, and approve before sending.',
                  ru: 'ИИ сканирует входящие в черновики, проверяет обещания по вашему профилю и правилам — а вы утверждаете ответ перед отправкой.',
                  uz: 'AI kiruvchi xatlarni qoralama sifatida skanerlaydi, har bir va’dani biznes profili va qoidalaringiz bo‘yicha tekshiradi — yuborishdan oldin siz tasdiqlaysiz.',
                })
              : tr(lang, {
                  en: 'Draft crisp under-70-word replies for WhatsApp, Telegram, SMS, or social DMs checked against your business info and rules.',
                  ru: 'Создавайте короткие ответы до 70 слов для WhatsApp, Telegram, SMS или личных сообщений с проверкой по вашему профилю и правилам.',
                  uz: 'WhatsApp, Telegram, SMS yoki ijtimoiy tarmoqlar uchun biznesingiz ma’lumoti va qoidalari bilan tekshirilgan 70 so‘zgacha qisqa javoblar yozing.',
                })}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
          {isEmailMode && (
            <button
              type="button"
              onClick={() => setShowInbox((v) => !v)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:border-0 sm:bg-transparent sm:p-0 sm:text-slate-600 sm:underline-offset-4 sm:hover:bg-transparent sm:hover:text-slate-950 sm:hover:underline whitespace-nowrap shrink-0"
            >
              {showInbox
                ? tr(lang, {
                    en: 'Hide Gmail Inbox',
                    ru: 'Скрыть входящие Gmail',
                    uz: 'Gmail kiruvchini yashirish',
                  })
                : tr(lang, {
                    en: 'Show Gmail Inbox',
                    ru: 'Показать входящие Gmail',
                    uz: 'Gmail kiruvchini ko‘rsatish',
                  })}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowExamples((v) => !v)}
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:min-h-0 sm:border-0 sm:bg-transparent sm:p-0 sm:text-slate-500 sm:underline-offset-4 sm:hover:bg-transparent sm:hover:text-slate-950 sm:hover:underline whitespace-nowrap shrink-0"
          >
            {showExamples
              ? tr(lang, {
                  en: 'Hide examples',
                  ru: 'Скрыть примеры',
                  uz: 'Namunalarni yashirish',
                })
              : tr(lang, {
                  en: 'Try an example',
                  ru: 'Попробовать пример',
                  uz: 'Namunani sinab ko‘rish',
                })}
          </button>

          <button
            type="button"
            onClick={handleWriteYourOwn}
            className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:ml-0 sm:min-h-0 sm:py-1.5 whitespace-nowrap shrink-0"
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Write Your Own',
                ru: 'Написать вручную',
                uz: 'Qo‘lda yozish',
              })}
            </span>
          </button>
        </div>
      </div>

      {/* Email mode only: Gmail Inbox with AI Batch Scan & importance triage */}
      <AnimatePresence initial={false}>
        {isEmailMode && showInbox && (
          <motion.section
            key="gmail-inbox-panel"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mb-5 rounded-xl border border-slate-200 bg-white p-4 sm:mb-6 sm:p-5"
          >
            {!gmailAccessToken ? (
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {gmailLinked
                        ? tr(lang, {
                            en: 'Gmail linked — click to open your inbox',
                            ru: 'Gmail привязан — нажмите, чтобы открыть входящие',
                            uz: 'Gmail ulangan — kiruvchi xatlarni ochish uchun bosing',
                          })
                        : tr(lang, {
                            en: 'Connect Gmail Inbox (Optional)',
                            ru: 'Подключите входящие Gmail (необязательно)',
                            uz: 'Gmail pochtasini ulash (ixtiyoriy)',
                          })}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {gmailLinked
                        ? tr(lang, {
                            en: 'Your permission is already saved. Re-open your mailbox session without re-granting consent, or paste any email manually.',
                            ru: 'Ваше разрешение уже сохранено. Откройте сессию почты без повторного запроса прав или вставьте письмо вручную.',
                            uz: 'Ruxsatingiz allaqachon saqlangan. Qayta rozilik so‘ramasdan pochtani oching yoki xatni qo‘lda joylashtiring.',
                          })
                        : tr(lang, {
                            en: 'Authorize Gmail once so AI can scan incoming messages into drafts for your review, or click Write Your Own to paste any email.',
                            ru: 'Подключите Gmail один раз, чтобы ИИ сканировал письма в черновики на вашу проверку, или нажмите «Написать вручную».',
                            uz: 'AI kiruvchi xatlarni tekshiruvingiz uchun qoralama qilib skanerlashi uchun Gmail’ni bir marta ulang yoki «Qo‘lda yozish»ni bosing.',
                          })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onConnectGmail()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:min-h-0 sm:w-auto whitespace-nowrap shrink-0"
                >
                  <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {gmailLinked
                      ? tr(lang, {
                          en: 'Open Saved Gmail',
                          ru: 'Открыть Gmail',
                          uz: 'Saqlangan Gmail’ni ochish',
                        })
                      : tr(lang, {
                          en: 'Connect Gmail',
                          ru: 'Подключить Gmail',
                          uz: 'Gmail’ni ulash',
                        })}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Inbox className="h-4 w-4 text-slate-700" aria-hidden="true" />
                      <h2 className="text-sm font-semibold text-slate-900">
                        {tr(lang, {
                          en: 'Gmail Inbox',
                          ru: 'Входящие Gmail',
                          uz: 'Gmail kiruvchi',
                        })}
                      </h2>
                    </div>

                    {/* 4 importance filter options */}
                    <div
                      role="group"
                      aria-label={tr(lang, {
                        en: 'Filter emails by importance',
                        ru: 'Фильтр писем по важности',
                        uz: 'Xatlarni muhimlik bo‘yicha filtrlash',
                      })}
                      className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-slate-200 bg-slate-100 p-1"
                    >
                      {(
                        [
                          {
                            id: 'all',
                            label: `${tr(lang, { en: 'All', ru: 'Все', uz: 'Barchasi' })} (${filterCounts.all})`,
                          },
                          {
                            id: 'high',
                            label: `${tr(lang, {
                              en: 'High Priority',
                              ru: 'Важные',
                              uz: 'Muhim',
                            })} (${filterCounts.high})`,
                          },
                          {
                            id: 'unread',
                            label: `${tr(lang, {
                              en: 'Unread',
                              ru: 'Непрочитанные',
                              uz: 'O‘qilmagan',
                            })} (${filterCounts.unread})`,
                          },
                          {
                            id: 'starred',
                            label: `${tr(lang, {
                              en: 'Starred',
                              ru: 'Со звездочкой',
                              uz: 'Yulduzchali',
                            })} (${filterCounts.starred})`,
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setInboxFilter(tab.id)}
                          className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 whitespace-nowrap shrink-0 ${
                            inboxFilter === tab.id
                              ? 'bg-white text-slate-950 shadow-xs'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Sort toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setInboxSort((prev) => (prev === 'priority' ? 'newest' : 'priority'))
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 whitespace-nowrap shrink-0"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>
                        {tr(lang, {
                          en: `Sort: ${inboxSort === 'priority' ? 'Priority First' : 'Newest First'}`,
                          ru: `Сортировка: ${inboxSort === 'priority' ? 'Сначала важные' : 'Сначала новые'}`,
                          uz: `Saralash: ${inboxSort === 'priority' ? 'Avval muhimlari' : 'Avval yangilari'}`,
                        })}
                      </span>
                    </button>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => void handleScanAllInbox()}
                      disabled={isScanningAll || filteredSortedInbox.length === 0}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:flex-none whitespace-nowrap shrink-0"
                    >
                      <Sparkles
                        className={`h-3.5 w-3.5 ${isScanningAll ? 'animate-pulse' : ''}`}
                        aria-hidden="true"
                      />
                      <span>
                        {isScanningAll && scanProgress
                          ? tr(lang, {
                              en: `Scanning ${scanProgress.done}/${scanProgress.total}...`,
                              ru: `Сканирование ${scanProgress.done}/${scanProgress.total}...`,
                              uz: `Skanerlanmoqda ${scanProgress.done}/${scanProgress.total}...`,
                            })
                          : tr(lang, {
                              en: 'AI Scan & Draft All',
                              ru: 'ИИ-скан всех писем',
                              uz: 'Hammasini AI skanerlash',
                            })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void fetchInbox(inboxSearch)}
                      disabled={inboxLoading}
                      aria-label={tr(lang, {
                        en: 'Refresh inbox',
                        ru: 'Обновить входящие',
                        uz: 'Kiruvchini yangilash',
                      })}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:order-3 sm:min-h-0 sm:px-2.5"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${inboxLoading ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{tr(lang, { en: 'Refresh', ru: 'Обновить', uz: 'Yangilash' })}</span>
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void fetchInbox(inboxSearch);
                      }}
                      className="flex w-full items-center gap-1.5 sm:order-2 sm:w-auto"
                    >
                      <div className="relative flex-1 sm:flex-none">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400 sm:top-2"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={inboxSearch}
                          onChange={(e) => setInboxSearch(e.target.value)}
                          placeholder={tr(lang, {
                            en: 'Search inbox...',
                            ru: 'Поиск по почте...',
                            uz: 'Pochtadan qidirish...',
                          })}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none sm:w-44 sm:py-1.5 sm:text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:px-2.5"
                      >
                        {tr(lang, { en: 'Search', ru: 'Найти', uz: 'Qidirish' })}
                      </button>
                    </form>
                  </div>
                </div>

                {isScanningAll && scanProgress && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-medium text-blue-950">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                        <span>
                          {tr(lang, {
                            en: `Scanning & drafting ${scanProgress.done} of ${scanProgress.total} emails in parallel...`,
                            ru: `Параллельное сканирование писем: ${scanProgress.done} из ${scanProgress.total}...`,
                            uz: `${scanProgress.total} ta xat parallel skanerlanmoqda: ${scanProgress.done} tayyor...`,
                          })}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-blue-800">
                        {Math.round((scanProgress.done / Math.max(1, scanProgress.total)) * 100)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
                      <motion.div
                        className="h-full rounded-full bg-blue-700"
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.max(
                            8,
                            Math.round((scanProgress.done / Math.max(1, scanProgress.total)) * 100)
                          )}%`,
                        }}
                        transition={{ duration: 0.25, ease: 'easeOut' }}
                      />
                    </div>
                  </div>
                )}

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
                    {tr(lang, {
                      en: 'No emails match this filter.',
                      ru: 'Нет писем, подходящих под выбранный фильтр.',
                      uz: 'Ushbu filtrga mos xatlar topilmadi.',
                    })}
                  </p>
                ) : (
                  <div className="grid max-h-[320px] grid-cols-1 gap-2.5 overflow-y-auto pr-0.5 sm:max-h-none sm:grid-cols-2 sm:overflow-visible sm:pr-0 lg:grid-cols-3">
                    {filteredSortedInbox.map((msg) => {
                      const active = selectedEmail?.id === msg.id;
                      const scanned = scannedDrafts[msg.id];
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
                            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] font-semibold">
                              {msg.priority === 'high' && (
                                <span className={active ? 'text-amber-300' : 'text-amber-700'}>
                                  {tr(lang, {
                                    en: 'High Priority',
                                    ru: 'Важное',
                                    uz: 'Muhim',
                                  })}
                                  {msg.priorityReason ? ` · ${msg.priorityReason}` : ''}
                                </span>
                              )}
                              {scanned && (
                                <span
                                  className={
                                    !scanned.reply_needed
                                      ? active
                                        ? 'text-slate-300'
                                        : 'text-slate-500'
                                      : scanned.contradiction_check.verdict === 'CONTRADICTION'
                                        ? active
                                          ? 'text-red-300'
                                          : 'text-red-700'
                                        : active
                                          ? 'text-emerald-300'
                                          : 'text-emerald-700'
                                  }
                                >
                                  {!scanned.reply_needed
                                    ? tr(lang, {
                                        en: 'AI: No reply needed',
                                        ru: 'ИИ: Ответ не нужен',
                                        uz: 'AI: Javob shart emas',
                                      })
                                    : scanned.contradiction_check.verdict === 'CONTRADICTION'
                                      ? tr(lang, {
                                          en: 'AI Draft · Conflict caught',
                                          ru: 'Черновик ИИ · Конфликт правил',
                                          uz: 'AI qoralama · Qoida ziddiyati',
                                        })
                                      : tr(lang, {
                                          en: 'AI Draft ready for review',
                                          ru: 'Черновик ИИ готов к проверке',
                                          uz: 'AI qoralama ko‘rib chiqishga tayyor',
                                        })}
                                </span>
                              )}
                            </div>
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

      {/* Quick Messages mode: platform selector */}
      {!isEmailMode && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:mb-6 sm:px-4 sm:py-3">
          <div className="flex w-full flex-col gap-2 text-xs text-slate-600 sm:w-auto sm:flex-row sm:items-center">
            <span className="font-semibold text-slate-800">
              {tr(lang, {
                en: 'Where are you sending this?',
                ru: 'Куда вы отправляете сообщение?',
                uz: 'Xabarni qayerga yuboryapsiz?',
              })}
            </span>
            <div
              role="group"
              aria-label={tr(lang, {
                en: 'Select messaging platform',
                ru: 'Выбор площадки для сообщения',
                uz: 'Xabar yuborish platformasini tanlang',
              })}
              className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-slate-200 bg-slate-100 p-1"
            >
              {platformOptions.map((plat) => (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => setQuickPlatform(plat.id)}
                  className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors sm:min-h-0 whitespace-nowrap shrink-0 ${
                    quickPlatform === plat.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {plat.label}
                </button>
              ))}
            </div>
          </div>
          <span className="text-xs text-slate-500">
            {tr(lang, {
              en: 'Output: under 70 words, zero fluff',
              ru: 'Формат: до 70 слов, без лишних приветствий',
              uz: 'Hajm: 70 so‘zgacha, ortiqcha so‘zlarsiz',
            })}
          </span>
        </div>
      )}

      {/* Collapsible Examples Strip */}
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
              <span>
                {tr(lang, {
                  en: 'Example scenarios:',
                  ru: 'Примеры сценариев:',
                  uz: 'Namuna stsenariylar:',
                })}
              </span>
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

      {/* Two-Column Workbench */}
      <motion.div layout className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-12">
        {/* Left: Input */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5"
        >
          {isEmailMode && selectedEmail ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">
                    {tr(lang, { en: 'To', ru: 'Кому', uz: 'Kimga' })}: {selectedEmail.replyToEmail}
                  </div>
                  <div className="truncate text-slate-500">
                    {tr(lang, { en: 'Subject', ru: 'Тема', uz: 'Mavzu' })}: {selectedEmail.subject}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEmail(null);
                    setRecipientEmail('');
                    setEmailSubject('');
                  }}
                  aria-label={tr(lang, {
                    en: 'Clear selected email',
                    ru: 'Очистить выбранное письмо',
                    uz: 'Tanlangan xatni tozalash',
                  })}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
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
                    {tr(lang, {
                      en: 'Automated no-reply address — usually does not accept or need replies.',
                      ru: 'Автоматический адрес no-reply — обычно не принимает и не требует ответа.',
                      uz: 'Avtomatik no-reply manzili — odatda javob qabul qilmaydi va javob talab etmaydi.',
                    })}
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
                    {tr(lang, {
                      en: 'Recipient Email (for Gmail)',
                      ru: 'Email получателя (для Gmail)',
                      uz: 'Qabul qiluvchi emaili (Gmail uchun)',
                    })}
                  </label>
                  <input
                    id="to-email"
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="email-subject"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    {tr(lang, { en: 'Subject', ru: 'Тема письма', uz: 'Mavzu' })}
                  </label>
                  <input
                    id="email-subject"
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder={tr(lang, {
                      en: 'Project timeline update',
                      ru: 'Обновление по срокам проекта',
                      uz: 'Loyiha muddati bo‘yicha yangilik',
                    })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-xs"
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
              {isEmailMode
                ? tr(lang, {
                    en: 'What did the client email?',
                    ru: 'Что написал клиент в письме?',
                    uz: 'Mijoz xatda nima yozdi?',
                  })
                : tr(lang, {
                    en: 'What did they message you?',
                    ru: 'Что вам написали?',
                    uz: 'Sizga nima deb yozishdi?',
                  })}
            </label>
            <textarea
              ref={clientInputRef}
              id="client-msg"
              rows={5}
              value={threadContext}
              onChange={(e) => setThreadContext(e.target.value)}
              placeholder={
                isEmailMode
                  ? tr(lang, {
                      en: 'Pick an email above or paste their email here...',
                      ru: 'Выберите письмо выше или вставьте его текст сюда...',
                      uz: 'Yuqoridan xatni tanlang yoki matnini shu yerga joylashtiring...',
                    })
                  : tr(lang, {
                      en: `Paste the ${quickPlatformLabel} message here (optional)...`,
                      ru: `Вставьте сообщение из ${quickPlatformLabel} сюда (необязательно)...`,
                      uz: `${quickPlatformLabel} xabarini shu yerga joylashtiring (ixtiyoriy)...`,
                    })
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-base leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="your-intent" className="text-sm font-semibold text-slate-900">
                {tr(lang, {
                  en: 'Your goal or note (optional)',
                  ru: 'Уточнение от вас (необязательно)',
                  uz: 'Sizning maqsadingiz yoki izohingiz (ixtiyoriy)',
                })}
              </label>
              <div className="flex items-center gap-2.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => onNavigateTab('rules')}
                  className={`inline-flex items-center gap-1 hover:underline ${
                    hasBusinessContext ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  <Building2 className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {hasBusinessContext
                      ? tr(lang, {
                          en: 'Business info active',
                          ru: 'Профиль бизнеса активен',
                          uz: 'Biznes profili faol',
                        })
                      : tr(lang, {
                          en: 'Add business info',
                          ru: 'Заполнить о бизнесе',
                          uz: 'Biznes haqida yozing',
                        })}
                  </span>
                </button>
                <span className="text-slate-300">·</span>
                <span className="text-blue-700 tabular-nums">
                  {tr(lang, {
                    en: `${products.length} products`,
                    ru: `Продуктов: ${products.length}`,
                    uz: `Mahsulotlar: ${products.length}`,
                  })}
                </span>
              </div>
            </div>
            <textarea
              ref={intentInputRef}
              id="your-intent"
              rows={3}
              value={userIntent}
              onChange={(e) => setUserIntent(e.target.value)}
              placeholder={
                isEmailMode
                  ? tr(lang, {
                      en: 'Leave blank to let AI auto-answer from your Business Profile, Products & Rules, or add a note (e.g. "Say Tuesday works").',
                      ru: 'Оставьте пустым, чтобы ИИ сам ответил по Профилю бизнеса, Продуктам и Правилам, или уточните (напр.: «Предложи тариф Pro»).',
                      uz: 'AI Biznes profili, Mahsulotlar va Qoidalaringiz asosida avtomatik javob tuzishi uchun bo‘sh qoldiring yoki izoh yozing.',
                    })
                  : tr(lang, {
                      en: 'Leave blank to auto-answer from Business Profile, Products & Rules, or add a quick instruction...',
                      ru: 'Оставьте пустым для автоответа по Профилю бизнеса, Продуктам и Правилам или уточните задачу...',
                      uz: 'Avtomatik javob uchun bo‘sh qoldiring yoki qisqa ko‘rsatma bering...',
                    })
              }
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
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
            className="min-h-[46px] w-full rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:py-2.5"
          >
            {isDrafting
              ? tr(lang, {
                  en: 'Checking business info, products & rules...',
                  ru: 'Проверяю профиль, товары и правила...',
                  uz: 'Biznes profili, mahsulotlar va qoidalar tekshirilmoqda...',
                })
              : isEmailMode
                ? tr(lang, {
                    en: 'Draft Assistant Reply',
                    ru: 'Подготовить ответ ассистента',
                    uz: 'AI javob qoralamasini tayyorlash',
                  })
                : tr(lang, {
                    en: 'Generate Assistant Message',
                    ru: 'Сформировать быстрый ответ',
                    uz: 'Tezkor AI javobini yaratish',
                  })}
          </button>

          {draftResult && draftResult.pii_scrub.maskedCount > 0 && (
            <p className="text-xs text-slate-500">
              {tr(lang, {
                en: `Personal details protected automatically (${draftResult.pii_scrub.maskedCount} items masked before AI).`,
                ru: `Личные данные скрыты автоматически (замаскировано элементов: ${draftResult.pii_scrub.maskedCount} до обработки ИИ).`,
                uz: `Shaxsiy ma’lumotlar avtomatik himoyalandi (AI dan oldin ${draftResult.pii_scrub.maskedCount} ta element yashirildi).`,
              })}
            </p>
          )}
        </form>

        {/* Right: Reply & Guardrails */}
        <section
          ref={replySectionRef}
          className="scroll-mt-16 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7"
        >
          {isDrafting ? (
            <div className="space-y-5">
              {/* Live Pipeline Progress Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-950">
                      {draftStreamStage === 'guardrail_check'
                        ? tr(lang, {
                            en: 'Verifying rules, pricing & commitments...',
                            ru: 'Проверяю правила, цены и обещания...',
                            uz: 'Qoidalar, narxlar va va’dalar tekshirilmoqda...',
                          })
                        : draftStreamStage === 'ai_drafting'
                          ? tr(lang, {
                              en: 'Writing your concise reply...',
                              ru: 'Пишу краткий ответ клиенту...',
                              uz: 'Qisqa javob yozilmoqda...',
                            })
                          : tr(lang, {
                              en: 'Protecting privacy & loading business context...',
                              ru: 'Скрываю личные данные и загружаю контекст...',
                              uz: 'Shaxsiy ma’lumotlar yashirilmoqda va kontekst yuklanmoqda...',
                            })}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {tr(lang, {
                        en: 'Single-pass grounded drafting · Human approval stays required before sending',
                        ru: 'Единый проход по вашей базе · Отправка только после вашей подписи',
                        uz: 'Yagona tezkor tekshiruv · Yuborishdan oldin inson tasdig‘i shart',
                      })}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3-Step Visual Progress Track */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(() => {
                  const stageIdx =
                    draftStreamStage === 'guardrail_check'
                      ? 2
                      : draftStreamStage === 'ai_drafting'
                        ? 1
                        : 0;
                  const steps = [
                    {
                      idx: 0,
                      title: tr(lang, {
                        en: 'Privacy & Context',
                        ru: 'Защита и база',
                        uz: 'Maxfiylik va baza',
                      }),
                      detail: draftContextStats
                        ? tr(lang, {
                            en: `${draftContextStats.rulesCount} rules · ${draftContextStats.productsCount} products`,
                            ru: `Правил: ${draftContextStats.rulesCount} · Товаров: ${draftContextStats.productsCount}`,
                            uz: `${draftContextStats.rulesCount} qoida · ${draftContextStats.productsCount} mahsulot`,
                          })
                        : tr(lang, {
                            en: 'Masking PII',
                            ru: 'Маскировка данных',
                            uz: 'Ma’lumot yashirish',
                          }),
                    },
                    {
                      idx: 1,
                      title: tr(lang, {
                        en: 'Drafting Reply',
                        ru: 'Текст ответа',
                        uz: 'Javob matni',
                      }),
                      detail:
                        streamingPreview && streamingPreview.wordCount > 0
                          ? tr(lang, {
                              en: `${streamingPreview.wordCount} words streamed`,
                              ru: `Слов готово: ${streamingPreview.wordCount}`,
                              uz: `${streamingPreview.wordCount} so‘z yozildi`,
                            })
                          : tr(lang, {
                              en: 'Grounding answer',
                              ru: 'Подбор фактов',
                              uz: 'Faktlarni jamlash',
                            }),
                    },
                    {
                      idx: 2,
                      title: tr(lang, {
                        en: 'Rule & Promise Check',
                        ru: 'Аудит обещаний',
                        uz: 'Va’da va qoida auditi',
                      }),
                      detail: tr(lang, {
                        en: 'Dates, rates & limits',
                        ru: 'Сроки, цены, условия',
                        uz: 'Muddat, narx va shartlar',
                      }),
                    },
                  ];

                  return steps.map((step) => {
                    const done = stageIdx > step.idx;
                    const active = stageIdx === step.idx;
                    return (
                      <div
                        key={step.idx}
                        className={`rounded-lg border px-3 py-2.5 transition-colors ${
                          done
                            ? 'border-emerald-200 bg-emerald-50/70'
                            : active
                              ? 'border-blue-300 bg-blue-50/70'
                              : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {done ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                          ) : active ? (
                            <Loader2
                              className="h-4 w-4 shrink-0 animate-spin text-blue-700"
                              aria-hidden="true"
                            />
                          ) : (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              done
                                ? 'text-emerald-950'
                                : active
                                  ? 'text-blue-950'
                                  : 'text-slate-500'
                            }`}
                          >
                            {step.title}
                          </span>
                        </div>
                        <p className="mt-1 pl-6 text-[11px] tabular-nums text-slate-600">
                          {step.detail}
                        </p>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Ground-Truth Context Summary Line */}
              {draftContextStats && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    {tr(lang, {
                      en: 'Context loaded:',
                      ru: 'Контекст подключен:',
                      uz: 'Kontekst ulandi:',
                    })}
                  </span>
                  <span className="tabular-nums">
                    {draftContextStats.hasBusinessProfile
                      ? tr(lang, {
                          en: 'Business profile active',
                          ru: 'Профиль бизнеса активен',
                          uz: 'Biznes profili faol',
                        })
                      : tr(lang, {
                          en: 'No business profile',
                          ru: 'Без профиля бизнеса',
                          uz: 'Biznes profilisiz',
                        })}
                  </span>
                  <span className="tabular-nums">
                    {tr(lang, {
                      en: `${draftContextStats.productsCount} products`,
                      ru: `Товаров: ${draftContextStats.productsCount}`,
                      uz: `${draftContextStats.productsCount} mahsulot`,
                    })}
                  </span>
                  <span className="tabular-nums">
                    {tr(lang, {
                      en: `${draftContextStats.rulesCount} rules`,
                      ru: `Правил: ${draftContextStats.rulesCount}`,
                      uz: `${draftContextStats.rulesCount} qoida`,
                    })}
                  </span>
                  <span className="tabular-nums">
                    {tr(lang, {
                      en: `${draftContextStats.projectsCount} projects`,
                      ru: `Проектов: ${draftContextStats.projectsCount}`,
                      uz: `${draftContextStats.projectsCount} loyiha`,
                    })}
                  </span>
                  {draftContextStats.maskedCount > 0 && (
                    <span className="tabular-nums text-slate-700">
                      {tr(lang, {
                        en: `${draftContextStats.maskedCount} private items masked`,
                        ru: `Скрыто личных данных: ${draftContextStats.maskedCount}`,
                        uz: `${draftContextStats.maskedCount} ta shaxsiy ma’lumot yashirildi`,
                      })}
                    </span>
                  )}
                </div>
              )}

              {/* Live Streaming Reply Box */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {tr(lang, {
                      en: 'Live Draft Preview',
                      ru: 'Потоковый предпросмотр ответа',
                      uz: 'Jonli javob ko‘rinishi',
                    })}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {streamingPreview?.wordCount
                      ? tr(lang, {
                          en: `${streamingPreview.wordCount} words`,
                          ru: `${streamingPreview.wordCount} сл.`,
                          uz: `${streamingPreview.wordCount} so‘z`,
                        })
                      : tr(lang, {
                          en: 'Connecting...',
                          ru: 'Подключение...',
                          uz: 'Ulanmoqda...',
                        })}
                  </span>
                </div>

                {streamingPreview?.replyNeeded === false ? (
                  <p className="text-sm text-slate-600">
                    {tr(lang, {
                      en: 'Automated or informational message detected — no reply needed. Finalizing summary...',
                      ru: 'Похоже на автоматическое уведомление — ответ не требуется. Завершаю проверку...',
                      uz: 'Avtomatik yoki xabarnoma xati aniqlandi — javob shart emas. Yakunlanmoqda...',
                    })}
                  </p>
                ) : streamingPreview && streamingPreview.text.trim() ? (
                  <div className="min-h-[150px] whitespace-pre-wrap text-sm leading-relaxed text-slate-900">
                    {streamingPreview.text}
                    <span
                      className="ml-0.5 inline-block h-4 w-0.5 animate-pulse align-middle bg-blue-700"
                      aria-hidden="true"
                    />
                  </div>
                ) : (
                  <div className="min-h-[150px] space-y-2.5 py-2">
                    <div className="h-3.5 w-11/12 animate-pulse rounded bg-slate-200" />
                    <div className="h-3.5 w-4/5 animate-pulse rounded bg-slate-200" />
                    <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200" />
                    <p className="pt-2 text-xs text-slate-400">
                      {tr(lang, {
                        en: 'Waiting for first tokens from assistant...',
                        ru: 'Ожидаю первые слова от ассистента...',
                        uz: 'Yordamchidan dastlabki so‘zlar kutilmoqda...',
                      })}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : !draftResult ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center sm:min-h-[340px] sm:p-8">
              <h2 className="text-base font-semibold text-slate-900">
                {isEmailMode
                  ? tr(lang, {
                      en: 'Your email reply appears here',
                      ru: 'Здесь появится готовый ответ на письмо',
                      uz: 'Email javobingiz shu yerda ko‘rinadi',
                    })
                  : tr(lang, {
                      en: 'Your quick message appears here',
                      ru: 'Здесь появится готовое сообщение',
                      uz: 'Tezkor xabaringiz shu yerda ko‘rinadi',
                    })}
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                {isEmailMode
                  ? tr(lang, {
                      en: 'We keep replies brief and check every date, rate, and refund against your business profile and rules.',
                      ru: 'Мы делаем письма краткими и сверяем каждую дату, ставку и условие возврата с профилем бизнеса и правилами.',
                      uz: 'Javoblar qisqa bo‘ladi hamda har bir sana, narx va qaytarish sharti biznes profilingiz va qoidalaringiz bilan tekshiriladi.',
                    })
                  : tr(lang, {
                      en: 'Zero fluff, under 70 words, formatted for chat and checked against your business info, pricing, and deadlines.',
                      ru: 'Убираем штампы и укладываем ответ для мессенджера в 70 слов с защитой ваших цен и сроков.',
                      uz: 'Sun’iy so‘zlarsiz, 70 so‘zgacha, chat uchun moslangan va narx hamda muddatlaringiz bilan tekshirilgan.',
                    })}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Clickable Alert / Warning Banner */}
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
                    ? tr(lang, {
                        en: 'Warning: Breaks your rules',
                        ru: 'Внимание: нарушает ваши правила',
                        uz: 'Diqqat: Qoidalaringizga zid',
                      })
                    : draftResult.user_notice?.title ||
                      (draftResult.unanswerable_gaps.length > 0
                        ? tr(lang, {
                            en: 'Action needed: Missing info',
                            ru: 'Нужно уточнение: не хватает данных',
                            uz: 'Aniqlashtirish kerak: Ma’lumot yetarli emas',
                          })
                        : tr(lang, {
                            en: 'No reply needed',
                            ru: 'Ответ не требуется',
                            uz: 'Javob shart emas',
                          }));

                  const summary = isRuleConflict
                    ? tr(lang, {
                        en: 'This draft conflicts with one of your saved rules or business terms.',
                        ru: 'Этот черновик противоречит одному из ваших правил или данных бизнеса.',
                        uz: 'Ushbu qoralama saqlangan qoidalaringiz yoki biznes shartlaringizga zid.',
                      })
                    : draftResult.user_notice?.summary ||
                      tr(lang, {
                        en: 'Some requested terms are missing from your saved business info or rules.',
                        ru: 'Некоторые запрошенные условия не описаны в вашем профиле или правилах.',
                        uz: 'So‘ralgan ayrim shartlar biznes profilingiz yoki qoidalaringizda ko‘rsatilmagan.',
                      });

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
                        className={`group flex w-full flex-col items-start justify-between gap-3 rounded-xl border p-3.5 text-left shadow-xs transition-all sm:flex-row sm:items-center sm:gap-4 sm:p-4 ${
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
                          <span>
                            {tr(lang, {
                              en: 'Full info',
                              ru: 'Подробнее',
                              uz: 'Batafsil',
                            })}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>
                    </motion.div>
                  );
                })()}

              {!draftResult.reply_needed && !forceShowReply ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    {tr(lang, {
                      en: 'No outgoing reply generated',
                      ru: 'Исходящий ответ не создан',
                      uz: 'Javob xati yaratilmadi',
                    })}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {tr(lang, {
                      en: 'Nothing needs to be sent. Click the alert above to read the full explanation.',
                      ru: 'Ничего не будет отправлено. Нажмите на уведомление выше, чтобы прочитать подробности.',
                      uz: 'Hech narsa yuborish shart emas. To‘liq tushuntirishni o‘qish uchun yuqoridagi xabarni bosing.',
                    })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setForceShowReply(true)}
                    className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {tr(lang, {
                      en: 'Write a reply anyway',
                      ru: 'Всё равно написать ответ',
                      uz: 'Baribir javob yozish',
                    })}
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
                        {isEmailMode
                          ? tr(lang, {
                              en: 'Suggested email reply',
                              ru: 'Предлагаемый текст письма',
                              uz: 'Taklif etilayotgan email javobi',
                            })
                          : tr(lang, {
                              en: `${quickPlatformLabel} message`,
                              ru: `Сообщение для ${quickPlatformLabel}`,
                              uz: `${quickPlatformLabel} xabari`,
                            })}
                      </label>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {metrics?.wordCount ?? 0}{' '}
                        {tr(lang, { en: 'words', ru: 'слов', uz: 'so‘z' })} ·{' '}
                        {hasSlopHits
                          ? tr(lang, {
                              en: 'Contains AI clichés',
                              ru: 'Есть шаблонные фразы ИИ',
                              uz: 'Sun’iy AI iboralari bor',
                            })
                          : tr(lang, {
                              en: 'No fluff',
                              ru: 'Без воды и штампов',
                              uz: 'Ortiqcha so‘zlarsiz',
                            })}
                      </span>
                    </div>
                    <textarea
                      id="draft-output"
                      rows={isEmailMode ? 6 : 4}
                      value={editableReply}
                      onChange={(e) => void handleEditReply(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-3.5 text-base leading-relaxed text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                    />
                    {draftResult.matched_products && draftResult.matched_products.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                          <Package className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                          <span>
                            {tr(lang, {
                              en: 'From your product catalog:',
                              ru: 'Данные из каталога продуктов:',
                              uz: 'Mahsulot katalogingizdan:',
                            })}
                          </span>
                        </span>
                        {draftResult.matched_products.map((prod) => (
                          <span
                            key={prod.product_id}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-800"
                          >
                            {prod.name} ·{' '}
                            <span className="font-mono text-blue-700">{prod.price}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Checklist + Actions */}
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      {canUnlockReply ? (
                        <Unlock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
                      )}
                      <span>
                        {draftResult.proposed_commitments.length > 0
                          ? tr(lang, {
                              en: 'Confirm your promises before sending or copying',
                              ru: 'Подтвердите обещания перед отправкой или копированием',
                              uz: 'Yuborish yoki nusxalashdan oldin va’dalarni tasdiqlang',
                            })
                          : tr(lang, {
                              en: 'Ready to send',
                              ru: 'Готово к отправке',
                              uz: 'Yuborishga tayyor',
                            })}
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
                              className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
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
                                    ·{' '}
                                    {item.source_doc_id ||
                                      tr(lang, {
                                        en: 'Unverified',
                                        ru: 'Не подтверждено',
                                        uz: 'Tasdiqlanmagan',
                                      })}
                                  </span>
                                </div>
                              </div>
                              <span className="text-xs font-medium text-slate-500">
                                {checked
                                  ? tr(lang, {
                                      en: 'Checked',
                                      ru: 'Подтверждено',
                                      uz: 'Tasdiqlandi',
                                    })
                                  : tr(lang, {
                                      en: 'Check',
                                      ru: 'Отметить',
                                      uz: 'Belgilash',
                                    })}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {needsManager && (
                      <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                        <input
                          type="text"
                          value={managerName}
                          onChange={(e) => setManagerName(e.target.value)}
                          placeholder={tr(lang, {
                            en: 'Approver name for this rate or term...',
                            ru: 'Имя утверждающего для этой ставки/условия...',
                            uz: 'Ushbu narx yoki shartni tasdiqlovchi ismi...',
                          })}
                          className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:min-w-[200px] sm:flex-1 sm:py-1.5 sm:text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setManagerName(
                              user.displayName ||
                                user.email ||
                                tr(lang, {
                                  en: 'Account Owner',
                                  ru: 'Владелец аккаунта',
                                  uz: 'Hisob egasi',
                                })
                            )
                          }
                          className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:w-auto"
                        >
                          {tr(lang, {
                            en: 'Approve as myself',
                            ru: 'Согласовать от моего имени',
                            uz: 'O‘z nomimdan tasdiqlash',
                          })}
                        </button>
                      </div>
                    )}

                    <div className="flex flex-col items-stretch justify-between gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                      <span className="text-xs text-slate-500">
                        {!contradictionResolved
                          ? tr(lang, {
                              en: 'Fix the rule warning above first',
                              ru: 'Сначала исправьте конфликт правил выше',
                              uz: 'Avval yuqoridagi qoida ziddiyatini tuzating',
                            })
                          : !allPromisesChecked
                            ? tr(lang, {
                                en: 'Check all items above to unlock',
                                ru: 'Отметьте все обещания выше для разблокировки',
                                uz: 'Ochish uchun yuqoridagi barcha bandlarni belgilang',
                              })
                            : needsManager && !managerName.trim()
                              ? tr(lang, {
                                  en: 'Enter approver name to unlock',
                                  ru: 'Введите имя согласующего для разблокировки',
                                  uz: 'Ochish uchun tasdiqlovchi ismini kiriting',
                                })
                              : tr(lang, {
                                  en: 'Verified against your rules',
                                  ru: 'Проверено по вашим правилам',
                                  uz: 'Qoidalaringiz bo‘yicha tekshirilgan',
                                })}
                      </span>

                      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                        <button
                          type="button"
                          disabled={!canUnlockReply || isApproving}
                          onClick={() => void handleConfirmAndCopy()}
                          className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 whitespace-nowrap shrink-0 ${
                            isEmailMode && gmailAccessToken
                              ? 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
                              : 'bg-slate-950 text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600'
                          }`}
                        >
                          {copied ? (
                            <>
                              <CheckCircle2
                                className="h-3.5 w-3.5 text-emerald-600"
                                aria-hidden="true"
                              />
                              <span>
                                {tr(lang, {
                                  en: 'Copied!',
                                  ru: 'Скопировано!',
                                  uz: 'Nusxalandi!',
                                })}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {isApproving
                                  ? tr(lang, {
                                      en: 'Saving...',
                                      ru: 'Сохранение...',
                                      uz: 'Saqlanmoqda...',
                                    })
                                  : isEmailMode
                                    ? tr(lang, {
                                        en: 'Confirm & Copy',
                                        ru: 'Подтвердить и скопировать',
                                        uz: 'Tasdiqlash va nusxalash',
                                      })
                                    : tr(lang, {
                                        en: 'Confirm & Copy Message',
                                        ru: 'Подтвердить и скопировать сообщение',
                                        uz: 'Tasdiqlash va xabarni nusxalash',
                                      })}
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
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 whitespace-nowrap shrink-0"
                            >
                              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {tr(lang, {
                                  en: 'Save Gmail Draft',
                                  ru: 'Сохранить черновик Gmail',
                                  uz: 'Gmail qoralama saqlash',
                                })}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={!canUnlockReply}
                              onClick={() => openGmailConfirmation('send')}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:min-h-0 whitespace-nowrap shrink-0"
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {tr(lang, {
                                  en: 'Send via Gmail',
                                  ru: 'Отправить через Gmail',
                                  uz: 'Gmail orqali yuborish',
                                })}
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {actionNotice && (
                    <p className="text-xs font-medium text-emerald-700">{actionNotice}</p>
                  )}

                  {projectSavedNotice && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                      <span className="font-medium">{projectSavedNotice}</span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('projects')}
                        className="font-semibold underline hover:text-emerald-950"
                      >
                        {tr(lang, {
                          en: 'Open Projects',
                          ru: 'Открыть Проекты',
                          uz: 'Loyihalarni ochish',
                        })}
                      </button>
                    </div>
                  )}

                  {/* Post-Reply "Add Task to Projects?" Prompt */}
                  {projectPrompt && (
                    <form
                      onSubmit={handleSavePromptedProject}
                      className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <FolderPlus
                            className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
                            aria-hidden="true"
                          />
                          <div>
                            <h3 className="text-xs font-bold text-slate-950">
                              {tr(lang, {
                                en: 'Did you accept this task? Add it to Projects?',
                                ru: 'Вы взяли эту задачу в работу? Добавить в Проекты?',
                                uz: 'Ushbu vazifani qabul qildingizmi? Loyihalarga qo‘shamizmi?',
                              })}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {tr(lang, {
                                en: 'Choose whether to save this task and pick its starting status (Pending, Working, or Done).',
                                ru: 'Выберите, добавить ли задачу и какой статус ей поставить: Ожидает, В работе или Готово.',
                                uz: 'Vazifani saqlashni xohlaysizmi va qaysi holatni tanlaysiz: Kutilmoqda, Jarayonda yoki Bajarildi?',
                              })}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProjectPrompt(null)}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          {tr(lang, {
                            en: 'No, skip',
                            ru: 'Не добавлять',
                            uz: 'Yo‘q, kerak emas',
                          })}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            {tr(lang, {
                              en: 'Task / Project Name',
                              ru: 'Название проекта',
                              uz: 'Loyiha / Vazifa nomi',
                            })}
                          </label>
                          <input
                            required
                            maxLength={160}
                            value={projectPrompt.title}
                            onChange={(e) =>
                              setProjectPrompt({ ...projectPrompt, title: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base text-slate-900 sm:py-1.5 sm:text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            {tr(lang, { en: 'Client', ru: 'Клиент', uz: 'Mijoz' })}
                          </label>
                          <input
                            maxLength={160}
                            value={projectPrompt.clientName}
                            onChange={(e) =>
                              setProjectPrompt({ ...projectPrompt, clientName: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base text-slate-900 sm:py-1.5 sm:text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            {tr(lang, {
                              en: 'Due Date',
                              ru: 'Срок сдачи',
                              uz: 'Topshirish sanasi',
                            })}
                          </label>
                          <input
                            type="date"
                            required
                            value={projectPrompt.dueDate}
                            onChange={(e) =>
                              setProjectPrompt({ ...projectPrompt, dueDate: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-base text-slate-900 tabular-nums sm:py-1.5 sm:text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col items-stretch justify-between gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-700">
                            {tr(lang, { en: 'Status:', ru: 'Статус:', uz: 'Holat:' })}
                          </span>
                          {(
                            [
                              {
                                id: 'Pending',
                                label: tr(lang, {
                                  en: 'Pending',
                                  ru: 'Ожидает',
                                  uz: 'Kutilmoqda',
                                }),
                              },
                              {
                                id: 'Working',
                                label: tr(lang, {
                                  en: 'Working',
                                  ru: 'В работе',
                                  uz: 'Jarayonda',
                                }),
                              },
                              {
                                id: 'Done',
                                label: tr(lang, {
                                  en: 'Done',
                                  ru: 'Готово',
                                  uz: 'Bajarildi',
                                }),
                              },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                setProjectPrompt({ ...projectPrompt, status: st.id })
                              }
                              className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 ${
                                projectPrompt.status === st.id
                                  ? 'border-slate-950 bg-slate-950 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                          <button
                            type="button"
                            onClick={() => setProjectPrompt(null)}
                            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0"
                          >
                            {tr(lang, { en: 'Skip', ru: 'Пропустить', uz: 'O‘tkazib yuborish' })}
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingProject}
                            className="min-h-[42px] rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 sm:min-h-0"
                          >
                            {isSavingProject
                              ? tr(lang, {
                                  en: 'Adding...',
                                  ru: 'Добавление...',
                                  uz: 'Qo‘shilmoqda...',
                                })
                              : tr(lang, {
                                  en: 'Add to Projects',
                                  ru: 'Добавить в Проекты',
                                  uz: 'Loyihalarga qo‘shish',
                                })}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </motion.div>

      {/* Full Info Modal when user clicks Alert / Warning card */}
      {alertModalOpen && draftResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="alert-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-safe shadow-xl sm:rounded-2xl sm:p-6">
            <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden" aria-hidden="true" />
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
                    ? tr(lang, {
                        en: 'Rule Conflict Details',
                        ru: 'Подробности конфликта правил',
                        uz: 'Qoida ziddiyati tafsilotlari',
                      })
                    : draftResult.user_notice?.title ||
                      tr(lang, {
                        en: 'Notice Details',
                        ru: 'Подробности уведомления',
                        uz: 'Bildirishnoma tafsilotlari',
                      })}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                aria-label={tr(lang, {
                  en: 'Close details',
                  ru: 'Закрыть подробности',
                  uz: 'Tafsilotlarni yopish',
                })}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
                        <span className="font-semibold">
                          {tr(lang, {
                            en: 'Rule affected: ',
                            ru: 'Нарушенное правило: ',
                            uz: 'Buzilgan qoida: ',
                          })}
                        </span>
                        {draftResult.contradiction_check.cited_rule}
                      </p>
                    )}
                    {draftResult.contradiction_check.offending_span && (
                      <p className="text-slate-700">
                        <span className="font-semibold">
                          {tr(lang, {
                            en: 'Flagged text: ',
                            ru: 'Спорная формулировка: ',
                            uz: 'Muammoli matn: ',
                          })}
                        </span>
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
                  <div className="font-semibold text-slate-900">
                    {tr(lang, {
                      en: 'Missing information:',
                      ru: 'Недостающие данные:',
                      uz: 'Yetishmayotgan ma’lumotlar:',
                    })}
                  </div>
                  <ul className="mt-1 list-disc pl-4 text-slate-700 space-y-1">
                    {draftResult.unanswerable_gaps.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2.5">
              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                className="min-h-[44px] w-full rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:order-3 sm:min-h-0 sm:w-auto"
              >
                {tr(lang, { en: 'Got it', ru: 'Понятно', uz: 'Tushunarli' })}
              </button>

              {!draftResult.reply_needed && !forceShowReply && (
                <button
                  type="button"
                  onClick={() => {
                    setForceShowReply(true);
                    setAlertModalOpen(false);
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:order-2 sm:min-h-0 sm:w-auto"
                >
                  {tr(lang, {
                    en: 'Write a reply anyway',
                    ru: 'Всё равно написать ответ',
                    uz: 'Baribir javob yozish',
                  })}
                </button>
              )}

              {draftResult.contradiction_check.verdict === 'CONTRADICTION' &&
                !contradictionResolved &&
                draftResult.contradiction_check.safe_replacement && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUseSafeVersion();
                      setAlertModalOpen(false);
                    }}
                    className="min-h-[44px] w-full rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 sm:order-1 sm:min-h-0 sm:w-auto"
                  >
                    {tr(lang, {
                      en: 'Fix using safe version',
                      ru: 'Исправить по правилам',
                      uz: 'Qoidaga mos variantga almashtirish',
                    })}
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before Gmail Send or Draft */}
      {pendingGmailAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-safe shadow-xl sm:rounded-2xl sm:p-6">
            <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden" aria-hidden="true" />
            <h2 id="gmail-confirm-title" className="text-lg font-bold text-slate-950">
              {pendingGmailAction.mode === 'send'
                ? tr(lang, {
                    en: 'Send this email via Gmail?',
                    ru: 'Отправить это письмо через Gmail?',
                    uz: 'Ushbu xatni Gmail orqali yuboraylikmi?',
                  })
                : tr(lang, {
                    en: 'Save this reply as a Gmail draft?',
                    ru: 'Сохранить этот ответ как черновик Gmail?',
                    uz: 'Ushbu javobni Gmail qoralama sifatida saqlaylikmi?',
                  })}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {pendingGmailAction.mode === 'send'
                ? tr(lang, {
                    en: 'Review the recipient, subject, and message before it is sent.',
                    ru: 'Проверьте получателя, тему и текст письма перед отправкой.',
                    uz: 'Yuborishdan oldin qabul qiluvchi, mavzu va xat matnini tekshiring.',
                  })
                : tr(lang, {
                    en: 'A draft will be created in your Gmail account.',
                    ru: 'В вашем аккаунте Gmail будет создан новый черновик.',
                    uz: 'Gmail hisobingizda yangi qoralama yaratiladi.',
                  })}
            </p>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <span className="font-semibold text-slate-700">
                  {tr(lang, { en: 'To: ', ru: 'Кому: ', uz: 'Kimga: ' })}
                </span>
                <span className="text-slate-900">{pendingGmailAction.to}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">
                  {tr(lang, { en: 'Subject: ', ru: 'Тема: ', uz: 'Mavzu: ' })}
                </span>
                <span className="text-slate-900">{pendingGmailAction.subject}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 whitespace-pre-wrap leading-relaxed text-slate-800">
                {pendingGmailAction.body}
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
              <button
                type="button"
                disabled={isExecutingGmail}
                onClick={() => setPendingGmailAction(null)}
                className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
              <button
                type="button"
                disabled={isExecutingGmail}
                onClick={() => void handleConfirmGmailAction()}
                className="min-h-[44px] w-full rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:min-h-0 sm:w-auto"
              >
                {isExecutingGmail
                  ? pendingGmailAction.mode === 'send'
                    ? tr(lang, {
                        en: 'Sending...',
                        ru: 'Отправка...',
                        uz: 'Yuborilmoqda...',
                      })
                    : tr(lang, {
                        en: 'Saving draft...',
                        ru: 'Сохранение черновика...',
                        uz: 'Qoralama saqlanmoqda...',
                      })
                  : pendingGmailAction.mode === 'send'
                    ? tr(lang, {
                        en: 'Confirm & Send',
                        ru: 'Подтвердить и отправить',
                        uz: 'Tasdiqlash va yuborish',
                      })
                    : tr(lang, {
                        en: 'Save Draft',
                        ru: 'Сохранить черновик',
                        uz: 'Qoralamani saqlash',
                      })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
