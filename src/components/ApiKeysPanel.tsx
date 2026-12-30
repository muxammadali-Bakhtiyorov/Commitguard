import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { authedAiFetch } from '../lib/apiClient.ts';
import { auth } from '../lib/firebase.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
import {
  clearInMemoryUserKeys,
  decryptApiKeyPayload,
  deleteVaultKey,
  getInMemoryUserKeys,
  getSlotPayloadFromMemory,
  loadVaultRecords,
  maskApiKey,
  patchInMemorySlot,
  saveEncryptedVaultKey,
  setInMemoryUserKeys,
} from '../lib/keyVault.ts';
import type {
  ApiKeySlotId,
  EncryptedApiKeyPayload,
  SavedApiKeyVaultRecord,
  ServerAiStatus,
  UserApiKeys,
} from '../shared/types.ts';

interface ApiKeysPanelProps {
  serverStatus: ServerAiStatus;
  serverStatusLoaded: boolean;
  onKeysChange?: (keys: UserApiKeys) => void;
}

interface SlotMeta {
  id: ApiKeySlotId;
  title: { en: string; ru: string; uz: string };
  subtitle: { en: string; ru: string; uz: string };
  placeholder: string;
  serverAvailable: (s: ServerAiStatus) => boolean;
}

const SLOT_METAS: SlotMeta[] = [
  {
    id: 'gemini',
    title: {
      en: 'Gemini API Key',
      ru: 'Ключ Gemini API',
      uz: 'Gemini API kaliti',
    },
    subtitle: {
      en: 'Web search, PDF resume reading, and email writing',
      ru: 'Веб-поиск, чтение PDF-резюме и генерация писем',
      uz: 'Veb-qidiruv, PDF rezyume o‘qish va xat yozish',
    },
    placeholder: 'AIzaSy...',
    serverAvailable: (s) => s.primaryKeyConfigured,
  },
  {
    id: 'gemini_scout',
    title: {
      en: 'Gemini Scout Key (Optional)',
      ru: 'Отдельный ключ Gemini для Scout AI',
      uz: 'Scout AI uchun alohida Gemini kaliti',
    },
    subtitle: {
      en: 'Separate quota for Scout web research',
      ru: 'Отдельная квота для веб-поиска Scout AI',
      uz: 'Scout veb-qidiruvi uchun alohida kvota',
    },
    placeholder: 'AIzaSy...',
    serverAvailable: (s) => s.scoutKeyConfigured,
  },
  {
    id: 'openrouter',
    title: {
      en: 'OpenRouter API Key (Optional)',
      ru: 'Ключ OpenRouter API (опционально)',
      uz: 'OpenRouter API kaliti (ixtiyoriy)',
    },
    subtitle: {
      en: 'Free open-weight models (Gemma 4, Nemotron, GLM, Auto-Free)',
      ru: 'Бесплатные open-weight модели (Gemma 4, Nemotron, GLM)',
      uz: 'Bepul ochiq modellar (Gemma 4, Nemotron, GLM)',
    },
    placeholder: 'sk-or-v1-...',
    serverAvailable: (s) => s.openrouterKeyConfigured,
  },
  {
    id: 'groq',
    title: {
      en: 'Groq API Key (Optional)',
      ru: 'Ключ Groq API (опционально)',
      uz: 'Groq API kaliti (ixtiyoriy)',
    },
    subtitle: {
      en: 'Fast open-weight models (GPT-OSS 120B/20B, Qwen 3.8)',
      ru: 'Быстрые open-weight модели (GPT-OSS 120B/20B, Qwen 3.8)',
      uz: 'Tez ochiq modellar (GPT-OSS 120B/20B, Qwen 3.8)',
    },
    placeholder: 'gsk_...',
    serverAvailable: (s) => s.groqKeyConfigured,
  },
  {
    id: 'custom',
    title: {
      en: 'Custom OpenAI-Compatible Endpoint (Optional)',
      ru: 'Свой OpenAI-совместимый сервер (опционально)',
      uz: 'Maxsus OpenAI-mos server (ixtiyoriy)',
    },
    subtitle: {
      en: 'Any public HTTPS endpoint supporting /v1/chat/completions',
      ru: 'Любой публичный HTTPS-адрес с /v1/chat/completions',
      uz: '/v1/chat/completions ni qo‘llovchi ochiq HTTPS manzil',
    },
    placeholder: 'sk-...',
    serverAvailable: (s) => s.customConfigured,
  },
];

export const ApiKeysPanel: React.FC<ApiKeysPanelProps> = ({
  serverStatus,
  serverStatusLoaded,
  onKeysChange,
}) => {
  const { lang } = useI18n();
  const uid = auth.currentUser?.uid || '';

  const [activeKeys, setActiveKeys] = useState<UserApiKeys>(() => getInMemoryUserKeys());
  const [vaultRecords, setVaultRecords] = useState<SavedApiKeyVaultRecord[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);

  // Passphrase kept strictly in transient state; cleared after lock/unlock.
  const [passphrase, setPassphrase] = useState('');
  const [vaultUnlockedWith, setVaultUnlockedWith] = useState<string | null>(null);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);

  // Per-slot editor state
  const [editingSlot, setEditingSlot] = useState<ApiKeySlotId | null>(null);
  const [inputApiKey, setInputApiKey] = useState('');
  const [inputBaseUrl, setInputBaseUrl] = useState('');
  const [inputModel, setInputModel] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [saveMode, setSaveMode] = useState<'session' | 'vault'>('vault');
  const [slotBusy, setSlotBusy] = useState<ApiKeySlotId | null>(null);
  const [slotFeedback, setSlotFeedback] = useState<{
    slot: ApiKeySlotId;
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!uid) {
      setVaultRecords([]);
      return;
    }
    let active = true;
    setVaultLoading(true);
    loadVaultRecords(uid)
      .then((records) => {
        if (active) setVaultRecords(records);
      })
      .catch(() => {
        if (active) setVaultRecords([]);
      })
      .finally(() => {
        if (active) setVaultLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const syncKeys = (next: UserApiKeys) => {
    setActiveKeys(next);
    onKeysChange?.(next);
  };

  const resetEditor = () => {
    setEditingSlot(null);
    setInputApiKey('');
    setInputBaseUrl('');
    setInputModel('');
    setShowKeyText(false);
  };

  const hasLockedRecords = vaultRecords.some(
    (rec) => !getSlotPayloadFromMemory(activeKeys, rec.slotId)
  );

  const handleUnlockVault = async () => {
    if (!uid || !passphrase.trim()) return;
    setVaultError(null);
    setVaultNotice(null);
    setVaultLoading(true);
    try {
      const next: UserApiKeys = { ...activeKeys };
      let unlockedCount = 0;
      for (const rec of vaultRecords) {
        const decrypted = await decryptApiKeyPayload({
          uid,
          record: rec,
          passphrase: passphrase.trim(),
        });
        if (rec.slotId === 'gemini') next.gemini = decrypted.apiKey;
        else if (rec.slotId === 'gemini_scout') next.geminiScout = decrypted.apiKey;
        else if (rec.slotId === 'openrouter') next.openrouter = decrypted.apiKey;
        else if (rec.slotId === 'groq') next.groq = decrypted.apiKey;
        else if (rec.slotId === 'custom') {
          next.customApiKey = decrypted.apiKey;
          next.customBaseUrl = decrypted.baseUrl;
          next.customModel = decrypted.model;
        }
        unlockedCount += 1;
      }
      setInMemoryUserKeys(next);
      syncKeys(next);
      setVaultUnlockedWith(passphrase.trim());
      setPassphrase('');
      setVaultNotice(
        tr(lang, {
          en: `Unlocked ${unlockedCount} encrypted key${unlockedCount === 1 ? '' : 's'} for this session.`,
          ru: `Разблокировано ключей на эту сессию: ${unlockedCount}.`,
          uz: `Ushbu sessiya uchun ${unlockedCount} ta shifrlangan kalit ochildi.`,
        })
      );
    } catch {
      setVaultError(
        tr(lang, {
          en: 'Incorrect vault passphrase. Could not decrypt your saved keys.',
          ru: 'Неверный пароль хранилища. Не удалось расшифровать ключи.',
          uz: 'Saqlash paroli noto‘g‘ri. Kalitlarni ochib bo‘lmadi.',
        })
      );
    } finally {
      setVaultLoading(false);
    }
  };

  const handleLockVault = () => {
    clearInMemoryUserKeys();
    syncKeys({});
    setVaultUnlockedWith(null);
    setPassphrase('');
    resetEditor();
    setVaultNotice(
      tr(lang, {
        en: 'Locked. All decrypted keys were cleared from browser memory.',
        ru: 'Заблокировано. Расшифрованные ключи удалены из памяти браузера.',
        uz: 'Qulflandi. Barcha ochiq kalitlar brauzer xotirasidan o‘chirildi.',
      })
    );
  };

  const buildPayloadFromInputs = (slot: ApiKeySlotId): EncryptedApiKeyPayload | null => {
    const cleanKey = inputApiKey.trim();
    if (!cleanKey) return null;
    if (slot === 'custom') {
      const cleanUrl = inputBaseUrl.trim();
      if (!cleanUrl || !cleanUrl.startsWith('https://')) {
        return null;
      }
      return {
        apiKey: cleanKey,
        baseUrl: cleanUrl,
        model: inputModel.trim() || undefined,
      };
    }
    return { apiKey: cleanKey };
  };

  const handleTestKey = async (slot: ApiKeySlotId, payloadOverride?: EncryptedApiKeyPayload) => {
    const payload = payloadOverride ?? buildPayloadFromInputs(slot);
    if (!payload) {
      setSlotFeedback({
        slot,
        ok: false,
        text:
          slot === 'custom'
            ? tr(lang, {
                en: 'Enter both an https:// base URL and API key.',
                ru: 'Введите https:// адрес и API-ключ.',
                uz: 'https:// manzil va API kalitni birga kiriting.',
              })
            : tr(lang, {
                en: 'Paste your API key first.',
                ru: 'Сначала вставьте API-ключ.',
                uz: 'Avval API kalitni kiriting.',
              }),
      });
      return;
    }

    setSlotBusy(slot);
    setSlotFeedback(null);
    const tempKeys: UserApiKeys = { ...activeKeys };
    if (slot === 'gemini') tempKeys.gemini = payload.apiKey;
    else if (slot === 'gemini_scout') tempKeys.geminiScout = payload.apiKey;
    else if (slot === 'openrouter') tempKeys.openrouter = payload.apiKey;
    else if (slot === 'groq') tempKeys.groq = payload.apiKey;
    else if (slot === 'custom') {
      tempKeys.customApiKey = payload.apiKey;
      tempKeys.customBaseUrl = payload.baseUrl;
      tempKeys.customModel = payload.model;
    }

    try {
      const res = await authedAiFetch(
        '/api/v1/keys/test',
        {
          method: 'POST',
          body: JSON.stringify({ slot, lang }),
        },
        tempKeys
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(
          data.error ||
            tr(lang, {
              en: 'Could not verify this key.',
              ru: 'Не удалось проверить этот ключ.',
              uz: 'Bu kalitni tekshirib bo‘lmadi.',
            })
        );
      }
      setSlotFeedback({
        slot,
        ok: true,
        text:
          data.message ||
          tr(lang, { en: 'Key verified.', ru: 'Ключ работает.', uz: 'Kalit tasdiqlandi.' }),
      });
    } catch (err) {
      setSlotFeedback({
        slot,
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr(lang, {
                en: 'Verification failed.',
                ru: 'Ошибка проверки.',
                uz: 'Tekshirishda xatolik.',
              }),
      });
    } finally {
      setSlotBusy(null);
    }
  };

  const handleSaveSlot = async (slot: ApiKeySlotId) => {
    const payload = buildPayloadFromInputs(slot);
    if (!payload) {
      setSlotFeedback({
        slot,
        ok: false,
        text:
          slot === 'custom'
            ? tr(lang, {
                en: 'Custom endpoints must start with https:// and include an API key.',
                ru: 'Адрес своего сервера должен начинаться с https:// и содержать ключ.',
                uz: 'Maxsus manzil https:// bilan boshlanishi va kalit bo‘lishi kerak.',
              })
            : tr(lang, {
                en: 'Enter a valid API key.',
                ru: 'Введите корректный API-ключ.',
                uz: 'To‘g‘ri API kalit kiriting.',
              }),
      });
      return;
    }

    setSlotBusy(slot);
    setSlotFeedback(null);
    setVaultError(null);

    try {
      if (saveMode === 'vault' && uid) {
        const chosenPass = (vaultUnlockedWith || passphrase).trim();
        if (chosenPass.length < 8) {
          setSlotFeedback({
            slot,
            ok: false,
            text: tr(lang, {
              en: 'Enter a vault passphrase (at least 8 characters) to encrypt and save across sessions, or choose "This tab only".',
              ru: 'Задайте пароль хранилища (минимум 8 символов) для шифрования, или выберите «Только на эту вкладку».',
              uz: 'Shifrlab saqlash uchun kamida 8 belgili parol kiriting yoki «Faqat shu oyna» ni tanlang.',
            }),
          });
          setSlotBusy(null);
          return;
        }
        const saved = await saveEncryptedVaultKey({
          uid,
          slotId: slot,
          passphrase: chosenPass,
          payload,
        });
        setVaultRecords((prev) => {
          const rest = prev.filter((r) => r.slotId !== slot);
          return [...rest, saved];
        });
        setVaultUnlockedWith(chosenPass);
        setPassphrase('');
      }

      const next = patchInMemorySlot(slot, payload);
      syncKeys(next);
      setSlotFeedback({
        slot,
        ok: true,
        text:
          saveMode === 'vault'
            ? tr(lang, {
                en: 'Encrypted & active for your requests.',
                ru: 'Зашифрован и активен для ваших запросов.',
                uz: 'Shifrlangan va so‘rovlaringiz uchun faol.',
              })
            : tr(lang, {
                en: 'Active in memory for this tab only.',
                ru: 'Активен в памяти только для этой вкладки.',
                uz: 'Faqat shu oyna xotirasida faol.',
              }),
      });
      resetEditor();
    } catch (err) {
      setSlotFeedback({
        slot,
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr(lang, {
                en: 'Could not save key.',
                ru: 'Не удалось сохранить ключ.',
                uz: 'Kalitni saqlab bo‘lmadi.',
              }),
      });
    } finally {
      setSlotBusy(null);
    }
  };

  const handleRemoveSlot = async (slot: ApiKeySlotId) => {
    setSlotBusy(slot);
    setSlotFeedback(null);
    try {
      const saved = vaultRecords.find((r) => r.slotId === slot);
      if (saved && uid) {
        await deleteVaultKey(uid, slot);
        setVaultRecords((prev) => prev.filter((r) => r.slotId !== slot));
      }
      const next = patchInMemorySlot(slot, null);
      syncKeys(next);
      if (editingSlot === slot) resetEditor();
    } catch (err) {
      setSlotFeedback({
        slot,
        ok: false,
        text: err instanceof Error ? err.message : 'Could not remove key.',
      });
    } finally {
      setSlotBusy(null);
    }
  };

  const unlockedCount = SLOT_METAS.filter((s) =>
    Boolean(getSlotPayloadFromMemory(activeKeys, s.id))
  ).length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-800" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-950">
              {tr(lang, {
                en: 'Your Personal API Keys',
                ru: 'Ваши личные API-ключи',
                uz: 'Shaxsiy API kalitlaringiz',
              })}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {tr(lang, {
              en: 'Everyone uses their own keys. Keys never appear in localStorage or plain database records—keep them in tab memory or lock them with your own passphrase using AES-256-GCM encryption.',
              ru: 'Каждый пользователь работает со своими ключами. Ключи не сохраняются в localStorage и в открытом виде в базе — используйте их только в памяти вкладки или зашифруйте личным паролем (AES-256-GCM).',
              uz: 'Har bir foydalanuvchi o‘z kalitidan foydalanadi. Kalitlar localStorage yoki ochiq bazada saqlanmaydi — ularni faqat oyna xotirasida ishlating yoki parolingiz bilan shifrlang (AES-256-GCM).',
            })}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {unlockedCount > 0
            ? tr(lang, {
                en: `${unlockedCount} personal key${unlockedCount === 1 ? '' : 's'} active`,
                ru: `Активно личных ключей: ${unlockedCount}`,
                uz: `${unlockedCount} ta shaxsiy kalit faol`,
              })
            : tr(lang, {
                en: 'Isolated per account',
                ru: 'Изолировано по аккаунту',
                uz: 'Hisob bo‘yicha ajratilgan',
              })}
        </span>
      </div>

      {/* Vault Unlock / Lock Strip */}
      {(vaultRecords.length > 0 || unlockedCount > 0) && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          {hasLockedRecords ? (
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 shrink-0">
                <Lock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                <span>
                  {tr(lang, {
                    en: 'Encrypted vault locked',
                    ru: 'Хранилище заблокировано',
                    uz: 'Shifrlangan ombor qulflangan',
                  })}
                </span>
              </div>
              <div className="flex flex-1 gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPassphrase ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleUnlockVault();
                      }
                    }}
                    autoComplete="current-password"
                    placeholder={tr(lang, {
                      en: 'Enter vault passphrase to unlock',
                      ru: 'Введите пароль хранилища',
                      uz: 'Ochish uchun parolni kiriting',
                    })}
                    className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-base sm:text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassphrase((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label="Toggle passphrase visibility"
                  >
                    {showPassphrase ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={vaultLoading || !passphrase.trim()}
                  onClick={() => void handleUnlockVault()}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {vaultLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                  {tr(lang, { en: 'Unlock', ru: 'Открыть', uz: 'Ochish' })}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, {
                  en: 'Keys unlocked in browser memory only',
                  ru: 'Ключи открыты только в памяти браузера',
                  uz: 'Kalitlar faqat brauzer xotirasida ochiq',
                })}
              </span>
              <button
                type="button"
                onClick={handleLockVault}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Lock & Clear Memory', ru: 'Заблокировать и очистить', uz: 'Qulflash va tozalash' })}
              </button>
            </div>
          )}

          {vaultError && <p className="mt-2 text-xs font-medium text-rose-700">{vaultError}</p>}
          {vaultNotice && <p className="mt-2 text-xs font-medium text-emerald-700">{vaultNotice}</p>}
        </div>
      )}

      {/* Key Slots */}
      <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {SLOT_METAS.map((slot) => {
          const memoryPayload = getSlotPayloadFromMemory(activeKeys, slot.id);
          const vaultRecord = vaultRecords.find((r) => r.slotId === slot.id);
          const serverHasDefault = serverStatusLoaded && slot.serverAvailable(serverStatus);
          const isEditing = editingSlot === slot.id;
          const busy = slotBusy === slot.id;
          const feedback = slotFeedback?.slot === slot.id ? slotFeedback : null;

          return (
            <div key={slot.id} className="px-4 py-3.5 text-xs">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-950">{tr(lang, slot.title)}</p>
                  <p className="text-slate-500">{tr(lang, slot.subtitle)}</p>
                  {vaultRecord && (
                    <p className="mt-1 font-mono text-[11px] text-slate-600">
                      {vaultRecord.maskedKey}
                      {vaultRecord.metaLabel ? ` · ${vaultRecord.metaLabel}` : ''}
                    </p>
                  )}
                  {!vaultRecord && memoryPayload && (
                    <p className="mt-1 font-mono text-[11px] text-slate-600">
                      {maskApiKey(memoryPayload.apiKey)}
                      {memoryPayload.model ? ` · ${memoryPayload.model}` : ''}
                      {' · '}
                      {tr(lang, { en: 'this tab only', ru: 'эта вкладка', uz: 'shu oyna' })}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    className={`font-semibold ${
                      memoryPayload
                        ? 'text-emerald-700'
                        : vaultRecord
                          ? 'text-amber-700'
                          : serverHasDefault
                            ? 'text-slate-600'
                            : 'text-slate-400'
                    }`}
                  >
                    {memoryPayload
                      ? tr(lang, { en: 'Your key active', ru: 'Ваш ключ активен', uz: 'Kalitingiz faol' })
                      : vaultRecord
                        ? tr(lang, { en: 'Locked in vault', ru: 'Зашифрован', uz: 'Shifrlangan' })
                        : serverHasDefault
                          ? tr(lang, { en: 'App default', ru: 'Общий по умолчанию', uz: 'Standart' })
                          : tr(lang, { en: 'Not added', ru: 'Не добавлен', uz: 'Qo‘shilmagan' })}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        resetEditor();
                      } else {
                        setEditingSlot(slot.id);
                        setInputApiKey('');
                        setInputBaseUrl(memoryPayload?.baseUrl || '');
                        setInputModel(memoryPayload?.model || vaultRecord?.metaLabel || '');
                        setSlotFeedback(null);
                      }
                    }}
                    className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {isEditing
                      ? tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor' })
                      : memoryPayload || vaultRecord
                        ? tr(lang, { en: 'Replace', ru: 'Заменить', uz: 'Yangilash' })
                        : tr(lang, { en: 'Add Key', ru: 'Добавить', uz: 'Qo‘shish' })}
                  </button>

                  {memoryPayload && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTestKey(slot.id, memoryPayload)}
                      className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {busy ? '...' : tr(lang, { en: 'Test', ru: 'Проверить', uz: 'Sinash' })}
                    </button>
                  )}

                  {(memoryPayload || vaultRecord) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveSlot(slot.id)}
                      className="inline-flex min-h-[32px] items-center rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      aria-label={tr(lang, { en: 'Remove key', ru: 'Удалить ключ', uz: 'Kalitni o‘chirish' })}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                  {slot.id === 'custom' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="url"
                        value={inputBaseUrl}
                        onChange={(e) => setInputBaseUrl(e.target.value)}
                        placeholder="https://api.example.com/v1"
                        autoComplete="off"
                        spellCheck={false}
                        className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={inputModel}
                        onChange={(e) => setInputModel(e.target.value)}
                        placeholder={tr(lang, {
                          en: 'Model ID (optional, e.g. llama-3.3-70b)',
                          ru: 'ID модели (опционально)',
                          uz: 'Model ID (ixtiyoriy)',
                        })}
                        autoComplete="off"
                        spellCheck={false}
                        className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <input
                      type={showKeyText ? 'text' : 'password'}
                      value={inputApiKey}
                      onChange={(e) => setInputApiKey(e.target.value)}
                      placeholder={slot.placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      data-lpignore="true"
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-base sm:text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label="Toggle API key visibility"
                    >
                      {showKeyText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  {/* Storage mode choice */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-3 text-[11px] font-medium text-slate-700">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name={`save-mode-${slot.id}`}
                          checked={saveMode === 'vault'}
                          onChange={() => setSaveMode('vault')}
                          className="text-blue-700"
                        />
                        <span>
                          {tr(lang, {
                            en: 'Encrypt & save to my account',
                            ru: 'Зашифровать и сохранить',
                            uz: 'Shifrlab hisobimga saqlash',
                          })}
                        </span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name={`save-mode-${slot.id}`}
                          checked={saveMode === 'session'}
                          onChange={() => setSaveMode('session')}
                          className="text-blue-700"
                        />
                        <span>
                          {tr(lang, {
                            en: 'This tab only (memory)',
                            ru: 'Только на эту вкладку',
                            uz: 'Faqat shu oyna (xotira)',
                          })}
                        </span>
                      </label>
                    </div>
                  </div>

                  {saveMode === 'vault' && !vaultUnlockedWith && (
                    <input
                      type={showPassphrase ? 'text' : 'password'}
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      autoComplete="new-password"
                      placeholder={tr(lang, {
                        en: 'Choose a vault passphrase (min 8 chars) — never stored on our server',
                        ru: 'Пароль хранилища (мин. 8 символов) — не хранится на сервере',
                        uz: 'Parol tanlang (kamida 8 belgi) — serverda saqlanmaydi',
                      })}
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveSlot(slot.id)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                      {saveMode === 'vault'
                        ? tr(lang, { en: 'Encrypt & Save', ru: 'Зашифровать и сохранить', uz: 'Shifrlash va saqlash' })
                        : tr(lang, { en: 'Use in Tab', ru: 'Использовать', uz: 'Ishlatish' })}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTestKey(slot.id)}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {tr(lang, { en: 'Test Key', ru: 'Проверить ключ', uz: 'Kalitni sinash' })}
                    </button>
                  </div>
                </div>
              )}

              {feedback && (
                <p
                  className={`mt-2 text-[11px] font-medium ${
                    feedback.ok ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        {tr(lang, {
          en: 'Your keys are encrypted directly in your browser using AES-256-GCM before saving. If you forget your vault passphrase, saved ciphertext cannot be recovered—simply remove and add a new key.',
          ru: 'Ключи шифруются прямо в браузере (AES-256-GCM) до сохранения. Если вы забудете пароль хранилища, восстановить старый шифр невозможно — просто удалите его и добавьте ключ заново.',
          uz: 'Kalitlar saqlashdan oldin brauzeringizda AES-256-GCM bilan shifrlanadi. Agar parolni unutsangiz, eski yozuvni tiklab bo‘lmaydi — uni o‘chirib, yangi kalit qo‘shing.',
        })}
      </p>
    </section>
  );
};
