import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Demo-key Case A quota & auth failure guard for Google Maps Platform
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

function dispatchQuotaWarning() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

window.gm_authFailure = () => {
  dispatchQuotaWarning();
};

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const joined = args
    .map((item) => (typeof item === 'string' ? item : String(item ?? '')))
    .join(' ');
  if (
    joined.includes('OverQuotaMapError') ||
    joined.includes('QuotaExceededError') ||
    joined.includes('OVER_QUERY_LIMIT')
  ) {
    dispatchQuotaWarning();
  }
  origConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);
