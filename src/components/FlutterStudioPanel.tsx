import React, { useEffect, useState } from 'react';
import { Check, Copy, FileCode2, FolderTree } from 'lucide-react';

interface FlutterStudioPanelProps {
  section: 'code' | 'api' | 'release';
}

const API_ENDPOINTS = [
  { method: 'GET', path: '/api/v1/config', auth: 'Optional', desc: 'Auto-detected country, live FX rates, Lexus specs, & compliance rules' },
  { method: 'GET/PATCH', path: '/api/v1/preferences', auth: 'Bearer JWT', desc: 'Get/save country, currency, 18+ age verification, and KYC status' },
  { method: 'POST', path: '/api/v1/auth/signup', auth: 'Public', desc: 'Register player account on FD53 & issue JWT' },
  { method: 'POST', path: '/api/v1/auth/login', auth: 'Public', desc: 'Authenticate user and return session token' },
  { method: 'GET', path: '/api/v1/auth/me', auth: 'Bearer JWT', desc: 'Restore user profile, role, and push settings' },
  { method: 'PATCH', path: '/api/v1/auth/me', auth: 'Bearer JWT', desc: 'Update display username, phone, or notification flag' },
  { method: 'GET', path: '/api/v1/cards', auth: 'Public', desc: 'List Mega Jackpot & 1–100 NGN cards converted into local currency' },
  { method: 'GET', path: '/api/v1/cards/:id', auth: 'Public', desc: 'Fetch single card details & local currency displays' },
  { method: 'GET', path: '/api/v1/cards/:id/numbers', auth: 'Public', desc: 'Paginated & searchable number grid (essential for 600,000 Mega numbers)' },
  { method: 'POST', path: '/api/v1/cards/:id/quote', auth: 'Bearer JWT', desc: 'Lock FX exchange rate & canonical NGN price quote for 10 minutes' },
  { method: 'POST', path: '/api/v1/cards/:id/purchase', auth: 'Bearer JWT', desc: 'Buy slot(s) via quoteId + provider; auto-settles when full' },
  { method: 'GET', path: '/api/v1/cards/:id/chat', auth: 'Public', desc: 'Load card chatroom message & round event history' },
  { method: 'POST', path: '/api/v1/cards/:id/chat', auth: 'Bearer JWT', desc: 'Send chatroom message & broadcast via WebSocket' },
  { method: 'GET', path: '/api/v1/wallet', auth: 'Bearer JWT', desc: 'Get canonical NGN wallet balance converted locally + Legacy USD tags' },
  { method: 'POST', path: '/api/v1/wallet/deposit', auth: 'Bearer JWT', desc: 'Forward wallet deposit request to FD53 deposit API' },
  { method: 'POST', path: '/api/v1/wallet/withdraw', auth: 'Bearer JWT', desc: 'Forward wallet withdrawal request to FD53 payout API' },
  { method: 'GET', path: '/api/v1/winners', auth: 'Public', desc: 'Settled standard & 3-winner Mega Jackpot payouts + vehicle claims' },
  { method: 'GET', path: '/api/v1/notifications', auth: 'Bearer JWT', desc: 'Fetch player round, win, and wallet alerts' },
  { method: 'POST', path: '/api/v1/notifications/device-token', auth: 'Bearer JWT', desc: 'Register FCM APNs/Android push token' },
  { method: 'POST', path: '/api/v1/support/tickets', auth: 'Bearer JWT', desc: 'Create customer support ticket' },
  { method: 'GET', path: '/api/v1/admin/overview', auth: 'Admin JWT', desc: 'Owner metrics: total users, rounds, volume in NGN & local currency' },
  { method: 'GET/PATCH', path: '/api/v1/admin/config', auth: 'Admin JWT', desc: 'Configure platform commission %, Lexus RX 350 value, & country rules' },
  { method: 'GET/PATCH', path: '/api/v1/admin/awards/:id', auth: 'Admin JWT', desc: 'Manage 2013 Lexus RX 350 KYC, inspection, & delivery workflow' },
  { method: 'POST', path: '/api/v1/admin/cards', auth: 'Admin JWT', desc: 'Publish a new canonical NGN 1–100 card' },
  { method: 'POST', path: '/api/v1/admin/cards/:id/draw', auth: 'Admin JWT', desc: 'Trigger manual round draw & settlement' },
  { method: 'WS', path: '/ws?cardId=:id', auth: 'Token Query', desc: 'Real-time chat:message, card:updated, round:opened' },
];

export const FlutterStudioPanel: React.FC<FlutterStudioPanelProps> = ({
  section,
}) => {
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('lib/main.dart');
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (section !== 'code') return;
    fetch('/api/flutter/tree')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.files)) {
          setFiles(d.files);
          if (d.files.length > 0 && !d.files.includes(selectedFile)) {
            setSelectedFile(d.files[0]);
          }
        }
      })
      .catch(() => {});
  }, [section]);

  useEffect(() => {
    if (section !== 'code' || !selectedFile) return;
    setLoadingFile(true);
    fetch(`/api/flutter/file?path=${encodeURIComponent(selectedFile)}`)
      .then((r) => r.json())
      .then((d) => setFileContent(d.content || ''))
      .catch(() => setFileContent(''))
      .finally(() => setLoadingFile(false));
  }, [section, selectedFile]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(fileContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (section === 'code') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[680px]">
        <div className="lg:col-span-4 rounded-2xl bg-[#11151E] border border-[#232A3B] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232A3B] flex items-center justify-between">
            <span className="text-xs font-bold flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-amber-400" />
              flutter_app ({files.length} files)
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {files.map((file) => (
              <button
                key={file}
                onClick={() => setSelectedFile(file)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono truncate transition-colors ${
                  selectedFile === file
                    ? 'bg-amber-500/15 text-amber-300 font-semibold'
                    : 'text-slate-400 hover:bg-[#181D29] hover:text-slate-200'
                }`}
              >
                {file}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-2xl bg-[#11151E] border border-[#232A3B] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232A3B] flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-200 flex items-center gap-2 truncate">
              <FileCode2 className="w-4 h-4 text-amber-400 shrink-0" />
              {selectedFile}
            </span>
            <button
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold flex items-center gap-1.5 hover:border-amber-500/40 shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <pre className="flex-1 overflow-auto p-4 text-xs font-mono text-slate-200 leading-relaxed">
            {loadingFile ? 'Loading file...' : fileContent}
          </pre>
        </div>
      </div>
    );
  }

  if (section === 'api') {
    return (
      <div className="rounded-2xl bg-[#11151E] border border-[#232A3B] overflow-hidden">
        <div className="p-5 border-b border-[#232A3B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">FD53 Backend API Interfaces</h2>
            <p className="text-xs text-slate-400 mt-1">
              Mobile clients authenticate via Bearer JWT to your BFF gateway. FD53_API_KEY stays strictly server-side.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-400 shrink-0">
            Env: FD53_BASE_URL · FD53_API_KEY
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#232A3B] text-[11px] text-slate-400">
                <th className="py-3 px-4 font-semibold">Method</th>
                <th className="py-3 px-4 font-semibold">Endpoint</th>
                <th className="py-3 px-4 font-semibold">Auth</th>
                <th className="py-3 px-4 font-semibold">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232A3B]/70 text-xs">
              {API_ENDPOINTS.map((ep) => (
                <tr key={`${ep.method}-${ep.path}`} className="hover:bg-[#181D29]/50">
                  <td className="py-3 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">
                    {ep.method}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-200 whitespace-nowrap">
                    {ep.path}
                  </td>
                  <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                    {ep.auth}
                  </td>
                  <td className="py-3 px-4 text-slate-300">{ep.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-4">
        <h2 className="text-lg font-bold">01. Local Run & Environment Setup</h2>
        <p className="text-xs text-slate-400 leading-relaxed">
          Nyvora reads all backend endpoints from compile-time Dart defines so no URLs or secrets are ever hardcoded in source control.
        </p>
        <pre className="p-4 rounded-xl bg-[#090B10] border border-[#232A3B] text-xs font-mono text-slate-200 overflow-x-auto">
{`cd flutter_app
cp .env.example .env
flutter pub get
flutter test
flutter run --dart-define-from-file=.env`}
        </pre>
      </div>

      <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-4">
        <h2 className="text-lg font-bold">02. Google Play & App Store Release</h2>
        <p className="text-xs text-slate-400 leading-relaxed">
          Android uses ProGuard minification + release keystore signing in build.gradle.kts. iOS includes APNs background modes and nyvora:// deep links in Info.plist.
        </p>
        <pre className="p-4 rounded-xl bg-[#090B10] border border-[#232A3B] text-xs font-mono text-slate-200 overflow-x-auto">
{`# Google Play (.aab)
flutter build appbundle --release \\
  --dart-define-from-file=.env.prod

# Apple App Store (.ipa)
flutter build ipa --release \\
  --dart-define-from-file=.env.prod`}
        </pre>
      </div>
    </div>
  );
};
