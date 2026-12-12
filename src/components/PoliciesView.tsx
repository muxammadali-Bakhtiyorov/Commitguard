import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Plus, Trash2 } from 'lucide-react';
import {
  deleteUserRule,
  saveUserRule,
  updateUserScheduleDate,
} from '../lib/firestoreStore.ts';
import type { PmTask, PolicyDocument } from '../shared/types.ts';

interface PoliciesViewProps {
  user: User;
  policies: PolicyDocument[];
  tasks: PmTask[];
  onPoliciesUpdated: (policies: PolicyDocument[]) => void;
  onTasksUpdated: (tasks: PmTask[]) => void;
}

export const PoliciesView: React.FC<PoliciesViewProps> = ({
  user,
  policies,
  tasks,
  onPoliciesUpdated,
  onTasksUpdated,
}) => {
  const [editing, setEditing] = useState<Partial<PolicyDocument> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const ownerName = user.displayName || user.email?.split('@')[0] || 'Account Owner';

  function flashSaved(msg: string) {
    setSaveNotice(msg);
    setTimeout(() => setSaveNotice(null), 2600);
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.policy_id || !editing.title || !editing.content) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const saved = await saveUserRule(user.uid, ownerName, editing);
      const exists = policies.some((p) => p.policy_id === saved.policy_id);
      const next = exists
        ? policies.map((p) => (p.policy_id === saved.policy_id ? saved : p))
        : [saved, ...policies];
      onPoliciesUpdated(next);
      setEditing(null);
      flashSaved('Rule saved to your account');
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Could not save rule.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRule(id: string) {
    setErrorNotice(null);
    try {
      await deleteUserRule(user.uid, id);
      onPoliciesUpdated(policies.filter((p) => p.policy_id !== id));
      flashSaved('Rule removed');
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Could not delete rule.');
    }
  }

  async function handleDateChange(task: PmTask, nextDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setErrorNotice(null);
    try {
      const updated = await updateUserScheduleDate(user.uid, task, nextDate);
      onTasksUpdated(tasks.map((t) => (t.task_id === updated.task_id ? updated : t)));
      flashSaved('Delivery date saved');
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Could not update delivery date.');
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-10">
      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              My Rules &amp; Rates
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Saved to your Google account ({user.email}). Every reply is checked against these rules.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saveNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saveNotice}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                setEditing({
                  policy_id: `RULE-${policies.length + 1}`,
                  title: '',
                  content: '',
                  category: 'scope',
                  owner: ownerName,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Rule</span>
            </button>
          </div>
        </div>

        {errorNotice && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            {errorNotice}
          </div>
        )}

        {editing && (
          <form
            onSubmit={handleSaveRule}
            className="mb-6 space-y-4 rounded-xl border border-slate-200 bg-white p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Edit Rule</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Short Code
                </label>
                <input
                  required
                  maxLength={64}
                  value={editing.policy_id ?? ''}
                  onChange={(e) => setEditing({ ...editing, policy_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Rule Name
                </label>
                <input
                  required
                  maxLength={140}
                  value={editing.title ?? ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder="e.g. Rush Fee Policy"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Type
                </label>
                <select
                  value={editing.category ?? 'scope'}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      category: e.target.value as PolicyDocument['category'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="rate_card">Pricing &amp; Rush</option>
                  <option value="refund">Refunds</option>
                  <option value="sla">Support &amp; Uptime</option>
                  <option value="scope">Scope &amp; Revisions</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                What is allowed / not allowed?
              </label>
              <textarea
                required
                maxLength={2000}
                rows={3}
                value={editing.content ?? ''}
                onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                placeholder="Write your pricing, refund, or delivery rule in plain English..."
                className="w-full rounded-lg border border-slate-200 p-3 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Rule'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {policies.map((pol) => (
            <article
              key={pol.policy_id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-700">
                    {pol.policy_id}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setEditing(pol)}
                      className="font-medium text-slate-600 hover:text-slate-900"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${pol.title}`}
                      onClick={() => handleDeleteRule(pol.policy_id)}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <h2 className="mt-2 text-base font-semibold text-slate-900">
                  {pol.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {pol.content}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-4 border-b border-slate-200 pb-4">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Project Delivery Dates
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Approved project deadlines used when answering client schedule questions.
          </p>
        </div>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {tasks.map((task) => (
            <div
              key={task.task_id}
              className="flex flex-wrap items-center justify-between gap-4 p-4"
            >
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {task.title}
                </div>
                <div className="text-xs text-slate-500">
                  {task.task_id} · {task.status}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span>Due date:</span>
                <input
                  type="date"
                  value={task.approved_due_date}
                  onChange={(e) => handleDateChange(task, e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </label>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
