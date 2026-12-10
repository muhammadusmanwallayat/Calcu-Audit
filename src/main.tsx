import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initOptionalAnalytics } from './lib/analytics';

void initOptionalAnalytics();

createRoot(document.getElementById('root')!).render(<App />);
