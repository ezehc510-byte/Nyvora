import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlutterStudioPanel } from './components/FlutterStudioPanel';
import { NyvoraLogo } from './components/NyvoraLogo';
import { NyvoraMobileShell } from './components/NyvoraMobileShell';
import { LanguageProvider } from './i18n/LanguageProvider';
import type { MobileScreen } from './types/nyvora';

type StudioTab = 'app' | 'code' | 'api' | 'release';

const SCREEN_GROUPS: { group: string; items: { id: MobileScreen; label: string }[] }[] = [
  {
    group: 'Onboarding & Auth',
    items: [
      { id: 'splash', label: 'Splash' },
      { id: 'onboarding', label: 'Onboarding' },
      { id: 'login', label: 'Log in' },
      { id: 'signup', label: 'Sign up' },
    ],
  },
  {
    group: 'Cards & Chatrooms',
    items: [
      { id: 'home', label: 'Home Dashboard' },
      { id: 'games', label: 'Game List' },
      { id: 'detail', label: 'Game Detail' },
      { id: 'checkout', label: 'Buy / Checkout' },
      { id: 'chat', label: 'Card Chatroom' },
    ],
  },
  {
    group: 'Wallet & Alerts',
    items: [
      { id: 'wallet', label: 'Wallet' },
      { id: 'deposit', label: 'Deposit' },
      { id: 'withdraw', label: 'Withdraw' },
      { id: 'notifications', label: 'Notifications' },
      { id: 'winners', label: 'Winners' },
    ],
  },
  {
    group: 'Account & Support',
    items: [
      { id: 'profile', label: 'Profile' },
      { id: 'settings', label: 'Settings' },
      { id: 'support', label: 'Support' },
    ],
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('app');
  const [mobileScreen, setMobileScreen] = useState<MobileScreen>('splash');
  const [platformPreview, setPlatformPreview] = useState<'ios' | 'android'>('ios');

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex flex-col">
      {/* Desktop / Tablet Top Bar Contract (Hidden on small mobile screens when using Live App) */}
      <header
        className={`${
          activeTab === 'app' ? 'hidden lg:flex' : 'flex'
        } items-center justify-between gap-8 px-6 h-16 border-b border-[#232A3B] bg-[#090B10] shrink-0`}
      >
        <a
          href="/"
          className="inline-flex items-center whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          <NyvoraLogo size="sm" showWordmark />
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-400">
          {(
            [
              { id: 'app', label: 'Live App' },
              { id: 'code', label: 'Flutter Code' },
              { id: 'api', label: 'API Contract' },
              { id: 'release', label: 'Release Guide' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                activeTab === item.id
                  ? 'text-white border-amber-500'
                  : 'border-transparent hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <a
            href="/api/export/flutter.zip"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Flutter ZIP
          </a>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto lg:p-6">
        {activeTab === 'app' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Interactive Mobile App Viewport */}
            <div className="lg:col-span-5 flex justify-center w-full">
              <div className="w-full lg:w-[390px] min-h-[600px] h-[100dvh] lg:h-[740px] lg:border lg:border-[#232A3B] lg:rounded-[42px] lg:p-2 bg-[#0D1017] lg:shadow-2xl">
                <ErrorBoundary
                  title="Mobile View Error"
                  onReset={() => setMobileScreen('home')}
                >
                  <LanguageProvider>
                    <NyvoraMobileShell
                      activeScreen={mobileScreen}
                      onScreenChange={setMobileScreen}
                      platformPreview={platformPreview}
                    />
                  </LanguageProvider>
                </ErrorBoundary>
              </div>
            </div>

            {/* Desktop Architecture & Screen Switcher */}
            <div className="hidden lg:flex lg:col-span-7 flex-col gap-6">
              <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-extrabold tracking-tight">
                    Cross-Platform Flutter Mobile App
                  </h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Interactive mobile simulator connected to the live FD53 API & WebSocket server. Tap any card to enter its chatroom.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#090B10] border border-[#232A3B] shrink-0">
                  <button
                    onClick={() => setPlatformPreview('ios')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                      platformPreview === 'ios'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    iOS
                  </button>
                  <button
                    onClick={() => setPlatformPreview('android')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                      platformPreview === 'android'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Android
                  </button>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    Jump to Any of the 18 Flutter Screens
                  </h2>
                  <span className="text-xs text-slate-400 font-mono">
                    Route: /{mobileScreen}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {SCREEN_GROUPS.map((grp) => (
                    <div key={grp.group} className="space-y-2">
                      <p className="text-xs font-semibold text-slate-400">
                        {grp.group}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.items.map((item) => (
                          <button
                            key={item.id}
                            onClick={() => setMobileScreen(item.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              mobileScreen === item.id
                                ? 'bg-amber-500 text-slate-950 border-amber-500'
                                : 'bg-[#181D29] text-slate-300 border-[#232A3B] hover:border-amber-500/40'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-xs text-slate-400">State & Routing</p>
                  <p className="text-sm font-bold mt-1">Riverpod + GoRouter</p>
                </div>
                <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-xs text-slate-400">Realtime Engine</p>
                  <p className="text-sm font-bold mt-1">WebSocket Rooms</p>
                </div>
                <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-xs text-slate-400">Backend Security</p>
                  <p className="text-sm font-bold mt-1">Server-Side FD53 Keys</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 lg:p-0">
            <ErrorBoundary title="Studio Panel Error" onReset={() => setActiveTab('app')}>
              <FlutterStudioPanel section={activeTab} />
            </ErrorBoundary>
          </div>
        )}
      </main>
    </div>
  );
}
