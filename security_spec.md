# Security Specification — CommitGuard Outreach Platform

## 1. Data Invariants
- Every user-owned document lives under `/users/{userId}/...` where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
- `OutreachProfile` (`profile/main`), `AgentConfig` (`agentConfig/main`), `OutreachCampaign` (`campaigns/{id}`), `OutreachLead` (`leads/{id}`), and `OutreachLog` (`outreachLogs/{id}`) strictly enforce `ownerId == userId == request.auth.uid`.
- No API keys or secrets are stored in Firestore documents or browser inputs; server-side Gemini keys are read exclusively from `process.env.GEMINI_API_KEY` and optional `process.env.GEMINI_SCOUT_API_KEY`.
- `OutreachLog` is append-only (`update: if false`, `delete: if false`).
- All `createdAt` and `updatedAt` timestamps must equal `request.time`; `createdAt`, `ownerId`, and entity IDs are immutable after creation.
- All array fields (`sources` on `OutreachLead`) are strictly bounded (`size() <= 8`) with first-element type checks.
- All dynamic URLs in source links are restricted to `http://` or `https://` in client rendering.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/profile/main`.
2. Unverified email user writing `/users/alice/profile/main`.
3. Cross-tenant read of `/users/bob/leads/lead-1` as `alice`.
4. Owner ID spoofing on `/users/alice/leads/lead-1` with `ownerId: "bob"`.
5. Shadow field injection on `/users/alice/agentConfig/main` adding `apiKey: "AIza..."`.
6. Invalid model enum on `/users/alice/agentConfig/main` setting `scoutModel: "gemini-1.5-flash"`.
7. Oversized `bio` (> 4000 chars) on `/users/alice/profile/main`.
8. Unbounded `sources` array (> 8 items) on `/users/alice/leads/lead-1`.
9. Poisoned document ID (`../../etc/passwd` or > 64 chars) on `/users/alice/campaigns/{id}`.
10. Client-forged `createdAt` timestamp not equal to `request.time`.
11. Modifying immutable `ownerId` or `createdAt` on `/users/alice/leads/lead-1` update.
12. Deleting or mutating an immutable `/users/alice/outreachLogs/{logId}` entry.
