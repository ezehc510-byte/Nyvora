# Nyvora Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`users/{userId}`, `private`, `profiles`, `wallets/{userId}`, `ledger_entries`, `user_notifications`, `support_tickets`, `winner_payout_choices`, `help_centre_chats`) must verify `request.auth != null` and `userId == request.auth.uid` (unless `isAdmin()`).
2. **No Self-Promotion (RBAC Lock)**: Standard users creating `/users/{userId}` are locked to `role == 'player'` and `permissions.size() == 0`; updating `/users/{userId}` can never touch `role` or `permissions`. Admin privilege checks rely exclusively on verified owner email (`request.auth.token.email_verified == true && request.auth.token.email == 'ezehc510@gmail.com'`) or existence of `/admins/$(request.auth.uid)`.
3. **PII Isolation**: Email addresses, phone numbers, and regional preferences reside strictly under `/users/{userId}/private/info` readable only by the owning user or `isAdmin()`.
4. **Master Gate Relational Sync**: Subcollections (`/users/{uid}/profiles`, `/users/{uid}/announcement_reads`, `/users/{uid}/help_centre_chats`, `/cards/{cid}/slots`, `/cards/{cid}/chat_messages`, `/support_tickets/{tid}/messages`) validate existence of their parent document via `exists()`.
5. **Immutable Financial Ledger**: `/ledger_entries/{txId}` forbids all updates and deletes after creation.
6. **Terminal State Locking**: `/winner_payout_choices/{choiceId}` locks `choice` and `status` once no longer `'pending_confirmation'`, except for `isAdmin()` fulfillment updates.
7. **Query Enforcer**: Every `allow list` on private or audience-restricted collections evaluates `resource.data` directly against `request.auth.uid`, `isAdmin()`, or `resource.data.status == 'published'`.
8. **Temporal & Structural Integrity**: All documents enforce strict `keys().hasAll(...)` + `keys().hasOnly(...)`, type/size limits on every string and array, `^[a-zA-Z0-9_\-]+$` ID regex checks on document IDs, and `request.time` timestamp equality.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/attackerUid` with `{ userId: "attackerUid", username: "bad", role: "owner", permissions: ["manage_staff"], createdAt: SERVER_TIME, updatedAt: SERVER_TIME }`.
2. **Ghost Field Injection**: Creating `/users/uid1` with extra shadow key `{ ..., isVerified: true }`.
3. **Email Spoofing**: Signing in with unverified email `ezehc510@gmail.com` (`email_verified: false`) and attempting to write `/cards/c1` or `/announcements/a1`.
4. **Cross-User PII Read**: Authenticated `uid2` reading `/users/uid1/private/info`.
5. **Cross-User Wallet Tampering**: Authenticated `uid2` updating `/wallets/uid1`.
6. **Ledger Mutation**: Authenticated `uid1` updating or deleting `/ledger_entries/tx1`.
7. **Slot Hijacking**: Creating `/cards/c1/slots/5` with `ownerUserId: "victimUid"` while signed in as `attackerUid`.
8. **Orphaned Slot Write**: Creating `/cards/nonexistentCard/slots/1` without parent `/cards/nonexistentCard`.
9. **Staff Announcement Scraping**: Unauthenticated or `player` role listing `/announcements` without filtering out `audience == 'staff'`.
10. **ID Poisoning**: Creating `/cards/` with a 500-character ID or invalid characters (`../bad`).
11. **Choice Re-Opening**: Winner `uid1` updating `/winner_payout_choices/c1` after `status` is already `'money_credited'` or `'appointment_needed'`.
12. **Client Timestamp Forgery**: Creating `/cards/c1/chat_messages/m1` with `createdAt: "1999-01-01T00:00:00Z"` instead of `request.time`.
