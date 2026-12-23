import React, { useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { App as MobileApp } from '../../mobile/src/App';
import { WebApp } from './WebApp';

export function UnifiedEntry() {
  const [mode, setMode] = useState<'mobile' | 'desktop'>(() => {
    try {
      const saved = localStorage.getItem('gv_view_mode');
      if (saved === 'desktop' || saved === 'mobile') return saved;
    } catch {
      // ignore
    }
    // Default the website to mobile-app experience first!
    return 'mobile';
  });

  const switchMode = (next: 'mobile' | 'desktop') => {
    setMode(next);
    try { localStorage.setItem('gv_view_mode', next); } catch { /* ignore */ }
  };

  if (mode === 'mobile') {
    return (
      <>
        <MobileApp />
        <button
          className="gv-mode-switcher"
          onClick={() => switchMode('desktop')}
          title="Switch to Desktop Admin Console"
        >
          <Monitor size={14} /> Desktop Admin
        </button>
      </>
    );
  }

  return (
    <WebApp onSwitchMobile={() => switchMode('mobile')} />
  );
}

export { Smartphone };
