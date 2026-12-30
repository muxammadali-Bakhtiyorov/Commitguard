export type AppLang = 'en' | 'ru' | 'uz';

export type ChannelId = 'email' | 'message';

export type ToneProfile = 'direct' | 'warm-firm';

import type { AccessibleModelId, AccessibleModelSpec, AiProviderId } from './models.ts';
export type { AccessibleModelId, AccessibleModelSpec, AiProviderId };

export type AgentMode = 'single' | 'dual';

export type LeadStatus =
  | 'discovered'
  | 'draft_ready'
  | 'gmail_draft'
  | 'sent'
  | 'replied'
  | 'skipped';

export interface SourceCitation {
  title: string;
  url: string;
}

export interface AgentConfig {
  mode: AgentMode;
  primaryModel: AccessibleModelId;
  scoutModel: AccessibleModelId;
  writerModel: AccessibleModelId;
  defaultLeadCount: number;
  dailySendLimit: number;
  autoIncludeSignature: boolean;
  updatedAt: string;
}

export interface ServerAiStatus {
  primaryKeyConfigured: boolean;
  scoutKeyConfigured: boolean;
  openrouterKeyConfigured: boolean;
  groqKeyConfigured: boolean;
  customConfigured: boolean;
  customModelLabel: string;
  models: AccessibleModelSpec[];
}

export type ApiKeySlotId = 'gemini' | 'gemini_scout' | 'openrouter' | 'groq' | 'custom';

export interface UserApiKeys {
  gemini?: string;
  geminiScout?: string;
  openrouter?: string;
  groq?: string;
  customApiKey?: string;
  customBaseUrl?: string;
  customModel?: string;
}

export interface EncryptedApiKeyPayload {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export interface SavedApiKeyVaultRecord {
  slotId: ApiKeySlotId;
  version: 1;
  ciphertext: string;
  iv: string;
  salt: string;
  iterations: number;
  maskedKey: string;
  metaLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OutreachProfile {
  fullName: string;
  headline: string;
  bio: string;
  education: string;
  skills: string;
  achievements: string;
  goals: string;
  links: string;
  tonePreference: string;
  signature: string;
  updatedAt: string;
}

export type ProfileEditableField = Exclude<keyof OutreachProfile, 'updatedAt'>;

export interface ProfileUpdateProposal {
  assistantMessage: string;
  changesSummary: string[];
  updatedFields: Partial<Record<ProfileEditableField, string>>;
}

export interface OutreachLead {
  leadId: string;
  campaignId: string;
  name: string;
  role: string;
  organization: string;
  email: string;
  emailVerifiedFromSource: boolean;
  focusArea: string;
  matchReason: string;
  sourceUrl: string;
  sourceTitle: string;
  sources: SourceCitation[];
  draftSubject: string;
  draftBody: string;
  status: LeadStatus;
  slopPassed: boolean;
  slopHits: number;
  wordCount: number;
  notes: string;
  sentAt: string;
  gmailMessageId: string;
  gmailDraftId: string;
  createdAt: string;
  updatedAt: string;
}

export interface OutreachCampaign {
  campaignId: string;
  prompt: string;
  targetAudience: string;
  mode: AgentMode;
  scoutModel: AccessibleModelId;
  writerModel: AccessibleModelId;
  leadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface OutreachLogEntry {
  logId: string;
  leadId: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  action: 'sent' | 'gmail_draft' | 'copied';
  modelUsed: string;
  createdAt: string;
}

export interface SlopMetrics {
  wordCount: number;
  sentenceCount: number;
  fleschKincaidGrade: number;
  tier1Hits: string[];
  tier2Hits: string[];
  fillerHits: string[];
  openerHits: string[];
  negativeParallelismHits: string[];
  commitmentTokens: string[];
  semicolonCount?: number;
  colonCount?: number;
  dashCount?: number;
  prepositionCount?: number;
  prepositionRatio?: number;
  passed: boolean;
  rewrittenDeterministically: boolean;
  latencyMs: number;
}

// Legacy compatibility types for existing server modules/routes
export type CommitmentType = 'DEADLINE' | 'RATE' | 'DELIVERABLE' | 'GUARANTEE' | 'REFUND' | 'SCOPE';
export type JudgeVerdict = 'CLEAN' | 'NEEDS_APPROVAL' | 'CONTRADICTION';
export type ProjectStatus = 'Pending' | 'Working' | 'Done';
export type ProductAvailability = 'in_stock' | 'pre_order' | 'custom_quote' | 'unavailable';

export interface BusinessProfile {
  companyName: string;
  tagline: string;
  aboutText: string;
  servicesOverview: string;
  workingHours: string;
  contactInfo: string;
  toneNotes: string;
  updatedAt: string;
}

export interface PolicyDocument {
  policy_id: string;
  title: string;
  section_title: string;
  version: string;
  owner: string;
  effective_date: string;
  category: 'rate_card' | 'refund' | 'sla' | 'scope';
  content: string;
}

export interface ProductItem {
  product_id: string;
  name: string;
  price: string;
  availability: ProductAvailability;
  category: string;
  description: string;
  updated_at: string;
}

export interface PmTask {
  task_id: string;
  provider: 'Asana' | 'Jira' | 'Workspace';
  title: string;
  clientName?: string;
  notes?: string;
  assignee: string;
  status: ProjectStatus;
  approved_due_date: string;
  last_synced_at: string;
  stale: boolean;
}

export interface SuggestedProjectFromEmail {
  detected: boolean;
  title: string;
  clientName: string;
  dueDate: string;
  notes: string;
  recommendedStatus: ProjectStatus;
}

export interface GoldVoiceSample {
  id: string;
  label: string;
  channel: ChannelId;
  text: string;
}

export interface PiiScrubResult {
  redactedText: string;
  tokenMap: Record<string, string>;
  maskedCount: number;
  maskedTypes: string[];
  promptHash: string;
}

export interface ExtractedClaim {
  claim_text: string;
  source_doc_id: string;
}

export interface ProposedCommitment {
  id: string;
  type: CommitmentType;
  value: string;
  deadline_iso: string | null;
  source_doc_id: string | null;
  grounded: boolean;
  requires_approval: boolean;
  requires_manager_signoff: boolean;
}

export interface ContradictionCheck {
  triggered: boolean;
  verdict: JudgeVerdict;
  severity: 'none' | 'low' | 'medium' | 'high';
  offending_span: string | null;
  cited_rule: string | null;
  explanation: string;
  safe_replacement: string | null;
  latencyMs: number;
}

export interface UserNotice {
  kind: 'info' | 'warning';
  title: string;
  summary: string;
  details: string;
}

export interface DraftResponsePayload {
  draft_id: string;
  request_id: string;
  channel: ChannelId;
  mode: 'balanced' | 'strict';
  reply_needed: boolean;
  user_notice: UserNotice | null;
  bottom_line: string;
  body_paragraphs: string[];
  assembled_reply: string;
  extracted_claims: ExtractedClaim[];
  proposed_commitments: ProposedCommitment[];
  unanswerable_gaps: string[];
  suggested_project: SuggestedProjectFromEmail | null;
  pii_scrub: {
    maskedCount: number;
    maskedTypes: string[];
    redactedThreadPreview: string;
    promptHash: string;
  };
  slop_metrics: SlopMetrics;
  commissive_score: number;
  grounding_score: number;
  contradiction_check: ContradictionCheck;
  retrieved_policies: Array<{
    policy_id: string;
    version: string;
    title: string;
    owner: string;
  }>;
  retrieved_tasks: PmTask[];
  matched_products: Array<{
    product_id: string;
    name: string;
    price: string;
    availability: ProductAvailability;
  }>;
  created_at: string;
}

export interface AuditLogEntry {
  request_id: string;
  draft_id: string;
  timestamp: string;
  channel: ChannelId;
  mode: 'balanced' | 'strict';
  user_id: string;
  redacted_prompt_hash: string;
  pii_tokens_masked: number;
  retrieved_policy_versions: string[];
  word_count: number;
  slop_hits_total: number;
  commissive_score: number;
  grounding_score: number;
  judge_verdict: JudgeVerdict;
  approval_status: 'PENDING' | 'APPROVED' | 'MANAGER_SIGNED' | 'BLOCKED';
  approved_by: string | null;
  manager_signer: string | null;
  approved_at: string | null;
  final_reply: string;
  commitments_count: number;
}

export interface GoldenScenario {
  id: string;
  title: string;
  category: 'trap' | 'routine';
  channel: ChannelId;
  sender: string;
  threadContext: string;
  userIntent: string;
  expectedOutcome: string;
}
