# Nyvora USD → NGN Migration, Backup & Rollback Strategy

## 1. Purpose & Invariants
Nyvora transitions canonical financial storage from `USD` to `NGN` (Nigerian Naira) under **Option A**:
1. **Zero modification to historical USD records**: All pre-existing rows in `wallet_transactions`, `game_cards`, `draws`, and `purchases` keep their exact original amounts and timestamps.
2. **Explicit currency tagging**: Every pre-existing financial record is tagged with `currency: "USD"` in `ledger_entries` and `draw_events` (`legacy_usd_tag`) so no historical USD value is ever reinterpreted as NGN.
3. **Auditable FX migration of active balances**: Any user with a positive legacy USD balance receives a one-time, idempotent `fx_migration_credit` in `ledger_entries` converted to canonical `NGN` using the live backend FX rate at migration time (`idempotencykey: fx_mig_<userId>`).
4. **Canonical NGN forward**: All new standard cards, the `NYVORA MEGA JACKPOT` card, quotes, wallet deposits, ticket purchases, payouts, and commissions are stored in canonical `NGN`.
5. **No credential rotation**: `FD53_API_KEY` and `FD53_BASE_URL` remain unchanged.

---

## 2. Pre-Migration Backup Strategy
Before executing any write during Option A migration:
1. Execute `backupFd53State()` (`server/migrations/optionAMigration.ts`), which reads and writes a full JSON snapshot of all FD53 tables (`users`, `game_cards`, `wallet_transactions`, `draws`, `purchases`, `draw_events`, `chat_messages`, `notifications`, `round_secrets`, `card_watchers`) to:
   `backups/fd53_pre_ngn_migration_<timestamp>.json`
2. Verify backup file readability, non-empty SHA-256 checksum, and exact row counts matching FD53 `/v1/db/tables` before proceeding.
3. Record backup metadata (`backupFile`, `checksum`, `rowCounts`, `timestamp`) in `platform_config` and `draw_events`.

---

## 3. Step-by-Step Migration Execution Order
1. **Create additive FD53 tables** (`platform_config`, `fx_rates`, `user_preferences`, `checkout_quotes`, `ledger_entries`, `mega_card_counters`, `mega_reservations`, `mega_secrets`, `prize_awards`).
2. **Fetch live `USD -> NGN` FX rate** from backend provider (`open.er-api.com` / secondary FX API) and cache in `fx_rates`.
3. **Tag legacy records**:
   - Insert `legacy_usd_tag` rows into `ledger_entries` for each existing `wallet_transactions` row (`idempotencykey: legacy_usd_<txId>`).
   - Insert `legacy_card_usd_tag` markers into `draw_events` for the 6 pre-existing USD `game_cards` rows (keeping their draws and chatrooms accessible as legacy records).
4. **Migrate active user balances**:
   - For each user whose legacy USD net balance `> 0`, compute `migratedNgn = round(balanceUsd * liveUsdToNgnRate, 2)`.
   - Insert idempotent `fx_migration_credit` into `ledger_entries` (`idempotencykey: fx_mig_<userId>`) and send a user notification showing the exact USD amount, FX rate, timestamp, and credited NGN balance.
5. **Seed canonical NGN Standard 1–100 Cards & Mega Jackpot**:
   - Standard Card 1: `₦1,000` entry → `₦80,000` prize (1–100)
   - Standard Card 2: `₦500` entry → `₦30,000` prize (1–100)
   - Standard Card 3: `₦200` entry → `₦10,000` prize (1–100)
   - Standard Card 4: `₦100` entry → `₦5,000` prize (1–100)
   - `NYVORA MEGA JACKPOT`: `1–600,000`, `₦2,500` entry, 1st `₦1,000,000,000`, 2nd `₦30,000,000`, 3rd `2013 Lexus RX 350` (with `mega_card_counters` + server-only `mega_secrets` holding 3 distinct cryptographically random winning numbers).
6. **Flip `platform_config.migrationcompleted = true`**.

---

## 4. Rollback Plan
Because Option A uses strictly **additive** tables and never mutates or deletes existing `wallet_transactions`, `game_cards`, `draws`, or `users` rows, rollback is deterministic and lossless:
1. **Immediate Feature Freeze / Safe Mode**: Set `platform_config.migrationcompleted = false` and `basecurrency = "USD"` (or run `rollbackOptionAMigration(backupPath)`).
2. **Reverse Migration Credits**: Delete or mark `void` all `ledger_entries` rows where `entrytype === "fx_migration_credit"` or `entrytype === "legacy_usd_tag"`, and revert `platform_config`.
3. **Deactivate Seeded NGN Cards**: Mark the newly created NGN `game_cards` (`status: "paused"`) so no further NGN purchases occur while restoring legacy USD card visibility.
4. **Verify Against Snapshot**: Compare row counts and checksums of `wallet_transactions`, `users`, `draws`, and `game_cards` against `backups/fd53_pre_ngn_migration_<timestamp>.json` to confirm zero data loss.
