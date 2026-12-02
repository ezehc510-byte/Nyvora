import {
  getActiveFd53Config,
  runFd53SystemCheck,
  type Fd53SystemCheckReport,
} from '../server/fd53SystemCheck.ts';

async function getReport(): Promise<Fd53SystemCheckReport> {
  const cfg = getActiveFd53Config();
  if (cfg.apiKey) {
    return runFd53SystemCheck({ includeExtendedEndpoints: true });
  }

  // When invoked from a subshell without container Secrets injected, query the running server's /api/v1/system/check
  const serverUrl = process.env.NYVORA_SERVER_URL || 'http://localhost:3000';
  try {
    const res = await fetch(`${serverUrl}/api/v1/system/check`);
    if (res.ok || res.status === 401 || res.status === 502) {
      return (await res.json()) as Fd53SystemCheckReport;
    }
  } catch {
    // fall through to direct check report showing missing key
  }

  return runFd53SystemCheck({ includeExtendedEndpoints: true });
}

async function main() {
  console.log('Running Nyvora <-> FD53 v1 system check...');
  const report = await getReport();

  console.log(`FD53 Base URL : ${report.fd53BaseUrl}`);
  console.log(`FD53 API Key  : ${report.fd53KeyMasked || '(not set)'} [${report.fd53KeyStatus}]`);
  console.log(`Halted Early  : ${report.haltedEarly}`);
  console.log('');

  for (const check of report.checks) {
    const badge = check.ok ? 'PASS' : 'FAIL';
    const detail = check.ok
      ? `${check.status} (${check.latencyMs}ms)${check.summary ? ` - ${check.summary}` : ''}`
      : `${check.status} (${check.latencyMs}ms) - [${check.errorCode}] ${check.errorMessage}`;
    console.log(
      `[${badge}] ${check.step.padEnd(26)} ${check.method.padEnd(5)} ${check.endpoint.padEnd(18)} -> ${detail}`
    );
  }

  console.log('');
  console.log(`Overall Status: ${report.ok ? 'PASSED' : 'FAILED'}`);
  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error('System check crashed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
