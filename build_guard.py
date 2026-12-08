#!/usr/bin/env python3
"""Guarantee the ambassador/staff surface and a bounded startup.

Two regressions this guard exists to stop:

1. `ambassador_video.patch` (as shipped) references
   `STAFF_ROLE_TEMPLATES.ambassador.defaultPermissions` from two modules but
   never adds the `ambassador` role template or its `StaffRole` union member.
   The bundle then throws during module evaluation
   (`Cannot read properties of undefined (reading 'defaultPermissions')`), React
   never mounts and the static splash in index.html stays on screen forever.

2. The same patch dropped the `useState<` opener from a hook declaration,
   leaving `const [x, setX] = 'idle' | ... >('idle')`, which evaluates to `0`
   and throws `0 is not iterable` while the shell renders.

It also bounds the boot sequence so a stalled promise can never leave the
splash on screen without an error, a retry and an escape hatch.

The script repairs all of it idempotently and then verifies the result, so a
broken bundle fails the build instead of going live.
"""

from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"

TYPES = SRC / "types/nyvora.ts"
TEMPLATES = SRC / "lib/staffRoleTemplates.ts"
SHELL = SRC / "components/NyvoraMobileShell.tsx"
INDEX = ROOT / "index.html"

HOOK_DECL = re.compile(
    r"(const \[[A-Za-z_$][\w$]*, [A-Za-z_$][\w$]*\] =)\n(\s*)((?:'[^']*'\s*\|\s*)+'[^']*')\n(\s*)>\("
)

AMBASSADOR_BLOCK = """  ambassador: {
    role: 'ambassador',
    label: 'Ambassador / Supporter',
    shortLabel: 'Ambassador',
    badgeEmoji: '🤝',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    defaultSchedule: 'Flexible · Community campaigns & supporter check-ins',
    defaultSalaryNgn: 0,
    suggestedSalaryNgn: 0,
    defaultJobDescription:
      'Represents Nyvora in the community, welcomes new players, shares verified campaign information, and reports player feedback to the operations team.',
    jobDescription:
      'Represents Nyvora in the community, welcomes new players, shares verified campaign information, and reports player feedback to the operations team.',
    defaultDuties: [
      'Welcome new players and explain how cards, reservations and winner payouts work',
      'Share only Owner-approved announcements and campaign material',
      'Report player questions, complaints and suspicious activity to Support',
      'Complete assigned supporter work modules before their deadlines',
    ],
    defaultPermissions: ['view_overview', 'manage_modules'],
    teamConditions: `NYVORA AMBASSADOR / SUPPORTER AGREEMENT & LIMITED-ACCESS CONDITIONS
1. Limited Supporter Access: As a Nyvora Ambassador/Supporter you receive a restricted supporter account. You can view your own worker overview and complete assigned work modules only. Cards, pricing, draws, player records, wallets, KYC documents and platform settings stay locked unless the Owner explicitly grants another permission.
2. Honest Representation: Never promise wins, guaranteed odds, refunds or payouts. Only repeat prize details, rules and announcements published by Nyvora.
3. No Player Accounts Handling: Never request or use another person's password, OTP, bank details or wallet access. Direct every account or payment issue to official Support tickets.
4. Community Conduct: Treat players, teammates and partners respectfully. No harassment, discrimination, spam, fake accounts or impersonation of Nyvora staff.
5. Confidentiality: Session credentials stay private, and internal screenshots, task lists or player information never leave the secure Nyvora workspace.
6. Activation: This Ambassador/Supporter account only becomes active after you accept this agreement and the Owner activates the account and confirms your role.`,
  },

"""

WATCHDOG = """  // Hard startup watchdog: the boot splash must never sit on screen forever.
  useEffect(() => {
    if (!bootstrapping) return;
    const BOOT_WATCHDOG_MS = 30_000;
    const timer = setTimeout(() => {
      const stage = splashStatusRef.current;
      setSplashBackendDelayed(false);
      setSplashFailure(
        `Nyvora is taking longer than expected to start${stage ? ` (${stage})` : ''}.`
      );
      try {
        void fetch('/api/v1/boot-report', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            stage,
            screen: activeScreenRef.current,
            waitedMs: BOOT_WATCHDOG_MS,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        /* reporting must never block the boot */
      }
    }, BOOT_WATCHDOG_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapping]);

"""

FAILURE_UI = """                {splashFailure && (
                  <div className="mt-2 flex w-full flex-col items-center gap-2">
                    <p className="max-w-[260px] text-[11px] leading-relaxed text-rose-300">
                      {splashFailure}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSplashFailure(null);
                          setSplashBackendDelayed(false);
                          setSplashStatus('Starting secure services...');
                          setSplashRetryNonce((n) => n + 1);
                        }}
                        className="min-h-[44px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSplashFailure(null);
                          setSplashBackendDelayed(false);
                          setBootstrapping(false);
                          setSplashExiting(false);
                          onScreenChange(user ? 'home' : 'login');
                        }}
                        className="min-h-[44px] rounded-xl border border-slate-700 px-5 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500"
                      >
                        Continue anyway
                      </button>
                    </div>
                  </div>
                )}
"""

TIMEOUT_HELPER = """const withStartupTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Startup step timed out: ${label} (${ms}ms)`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

"""

BOOT_GUARD_SCRIPT = """    <script>
      // Startup hang guard: if React has not replaced the static boot splash
      // within 20s (crash, stalled import, blocked network) show an actionable
      // error instead of spinning forever.
      (function () {
        function fail(reason) {
          var status = document.getElementById('nyvora-boot-status');
          if (!status) return; // React mounted and replaced the splash
          status.innerHTML =
            '<div style="color:#FCA5A5;font-size:12px;line-height:1.6;max-width:280px;">' +
            'Nyvora could not finish starting.' +
            (reason
              ? '<br><span style="color:#94A3B8;font-size:11px;">' + reason + '</span>'
              : '') +
            '</div>' +
            '<button id="nyvora-boot-retry" style="margin-top:12px;min-height:44px;padding:0 20px;border-radius:12px;border:0;background:#F59E0B;color:#0F172A;font-weight:700;font-size:12px;">Reload</button>';
          var btn = document.getElementById('nyvora-boot-retry');
          if (btn) btn.onclick = function () { window.location.reload(); };
        }
        setTimeout(function () { fail(''); }, 20000);
        window.addEventListener('error', function (event) {
          fail(event && event.message ? String(event.message) : 'Script error');
        });
      })();
    </script>
"""


def fail(message: str) -> None:
    print(f"[build_guard] ERROR: {message}", file=sys.stderr)
    raise SystemExit(1)


def read(path: pathlib.Path) -> str:
    if not path.exists():
        fail(f"missing file {path.relative_to(ROOT)}")
    return path.read_text()


def write(path: pathlib.Path, text: str) -> None:
    path.write_text(text)


def ensure_ambassador_type() -> None:
    text = read(TYPES)
    if "| 'ambassador'" in text:
        return
    needle = "  | 'support'\n  | 'moderator'"
    if needle not in text:
        fail("could not find the StaffRole union to add 'ambassador'")
    write(TYPES, text.replace(needle, "  | 'support'\n  | 'ambassador'\n  | 'moderator'", 1))
    print("[build_guard] added 'ambassador' to StaffRole")


def ensure_ambassador_template() -> None:
    text = read(TEMPLATES)
    changed = False
    if "  ambassador: {" not in text:
        needle = "\n  payments_assistant: {"
        if needle not in text:
            fail("could not find payments_assistant template to insert ambassador before")
        text = text.replace(needle, "\n" + AMBASSADOR_BLOCK + "  payments_assistant: {", 1)
        changed = True
        print("[build_guard] inserted ambassador role template")
    if "STAFF_ROLE_TEMPLATES.ambassador," not in text:
        needle = "  STAFF_ROLE_TEMPLATES.support,\n"
        if needle not in text:
            fail("could not find ASSIGNABLE_STAFF_ROLES list to add ambassador")
        text = text.replace(needle, needle + "  STAFF_ROLE_TEMPLATES.ambassador,\n", 1)
        changed = True
        print("[build_guard] added ambassador to ASSIGNABLE_STAFF_ROLES")
    if changed:
        write(TEMPLATES, text)


def ensure_shell_watchdog() -> None:
    text = read(SHELL)
    changed = False

    if "withStartupTimeout" not in text:
        candidates = [
            "export const NyvoraMobileShell: React.FC<NyvoraMobileShellProps> = (",
            "export function NyvoraMobileShell(",
        ]
        needle = next((c for c in candidates if c in text), None)
        if needle is None:
            fail("could not find NyvoraMobileShell component declaration")
        text = text.replace(needle, TIMEOUT_HELPER + needle, 1)
        changed = True
        print("[build_guard] added withStartupTimeout helper")

    if "const [splashFailure, setSplashFailure]" not in text:
        needle = "  const [splashExiting, setSplashExiting] = useState(false);\n"
        if needle not in text:
            fail("could not find splash state declarations")
        text = text.replace(
            needle,
            needle
            + "  const [splashFailure, setSplashFailure] = useState<string | null>(null);\n"
            + "  const splashStatusRef = useRef(splashStatus);\n"
            + "  splashStatusRef.current = splashStatus;\n",
            1,
        )
        changed = True
        print("[build_guard] added splash failure state")

    if "BOOT_WATCHDOG_MS" not in text:
        needle = "  // Bootstrap splash -> wait for sleeping FD53 cleanly"
        if needle not in text:
            fail("could not find the bootstrap effect")
        text = text.replace(needle, WATCHDOG + needle, 1)
        changed = True
        print("[build_guard] added 30s startup watchdog")

    if "Continue anyway" not in text:
        needle = """                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                )}
"""
        if needle not in text:
            fail("could not find the splash retry button block")
        text = text.replace(needle, needle + FAILURE_UI, 1)
        changed = True
        print("[build_guard] added splash error actions")

    if "withStartupTimeout(firebaseAuth.authStateReady()" not in text:
        needle = "          await firebaseAuth.authStateReady();"
        if needle in text:
            text = text.replace(
                needle,
                "          await withStartupTimeout(firebaseAuth.authStateReady(), 8_000, 'auth_state_ready').catch(() => {});",
                1,
            )
            changed = True
            print("[build_guard] bounded firebase auth state await")

    if changed:
        write(SHELL, text)


def ensure_hook_generics() -> None:
    """Repair hook declarations the feature patch left without `useState<`.

    The patch removed the `useState<` opener from one declaration, leaving
    `const [x, setX] = 'idle' | 'resolving' | ... >('idle')`. That expression
    evaluates to the number 0 and then fails as `0 is not iterable` while the
    component renders.
    """
    text = read(SHELL)
    fixed, count = HOOK_DECL.subn(
        lambda m: f"{m.group(1)} useState<\n{m.group(2)}{m.group(3)}\n{m.group(4)}>(",
        text,
    )
    if count:
        write(SHELL, fixed)
        print(f"[build_guard] restored useState< on {count} declaration(s)")


def ensure_index_guard() -> None:
    text = read(INDEX)
    changed = False
    if 'id="nyvora-boot-status"' not in text:
        needle = (
            '<div style="font-size:12px;color:#CBD5E1;margin-top:12px;">'
            "Starting secure services...</div>"
        )
        if needle not in text:
            fail("could not find the static boot splash status line in index.html")
        text = text.replace(
            needle,
            '<div id="nyvora-boot-status" style="font-size:12px;color:#CBD5E1;margin-top:12px;">'
            "Starting secure services...</div>",
            1,
        )
        changed = True
        print("[build_guard] tagged the static boot splash")
    if "nyvora-boot-status" in text and "Startup hang guard" not in text:
        needle = '    <script type="module" src="/src/main.tsx"></script>\n'
        if needle not in text:
            fail("could not find the module entry script in index.html")
        text = text.replace(needle, needle + BOOT_GUARD_SCRIPT, 1)
        changed = True
        print("[build_guard] added the static splash 20s guard")
    if changed:
        write(INDEX, text)


def verify() -> None:
    types = read(TYPES)
    templates = read(TEMPLATES)
    shell = read(SHELL)
    index = read(INDEX)

    if "| 'ambassador'" not in types:
        fail("StaffRole is missing 'ambassador'")
    if "  ambassador: {" not in templates:
        fail("STAFF_ROLE_TEMPLATES is missing the ambassador template")
    if "STAFF_ROLE_TEMPLATES.ambassador," not in templates:
        fail("ASSIGNABLE_STAFF_ROLES is missing ambassador")
    if "BOOT_WATCHDOG_MS" not in shell or "Continue anyway" not in shell:
        fail("the startup watchdog is missing from NyvoraMobileShell")
    if HOOK_DECL.search(shell):
        fail("a hook declaration is still missing its useState< opener")
    if "nyvora-boot-status" not in index or "Startup hang guard" not in index:
        fail("index.html has no static splash guard")

    # Every STAFF_ROLE_TEMPLATES.<key> reference must resolve to a defined role,
    # otherwise the bundle throws during module evaluation again.
    defined = set(re.findall(r"^  ([a-z_]+): \{", templates, re.MULTILINE))
    referenced: set[str] = set()
    for path in SRC.rglob("*.ts*"):
        try:
            referenced.update(
                re.findall(r"STAFF_ROLE_TEMPLATES\.([a-zA-Z_]+)", path.read_text(errors="ignore"))
            )
        except OSError:
            continue
    missing = sorted(referenced - defined - {"length"})
    if missing:
        fail(f"STAFF_ROLE_TEMPLATES is missing referenced roles: {', '.join(missing)}")

    print(
        f"[build_guard] OK — roles={len(defined)} references={len(referenced)} "
        "watchdog=on static-guard=on"
    )


def main() -> int:
    ensure_ambassador_type()
    ensure_ambassador_template()
    ensure_shell_watchdog()
    ensure_hook_generics()
    ensure_index_guard()
    verify()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
