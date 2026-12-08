#!/usr/bin/env python3
"""Install the startup-hang report endpoint into the Nyvora server.

The web client's 30s boot watchdog POSTs the stalled stage to
`/api/v1/boot-report`. The route logs a single `NYVORA_BOOT_HANG` line so a
stalled startup is visible in the deployment log (and to the hosting guardian)
instead of only inside one user's browser console.

Idempotent: safe to run on every build.
"""

from __future__ import annotations

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SERVER = ROOT / "server.ts"

ROUTE = """  // Boot diagnostics: the web client reports a stalled startup so the hang is
  // visible in the deployment log and in the hosting guardian's monitoring
  // instead of only in one user's browser console.
  app.post('/api/v1/boot-report', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    console.log(
      'NYVORA_BOOT_HANG',
      JSON.stringify({
        stage: body.stage ?? null,
        screen: body.screen ?? null,
        waitedMs: body.waitedMs ?? null,
        userAgent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 200) : null,
        at: new Date().toISOString(),
      })
    );
    res.status(202).json({ ok: true });
  });

"""


def main() -> int:
    if not SERVER.exists():
        print("[boot_report] ERROR: server.ts not found", file=sys.stderr)
        return 1
    text = SERVER.read_text()
    if "NYVORA_BOOT_HANG" in text:
        print("[boot_report] boot-report route already present")
        return 0
    needle = "  app.get('/healthz', handleHealthz);"
    if needle not in text:
        print("[boot_report] ERROR: health route anchor not found", file=sys.stderr)
        return 1
    SERVER.write_text(text.replace(needle, ROUTE + needle, 1))
    print("[boot_report] installed /api/v1/boot-report")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
