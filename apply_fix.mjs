import fs from 'fs';

const SERVER = 'server.ts';
const ANCHOR = "  });\n\n  // Prize Image Serving Endpoints (Public binary image proxy backed by memory/disk/FD53)";
const MARKER = "  // Password reset (FD53 Mail-backed). Proxies to the FD53 password reset";

const NEW_CODE = "  console.log('NYVORA_PATCHED_MARKER_LOADED', process.cwd());\n" +
  "  // Password reset (FD53 Mail-backed). Proxies to the FD53 password reset\n" +
  "  // endpoints so the live app does not 404 on /api/v1/auth/* calls.\n" +
  "  app.post('/api/v1/auth/forgot-password', async (req, res) => {\n" +
  "    try {\n" +
  "      const email = String(req.body?.email || '').trim();\n" +
  "      const fd53 = await callFd53('/auth/password/reset', {\n" +
  "        method: 'POST',\n" +
  "        body: { email },\n" +
  "      });\n" +
  "      const data = (fd53.data || {}) as Record<string, unknown>;\n" +
  "      const message =\n" +
  "        typeof data.message === 'string' && data.message.trim()\n" +
  "          ? data.message\n" +
  "          : `Password reset email sent to ${email}. Check your inbox and spam folder.`;\n" +
  "      return res.status(fd53.status >= 400 ? fd53.status : 200).json({\n" +
  "        ok: fd53.ok,\n" +
  "        message,\n" +
  "        ...(typeof data.status === 'string' ? { status: data.status } : {}),\n" +
  "        ...(typeof data.expiresIn === 'number' ? { expiresIn: data.expiresIn } : {}),\n" +
  "      });\n" +
  "    } catch (err) {\n" +
  "      return res.status(502).json({\n" +
  "        ok: false,\n" +
  "        error: {\n" +
  "          code: 'fd53_unreachable',\n" +
  "          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',\n" +
  "        },\n" +
  "      });\n" +
  "    }\n" +
  "  });\n" +
  "\n" +
  "  app.post('/api/v1/auth/reset-password', async (req, res) => {\n" +
  "    try {\n" +
  "      const token = String(req.body?.token || req.body?.resetToken || '').trim();\n" +
  "      const password = String(req.body?.password || req.body?.newPassword || '').trim();\n" +
  "      const fd53 = await callFd53('/auth/password/reset/confirm', {\n" +
  "        method: 'POST',\n" +
  "        body: { token, newPassword: password },\n" +
  "      });\n" +
  "      return res.status(fd53.status).json(fd53.data);\n" +
  "    } catch (err) {\n" +
  "      return res.status(502).json({\n" +
  "        ok: false,\n" +
  "        error: {\n" +
  "          code: 'fd53_unreachable',\n" +
  "          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',\n" +
  "        },\n" +
  "      });\n" +
  "    }\n" +
  "  });\n" +
  "\n";

let src = fs.readFileSync(SERVER, 'utf8');

if (src.includes(MARKER)) {
  console.log('Fix already applied; skipping.');
  process.exit(0);
}

if (!src.includes(ANCHOR)) {
  console.error('Anchor not found in server.ts; aborting.');
  process.exit(1);
}

src = src.replace(ANCHOR, NEW_CODE + ANCHOR);
fs.writeFileSync(SERVER, src);
console.log('Applied forgot-password route fix to server.ts.');
EOF