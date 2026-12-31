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
      const writerModel =
        agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;
      const res = await authedAiFetch('/api/v1/outreach/write', {
        method: 'POST',
        body: JSON.stringify({
          lead,
          campaignGoal:
            lead.matchReason ||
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
        ...lead,
        draftSubject: data.subject || lead.draftSubject,
        draftBody: data.body || lead.draftBody,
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

  const handleBulkDraft = async () => {
    if (selectedLeads.length === 0) return;
    setBusy(true);
    setError(null);
    let done = 0;
    try {
      for (const lead of selectedLeads) {
        await handleDraftLead(lead);
        done += 1;
      }
      showTempNotice(
        tr(lang, {
          en: `Drafted ${done} email${done === 1 ? '' : 's'}.`,
          ru: `Подготовлено писем: ${done}.`,
          uz: `${done} ta xat tayyorlandi.`,
        })
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGmailDrafts = async () => {
    const valid = selectedLeads.filter((l) => isValidEmailAddress(l.email) && l.draftBody.trim());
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
    setBusy(true);
    setError(null);
    try {
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      for (const lead of valid) {
        await onSaveGmailDraft(lead);
      }
      setSelectedIds([]);
      showTempNotice(
        tr(lang, {
          en: `Saved ${valid.length} draft${valid.length === 1 ? '' : 's'} to Gmail.`,
          ru: `Сохранено в черновики Gmail: ${valid.length}.`,
          uz: `${valid.length} ta qoralama Gmailga saqlandi.`,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Gmail drafts.');
    } finally {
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
    try {
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      for (const lead of toSend) {
        await onSendLeadEmail(lead);
      }
      setSelectedIds([]);
      showTempNotice(
        tr(lang, {
          en: `Sent ${toSend.length} email${toSend.length === 1 ? '' : 's'} via Gmail.`,
          ru: `Отправлено писем через Gmail: ${toSend.length}.`,
          uz: `Gmail orqali ${toSend.length} ta xat yuborildi.`,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send via Gmail.');
    } finally {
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
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-blue-700 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {tr(lang, { en: 'Add Contact', ru: 'Добавить контакт', uz: 'Kontakt qo‘shish' })}
        </button>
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
              onClick={() => void handleBulkDraft()}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50"
            >
              {tr(lang, { en: 'Draft Selected', ru: 'Написать выбранным', uz: 'Xat yozish' })}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBulkGmailDrafts()}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50"
            >
              {tr(lang, { en: 'Save Gmail Drafts', ru: 'В черновики Gmail', uz: 'Gmail qoralamaga' })}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmSendBatch(selectedLeads)}
              className="min-h-[34px] rounded-lg bg-blue-700 px-3 font-semibold text-white hover:bg-blue-800"
            >
              {tr(lang, { en: 'Send via Gmail', ru: 'Отправить через Gmail', uz: 'Gmail orqali yuborish' })}
            </button>
          </div>
        </div>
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
