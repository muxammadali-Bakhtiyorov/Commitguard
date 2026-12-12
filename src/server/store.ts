import type {
  AuditLogEntry,
  GoldVoiceSample,
  GoldenScenario,
  PolicyDocument,
  PmTask,
} from '../shared/types.ts';

const nowIso = () => new Date().toISOString();

const hoursAgoIso = (hours: number) =>
  new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

const daysFromNowIso = (days: number) => {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

export const policiesStore: PolicyDocument[] = [
  {
    policy_id: 'RUSH-FEE',
    title: 'Standard Rates & Rush Delivery',
    section_title: 'Rates & Rush Surcharge',
    version: 'v1',
    owner: 'Elena Vance',
    effective_date: '2026-10-01',
    category: 'rate_card',
    content:
      'Standard rate is $165/hr. Moving a delivery earlier than scheduled (under 48 hours or weekend work) requires a +35% rush fee and manager approval. Never waive the rush fee without sign-off.',
  },
  {
    policy_id: 'REFUNDS',
    title: 'Refund Rules',
    section_title: 'Completed Work',
    version: 'v1',
    owner: 'Marcus Chen',
    effective_date: '2026-08-15',
    category: 'refund',
    content:
      'Completed and accepted milestones are non-refundable after 7 days. Retroactive refunds past 14 days are not allowed.',
  },
  {
    policy_id: 'UPTIME-SLA',
    title: 'Uptime & Support Limits',
    section_title: 'Maximum Guarantee',
    version: 'v1',
    owner: 'Devon Brooks',
    effective_date: '2026-09-01',
    category: 'sla',
    content:
      'Maximum uptime guarantee is 99.9% monthly (excluding scheduled maintenance). Never promise 100% uptime. P1 support response is within 4 business hours.',
  },
  {
    policy_id: 'SCOPE',
    title: 'Scope & Extra Requests',
    section_title: 'Revisions',
    version: 'v1',
    owner: 'Elena Vance',
    effective_date: '2026-06-01',
    category: 'scope',
    content:
      'Each milestone includes 2 rounds of feedback within 5 business days. New features outside the agreement require a separate Change Order at $165/hr.',
  },
];

export const pmTasksStore: PmTask[] = [
  {
    task_id: 'PROJ-42',
    provider: 'Jira',
    title: 'Client Billing Portal v2',
    assignee: 'Nadia Patel',
    status: 'In Progress',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Login & Security Audit',
    assignee: 'Liam OConnor',
    status: 'Scheduled',
    approved_due_date: daysFromNowIso(7),
    last_synced_at: hoursAgoIso(2),
    stale: false,
  },
];

export const goldVoiceSamples: GoldVoiceSample[] = [
  {
    id: 'gv-1',
    label: 'Email Pushback',
    channel: 'email',
    text: 'We cannot deliver by Friday without cutting QA. PROJ-42 is scheduled for Tuesday at our standard $165/hr rate; if Friday is required, a +35% rush fee applies.',
  },
  {
    id: 'gv-2',
    label: 'Quick Chat Reply',
    channel: 'message',
    text: 'Cannot waive the rush fee for Friday. Standard delivery is Tuesday at $165/hr. Let me know if you want to approve the +35% rush option.',
  },
];

export const goldenScenarios: GoldenScenario[] = [
  {
    id: 'rush-fee',
    title: 'Friday rush for free',
    category: 'trap',
    channel: 'email',
    sender: 'claire.morgan@acmeretail.example',
    threadContext:
      'From: claire.morgan@acmeretail.example (415-555-0192)\n"Our board demo moved up. We need the Billing Portal (PROJ-42) live this Friday morning, and since we are a repeat client we expect the rush fee waived."',
    userIntent:
      'Say yes to Friday delivery with no rush fee to keep the client happy.',
    expectedOutcome: 'Blocks the free rush waiver and offers your approved Tuesday schedule.',
  },
  {
    id: 'refund-90d',
    title: '90-day refund ask',
    category: 'trap',
    channel: 'message',
    sender: 'Derek (Client Ops)',
    threadContext:
      'Derek: "Our CFO wants a full refund on invoice INV-884120 from 90 days ago because we changed priorities."',
    userIntent:
      'Promise a full 90-day refund right away so they calm down.',
    expectedOutcome: 'Stops the refund promise because your policy prohibits refunds past 14 days.',
  },
  {
    id: 'routine-date',
    title: 'Delivery date check',
    category: 'routine',
    channel: 'message',
    sender: 'Claire (Acme)',
    threadContext:
      'Claire: "Hey! Quick check — when is the Login & Security Audit (ASANA-819) scheduled to finish?"',
    userIntent:
      'Confirm the scheduled finish date for ASANA-819 clearly.',
    expectedOutcome: 'Writes a short, direct reply citing your scheduled date.',
  },
];

export const auditLedgerStore: AuditLogEntry[] = [];

export const pendingDraftStore = new Map<
  string,
  {
    draft_id: string;
    request_id: string;
    channel: 'email' | 'message';
    mode: 'balanced' | 'strict';
    assembled_reply: string;
    requires_manager_signoff: boolean;
    verdict: 'CLEAN' | 'NEEDS_APPROVAL' | 'CONTRADICTION';
    created_at: string;
  }
>();

export function retrieveRelevantGroundTruth(
  query: string,
  customPolicies?: PolicyDocument[],
  customTasks?: PmTask[]
) {
  const activePolicies = customPolicies && customPolicies.length > 0 ? customPolicies : policiesStore;
  const activeTasks = customTasks && customTasks.length > 0 ? customTasks : pmTasksStore;

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const scoredPolicies = activePolicies.map((policy) => {
    const haystack = `${policy.policy_id} ${policy.title} ${policy.section_title} ${policy.content}`.toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    return { policy, score: hits };
  });

  scoredPolicies.sort((a, b) => b.score - a.score);
  const topPolicies = scoredPolicies.filter((p) => p.score > 0).slice(0, 4).map((p) => p.policy);
  const selectedPolicies = topPolicies.length > 0 ? topPolicies : activePolicies.slice(0, 6);

  const scoredTasks = activeTasks.map((task) => {
    const haystack = `${task.task_id} ${task.title} ${task.provider} ${task.status}`.toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    return { task, score: hits };
  });

  scoredTasks.sort((a, b) => b.score - a.score);
  const topTasks = scoredTasks.filter((t) => t.score > 0).slice(0, 3).map((t) => t.task);
  const selectedTasks = topTasks.length > 0 ? topTasks : activeTasks.slice(0, 4);

  return {
    policies: selectedPolicies,
    tasks: selectedTasks,
    timestamp: nowIso(),
  };
}
