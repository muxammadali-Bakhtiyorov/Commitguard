import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, CheckCircle2, FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import { deleteUserProject, saveUserProject } from '../lib/firestoreStore.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
import type { PmTask, ProjectStatus } from '../shared/types.ts';

interface ProjectsViewProps {
  user: User;
  tasks: PmTask[];
  onTasksUpdated: (tasks: PmTask[]) => void;
}

type StatusFilter = 'all' | ProjectStatus;

const STATUS_BADGE_CLASSES: Record<ProjectStatus, string> = {
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  Working: 'border-blue-200 bg-blue-50 text-blue-800',
  Done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  user,
  tasks,
  onTasksUpdated,
}) => {
  const { lang } = useI18n();
  const ownerName =
    user.displayName ||
    user.email?.split('@')[0] ||
    tr(lang, { en: 'Account Owner', ru: 'Владелец аккаунта', uz: 'Hisob egasi' });

  const statusLabels: Record<ProjectStatus, string> = {
    Pending: tr(lang, { en: 'Pending', ru: 'Ожидает', uz: 'Kutilmoqda' }),
    Working: tr(lang, { en: 'Working', ru: 'В работе', uz: 'Jarayonda' }),
    Done: tr(lang, { en: 'Done', ru: 'Готово', uz: 'Bajarildi' }),
  };

  const [editing, setEditing] = useState<Partial<PmTask> | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  function flashSaved(msg: string) {
    setSaveNotice(msg);
    setTimeout(() => setSaveNotice(null), 2600);
  }

  const counts = useMemo(
    () => ({
      all: tasks.length,
      Pending: tasks.filter((t) => t.status === 'Pending').length,
      Working: tasks.filter((t) => t.status === 'Working').length,
      Done: tasks.filter((t) => t.status === 'Done').length,
    }),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.task_id.toLowerCase().includes(q) ||
        (t.clientName || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [tasks, filter, searchQuery]);

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.title?.trim()) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const saved = await saveUserProject(user.uid, ownerName, editing, lang);
      const exists = tasks.some((t) => t.task_id === saved.task_id);
      const next = exists
        ? tasks.map((t) => (t.task_id === saved.task_id ? saved : t))
        : [saved, ...tasks];
      onTasksUpdated(next);
      setEditing(null);
      flashSaved(
        tr(lang, {
          en: 'Project saved',
          ru: 'Проект сохранен',
          uz: 'Loyiha saqlandi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not save project.',
              ru: 'Не удалось сохранить проект.',
              uz: 'Loyihani saqlab bo‘lmadi.',
            })
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickUpdate(task: PmTask, patch: Partial<PmTask>, notice: string) {
    setErrorNotice(null);
    try {
      const updated = await saveUserProject(
        user.uid,
        ownerName,
        { ...task, ...patch },
        lang
      );
      onTasksUpdated(tasks.map((t) => (t.task_id === updated.task_id ? updated : t)));
      flashSaved(notice);
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not update project.',
              ru: 'Не удалось обновить проект.',
              uz: 'Loyihani yangilab bo‘lmadi.',
            })
      );
    }
  }

  async function handleDeleteProject(taskId: string) {
    setErrorNotice(null);
    try {
      await deleteUserProject(user.uid, taskId);
      onTasksUpdated(tasks.filter((t) => t.task_id !== taskId));
      flashSaved(
        tr(lang, {
          en: 'Project deleted',
          ru: 'Проект удален',
          uz: 'Loyiha o‘chirildi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not delete project.',
              ru: 'Не удалось удалить проект.',
              uz: 'Loyihani o‘chirib bo‘lmadi.',
            })
      );
    }
  }

  function openNewProjectForm() {
    const defaultDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    setEditing({
      task_id: `PROJ-${tasks.length + 1}`,
      title: '',
      clientName: '',
      notes: '',
      status: 'Pending',
      approved_due_date: defaultDate,
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:space-y-8 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:pb-5">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Delivery & Task Tracker',
                ru: 'Трекер проектов и сроков',
                uz: 'Loyihalar va muddatlar boshqaruvi',
              })}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {tr(lang, { en: 'Projects', ru: 'Проекты', uz: 'Loyihalar' })}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {tr(lang, {
              en: 'Add projects manually or straight after answering a client email. Update status between Pending, Working, and Done—AI uses active deadlines when replying.',
              ru: 'Добавляйте проекты вручную или сразу после ответа на письмо клиента. Меняйте статус на Ожидает, В работе или Готово — ИИ учитывает эти сроки при ответах.',
              uz: 'Loyihalarni qo‘lda yoki mijoz xatiga javob bergandan so‘ng darhol qo‘shing. Holatni Kutilmoqda, Jarayonda yoki Bajarildi deb belgilang — AI javob yozishda shu muddatlarga tayanadi.',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {saveNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saveNotice}</span>
            </span>
          )}
          <button
            type="button"
            onClick={openNewProjectForm}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 sm:min-h-0 sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Add Project',
                ru: 'Добавить проект',
                uz: 'Loyiha qo‘shish',
              })}
            </span>
          </button>
        </div>
      </div>

      {errorNotice && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {errorNotice}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSaveProject}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {tr(lang, {
                en: 'Project Details',
                ru: 'Карточка проекта',
                uz: 'Loyiha ma’lumotlari',
              })}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Project / Task Name',
                  ru: 'Название проекта / задачи',
                  uz: 'Loyiha / Vazifa nomi',
                })}
              </label>
              <input
                required
                maxLength={160}
                value={editing.title ?? ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder={tr(lang, {
                  en: 'e.g. Acme Website Redesign',
                  ru: 'Например: Редизайн сайта Acme',
                  uz: 'Masalan: Acme saytini yangilash',
                })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Client', ru: 'Клиент', uz: 'Mijoz' })}
              </label>
              <input
                maxLength={160}
                value={editing.clientName ?? ''}
                onChange={(e) => setEditing({ ...editing, clientName: e.target.value })}
                placeholder={tr(lang, {
                  en: 'Client name / email',
                  ru: 'Имя или email клиента',
                  uz: 'Mijoz ismi / email',
                })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Status', ru: 'Статус', uz: 'Holat' })}
              </label>
              <select
                value={editing.status ?? 'Pending'}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    status: e.target.value as ProjectStatus,
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="Pending">{statusLabels.Pending}</option>
                <option value="Working">{statusLabels.Working}</option>
                <option value="Done">{statusLabels.Done}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Due Date', ru: 'Срок сдачи', uz: 'Topshirish sanasi' })}
              </label>
              <input
                type="date"
                required
                value={editing.approved_due_date ?? ''}
                onChange={(e) => setEditing({ ...editing, approved_due_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Code', ru: 'Код', uz: 'Kod' })}
              </label>
              <input
                required
                maxLength={64}
                value={editing.task_id ?? ''}
                onChange={(e) => setEditing({ ...editing, task_id: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {tr(lang, {
                en: 'Scope & Notes (optional)',
                ru: 'Детали и заметки (необязательно)',
                uz: 'Tafsilotlar va eslatmalar (ixtiyoriy)',
              })}
            </label>
            <textarea
              maxLength={2000}
              rows={2}
              value={editing.notes ?? ''}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
              placeholder={tr(lang, {
                en: 'Agreed deliverables, milestones, or client preferences...',
                ru: 'Договоренности, этапы или заметки по проекту...',
                uz: 'Kelishilgan ishlar, bosqichlar yoki mijoz talablari...',
              })}
              className="w-full rounded-lg border border-slate-200 p-3 text-base sm:text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] w-full rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:min-h-0 sm:w-auto sm:text-xs"
            >
              {saving
                ? tr(lang, { en: 'Saving...', ru: 'Сохранение...', uz: 'Saqlanmoqda...' })
                : tr(lang, { en: 'Save Project', ru: 'Сохранить проект', uz: 'Loyihani saqlash' })}
            </button>
          </div>
        </form>
      )}

      {tasks.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label={tr(lang, {
              en: 'Filter projects by status',
              ru: 'Фильтр проектов по статусу',
              uz: 'Loyihalarni holat bo‘yicha filtrlash',
            })}
            className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-slate-200 bg-slate-100 p-1"
          >
            {(
              [
                {
                  id: 'all',
                  label: `${tr(lang, { en: 'All', ru: 'Все', uz: 'Barchasi' })} (${counts.all})`,
                },
                { id: 'Pending', label: `${statusLabels.Pending} (${counts.Pending})` },
                { id: 'Working', label: `${statusLabels.Working} (${counts.Working})` },
                { id: 'Done', label: `${statusLabels.Done} (${counts.Done})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums sm:min-h-0 ${
                  filter === tab.id
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 sm:top-2.5 sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(lang, {
                en: 'Search projects or clients...',
                ru: 'Поиск по проектам или клиентам...',
                uz: 'Loyiha yoki mijozni qidirish...',
              })}
              className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:min-h-0 sm:text-xs"
            />
          </div>
        </div>
      )}

      {filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {tasks.length === 0
              ? tr(lang, {
                  en: 'No projects yet',
                  ru: 'Проектов пока нет',
                  uz: 'Hali loyihalar yo‘q',
                })
              : tr(lang, {
                  en: 'No projects match this filter',
                  ru: 'Нет проектов по выбранному фильтру',
                  uz: 'Ushbu filtr bo‘yicha loyiha topilmadi',
                })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {tr(lang, {
              en: 'Add a project here, or answer a client email and add the accepted task straight into Projects.',
              ru: 'Добавьте проект здесь или после ответа клиенту перенесите задачу прямо из письма.',
              uz: 'Bu yerda loyiha qo‘shing yoki mijoz xatiga javob bergach, vazifani to‘g‘ridan-to‘g‘ri Loyihalarga qo‘shing.',
            })}
          </p>
          {tasks.length === 0 && (
            <button
              type="button"
              onClick={openNewProjectForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(lang, {
                  en: 'Add First Project',
                  ru: 'Добавить первый проект',
                  uz: 'Birinchi loyihani qo‘shish',
                })}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {filteredTasks.map((task) => {
            const isDone = task.status === 'Done';
            return (
              <div
                key={task.task_id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">{task.task_id}</span>
                    {task.clientName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-medium text-slate-700">
                          {task.clientName}
                        </span>
                      </>
                    )}
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        STATUS_BADGE_CLASSES[task.status] ?? STATUS_BADGE_CLASSES.Pending
                      }`}
                    >
                      {statusLabels[task.status] ?? task.status}
                    </span>
                  </div>

                  <h2
                    className={`text-base font-semibold ${
                      isDone ? 'text-slate-500 line-through' : 'text-slate-950'
                    }`}
                  >
                    {task.title}
                  </h2>

                  {task.notes && (
                    <p className="text-xs leading-relaxed text-slate-600">{task.notes}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 items-center gap-2 shrink-0 sm:flex sm:flex-wrap sm:gap-2.5">
                  <select
                    aria-label={tr(lang, {
                      en: `Status for ${task.title}`,
                      ru: `Статус для ${task.title}`,
                      uz: `${task.title} holati`,
                    })}
                    value={task.status}
                    onChange={(e) =>
                      void handleQuickUpdate(
                        task,
                        { status: e.target.value as ProjectStatus },
                        tr(lang, {
                          en: 'Project status updated',
                          ru: 'Статус проекта обновлен',
                          uz: 'Loyiha holati yangilandi',
                        })
                      )
                    }
                    className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 sm:min-h-0"
                  >
                    <option value="Pending">{statusLabels.Pending}</option>
                    <option value="Working">{statusLabels.Working}</option>
                    <option value="Done">{statusLabels.Done}</option>
                  </select>

                  <input
                    type="date"
                    aria-label={tr(lang, {
                      en: `Due date for ${task.title}`,
                      ru: `Срок сдачи для ${task.title}`,
                      uz: `${task.title} muddati`,
                    })}
                    value={task.approved_due_date}
                    onChange={(e) => {
                      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                        void handleQuickUpdate(
                          task,
                          { approved_due_date: e.target.value },
                          tr(lang, {
                            en: 'Due date updated',
                            ru: 'Срок сдачи обновлен',
                            uz: 'Topshirish sanasi yangilandi',
                          })
                        );
                      }
                    }}
                    className="min-h-[40px] rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums sm:min-h-0"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickUpdate(
                        task,
                        { status: isDone ? 'Working' : 'Done' },
                        isDone
                          ? tr(lang, {
                              en: 'Reopened project',
                              ru: 'Проект возвращен в работу',
                              uz: 'Loyiha qayta ochildi',
                            })
                          : tr(lang, {
                              en: 'Flagged as Done',
                              ru: 'Отмечено как готово',
                              uz: 'Bajarildi deb belgilandi',
                            })
                      )
                    }
                    className={`col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:col-span-1 sm:min-h-0 ${
                      isDone
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isDone
                        ? tr(lang, { en: 'Reopen', ru: 'Вернуть', uz: 'Qayta ochish' })
                        : tr(lang, {
                            en: 'Flag Done',
                            ru: 'Готово',
                            uz: 'Bajarildi',
                          })}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditing(task)}
                    className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 sm:min-h-0"
                  >
                    {tr(lang, { en: 'Edit', ru: 'Изменить', uz: 'Tahrirlash' })}
                  </button>

                  <button
                    type="button"
                    aria-label={tr(lang, {
                      en: `Delete ${task.title}`,
                      ru: `Удалить ${task.title}`,
                      uz: `${task.title}ni o‘chirish`,
                    })}
                    onClick={() => void handleDeleteProject(task.task_id)}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:text-red-600 sm:min-h-0"
                  >
                    <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
