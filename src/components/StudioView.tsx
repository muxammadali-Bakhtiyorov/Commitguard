import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { authedAiFetch } from '../lib/apiClient.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
import {
  countFilledProfileFields,
  getModelLabel,
  getProfileFieldLabel,
  isValidEmailAddress,
  safeHttpUrl,
} from '../lib/outreachUtils.ts';
import type {
  AgentConfig,
  OutreachCampaign,
  OutreachLead,
  OutreachProfile,
  ProfileEditableField,
  ProfileUpdateProposal,
  SourceCitation,
} from '../shared/types.ts';

interface StudioViewProps {
  existingLeads: OutreachLead[];
  profile: OutreachProfile;
  agentConfig: AgentConfig;
  gmailConnected: boolean;
  onConnectGmail: () => Promise<string | null>;
  onSaveCampaign: (campaign: Partial<OutreachCampaign>) => Promise<OutreachCampaign>;
  onSaveLead: (lead: Partial<OutreachLead>) => Promise<OutreachLead>;
  onSaveProfile: (next: Partial<OutreachProfile>) => Promise<OutreachProfile>;
  onSaveGmailDraft: (lead: OutreachLead) => Promise<OutreachLead>;
  onSendLeadEmail: (lead: OutreachLead) => Promise<OutreachLead>;
  onCopyLeadEmail: (lead: OutreachLead) => Promise<void>;
  onOpenContacts: (leadId?: string) => void;
  onOpenProfile: () => void;
  onOpenAgents: () => void;
}

type RunPhase = 'idle' | 'scouting' | 'writing' | 'done' | 'error';

export const StudioView: React.FC<StudioViewProps> = ({
  existingLeads,
  profile,
  agentConfig,
  gmailConnected,
  onConnectGmail,
  onSaveCampaign,
  onSaveLead,
  onSaveProfile,
  onSaveGmailDraft,
  onSendLeadEmail,
  onCopyLeadEmail,
  onOpenContacts,
  onOpenProfile,
  onOpenAgents,
}) => {
  const { lang } = useI18n();

  const [prompt, setPrompt] = useState('');
  const [leadCount, setLeadCount] = useState<number>(agentConfig.defaultLeadCount || 4);
  const [runPhase, setRunPhase] = useState<RunPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [campaignSummary, setCampaignSummary] = useState('');
  const [citations, setCitations] = useState<SourceCitation[]>([]);
  const [results, setResults] = useState<OutreachLead[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState<string>('');
  const [progressCounts, setProgressCounts] = useState<{ drafted: number; total: number }>({
    drafted: 0,
    total: 0,
  });

  // Quick per-card action states
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);
  const [confirmSendLead, setConfirmSendLead] = useState<OutreachLead | null>(null);

  // Quick "Tell AI to remember something" drawer
  const [memoryNote, setMemoryNote] = useState('');
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [memoryProposal, setMemoryProposal] = useState<ProfileUpdateProposal | null>(null);
  const [memorySavedNotice, setMemorySavedNotice] = useState(false);

  const isRunning = runPhase === 'scouting' || runPhase === 'writing';

  // Keep Studio result cards in sync with edits, Gmail drafts, or sends done in Contacts
  useEffect(() => {
    if (isRunning) return;
    setResults((prev) => {
      if (prev.length === 0) return prev;
      const byId = new Map(existingLeads.map((item) => [item.leadId, item]));
      let changed = false;
      const next = prev.map((local) => {
        const live = byId.get(local.leadId);
        if (!live) return local;
        if (live.updatedAt !== local.updatedAt || live.status !== local.status) {
          changed = true;
          return live;
        }
        return local;
      });
      return changed ? next : prev;
    });
  }, [existingLeads, isRunning]);

  const filledFields = useMemo(
    () =>
      countFilledProfileFields({
        fullName: profile.fullName,
        headline: profile.headline,
        bio: profile.bio,
        education: profile.education,
        skills: profile.skills,
        achievements: profile.achievements,
        goals: profile.goals,
        links: profile.links,
        tonePreference: profile.tonePreference,
        signature: profile.signature,
      }),
    [profile]
  );

  const starters = [
    {
      label: tr(lang, {
        en: 'Research Professors',
        ru: 'Профессора для исследований',
        uz: 'Tadqiqot professorlari',
      }),
      prompt: tr(lang, {
        en: 'Find professors working on applied AI, computer vision, or robotics who collaborate with students and share a public faculty email.',
        ru: 'Найди профессоров, работающих над прикладным ИИ, компьютерным зрением или робототехникой, которые открыты к студентам.',
        uz: 'Amaliy AI, kompyuter ko‘rish yoki robototexnika bo‘yicha talabalar bilan ishlaydigan va ochiq emaili bor professorlarni top.',
      }),
    },
    {
      label: tr(lang, {
        en: 'Startup Founders',
        ru: 'Основатели стартапов',
        uz: 'Startap asoschilari',
      }),
      prompt: tr(lang, {
        en: 'Find early-stage software founders building developer tools or automation products so I can ask for a short intro chat.',
        ru: 'Найди основателей ранних софт-стартапов в сфере автоматизации и dev-инструментов, чтобы предложить короткое знакомство.',
        uz: 'Dasturchi vositalari yoki avtomatlashtirish mahsulotlarini yaratayotgan startap asoschilarini top.',
      }),
    },
    {
      label: tr(lang, {
        en: 'Internship Mentors',
        ru: 'Менторы и стажировки',
        uz: 'Mentorlar va amaliyot',
      }),
      prompt: tr(lang, {
        en: 'Find engineering leads or researchers hosting open internships or mentorship programs matching my skills.',
        ru: 'Найди тимлидов или исследователей, которые берут стажеров или менторят по моему профилю.',
        uz: 'Mening ko‘nikmalarimga mos amaliyot yoki mentorlik taklif qiladigan muhandis yoki tadqiqotchilarni top.',
      }),
    },
    {
      label: tr(lang, {
        en: 'Design / Agency Clients',
        ru: 'Потенциальные клиенты',
        uz: 'Potensial mijozlar',
      }),
      prompt: tr(lang, {
        en: 'Find small tech studios or product teams that publicly list contact emails and might benefit from my work.',
        ru: 'Найди небольшие продуктовые студии или команды с открытыми контактами, которым может быть полезен мой опыт.',
        uz: 'Ochiq aloqa emailiga ega va mening xizmatlarim foydali bo‘lishi mumkin bo‘lgan kichik jamoalarni top.',
      }),
    },
  ];

  const handleRunOutreach = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || runPhase === 'scouting' || runPhase === 'writing') return;

    setRunPhase('scouting');
    setErrorMessage(null);
    setCampaignSummary('');
    setCitations([]);
    setResults([]);
    setFallbackNotice('');
    setProgressCounts({ drafted: 0, total: 0 });
    setStatusMessage(
      tr(lang, {
        en:
          agentConfig.mode === 'dual'
            ? 'Scout AI is searching the live web for real contacts...'
            : 'AI is searching the live web for real contacts...',
        ru:
          agentConfig.mode === 'dual'
            ? 'Scout AI ищет реальные контакты в сети...'
            : 'ИИ ищет реальные контакты в сети...',
        uz:
          agentConfig.mode === 'dual'
            ? 'Scout AI internetdan haqiqiy kontaktlarni qidirmoqda...'
            : 'AI internetdan haqiqiy kontaktlarni qidirmoqda...',
      })
    );

    const campaignId = `CAMP-${Date.now().toString(36).toUpperCase()}`;
    const scoutModel = agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.scoutModel;
    const writerModel = agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;

    const existingMap = new Map(existingLeads.map((item) => [item.leadId, item]));
    const excludeNames = Array.from(
      new Set(existingLeads.map((l) => l.name.trim()).filter(Boolean))
    ).slice(0, 150);
    const excludeEmails = Array.from(
      new Set(existingLeads.map((l) => l.email.trim().toLowerCase()).filter(Boolean))
    ).slice(0, 150);
    const excludeUrls = Array.from(
      new Set(existingLeads.map((l) => l.sourceUrl.trim()).filter(Boolean))
    ).slice(0, 150);

    try {
      const response = await authedAiFetch('/api/v1/outreach/run', {
        method: 'POST',
        body: JSON.stringify({
          prompt: cleanPrompt,
          mode: agentConfig.mode,
          scoutModel,
          writerModel,
          count: leadCount,
          lang,
          includeSignature: agentConfig.autoIncludeSignature,
          profile,
          campaignId,
          excludeNames,
          excludeEmails,
          excludeUrls,
        }),
      });

      if (!response.ok || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errPayload.error ||
            tr(lang, {
              en: 'Could not start outreach run.',
              ru: 'Не удалось запустить поиск и генерацию.',
              uz: 'Qidiruv va xat yozishni boshlab bo‘lmadi.',
            })
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const collectedLeads: OutreachLead[] = [];
      let receivedTerminalError = false;

      const processBlock = (block: string) => {
        const lines = block.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'stage') {
          if (payload.phase === 'writing') {
            setRunPhase('writing');
            setProgressCounts({ drafted: 0, total: Number(payload.total || 0) });
          } else {
            setRunPhase('scouting');
          }
          if (typeof payload.message === 'string') {
            setStatusMessage(payload.message);
          }
        } else if (eventName === 'scout_results') {
          const leads = Array.isArray(payload.leads) ? (payload.leads as OutreachLead[]) : [];
          collectedLeads.splice(0, collectedLeads.length, ...leads);
          setResults([...leads]);
          setProgressCounts({ drafted: 0, total: leads.length });
          if (Array.isArray(payload.citations)) {
            setCitations(payload.citations as SourceCitation[]);
          }
          if (typeof payload.summary === 'string') {
            setCampaignSummary(payload.summary);
          }
          if (typeof payload.fallbackNotice === 'string' && payload.fallbackNotice.trim()) {
            setFallbackNotice(payload.fallbackNotice.trim());
          }
        } else if (eventName === 'lead_error') {
          if (typeof payload.error === 'string' && payload.error.trim()) {
            setErrorMessage(payload.error.trim());
          }
        } else if (eventName === 'lead_drafted') {
          const lead = payload.lead as OutreachLead;
          const idx = collectedLeads.findIndex((item) => item.leadId === lead.leadId);
          if (idx >= 0) collectedLeads[idx] = lead;
          else collectedLeads.push(lead);
          setResults([...collectedLeads]);
          setProgressCounts((prev) => ({
            drafted: prev.drafted + 1,
            total: Math.max(prev.total, collectedLeads.length),
          }));
        } else if (eventName === 'error') {
          receivedTerminalError = true;
          setRunPhase('error');
          setErrorMessage(
            String(
              payload.error ||
                tr(lang, {
                  en: 'Outreach run failed.',
                  ru: 'Ошибка запуска.',
                  uz: 'Jarayon xatolik bilan tugadi.',
                })
            )
          );
        } else if (eventName === 'done') {
          const finalLeads = Array.isArray(payload.leads)
            ? (payload.leads as OutreachLead[])
            : collectedLeads;
          const draftedCount = finalLeads.filter((l) => Boolean(l.draftBody?.trim())).length;
          const skippedNoEmail = Number(payload.skippedNoEmail || 0);
          setResults([...finalLeads]);
          if (typeof payload.fallbackNotice === 'string' && payload.fallbackNotice.trim()) {
            setFallbackNotice(payload.fallbackNotice.trim());
          }
          if (typeof payload.writerError === 'string' && payload.writerError.trim()) {
            setErrorMessage(payload.writerError.trim());
          }
          if (!receivedTerminalError) {
            setRunPhase('done');
            if (finalLeads.length === 0) {
              setStatusMessage(
                tr(lang, {
                  en: 'No new contacts found — matching people are already in your Contacts.',
                  ru: 'Новых контактов не найдено — подходящие люди уже есть в разделе «Контакты».',
                  uz: 'Yangi kontaktlar topilmadi — mos odamlar allaqachon «Kontaktlar» bo‘limida bor.',
                })
              );
            } else if (draftedCount === 0 && skippedNoEmail >= finalLeads.length) {
              setStatusMessage(
                tr(lang, {
                  en: `Found ${finalLeads.length} contact${finalLeads.length === 1 ? '' : 's'}, but no email was found yet — skipped drafting until emails are added.`,
                  ru: `Найдено ${finalLeads.length} конт., но email не найден — черновики не создавались.`,
                  uz: `${finalLeads.length} ta kontakt topildi, lekin email topilmadi — email qo‘shilmaguncha xat yozilmadi.`,
                })
              );
            } else if (skippedNoEmail > 0) {
              setStatusMessage(
                tr(lang, {
                  en: `Drafted ${draftedCount} email${draftedCount === 1 ? '' : 's'}; skipped ${skippedNoEmail} contact${skippedNoEmail === 1 ? '' : 's'} with no email yet.`,
                  ru: `Написано писем: ${draftedCount}; пропущено без email: ${skippedNoEmail}.`,
                  uz: `${draftedCount} ta xat yozildi; emailsiz ${skippedNoEmail} ta kontakt o‘tkazib yuborildi.`,
                })
              );
            } else if (draftedCount < finalLeads.length) {
              setStatusMessage(
                tr(lang, {
                  en: `Found ${finalLeads.length} contact${finalLeads.length === 1 ? '' : 's'}, drafted ${draftedCount}/${finalLeads.length} email${draftedCount === 1 ? '' : 's'}.`,
                  ru: `Найдено ${finalLeads.length} конт., написано писем: ${draftedCount}/${finalLeads.length}.`,
                  uz: `${finalLeads.length} ta kontakt topildi, ${draftedCount}/${finalLeads.length} ta xat yozildi.`,
                })
              );
            } else {
              setStatusMessage(
                tr(lang, {
                  en: `Finished: ${finalLeads.length} new contact${finalLeads.length === 1 ? '' : 's'} saved to your queue.`,
                  ru: `Готово: ${finalLeads.length} новых конт. добавлено в очередь.`,
                  uz: `Tayyor: ${finalLeads.length} ta yangi kontakt navbatga qo‘shildi.`,
                })
              );
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          if (part.trim()) processBlock(part);
        }
      }
      if (buffer.trim()) processBlock(buffer);

      if (!receivedTerminalError && collectedLeads.length > 0) {
        const leadsToSave = collectedLeads.filter((lead) => {
          const prev = existingMap.get(lead.leadId);
          return !prev || (prev.status !== 'sent' && prev.status !== 'replied' && prev.status !== 'gmail_draft');
        });
        await onSaveCampaign({
          campaignId,
          prompt: cleanPrompt,
          targetAudience: cleanPrompt.slice(0, 200),
          mode: agentConfig.mode,
          scoutModel,
          writerModel,
          leadCount: leadsToSave.length,
        });
        await Promise.all(leadsToSave.map((lead) => onSaveLead(lead)));
      }
    } catch (err) {
      setRunPhase('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Outreach run failed. Add your API key in AI Setup or check your connection.',
              ru: 'Ошибка запроса. Добавьте свой API-ключ в разделе «Настройка ИИ».',
              uz: 'So‘rov amalga oshmadi. «AI sozlamalari» bo‘limida o‘z API kalitingizni qo‘shing.',
            })
      );
    }
  };

  const handleUpdateResultLead = async (leadId: string, patch: Partial<OutreachLead>) => {
    const existing = results.find((r) => r.leadId === leadId);
    if (!existing) return;
    const nextLocal = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    setResults((prev) => prev.map((r) => (r.leadId === leadId ? nextLocal : r)));
    try {
      const saved = await onSaveLead(nextLocal);
      setResults((prev) => prev.map((r) => (r.leadId === leadId ? saved : r)));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save contact.');
    }
  };

  const handleRegenerateDraft = async (lead: OutreachLead) => {
    if (!isValidEmailAddress(lead.email)) {
      setErrorMessage(
        tr(lang, {
          en: 'Add a valid recipient email before drafting.',
          ru: 'Сначала добавьте корректный email получателя.',
          uz: 'Xat yozishdan oldin to‘g‘ri email manzilini kiriting.',
        })
      );
      return;
    }
    setBusyLeadId(lead.leadId);
    setErrorMessage(null);
    try {
      const writerModel = agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;
      const res = await authedAiFetch('/api/v1/outreach/write', {
        method: 'POST',
        body: JSON.stringify({
          lead,
          campaignGoal: prompt.trim() || lead.matchReason || 'Introduce myself and explore collaboration.',
          profile,
          model: writerModel,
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
      if (!res.ok) {
        throw new Error(data.error || 'Could not regenerate draft.');
      }
      const saved = await onSaveLead({
        ...lead,
        draftSubject: data.subject || lead.draftSubject,
        draftBody: data.body || lead.draftBody,
        status: 'draft_ready',
        slopPassed: data.slopPassed !== false,
        slopHits: Number(data.slopHits || 0),
        wordCount: Number(data.wordCount || 0),
      });
      setResults((prev) => prev.map((item) => (item.leadId === lead.leadId ? saved : item)));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not regenerate email.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleDraftInGmail = async (lead: OutreachLead) => {
    setBusyLeadId(lead.leadId);
    setErrorMessage(null);
    try {
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      const saved = await onSaveGmailDraft(lead);
      setResults((prev) => prev.map((item) => (item.leadId === lead.leadId ? saved : item)));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save Gmail draft.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleConfirmedSend = async () => {
    if (!confirmSendLead) return;
    const target = confirmSendLead;
    setConfirmSendLead(null);
    setBusyLeadId(target.leadId);
    setErrorMessage(null);
    try {
      if (!gmailConnected) {
        const token = await onConnectGmail();
        if (!token) return;
      }
      const saved = await onSendLeadEmail(target);
      setResults((prev) => prev.map((item) => (item.leadId === target.leadId ? saved : item)));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not send email via Gmail.');
    } finally {
      setBusyLeadId(null);
    }
  };

  const handleCopy = async (lead: OutreachLead) => {
    await onCopyLeadEmail(lead);
    setCopiedLeadId(lead.leadId);
    window.setTimeout(() => setCopiedLeadId((cur) => (cur === lead.leadId ? null : cur)), 1800);
  };

  const handleProposeMemory = async () => {
    const note = memoryNote.trim();
    if (!note || memoryLoading) return;
    setMemoryLoading(true);
    setMemoryError(null);
    setMemoryProposal(null);
    setMemorySavedNotice(false);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);
    try {
      const res = await authedAiFetch('/api/v1/profile/chat', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          message: note,
          currentProfile: profile,
          model: agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel,
          lang,
        }),
      });
      const rawText = await res.text();
      let data: (ProfileUpdateProposal & { error?: string }) | null = null;
      try {
        data = rawText ? (JSON.parse(rawText) as ProfileUpdateProposal & { error?: string }) : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        throw new Error(
          data?.error ||
            tr(lang, {
              en: `Server returned an unexpected response (${res.status}). Please try again.`,
              ru: `Сервер вернул неожиданный ответ (${res.status}). Попробуйте еще раз.`,
              uz: `Server kutilmagan javob qaytardi (${res.status}). Qayta urinib ko‘ring.`,
            })
        );
      }
      if (!data) {
        throw new Error(
          tr(lang, {
            en: 'Empty response from AI server. Please try again.',
            ru: 'Пустой ответ от сервера ИИ. Попробуйте еще раз.',
            uz: 'AI serveridan bo‘sh javob keldi. Qayta urinib ko‘ring.',
          })
        );
      }
      setMemoryProposal(data);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setMemoryError(
          tr(lang, {
            en: 'Request timed out after 45s. Please try again or switch to Gemini Helium / Flash Lite in AI Setup.',
            ru: 'Время ожидания истекло (45 сек). Попробуйте снова или выберите Gemini Helium / Flash Lite в разделе «Настройка ИИ».',
            uz: 'So‘rov vaqti tugadi (45 s). Qayta urinib ko‘ring yoki AI sozlama bo‘limida Gemini Helium / Flash Lite tanlang.',
          })
        );
      } else {
        setMemoryError(err instanceof Error ? err.message : 'Failed to prepare memory update.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setMemoryLoading(false);
    }
  };

  const handleApplyMemory = async () => {
    if (!memoryProposal) return;
    setMemoryLoading(true);
    setMemoryError(null);
    try {
      await onSaveProfile({
        ...profile,
        ...memoryProposal.updatedFields,
      });
      setMemoryProposal(null);
      setMemoryNote('');
      setMemorySavedNotice(true);
      window.setTimeout(() => setMemorySavedNotice(false), 3000);
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Could not save profile update.');
    } finally {
      setMemoryLoading(false);
    }
  };

  const handleClearResults = () => {
    setResults([]);
    setCitations([]);
    setCampaignSummary('');
    setFallbackNotice('');
    setErrorMessage(null);
    setStatusMessage('');
    setRunPhase('idle');
    setProgressCounts({ drafted: 0, total: 0 });
  };

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-14">
      {/* Header & Live Mode Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {tr(lang, {
              en: 'Outreach Studio',
              ru: 'Студия рассылки',
              uz: 'Chiquvchi xatlar studiyasi',
            })}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tr(lang, {
              en: 'Describe who you want to reach. Your AIs research real contacts and draft emails from your profile.',
              ru: 'Опишите, кого хотите найти. ИИ найдет реальные контакты и напишет письма по вашему профилю.',
              uz: 'Kim bilan bog‘lanmoqchiligingizni yozing. AI haqiqiy kontaktlarni topadi va profilingizdan xat tayyorlaydi.',
            })}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAgents}
          className="self-start text-left text-xs text-slate-600 transition-colors hover:text-slate-950 sm:text-right"
        >
          <span className="font-semibold text-slate-900">
            {agentConfig.mode === 'dual'
              ? tr(lang, { en: 'Dual AI', ru: 'Два ИИ', uz: 'Ikki AI' })
              : tr(lang, { en: 'Single AI', ru: 'Один ИИ', uz: 'Bitta AI' })}
          </span>
          <span aria-hidden="true"> · </span>
          <span className="font-mono">
            {agentConfig.mode === 'dual'
              ? `${getModelLabel(agentConfig.scoutModel)} → ${getModelLabel(agentConfig.writerModel)}`
              : getModelLabel(agentConfig.primaryModel)}
          </span>
        </button>
      </div>

      {/* Profile Memory Strip */}
      <div className="mt-5 flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-950">
            {tr(lang, {
              en: 'Profile Memory:',
              ru: 'Память профиля:',
              uz: 'Profil xotirasi:',
            })}
          </span>{' '}
          <span className="font-mono tabular-nums text-slate-800">{filledFields}/10</span>{' '}
          {filledFields === 0
            ? tr(lang, {
                en: 'Add a quick bio so emails sound genuinely like you.',
                ru: 'Добавьте пару строк о себе, чтобы письма звучали естественно.',
                uz: 'Xatlar tabiiy chiqishi uchun o‘zingiz haqingizda ma’lumot qo‘shing.',
              })
            : profile.headline || profile.fullName || tr(lang, { en: 'Active across every run', ru: 'Используется в каждом запуске', uz: 'Har bir qidiruvda ishlatiladi' })}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMemoryOpen((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            {tr(lang, {
              en: 'Tell AI to remember',
              ru: 'Сказать ИИ запомнить',
              uz: 'AIga eslab qolishni aytish',
            })}
          </button>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <button
            type="button"
            onClick={onOpenProfile}
            className="text-xs font-medium text-slate-600 hover:text-slate-950"
          >
            {tr(lang, { en: 'Open profile', ru: 'Открыть профиль', uz: 'Profilni ochish' })}
          </button>
        </div>
      </div>

      {/* Inline Chat-to-Profile Drawer */}
      {memoryOpen && (
        <section className="mt-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-950">
              {tr(lang, {
                en: 'Quickly add facts to your profile memory',
                ru: 'Быстро добавьте факты в память профиля',
                uz: 'Profil xotirasiga tezda ma’lumot qo‘shing',
              })}
            </p>
            <button
              type="button"
              onClick={() => setMemoryOpen(false)}
              className="rounded-md p-1 text-slate-500 hover:text-slate-900"
              aria-label={tr(lang, { en: 'Close', ru: 'Закрыть', uz: 'Yopish' })}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={memoryNote}
              onChange={(e) => setMemoryNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleProposeMemory();
                }
              }}
              placeholder={tr(lang, {
                en: 'e.g., I am a sophomore studying CS with a 3.9 GPA and built a PyTorch project...',
                ru: 'Напр.: Я студент 2 курса CS, GPA 3.9, собрал проект на PyTorch...',
                uz: 'Mas.: Men 2-kurs CS talabasiman, GPA 3.9, PyTorch loyiham bor...',
              })}
              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleProposeMemory()}
              disabled={memoryLoading || !memoryNote.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {memoryLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {tr(lang, { en: 'Preview update', ru: 'Предпросмотр', uz: 'Ko‘rib chiqish' })}
            </button>
          </div>

          {memoryError && <p className="mt-2 text-xs text-rose-700">{memoryError}</p>}
          {memorySavedNotice && (
            <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {tr(lang, { en: 'Saved to your profile memory.', ru: 'Сохранено в профиль.', uz: 'Profil xotirasiga saqlandi.' })}
            </p>
          )}

          {memoryProposal && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold text-slate-900">{memoryProposal.assistantMessage}</p>
              <div className="mt-2 space-y-1.5 text-xs text-slate-700">
                {(Object.entries(memoryProposal.updatedFields) as Array<[ProfileEditableField, string]>).map(
                  ([key, value]) => (
                    <div key={key} className="flex flex-col gap-0.5 border-t border-slate-100 pt-1.5">
                      <span className="font-semibold text-slate-900">
                        {getProfileFieldLabel(key, lang)}
                      </span>
                      <span className="whitespace-pre-wrap text-slate-600">{value}</span>
                    </div>
                  )
                )}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyMemory()}
                  disabled={memoryLoading || Object.keys(memoryProposal.updatedFields).length === 0}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr(lang, { en: 'Apply to Profile', ru: 'Сохранить в профиль', uz: 'Profilga qo‘shish' })}
                </button>
                <button
                  type="button"
                  onClick={() => setMemoryProposal(null)}
                  className="min-h-[36px] rounded-lg px-3 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  {tr(lang, { en: 'Discard', ru: 'Отмена', uz: 'Bekor qilish' })}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Command Composer */}
      <form
        onSubmit={(e) => void handleRunOutreach(e)}
        className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap gap-2">
          {starters.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => setPrompt(starter.prompt)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950"
            >
              {starter.label}
            </button>
          ))}
        </div>

        <label htmlFor="outreach-prompt" className="sr-only">
          {tr(lang, {
            en: 'Describe your outreach goal',
            ru: 'Опишите цель рассылки',
            uz: 'Xat maqsadini yozing',
          })}
        </label>
        <textarea
          id="outreach-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={tr(lang, {
            en: 'Example: I am a student looking to join ML/computer vision research. Find 4 professors with active labs and write brief, genuine cold emails using my profile.',
            ru: 'Пример: Я студент и хочу участвовать в исследованиях по ML/CV. Найди 4 профессоров с активными лабораториями и напиши короткие живые письма по моему профилю.',
            uz: 'Misol: Men ML/CV tadqiqotlariga qo‘shilmoqchi bo‘lgan talabaman. Faol laboratoriyali 4 ta professorni top va profilim asosida qisqa, samimiy xatlar yoz.',
          })}
          className="mt-3 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-base sm:text-sm leading-relaxed text-slate-950 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
        />

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <label htmlFor="lead-count" className="font-medium text-slate-700">
              {tr(lang, { en: 'Contacts to find', ru: 'Сколько контактов', uz: 'Kontaktlar soni' })}
            </label>
            <select
              id="lead-count"
              value={leadCount}
              onChange={(e) => setLeadCount(Number(e.target.value))}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {[2, 3, 4, 5, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isRunning || !prompt.trim()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isRunning
                ? tr(lang, { en: 'Running...', ru: 'Выполняется...', uz: 'Bajarilmoqda...' })
                : agentConfig.mode === 'dual'
                  ? tr(lang, {
                      en: 'Run Scout + Writer',
                      ru: 'Запустить Scout + Writer',
                      uz: 'Scout + Writer boshlash',
                    })
                  : tr(lang, {
                      en: 'Find & Draft Emails',
                      ru: 'Найти и написать письма',
                      uz: 'Topish va xat yozish',
                    })}
            </span>
          </button>
        </div>
      </form>

      {/* Live Pipeline Status */}
      {runPhase !== 'idle' && (
        <section
          aria-live="polite"
          className={`mt-5 rounded-xl border px-4 py-3.5 text-sm ${
            runPhase === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : runPhase === 'done'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-blue-200 bg-blue-50/60 text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              {isRunning && <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />}
              {runPhase === 'done' && <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />}
              {runPhase === 'error' && <AlertCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />}
              <span>{runPhase === 'error' ? errorMessage : statusMessage}</span>
            </div>
            {runPhase === 'writing' && progressCounts.total > 0 && (
              <span className="font-mono text-xs tabular-nums text-blue-700">
                {progressCounts.drafted}/{progressCounts.total}
              </span>
            )}
            {runPhase === 'done' && results.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenContacts()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 underline underline-offset-2"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Open Contacts Queue', ru: 'Открыть контакты', uz: 'Kontaktlar navbati' })}
              </button>
            )}
          </div>
          {runPhase === 'done' && campaignSummary && (
            <p className="mt-1.5 text-xs text-slate-700">{campaignSummary}</p>
          )}
          {fallbackNotice && runPhase !== 'error' && (
            <p className="mt-1.5 text-xs text-slate-600">{fallbackNotice}</p>
          )}
          {errorMessage && runPhase !== 'error' && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={onOpenAgents}
                className="shrink-0 font-semibold text-rose-900 underline underline-offset-2"
              >
                {tr(lang, { en: 'Open AI Setup', ru: 'Открыть Настройку ИИ', uz: 'AI sozlamalarini ochish' })}
              </button>
            </div>
          )}
        </section>
      )}

      {runPhase !== 'error' && errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{errorMessage}</p>
        </div>
      )}

      {/* Generated Email Cards */}
      {results.length > 0 && (
        <section className="mt-7 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-950">
              {tr(lang, { en: 'Generated Outreach', ru: 'Подготовленные письма', uz: 'Tayyorlangan xatlar' })}{' '}
              <span className="font-mono text-sm font-medium text-slate-400 tabular-nums">
                {results.length}
              </span>
            </h2>
            {!isRunning && (
              <button
                type="button"
                onClick={handleClearResults}
                className="text-xs font-medium text-slate-500 transition-colors hover:text-slate-900"
              >
                {tr(lang, { en: 'Clear results', ru: 'Очистить', uz: 'Tozalash' })}
              </button>
            )}
          </div>

          {results.map((lead) => {
            const safePrimaryUrl = safeHttpUrl(lead.sourceUrl);
            const hasValidEmail = isValidEmailAddress(lead.email);
            const busy = busyLeadId === lead.leadId;

            return (
              <article
                key={lead.leadId}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                {/* Lead header */}
                <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-base font-bold text-slate-950">{lead.name}</h3>
                      {lead.status === 'sent' && (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          {tr(lang, { en: 'Sent', ru: 'Отправлено', uz: 'Yuborilgan' })}
                        </span>
                      )}
                      {lead.status === 'replied' && (
                        <span className="text-[11px] font-semibold text-blue-700">
                          {tr(lang, { en: 'Replied', ru: 'Есть ответ', uz: 'Javob keldi' })}
                        </span>
                      )}
                      {lead.status === 'gmail_draft' && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          {tr(lang, { en: 'In Gmail', ru: 'В Gmail', uz: 'Gmailda' })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      {[lead.role, lead.organization].filter(Boolean).join(' · ') ||
                        tr(lang, { en: 'Contact', ru: 'Контакт', uz: 'Kontakt' })}
                    </p>
                    {lead.focusArea && (
                      <p className="mt-1.5 text-xs text-slate-700">{lead.focusArea}</p>
                    )}
                    {safePrimaryUrl && (
                      <a
                        href={safePrimaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        <span className="truncate max-w-[260px] sm:max-w-[380px]">
                          {lead.sourceTitle || safePrimaryUrl}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="w-full sm:w-64 shrink-0">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr(lang, { en: 'Recipient Email', ru: 'Email получателя', uz: 'Qabul qiluvchi email' })}
                    </label>
                    <input
                      type="email"
                      value={lead.email}
                      onChange={(e) => {
                        const nextEmail = e.target.value;
                        setResults((prev) =>
                          prev.map((item) =>
                            item.leadId === lead.leadId ? { ...item, email: nextEmail } : item
                          )
                        );
                      }}
                      onBlur={(e) =>
                        void handleUpdateResultLead(lead.leadId, {
                          email: e.target.value.trim(),
                        })
                      }
                      placeholder={tr(lang, {
                        en: 'Add email manually (not listed publicly)',
                        ru: 'Укажите email вручную',
                        uz: 'Emailni qo‘lda kiriting',
                      })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-base sm:text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <p
                      className={`mt-1 text-[11px] ${
                        lead.emailVerifiedFromSource
                          ? 'text-emerald-700'
                          : hasValidEmail
                            ? 'text-slate-500'
                            : 'text-amber-700'
                      }`}
                    >
                      {lead.emailVerifiedFromSource
                        ? tr(lang, {
                            en: 'Found in public source',
                            ru: 'Найден в открытом источнике',
                            uz: 'Ochiq manbadan topildi',
                          })
                        : hasValidEmail
                          ? tr(lang, {
                              en: 'Manually entered',
                              ru: 'Введен вручную',
                              uz: 'Qo‘lda kiritilgan',
                            })
                          : tr(lang, {
                              en: 'No public email found — verify before sending',
                              ru: 'Публичный email не найден — добавьте вручную',
                              uz: 'Ochiq email topilmadi — qo‘lda kiriting',
                            })}
                    </p>
                  </div>
                </div>

                {/* Email Draft */}
                <div className="space-y-3 px-4 py-4 sm:px-5">
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr(lang, { en: 'Subject', ru: 'Тема', uz: 'Mavzu' })}
                    </label>
                    <input
                      type="text"
                      value={lead.draftSubject}
                      onChange={(e) => {
                        const val = e.target.value;
                        setResults((prev) =>
                          prev.map((item) =>
                            item.leadId === lead.leadId ? { ...item, draftSubject: val } : item
                          )
                        );
                      }}
                      onBlur={(e) =>
                        void handleUpdateResultLead(lead.leadId, { draftSubject: e.target.value })
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {tr(lang, { en: 'Email Body', ru: 'Текст письма', uz: 'Xat matni' })}
                      </label>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {lead.wordCount || lead.draftBody.split(/\s+/).filter(Boolean).length}{' '}
                        {tr(lang, { en: 'words', ru: 'сл.', uz: 'so‘z' })}
                        {lead.slopPassed
                          ? ` · ${tr(lang, { en: 'Clean', ru: 'Чистый текст', uz: 'Toza matn' })}`
                          : ''}
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={lead.draftBody}
                      onChange={(e) => {
                        const val = e.target.value;
                        setResults((prev) =>
                          prev.map((item) =>
                            item.leadId === lead.leadId ? { ...item, draftBody: val } : item
                          )
                        );
                      }}
                      onBlur={(e) =>
                        void handleUpdateResultLead(lead.leadId, {
                          draftBody: e.target.value,
                          wordCount: e.target.value.split(/\s+/).filter(Boolean).length,
                        })
                      }
                      className="mt-1 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-base sm:text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy || !hasValidEmail || !lead.draftBody.trim()}
                      onClick={() => setConfirmSendLead(lead)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {lead.status === 'sent'
                        ? tr(lang, { en: 'Sent', ru: 'Отправлено', uz: 'Yuborildi' })
                        : tr(lang, { en: 'Send via Gmail', ru: 'Отправить через Gmail', uz: 'Gmail orqali yuborish' })}
                    </button>

                    <button
                      type="button"
                      disabled={busy || !hasValidEmail || !lead.draftBody.trim()}
                      onClick={() => void handleDraftInGmail(lead)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      {lead.status === 'gmail_draft'
                        ? tr(lang, { en: 'Saved in Gmail', ru: 'В черновиках Gmail', uz: 'Gmailda saqlangan' })
                        : tr(lang, { en: 'Save Gmail Draft', ru: 'В черновики Gmail', uz: 'Gmail qoralamaga' })}
                    </button>

                    <button
                      type="button"
                      disabled={busy || !hasValidEmail}
                      onClick={() => void handleRegenerateDraft(lead)}
                      title={
                        !hasValidEmail
                          ? tr(lang, {
                              en: 'Add an email address before drafting',
                              ru: 'Добавьте email перед генерацией письма',
                              uz: 'Xat yozishdan oldin email kiriting',
                            })
                          : undefined
                      }
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr(lang, { en: 'Rewrite', ru: 'Переписать', uz: 'Qayta yozish' })}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopy(lead)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedLeadId === lead.leadId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copiedLeadId === lead.leadId
                        ? tr(lang, { en: 'Copied', ru: 'Скопировано', uz: 'Nusxalandi' })
                        : tr(lang, { en: 'Copy', ru: 'Копировать', uz: 'Nusxa olish' })}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Collected Search Sources */}
      {citations.length > 0 && (
        <section className="mt-8 border-t border-slate-200 pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {tr(lang, {
              en: 'Web Sources Checked by Scout AI',
              ru: 'Проверенные веб-источники',
              uz: 'Scout AI tekshirgan manbalar',
            })}
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-2">
            {citations.map((c) => {
              const clean = safeHttpUrl(c.url);
              if (!clean) return null;
              return (
                <a
                  key={clean}
                  href={clean}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                >
                  <span className="truncate max-w-[260px]">{c.title || clean}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Human Confirmation Modal before Gmail Send */}
      {confirmSendLead && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  {tr(lang, {
                    en: 'Confirm Gmail Send',
                    ru: 'Подтвердите отправку письма',
                    uz: 'Gmail orqali yuborishni tasdiqlang',
                  })}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {tr(lang, {
                    en: 'Review the exact recipient and message before sending.',
                    ru: 'Проверьте получателя и текст перед отправкой.',
                    uz: 'Yuborishdan oldin qabul qiluvchi va matnni tekshiring.',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSendLead(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 text-slate-800">
                <Mail className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="font-semibold">{tr(lang, { en: 'To:', ru: 'Кому:', uz: 'Kimga:' })}</span>
                <span>{confirmSendLead.email}</span>
              </p>
              <p className="text-slate-800">
                <span className="font-semibold">{tr(lang, { en: 'Subject:', ru: 'Тема:', uz: 'Mavzu:' })}</span>{' '}
                {confirmSendLead.draftSubject}
              </p>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap border-t border-slate-200 pt-2 text-slate-700 leading-relaxed">
                {confirmSendLead.draftBody}
              </p>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmSendLead(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmedSend()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, {
                  en: 'Send Email Now',
                  ru: 'Отправить сейчас',
                  uz: 'Hozir yuborish',
                })}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
