import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ResetPasswordPage } from './components/ResetPasswordPage.tsx';
import './index.css';

window.addEventListener('error', (event) => {
  console.error('[Nyvora Global Error]', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = String(event.reason || '');
  if (reason.includes('WebSocket') || reason.includes('closed without opened')) {
    return;
  }
  console.error('[Nyvora Unhandled Rejection]', event.reason);
});

// `/reset-password?token=…` is the page every password reset email links to.
// It renders standalone so it works whether or not a session already exists.
const isResetPasswordRoute =
  window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/reset-password';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary title="Nyvora encountered a startup error">
      {isResetPasswordRoute ? <ResetPasswordPage /> : <App />}
    </ErrorBoundary>
  );
}
