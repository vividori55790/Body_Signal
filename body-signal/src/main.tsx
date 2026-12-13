import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { setupServiceWorker } from './utils/pwa';
import { applyGlassTokensToDocument, DEFAULT_GLASS_TOKENS } from './utils/glassTokens';

// Apply single-source glassmorphism, colored glass & dual-light tokens on startup
applyGlassTokensToDocument(DEFAULT_GLASS_TOKENS);

void setupServiceWorker();

const isDevGlassLabRoute =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  window.location.pathname.startsWith('/dev/glass-lab');

const DevGlassLabPage = import.meta.env.DEV
  ? lazy(() => import('./dev/GlassLabPage'))
  : null;

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary>
        {isDevGlassLabRoute && DevGlassLabPage ? (
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-sm font-bold text-slate-400">
                Loading Glassmorphism Lab...
              </div>
            }
          >
            <DevGlassLabPage />
          </Suspense>
        ) : (
          <App />
        )}
      </ErrorBoundary>
    </StrictMode>
  );
}
