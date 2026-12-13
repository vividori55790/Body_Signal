import React, { useState } from 'react';
import { DatabaseZap, Sparkles } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { buildDevDummyBackupJson } from '../utils/devDummyData';

/**
 * Local Vite development helper (`import.meta.env.DEV` only).
 * Tree-shaken out of production `vite build` bundles.
 */
export const DevSeedBar: React.FC = () => {
  const { importBackupJson } = useHealth();
  const { settings, resolvedLanguage, reloadSettings } = useSettings();
  const { showToast } = useToast();
  const [isSeeding, setIsSeeding] = useState(false);

  if (!import.meta.env.DEV) return null;

  const isEn = resolvedLanguage === 'en';

  const handleSeed = async () => {
    if (isSeeding) return;
    setIsSeeding(true);
    try {
      const json = await buildDevDummyBackupJson(settings);
      await importBackupJson(json);
      await reloadSettings();
      showToast(
        isEn
          ? '[DEV] Loaded demo conditions, meds, logs & visits.'
          : '[DEV] v3 더미 데이터(질병 4 · 약물 4 · 기록 8 · 진료 2)를 채웠습니다.',
        { variant: 'success', durationMs: 3500 }
      );
    } catch (err) {
      console.error('Dev seed failed:', err);
      showToast(isEn ? '[DEV] Failed to seed dummy data.' : '[DEV] 더미 데이터 주입 실패', {
        variant: 'error',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <aside
      aria-label="DEV tools bar"
      className="fixed bottom-20 left-3 z-40 flex items-center gap-1.5"
    >
      <button
        type="button"
        disabled={isSeeding}
        onClick={handleSeed}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-amber-300 border border-amber-400/40 text-[11px] font-extrabold shadow-lg hover:bg-slate-800 active:scale-95 transition-all disabled:opacity-50"
      >
        <DatabaseZap size={13} />
        <span>{isSeeding ? 'Loading...' : '[DEV] 더미 넣기'}</span>
      </button>
      <a
        href="/dev/glass-lab"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-cyan-300 border border-cyan-400/40 text-[11px] font-extrabold shadow-lg hover:bg-slate-800 active:scale-95 transition-all"
      >
        <Sparkles size={12} />
        <span>Glass Lab</span>
      </a>
    </aside>
  );
};

export default DevSeedBar;
