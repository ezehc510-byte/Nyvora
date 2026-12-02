import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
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

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary title="Nyvora encountered a startup error">
      <App />
    </ErrorBoundary>
  );
}
