import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { setupServiceWorker } from './utils/pwa';
import { applyGlassTokensToDocument, DEFAULT_GLASS_TOKENS } from './utils/glassTokens';

// Apply single-source glassmorphism, colored glass & optical light tokens on startup
applyGlassTokensToDocument(DEFAULT_GLASS_TOKENS);

void setupServiceWorker();

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}
