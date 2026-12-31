import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { authedAiFetch } from '../lib/apiClient.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
import {
  getLeadStatusClass,
  getLeadStatusLabel,
  isValidEmailAddress,
  safeHttpUrl,
} from '../lib/outreachUtils.ts';
import type { AgentConfig, LeadStatus, OutreachLead, OutreachProfile } from '../shared/types.ts';

interface ContactsViewProps {
  leads: OutreachLead[];
  profile: OutreachProfile;
  agentConfig: AgentConfig;
  gmailConnected: boolean;
  initialLeadId?: string | null;
  onConnectGmail: () => Promise<string | null>;
  onSaveLead: (lead: Partial<OutreachLead>) => Promise<OutreachLead>;
  onDeleteLead: (leadId: string) => Promise<void>;
  onSaveGmailDraft: (lead: OutreachLead) => Promise<OutreachLead>;
  onSendLeadEmail: (lead: OutreachLead) => Promise<OutreachLead>;
  onCopyLeadEmail: (lead: OutreachLead) => Promise<void>;
}

const FILTER_TABS: Array<{ id: 'all' | LeadStatus; label: { en: string; ru: string; uz: string } }> = [
  { id: 'all', label: { en: 'All', ru: 'Все', uz: 'Barchasi' } },
  { id: 'discovered', label: { en: 'Discovered', ru: 'Найдены', uz: 'Topilgan' } },
  { id: 'draft_ready', label: { en: 'Draft Ready', ru: 'Готов черновик', uz: 'Tayyor' } },
  { id: 'gmail_draft', label: { en: 'In Gmail', ru: 'В Gmail', uz: 'Gmailda' } },
  { id: 'sent', label: { en: 'Sent', ru: 'Отправлено', uz: 'Yuborilgan' } },
  { id: 'replied', label: { en: 'Replied', ru: 'Ответили', uz: 'Javob keldi' } },
];

export const ContactsView: React.FC<ContactsViewProps> = ({
  leads,
  profile,
  agentConfig,
  gmailConnected,
  initialLeadId = null,
  onConnectGmail,
  onSaveLead,
  onDeleteLead,
  onSaveGmailDraft,
  onSendLeadEmail,
  onCopyLeadEmail,
}) => {
  const { lang } = useI18n();
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(initialLeadId);
  const [customNote, setCustomNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Local controlled edit fields for active lead (unlocks Send via Gmail immediately while typing)
  const activeLead = useMemo(
    () => leads.find((l) => l.leadId === activeLeadId) ?? null,
    [leads, activeLeadId]
  );
  const [emailInput, setEmailInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('');
  const [bodyInput, setBodyInput] = useState('');
  const [findingEmail, setFindingEmail] = useState(false);

  React.useEffect(() => {
    setEmailInput(activeLead?.email ?? '');
    setSubjectInput(activeLead?.draftSubject ?? '');
    setBodyInput(activeLead?.draftBody ?? '');
  }, [activeLead?.leadId, activeLead?.updatedAt]);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    role: '',
    organization: '',
    email: '',
    focusArea: '',
    sourceUrl: '',
  });
  const [confirmSendBatch, setConfirmSendBatch] = useState<OutreachLead[] | null>(null);
  const [draftModal, setDraftModal] = useState<{
    targets: OutreachLead[];
    openSendAfter: boolean;
    onlyMissingDrafts: boolean;
    goal: string;
  } | null>(null);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return (
        lead.name.toLowerCase().includes(q) ||
        lead.organization.toLowerCase().includes(q) ||
        lead.role.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        lead.focusArea.toLowerCase().includes(q)
      );
    });
  }, [leads, statusFilter, searchTerm]);

  const toggleSelect = (leadId: string) => {
    setSelectedIds((prev) =>
      prev.includes(leadId) ? prev.filter((id) => id !== leadId) : [...prev, leadId]
    );
  };

  const selectedLeads = useMemo(
    () => leads.filter((l) => selectedIds.includes(l.leadId)),
    [leads, selectedIds]
  );

  const unsentLeads = useMemo(
    () => leads.filter((l) => l.status !== 'sent' && l.status !== 'replied' && l.status !== 'skipped'),
    [leads]
  );

  const readyToSendLeads = useMemo(
    () => unsentLeads.filter((l) => l.draftBody.trim().length > 0),
    [unsentLeads]
  );

  const selectedReadyLeads = useMemo(
    () => selectedLeads.filter((l) => l.draftBody.trim().length > 0),
    [selectedLeads]
  );

  const allVisibleSelected = useMemo(
    () => filteredLeads.length > 0 && filteredLeads.every((l) => selectedIds.includes(l.leadId)),
    [filteredLeads, selectedIds]
  );

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredLeads.map((l) => l.leadId));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredLeads.map((l) => l.leadId)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const showTempNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? null : cur)), 2800);
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContact.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await onSaveLead({
        name: newContact.name.trim(),
        role: newContact.role.trim(),
        organization: newContact.organization.trim(),
        email: newContact.email.trim(),
        emailVerifiedFromSource: false,
        focusArea: newContact.focusArea.trim(),
        sourceUrl: safeHttpUrl(newContact.sourceUrl),
        sourceTitle: newContact.organization.trim() || newContact.name.trim(),
        sources: safeHttpUrl(newContact.sourceUrl)
          ? [{ title: newContact.organization.trim() || 'Source', url: safeHttpUrl(newContact.sourceUrl) }]
          : [],
        status: 'discovered',
      });
      setShowAddModal(false);
      setNewContact({ name: '', role: '', organization: '', email: '', focusArea: '', sourceUrl: '' });
      setActiveLeadId(saved.leadId);
      showTempNotice(
        tr(lang, { en: 'Contact added.', ru: 'Контакт добавлен.', uz: 'Kontakt qo‘shildi.' })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add contact.');
    } finally {
      setBusy(false);
    }
  };

  const handleDraftLead = async (lead: OutreachLead, instruction = '') => {
    setBusy(true);
    setError(null);
    try {
      let workingLead = lead;
      if (!isValidEmailAddress(workingLead.email) && workingLead.name.trim()) {
        setBulkStatus(
          tr(lang, {
            en: `Searching public email for ${workingLead.name}...`,
            ru: `Ищем публичный email для ${workingLead.name}...`,
            uz: `${workingLead.name} uchun ochiq email qidirilmoqda...`,
          })
        );
        try {
          const emailRes = await authedAiFetch('/api/v1/contacts/find-email', {
            method: 'POST',
            body: JSON.stringify({
              name: workingLead.name,
              organization: workingLead.organization,
              sourceUrl: workingLead.sourceUrl,
            }),
          });
          const emailData = (await emailRes.json().catch(() => ({}))) as {
            found?: { email: string; sourceUrl: string; sourceTitle: string } | null;
          };
          if (emailData.found?.email && isValidEmailAddress(emailData.found.email)) {
            setEmailInput(emailData.found.email);
            const mergedSources = workingLead.sources.some((s) => s.url === emailData.found!.sourceUrl)
              ? workingLead.sources
              : [...workingLead.sources, { title: emailData.found.sourceTitle, url: emailData.found.sourceUrl }].slice(0, 6);
            workingLead = await onSaveLead({
              ...workingLead,
              email: emailData.found.email,
              emailVerifiedFromSource: true,
              sources: mergedSources,
            });
          }
        } catch {
          // Handled below by email check
        } finally {
          setBulkStatus(null);
        }
      }

      if (!isValidEmailAddress(workingLead.email)) {
        setError(
          tr(lang, {
            en: `No email found for ${workingLead.name}. Add an email address before drafting.`,
            ru: `Email для ${workingLead.name} не найден. Добавьте адрес перед написанием письма.`,
            uz: `${workingLead.name} uchun email topilmadi. Xat yozishdan oldin email kiriting.`,
          })
        );
        return;
      }

      const writerModel =
        agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;
      const res = await authedAiFetch('/api/v1/outreach/write', {
        method: 'POST',
        body: JSON.stringify({
          lead: workingLead,
          campaignGoal:
            workingLead.matchReason ||
            profile.goals ||
            'Introduce myself based on my profile and ask about collaboration or opportunities.',
          profile,
          model: writerModel,
          customInstruction: instruction,
          includeSignature: agentConfig.autoIncludeSignature,
          lang,
        }),
      });
      const data = (await res.json()) as {
        subject?: string;
        body?: string;
        slopPassed?: boolean;
        slopHits?: number;
        wordCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not draft email.');
      await onSaveLead({
        ...workingLead,
        draftSubject: data.subject || workingLead.draftSubject,
        draftBody: data.body || workingLead.draftBody,
        status: 'draft_ready',
        slopPassed: data.slopPassed !== false,
        slopHits: Number(data.slopHits || 0),
        wordCount: Number(data.wordCount || 0),
      });
      setCustomNote('');
      showTempNotice(
        tr(lang, { en: 'Draft updated.', ru: 'Черновик обновлен.', uz: 'Qoralama yangilandi.' })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate draft.');
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const handleFindEmail = async (lead: OutreachLead) => {
    setFindingEmail(true);
    setError(null);
    try {
      const res = await authedAiFetch('/api/v1/contacts/find-email', {
        method: 'POST',
        body: JSON.stringify({
          name: lead.name,
          organization: lead.organization,
          sourceUrl: lead.sourceUrl,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        found?: { email: string; sourceUrl: string; sourceTitle: string } | null;
      };
      if (data.found?.email) {
        setEmailInput(data.found.email);
        const mergedSources = lead.sources.some((s) => s.url === data.found!.sourceUrl)
          ? lead.sources
          : [...lead.sources, { title: data.found.sourceTitle, url: data.found.sourceUrl }].slice(0, 6);
        await onSaveLead({
          ...lead,
          email: data.found.email,
          emailVerifiedFromSource: true,
          sources: mergedSources,
        });
        showTempNotice(
          tr(lang, {
            en: `Found public email: ${data.found.email}`,
            ru: `Найден публичный email: ${data.found.email}`,
            uz: `Ochiq email topildi: ${data.found.email}`,
          })
        );
      } else {
        setError(
          tr(lang, {
            en: 'No public email appeared in search snippets. Use the Google link to check their faculty page and paste it in.',
            ru: 'Публичный email не найден в сниппетах. Откройте поиск Google, найдите страницу факультета и вставьте адрес.',
            uz: 'Qidiruv natijalarida ochiq email topilmadi. Google havolasidan fakultet sahifasini ochib, emailni kiriting.',
          })
        );
      }
    } catch {
      setError(
        tr(lang, {
          en: 'Could not look up email right now.',
          ru: 'Не удалось выполнить поиск email.',
          uz: 'Email qidirib bo‘lmadi.',
        })
      );
    } finally {
      setFindingEmail(false);
    }
  };

  const findMissingEmailsForLeads = async (targets: OutreachLead[]): Promise<OutreachLead[]> => {
    const missing = targets.filter((l) => !isValidEmailAddress(l.email) && l.name.trim());
    if (missing.length === 0) return targets;

    setBulkStatus(
      tr(lang, {
        en: `Searching public emails for ${missing.length} contact${missing.length === 1 ? '' : 's'}...`,
        ru: `Ищем публичные email для ${missing.length} конт...`,
        uz: `${missing.length} ta kontakt uchun ochiq email qidirilmoqda...`,
      })
    );

    const updatedById = new Map<string, OutreachLead>();
    for (let offset = 0; offset < missing.length; offset += 8) {
      const chunk = missing.slice(offset, offset + 8);
      await Promise.all(
        chunk.map(async (lead) => {
          try {
            const res = await authedAiFetch('/api/v1/contacts/find-email', {
              method: 'POST',
              body: JSON.stringify({
                name: lead.name,
                organization: lead.organization,
                sourceUrl: lead.sourceUrl,
              }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              found?: { email: string; sourceUrl: string; sourceTitle: string } | null;
            };
            if (data.found?.email && isValidEmailAddress(data.found.email)) {
              const mergedSources = lead.sources.some((s) => s.url === data.found!.sourceUrl)
                ? lead.sources
                : [...lead.sources, { title: data.found.sourceTitle, url: data.found.sourceUrl }].slice(0, 6);
              const saved = await onSaveLead({
                ...lead,
                email: data.found.email,
                emailVerifiedFromSource: true,
                sources: mergedSources,
              });
              updatedById.set(lead.leadId, saved);
            }
          } catch {
            // Ignore individual lookup failure
          }
        })
      );
    }

    return targets.map((l) => updatedById.get(l.leadId) ?? l);
  };

  const handleBulkFindEmails = async (targets: OutreachLead[]) => {
    if (targets.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const beforeMissing = targets.filter((l) => !isValidEmailAddress(l.email)).length;
      if (beforeMissing === 0) {
        showTempNotice(
          tr(lang, {
            en: 'All selected contacts already have email addresses.',
            ru: 'У всех выбранных контактов уже есть email.',
            uz: 'Tanlangan barcha kontaktlarda email bor.',
          })
        );
        return;
      }
      const updated = await findMissingEmailsForLeads(targets);
      const afterMissing = updated.filter((l) => !isValidEmailAddress(l.email)).length;
      const foundCount = Math.max(0, beforeMissing - afterMissing);
      showTempNotice(
        foundCount > 0
          ? tr(lang, {
              en: `Found ${foundCount} public email${foundCount === 1 ? '' : 's'}.`,
              ru: `Найдено публичных email: ${foundCount}.`,
              uz: `${foundCount} ta ochiq email topildi.`,
            })
          : tr(lang, {
              en: 'No new public emails found. You can paste them manually or click Google.',
              ru: 'Новые публичные email не найдены. Можно вставить вручную или открыть Google.',
              uz: 'Yangi ochiq email topilmadi. Qo‘lda kiriting yoki Google orqali qidiring.',
            })
      );
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const runBatchDraftPipeline = async (
    rawTargets: OutreachLead[],
    options: {
      goalText: string;
      onlyMissingDrafts?: boolean;
      findMissingEmails?: boolean;
      openSendModalAfter?: boolean;
    }
  ) => {
    if (rawTargets.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      let working = [...rawTargets];
      if (options.findMissingEmails) {
        working = await findMissingEmailsForLeads(working);
      }

      const candidateDrafts = options.onlyMissingDrafts
        ? working.filter((l) => !l.draftBody.trim())
        : working;
      const toDraft = candidateDrafts.filter((l) => isValidEmailAddress(l.email));
      const skippedNoEmail = candidateDrafts.length - toDraft.length;

      if (toDraft.length === 0 && skippedNoEmail > 0) {
        setError(
          tr(lang, {
            en: `No public emails found for ${skippedNoEmail} contact${skippedNoEmail === 1 ? '' : 's'} — skipped drafting until emails are added.`,
            ru: `Публичный email не найден (${skippedNoEmail} конт.) — черновики не создавались.`,
            uz: `${skippedNoEmail} ta kontakt uchun ochiq email topilmadi — email qo‘shilmaguncha xat yozilmadi.`,
          })
        );
        if (!options.openSendModalAfter) return;
      } else if (skippedNoEmail > 0) {
        showTempNotice(
          tr(lang, {
            en: `Skipping ${skippedNoEmail} contact${skippedNoEmail === 1 ? '' : 's'} with no email found.`,
            ru: `Пропущено контактов без email: ${skippedNoEmail}.`,
            uz: `Email topilmagan ${skippedNoEmail} ta kontakt o‘tkazib yuboriladi.`,
          })
        );
      }

      if (toDraft.length > 0) {
        const writerModel =
          agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;
        const campaignGoal = options.goalText.trim();
        if (!campaignGoal) {
          throw new Error(
            tr(lang, {
              en: 'Describe what the emails should say before drafting.',
              ru: 'Опишите, о чем должны быть письма, перед генерацией.',
              uz: 'Xat yozishdan oldin ular nima haqida bo‘lishini kiriting.',
            })
          );
        }
        const savedById = new Map<string, OutreachLead>();
        let partialErr: string | undefined;

        for (let offset = 0; offset < toDraft.length; offset += 8) {
          const chunk = toDraft.slice(offset, offset + 8);
          setBulkStatus(
            tr(lang, {
              en: `Drafting ${chunk.length} email${chunk.length === 1 ? '' : 's'} in one batch...`,
              ru: `Пишем ${chunk.length} писем одним запросом...`,
              uz: `${chunk.length} ta xat bitta so‘rovda yozilmoqda...`,
            })
          );
          const res = await authedAiFetch('/api/v1/outreach/write-batch', {
            method: 'POST',
            body: JSON.stringify({
              leads: chunk,
              campaignGoal,
              profile,
              model: writerModel,
              includeSignature: agentConfig.autoIncludeSignature,
              lang,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            results?: Array<{
              leadId: string;
              subject: string;
              body: string;
              slopPassed: boolean;
              slopHits: number;
              wordCount: number;
            }>;
            error?: string;
            partialError?: string;
          };
          if (!res.ok) {
            throw new Error(data.error || 'Could not generate email drafts.');
          }
          if (data.partialError) partialErr = data.partialError;
          for (const draft of data.results ?? []) {
            const targetLead = chunk.find((l) => l.leadId === draft.leadId);
            if (!targetLead) continue;
            const saved = await onSaveLead({
              ...targetLead,
              draftSubject: draft.subject,
              draftBody: draft.body,
              status: targetLead.status === 'sent' ? 'sent' : 'draft_ready',
              slopPassed: draft.slopPassed !== false,
              slopHits: Number(draft.slopHits || 0),
              wordCount: Number(draft.wordCount || 0),
            });
            savedById.set(saved.leadId, saved);
          }
        }

        working = working.map((l) => savedById.get(l.leadId) ?? l);
        const draftedCount = savedById.size;
        if (partialErr) {
          setError(partialErr);
        }
        if (draftedCount > 0 && !options.openSendModalAfter) {
          showTempNotice(
            tr(lang, {
              en: `Drafted ${draftedCount} email${draftedCount === 1 ? '' : 's'}.`,
              ru: `Подготовлено писем: ${draftedCount}.`,
              uz: `${draftedCount} ta xat tayyorlandi.`,
            })
          );
        }
      }

      if (options.openSendModalAfter) {
        const hasSendable = working.some(
          (l) => isValidEmailAddress(l.email) && l.draftBody.trim().length > 0
        );
        if (hasSendable) {
          setConfirmSendBatch(working);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate email drafts.');
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const openDraftContextModal = (
    targets: OutreachLead[],
    openSendAfter: boolean,
    onlyMissingDrafts: boolean
  ) => {
    if (targets.length === 0) return;
    setError(null);
    setDraftModal({
      targets,
      openSendAfter,
      onlyMissingDrafts,
      goal: profile.goals?.trim() || '',
    });
  };

  const handleSendReadyOnly = async (targets: OutreachLead[]) => {
    const withDrafts = targets.filter((l) => l.draftBody.trim().length > 0);
    if (withDrafts.length === 0) {
      openDraftContextModal(targets, true, true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const resolved = await findMissingEmailsForLeads(withDrafts);
      setConfirmSendBatch(resolved);
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const handleSubmitDraftModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftModal) return;
    const goalText = draftModal.goal.trim();
    if (!goalText) return;
    const current = draftModal;
    setDraftModal(null);
    await runBatchDraftPipeline(current.targets, {
      goalText,
      onlyMissingDrafts: current.onlyMissingDrafts,
      findMissingEmails: true,
      openSendModalAfter: current.openSendAfter,
    });
  };

  const handleBulkGmailDrafts = async () => {
    if (selectedLeads.length === 0) return;
    setBusy(true);
    setError(null);
    let savedCount = 0;
    let lastErr: string | null = null;
    try {
      const resolved = await findMissingEmailsForLeads(selectedLeads);
      const valid = resolved.filter((l) => isValidEmailAddress(l.email) && l.draftBody.trim());
      if (valid.length === 0) {
        setError(
          tr(lang, {
            en: 'Select contacts that have both a valid email and a draft.',
            ru: 'Выберите контакты с заполненным email и черновиком.',
            uz: 'Email va qoralamasi mavjud kontaktlarni tanlang.',
          })
        );
        return;
      }
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      for (let i = 0; i < valid.length; i += 1) {
        setBulkStatus(
          tr(lang, {
            en: `Saving Gmail draft ${i + 1}/${valid.length}...`,
            ru: `Сохраняем черновик Gmail ${i + 1}/${valid.length}...`,
            uz: `Gmail qoralama saqlanmoqda ${i + 1}/${valid.length}...`,
          })
        );
        try {
          await onSaveGmailDraft(valid[i]);
          savedCount += 1;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Failed to save Gmail draft.';
        }
      }
      setSelectedIds([]);
      if (lastErr) setError(lastErr);
      if (savedCount > 0) {
        showTempNotice(
          tr(lang, {
            en: `Saved ${savedCount}/${valid.length} draft${savedCount === 1 ? '' : 's'} to Gmail.`,
            ru: `Сохранено в черновики Gmail: ${savedCount}/${valid.length}.`,
            uz: `${savedCount}/${valid.length} ta qoralama Gmailga saqlandi.`,
          })
        );
      }
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const handleConfirmedSendBatch = async () => {
    if (!confirmSendBatch || confirmSendBatch.length === 0) return;
    const toSend = confirmSendBatch.filter((l) => isValidEmailAddress(l.email) && l.draftBody.trim());
    setConfirmSendBatch(null);
    if (toSend.length === 0) return;

    setBusy(true);
    setError(null);
    let sentCount = 0;
    let lastErr: string | null = null;
    try {
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      for (let i = 0; i < toSend.length; i += 1) {
        setBulkStatus(
          tr(lang, {
            en: `Sending ${i + 1}/${toSend.length} via Gmail...`,
            ru: `Отправляем ${i + 1}/${toSend.length} через Gmail...`,
            uz: `Gmail orqali yuborilmoqda ${i + 1}/${toSend.length}...`,
          })
        );
        try {
          await onSendLeadEmail(toSend[i]);
          sentCount += 1;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Failed to send via Gmail.';
        }
      }
      setSelectedIds([]);
      if (lastErr) setError(lastErr);
      if (sentCount > 0) {
        showTempNotice(
          tr(lang, {
            en: `Sent ${sentCount}/${toSend.length} email${sentCount === 1 ? '' : 's'} via Gmail.`,
            ru: `Отправлено писем через Gmail: ${sentCount}/${toSend.length}.`,
            uz: `Gmail orqali ${sentCount}/${toSend.length} ta xat yuborildi.`,
          })
        );
      }
    } finally {
      setBulkStatus(null);
      setBusy(false);
    }
  };

  const handleDelete = async (leadId: string) => {
    setBusy(true);
    setError(null);
    try {
      await onDeleteLead(leadId);
      setSelectedIds((prev) => prev.filter((id) => id !== leadId));
      if (activeLeadId === leadId) setActiveLeadId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete contact.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-14">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {tr(lang, { en: 'Contacts Queue', ru: 'Очередь контактов', uz: 'Kontaktlar navbati' })}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tr(lang, {
              en: 'Review sources, refine emails, and approve every send through Gmail.',
              ru: 'Проверяйте источники, редактируйте письма и подтверждайте отправку через Gmail.',
              uz: 'Manbalarni tekshiring, xatlarni tahrirlang va Gmail orqali tasdiqlab yuboring.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {readyToSendLeads.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSendReadyOnly(readyToSendLeads)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              {tr(lang, {
                en: `Send Ready (${readyToSendLeads.length})`,
                ru: `Отправить готовые (${readyToSendLeads.length})`,
                uz: `Tayyorlarini yuborish (${readyToSendLeads.length})`,
              })}
            </button>
          )}
          {unsentLeads.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => openDraftContextModal(unsentLeads, true, true)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {tr(lang, {
                en: `Draft & Send (${unsentLeads.length})`,
                ru: `Написать и отправить (${unsentLeads.length})`,
                uz: `Yozish va yuborish (${unsentLeads.length})`,
              })}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr(lang, { en: 'Add Contact', ru: 'Добавить контакт', uz: 'Kontakt qo‘shish' })}
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1">
          {FILTER_TABS.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-950 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                {tr(lang, tab.label)}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={tr(lang, {
              en: 'Search name, org, or email...',
              ru: 'Поиск по имени, вузу, email...',
              uz: 'Ism, tashkilot yoki email...',
            })}
            className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedLeads.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs">
          <span className="font-semibold text-slate-900">
            {selectedLeads.length}{' '}
            {tr(lang, { en: 'selected', ru: 'выбрано', uz: 'tanlandi' })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBulkFindEmails(selectedLeads)}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {tr(lang, { en: 'Find Emails', ru: 'Найти email', uz: 'Email topish' })}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => openDraftContextModal(selectedLeads, false, false)}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {tr(lang, { en: 'Draft Selected', ru: 'Написать выбранным', uz: 'Xat yozish' })}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBulkGmailDrafts()}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {tr(lang, { en: 'Save Gmail Drafts', ru: 'В черновики Gmail', uz: 'Gmail qoralamaga' })}
            </button>
            {selectedReadyLeads.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendReadyOnly(selectedReadyLeads)}
                className="min-h-[34px] rounded-lg border border-blue-300 bg-white px-3 font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
              >
                {tr(lang, {
                  en: `Send Ready (${selectedReadyLeads.length})`,
                  ru: `Отправить (${selectedReadyLeads.length})`,
                  uz: `Yuborish (${selectedReadyLeads.length})`,
                })}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => openDraftContextModal(selectedLeads, true, true)}
              className="min-h-[34px] rounded-lg bg-blue-700 px-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {tr(lang, { en: 'Draft & Send', ru: 'Написать и отправить', uz: 'Yozish va yuborish' })}
            </button>
          </div>
        </div>
      )}

      {bulkStatus && (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          <span>{bulkStatus}</span>
        </p>
      )}
      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {notice && (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      {/* Main Split View */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className={`${activeLead ? 'lg:col-span-5' : 'lg:col-span-12'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
          {filteredLeads.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                {tr(lang, {
                  en: 'No contacts here yet',
                  ru: 'Пока нет контактов',
                  uz: 'Hozircha kontaktlar yo‘q',
                })}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {tr(lang, {
                  en: 'Run a search in Studio or add someone manually.',
                  ru: 'Запустите поиск в Студии или добавьте контакт вручную.',
                  uz: 'Studiyada qidiruv boshlang yoki qo‘lda qo‘shing.',
                })}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-xs text-slate-600">
                <label className="inline-flex cursor-pointer items-center gap-2.5 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    {tr(lang, {
                      en: `Select all (${filteredLeads.length})`,
                      ru: `Выбрать все (${filteredLeads.length})`,
                      uz: `Barchasini tanlash (${filteredLeads.length})`,
                    })}
                  </span>
                </label>
                {selectedLeads.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    {tr(lang, { en: 'Clear', ru: 'Сбросить', uz: 'Tozalash' })}
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => {
                const isSelected = selectedIds.includes(lead.leadId);
                const isActive = activeLeadId === lead.leadId;
                return (
                  <li
                    key={lead.leadId}
                    className={`flex items-start gap-3 px-4 py-3.5 transition-colors ${
                      isActive ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(lead.leadId)}
                      aria-label={`Select ${lead.name}`}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setActiveLeadId(lead.leadId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-bold text-slate-950">{lead.name}</p>
                        <span className={`text-[11px] font-semibold ${getLeadStatusClass(lead.status)}`}>
                          {getLeadStatusLabel(lead.status, lang)}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-600">
                        {[lead.role, lead.organization].filter(Boolean).join(' · ') || '—'}
                      </p>
                      <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
                        {lead.email ||
                          tr(lang, {
                            en: 'No public email yet',
                            ru: 'Email не указан',
                            uz: 'Email kiritilmagan',
                          })}
                      </p>
                    </button>
                  </li>
                );
              })}
              </ul>
            </>
          )}
        </div>

        {/* Active Contact Detail Panel */}
        {activeLead && (
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-950">{activeLead.name}</h2>
                <p className="text-xs text-slate-600">
                  {[activeLead.role, activeLead.organization].filter(Boolean).join(' · ')}
                </p>
                {activeLead.focusArea && (
                  <p className="mt-1.5 text-xs text-slate-700">{activeLead.focusArea}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveLeadId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                aria-label={tr(lang, { en: 'Close detail', ru: 'Закрыть', uz: 'Yopish' })}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Source Links */}
            {(activeLead.sourceUrl || activeLead.sources.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                {(() => {
                  const urls = new Map<string, string>();
                  const primary = safeHttpUrl(activeLead.sourceUrl);
                  if (primary) urls.set(primary, activeLead.sourceTitle || primary);
                  for (const s of activeLead.sources) {
                    const clean = safeHttpUrl(s.url);
                    if (clean && !urls.has(clean)) urls.set(clean, s.title || clean);
                  }
                  return Array.from(urls.entries()).map(([url, title]) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <span className="truncate max-w-[260px]">{title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ));
                })()}
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {tr(lang, { en: 'Email', ru: 'Email', uz: 'Email' })}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={findingEmail || busy}
                      onClick={() => void handleFindEmail(activeLead)}
                      className="text-[11px] font-semibold text-blue-700 hover:underline disabled:opacity-50"
                    >
                      {findingEmail
                        ? tr(lang, { en: 'Searching...', ru: 'Поиск...', uz: 'Qidirilmoqda...' })
                        : tr(lang, { en: 'Find Email', ru: 'Найти email', uz: 'Email topish' })}
                    </button>
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(`"${activeLead.name}" "${activeLead.organization}" email`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
                    >
                      Google
                    </a>
                    <a
                      href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([activeLead.name, activeLead.organization].filter(Boolean).join(' '))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
                    >
                      LinkedIn
                    </a>
                  </div>
                </div>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onBlur={() => {
                    const clean = emailInput.trim();
                    if (clean !== activeLead.email) {
                      void onSaveLead({ ...activeLead, email: clean });
                    }
                  }}
                  placeholder="name@university.edu"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-base sm:text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {tr(lang, { en: 'Status', ru: 'Статус', uz: 'Holat' })}
                </label>
                <select
                  value={activeLead.status}
                  onChange={(e) =>
                    void onSaveLead({
                      ...activeLead,
                      status: e.target.value as LeadStatus,
                    })
                  }
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {(['discovered', 'draft_ready', 'gmail_draft', 'sent', 'replied', 'skipped'] as LeadStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {getLeadStatusLabel(st, lang)}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {tr(lang, { en: 'Subject', ru: 'Тема', uz: 'Mavzu' })}
                </label>
                <input
                  type="text"
                  value={subjectInput}
                  onChange={(e) => setSubjectInput(e.target.value)}
                  onBlur={() => {
                    const clean = subjectInput.trim();
                    if (clean !== activeLead.draftSubject) {
                      void onSaveLead({ ...activeLead, draftSubject: clean });
                    }
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 text-base sm:text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {tr(lang, { en: 'Email Body', ru: 'Текст письма', uz: 'Xat matni' })}
                </label>
                <textarea
                  rows={7}
                  value={bodyInput}
                  onChange={(e) => setBodyInput(e.target.value)}
                  onBlur={() => {
                    if (bodyInput !== activeLead.draftBody) {
                      void onSaveLead({
                        ...activeLead,
                        draftBody: bodyInput,
                        wordCount: bodyInput.split(/\s+/).filter(Boolean).length,
                      });
                    }
                  }}
                  placeholder={tr(lang, {
                    en: 'Click Rewrite to draft a personalized email from your profile...',
                    ru: 'Нажмите «Написать», чтобы создать письмо по вашему профилю...',
                    uz: 'Profilingizdan xat yozish uchun «Qayta yozish» tugmasini bosing...',
                  })}
                  className="mt-1 w-full resize-y rounded-lg border border-slate-200 p-3 text-base sm:text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Regenerate with custom note */}
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder={tr(lang, {
                    en: 'Optional tweak (e.g., mention my PyTorch project)...',
                    ru: 'Пожелание (напр., упомяни мой проект на PyTorch)...',
                    uz: 'Qo‘shimcha ko‘rsatma (mas., PyTorch loyihamni eslat)...',
                  })}
                  className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-base sm:text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDraftLead(activeLead, customNote)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {activeLead.draftBody.trim()
                    ? tr(lang, { en: 'Rewrite', ru: 'Переписать', uz: 'Qayta yozish' })
                    : tr(lang, { en: 'Draft Email', ru: 'Написать письмо', uz: 'Xat yozish' })}
                </button>
              </div>
            </div>

            {(!isValidEmailAddress(emailInput) || !bodyInput.trim()) && (
              <p className="mt-3 text-[11px] font-medium text-amber-700">
                {!isValidEmailAddress(emailInput)
                  ? tr(lang, {
                      en: 'Add a recipient email address above (or click Find Email) to unlock Send via Gmail and Gmail Draft.',
                      ru: 'Добавьте email получателя выше (или нажмите «Найти email»), чтобы включить отправку и черновик Gmail.',
                      uz: 'Gmail orqali yuborish va qoralama uchun yuqoriga email kiriting (yoki «Email topish» ni bosing).',
                    })
                  : tr(lang, {
                      en: 'Write or generate an email body above to unlock Send via Gmail.',
                      ru: 'Напишите или сгенерируйте текст письма выше, чтобы отправить его.',
                      uz: 'Yuborish uchun yuqorida xat matnini yozing yoki yarating.',
                    })}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    busy ||
                    !isValidEmailAddress(emailInput) ||
                    !bodyInput.trim()
                  }
                  onClick={() => {
                    const updated: OutreachLead = {
                      ...activeLead,
                      email: emailInput.trim(),
                      draftSubject: subjectInput.trim(),
                      draftBody: bodyInput,
                      wordCount: bodyInput.split(/\s+/).filter(Boolean).length,
                    };
                    void onSaveLead(updated);
                    setConfirmSendBatch([updated]);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr(lang, { en: 'Send via Gmail', ru: 'Отправить', uz: 'Yuborish' })}
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    !isValidEmailAddress(emailInput) ||
                    !bodyInput.trim()
                  }
                  onClick={async () => {
                    setBusy(true);
                    try {
                      if (!gmailConnected) {
                        const token = await onConnectGmail();
                        if (!token) return;
                      }
                      const updated: OutreachLead = {
                        ...activeLead,
                        email: emailInput.trim(),
                        draftSubject: subjectInput.trim(),
                        draftBody: bodyInput,
                        wordCount: bodyInput.split(/\s+/).filter(Boolean).length,
                      };
                      await onSaveLead(updated);
                      await onSaveGmailDraft(updated);
                      showTempNotice(
                        tr(lang, {
                          en: 'Saved in Gmail drafts.',
                          ru: 'Сохранено в черновиках Gmail.',
                          uz: 'Gmail qoralamaga saqlandi.',
                        })
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to save draft.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr(lang, { en: 'Gmail Draft', ru: 'Черновик', uz: 'Qoralama' })}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onCopyLeadEmail(activeLead);
                    setCopiedId(activeLead.leadId);
                    window.setTimeout(() => setCopiedId(null), 1600);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === activeLead.leadId ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedId === activeLead.leadId
                    ? tr(lang, { en: 'Copied', ru: 'Скопировано', uz: 'Nusxalandi' })
                    : tr(lang, { en: 'Copy', ru: 'Копировать', uz: 'Nusxa' })}
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete(activeLead.leadId)}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Delete', ru: 'Удалить', uz: 'O‘chirish' })}
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Add Contact Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4"
        >
          <form
            onSubmit={(e) => void handleAddContact(e)}
            className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-950">
                {tr(lang, { en: 'Add Contact', ru: 'Новый контакт', uz: 'Yangi kontakt' })}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {[
                { key: 'name', label: tr(lang, { en: 'Full name *', ru: 'Имя *', uz: 'To‘liq ism *' }), required: true },
                { key: 'role', label: tr(lang, { en: 'Role / title', ru: 'Должность', uz: 'Lavozim' }) },
                { key: 'organization', label: tr(lang, { en: 'University / company', ru: 'Вуз / компания', uz: 'Universitet / kompaniya' }) },
                { key: 'email', label: tr(lang, { en: 'Email address', ru: 'Email', uz: 'Email' }), type: 'email' },
                { key: 'focusArea', label: tr(lang, { en: 'Focus area / why reach out', ru: 'Тематика / причина', uz: 'Yo‘nalish / sabab' }) },
                { key: 'sourceUrl', label: tr(lang, { en: 'Profile / lab URL', ru: 'Ссылка на сайт / профиль', uz: 'Sayt / profil havolasi' }), type: 'url' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-semibold text-slate-700">{f.label}</label>
                  <input
                    type={f.type || 'text'}
                    required={f.required}
                    value={newContact[f.key as keyof typeof newContact]}
                    onChange={(e) =>
                      setNewContact((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-base sm:text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
              <button
                type="submit"
                disabled={busy || !newContact.name.trim()}
                className="min-h-[42px] rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {tr(lang, { en: 'Save Contact', ru: 'Сохранить', uz: 'Saqlash' })}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Draft Context Modal — asks user what emails should say before running AI */}
      {draftModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4"
        >
          <form
            onSubmit={(e) => void handleSubmitDraftModal(e)}
            className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  {tr(lang, {
                    en: 'What should these emails say?',
                    ru: 'О чем должны быть письма?',
                    uz: 'Bu xatlar nima haqida bo‘lsin?',
                  })}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {(() => {
                    const missingCount = draftModal.targets.filter((l) => !l.draftBody.trim()).length;
                    const total = draftModal.targets.length;
                    const willDraft = draftModal.onlyMissingDrafts ? missingCount : total;
                    if (willDraft === 0) {
                      return tr(lang, {
                        en: `All ${total} contacts already have drafts. Uncheck below to rewrite them, or continue to send.`,
                        ru: `У всех ${total} контактов уже есть черновики. Снимите галочку ниже, чтобы переписать их, или перейдите к отправке.`,
                        uz: `Barcha ${total} ta kontaktda qoralama bor. Qayta yozish uchun quyidagi belgini olib tashlang yoki yuborishga o‘ting.`,
                      });
                    }
                    return tr(lang, {
                      en: `Give Writer AI your goal so it drafts tailored emails for ${willDraft} contact${willDraft === 1 ? '' : 's'}. Missing emails will be searched first.`,
                      ru: `Укажите цель, чтобы Writer AI написал персональные письма (${willDraft}). Недостающие email найдутся автоматически.`,
                      uz: `Writer AI ${willDraft} ta kontakt uchun mos xat yozishi uchun maqsadingizni kiriting. Yetishmayotgan emaillar avval qidiriladi.`,
                    });
                  })()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Message goal / context *',
                  ru: 'Цель и контекст писем *',
                  uz: 'Xat maqsadi / konteksti *',
                })}
              </label>
              <textarea
                rows={4}
                required={!draftModal.onlyMissingDrafts || draftModal.targets.some((l) => !l.draftBody.trim())}
                maxLength={1500}
                value={draftModal.goal}
                onChange={(e) =>
                  setDraftModal((prev) => (prev ? { ...prev, goal: e.target.value } : prev))
                }
                placeholder={tr(lang, {
                  en: 'e.g., Ask if I can help their lab with Python data analysis or simulations this semester and suggest a 15-min call.',
                  ru: 'Например: предложить помощь лаборатории с анализом данных на Python или симуляциями и попросить о 15-минутном созвоне.',
                  uz: 'Masalan: laboratoriyaga Python ma’lumotlar tahlili yoki simulyatsiyada yordam berishni taklif qilib, 15 daqiqalik qo‘ng‘iroq so‘rang.',
                })}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={draftModal.onlyMissingDrafts}
                onChange={(e) =>
                  setDraftModal((prev) =>
                    prev ? { ...prev, onlyMissingDrafts: e.target.checked } : prev
                  )
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>
                {tr(lang, {
                  en: 'Keep existing drafts (only draft contacts missing one)',
                  ru: 'Сохранить готовые черновики (писать только там, где их нет)',
                  uz: 'Mavjud qoralamalarni saqlash (faqat bo‘sh kontaktlarga yozish)',
                })}
              </span>
            </label>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDraftModal(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
              <button
                type="submit"
                disabled={
                  (draftModal.onlyMissingDrafts
                    ? draftModal.targets.some((l) => !l.draftBody.trim())
                    : true) && !draftModal.goal.trim()
                }
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45"
              >
                {draftModal.openSendAfter ? (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr(lang, {
                      en: 'Continue to Review & Send',
                      ru: 'Написать и проверить отправку',
                      uz: 'Yozish va yuborishni ko‘rish',
                    })}
                  </>
                ) : (
                  tr(lang, {
                    en: 'Generate Drafts',
                    ru: 'Создать черновики',
                    uz: 'Qoralamalar yaratish',
                  })
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Send Batch Modal */}
      {confirmSendBatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <h2 className="text-lg font-bold text-slate-950">
              {tr(lang, {
                en: 'Confirm Gmail Send',
                ru: 'Подтвердите отправку',
                uz: 'Yuborishni tasdiqlang',
              })}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {tr(lang, {
                en: 'Only contacts with a valid email address and draft text will be sent.',
                ru: 'Будут отправлены только письма с корректным email и текстом.',
                uz: 'Faqat to‘g‘ri email va matnga ega xatlar yuboriladi.',
              })}
            </p>
            <ul className="mt-4 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {confirmSendBatch.map((lead) => {
                const ready = isValidEmailAddress(lead.email) && Boolean(lead.draftBody.trim());
                return (
                  <li key={lead.leadId} className="flex items-start justify-between gap-2 px-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-950 truncate">{lead.name}</p>
                      <p className="flex items-center gap-1 text-slate-500 truncate">
                        <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{lead.email || '—'}</span>
                      </p>
                      {lead.draftSubject && (
                        <p className="text-slate-600 truncate">{lead.draftSubject}</p>
                      )}
                    </div>
                    <span className={`shrink-0 font-semibold ${ready ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {ready
                        ? tr(lang, { en: 'Ready', ru: 'Готово', uz: 'Tayyor' })
                        : tr(lang, { en: 'Skipped', ru: 'Пропуск', uz: 'O‘tkaziladi' })}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmSendBatch(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
              <button
                type="button"
                disabled={
                  !confirmSendBatch.some((l) => isValidEmailAddress(l.email) && l.draftBody.trim())
                }
                onClick={() => void handleConfirmedSendBatch()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Send Now', ru: 'Отправить сейчас', uz: 'Hozir yuborish' })}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
