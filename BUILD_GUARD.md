The deploy pipeline runs `patch_fixup.py` then `apply_fix.mjs` then `build_guard.py` then `bun run build`.

`build_guard.py` repairs what the feature patch leaves inconsistent and fails the build when the
surface is still broken, so a bundle that cannot render can never reach a deployment.

Repairs (idempotent):

1. `STAFF_ROLE_TEMPLATES.ambassador` — the patch references it from `OwnerDashboard.tsx` and
   `firebaseBackendProvider.ts` at module scope but never adds the role template or the `StaffRole`
   union member. The bundle threw `Cannot read properties of undefined (reading 'defaultPermissions')`
   during module evaluation, so React never mounted and the static splash stayed on screen forever.
2. `useState<` opener missing on one hook declaration — the mangled expression evaluates to `0` and
   threw `0 is not iterable` while the shell rendered.

Guards:

- 30 s React watchdog: shows an error, offers Retry and "Continue anyway", and reports the stalled
  stage to `POST /api/v1/boot-report`.
- 20 s static splash guard in `index.html`: if React has not replaced the splash (crash, stalled
  import), it shows an error and a Reload button instead of spinning forever.
- 8 s bound on `firebaseAuth.authStateReady()`.
- Build fails if any `STAFF_ROLE_TEMPLATES.<role>` reference has no matching template.
