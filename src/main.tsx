import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installNativeApiBridge } from './utils/apiUrl.ts';
import App from './App.tsx';
import './index.css';

installNativeApiBridge();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
