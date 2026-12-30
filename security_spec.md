# Security Specification — CommitGuard Outreach Platform

## 1. Data Invariants
- Every user-owned document lives under `/users/{userId}/...` where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
- `OutreachProfile` (`profile/main`), `AgentConfig` (`agentConfig/main`), `OutreachCampaign` (`campaigns/{id}`), `OutreachLead` (`leads/{id}`), and `OutreachLog` (`outreachLogs/{id}`) strictly enforce `ownerId == userId == request.auth.uid`.
- Plaintext user API keys are never stored in Firestore, `localStorage`, `sessionStorage`, or logs. Optional saved keys under `/users/{userId}/apiKeys/{slotId}` store only browser-encrypted AES-256-GCM ciphertext (`ciphertext`, `iv`, `salt`, `iterations`, `maskedKey`) encrypted with a user passphrase via PBKDF2-SHA256 (`>= 100000` iterations). Server env keys remain in `process.env`.
- `OutreachLog` is append-only (`update: if false`, `delete: if false`).
- All `createdAt` and `updatedAt` timestamps must equal `request.time`; `createdAt`, `ownerId`, and entity IDs are immutable after creation.
- All array fields (`sources` on `OutreachLead`) are strictly bounded (`size() <= 8`) with first-element type checks.
- All dynamic URLs in source links are restricted to `http://` or `https://` in client rendering; user-supplied custom AI endpoints require HTTPS, block private/loopback/link-local hosts, and forbid HTTP redirects.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/profile/main`.
2. Unverified email user writing `/users/alice/profile/main`.
3. Cross-tenant read/list of `/users/bob/apiKeys/gemini` as `alice`.
4. Owner ID spoofing on `/users/alice/apiKeys/gemini` with `ownerId: "bob"`.
5. Shadow field injection on `/users/alice/apiKeys/gemini` adding plaintext `apiKey: "AIza..."`.
6. Invalid slot ID `/users/alice/apiKeys/openai_secret` or weak `iterations: 100`.
7. Oversized `bio` (> 4000 chars) on `/users/alice/profile/main` or `ciphertext` (> 4096 chars) on `/users/alice/apiKeys/gemini`.
8. Unbounded `sources` array (> 8 items) on `/users/alice/leads/lead-1`.
9. Poisoned document ID (`../../etc/passwd` or > 64 chars) on `/users/alice/campaigns/{id}`.
10. Client-forged `createdAt` timestamp not equal to `request.time`.
11. Modifying immutable `ownerId`, `slotId`, or `createdAt` on `/users/alice/apiKeys/gemini` update.
12. Deleting or mutating an immutable `/users/alice/outreachLogs/{logId}` entry.
