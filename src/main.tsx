import {StrictMode, Suspense, lazy, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import LandingPage from './components/landing/LandingPage.tsx';
import { isLandingHash } from './lib/landingRoute.ts';

// The app and Firebase are most of the bundle. Splitting them out lets the landing page
// paint on a phone without waiting for either.
const loadApp = () => import('./App.tsx');
const App = lazy(loadApp);

function Root() {
  const [landing, setLanding] = useState(() => isLandingHash(window.location.hash));

  useEffect(() => {
    const sync = () => setLanding(isLandingHash(window.location.hash));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!landing || (navigator as any).connection?.saveData) return;
    // Warm the app up once the landing page has settled, so the first click feels instant.
    const timer = window.setTimeout(() => void loadApp().catch(() => {}), 1500);
    return () => window.clearTimeout(timer);
  }, [landing]);

  if (landing) return <LandingPage />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-gray-900">Loading...</div>}>
      <App />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
