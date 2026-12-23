import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../mobile/src/styles.css';
import './web.css';
import { UnifiedEntry } from './UnifiedEntry';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <UnifiedEntry />
  </React.StrictMode>
);
