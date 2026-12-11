import React, { useMemo, useRef, useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, History, Settings, FileCheck2 } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useHealth } from '../context/HealthContext';
import { useAcutePain } from '../context/AcutePainContext';
import { UNASSIGNED_CONDITION_ID } from '../types/health';
import { triggerHaptic } from '../utils/native';
import DevSeedBar from './DevSeedBar';
import AmbientBackdrop from './AmbientBackdrop';

const SCRUB_DRAG_THRESHOLD_PX = 8;

export const Layout: React.FC = () => {
  const { settings, resolvedLanguage, t } = useSettings();
  const isEn = resolvedLanguage === 'en';
  const { logs } = useHealth();
  const { openAcute } = useAcutePain();
  const location = useLocation();
  const navigate = useNavigate();
  const unassignedCount = logs.filter((l) => l.conditionId === UNASSIGNED_CONDITION_ID).length;

  const navItems = useMemo(
    () => [
      { path: '/', icon: Home, label: t('navDash') },
      { path: '/history', icon: History, label: t('navHistory') },
      ...(settings.showDiagnosticsTab === true
        ? [{ path: '/diagnostics', icon: FileCheck2, label: t('navDiagnostics') }]
        : []),
      { path: '/settings', icon: Settings, label: t('navSettings') },
    ],
    [settings.showDiagnosticsTab, t]
  );

  // Apple-style hold-and-slide bottom bar scrub state (morphs bar into floating glass capsule)
  const navTrackRef = useRef<HTMLDivElement | null>(null);
  const pointerStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    wasScrubbing: boolean;
  }>({ pointerId: null, startX: 0, wasScrubbing: false });
  const suppressNextClickRef = useRef(false);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [scrubThumbPct, setScrubThumbPct] = useState<number>(0);

  const activeNavIndex = useMemo(() => {
    const idx = navItems.findIndex((item) =>
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path)
    );
    return idx >= 0 ? idx : 0;
  }, [navItems, location.pathname]);

  const computeScrubTarget = (clientX: number) => {
    const track = navTrackRef.current;
    if (!track || navItems.length === 0) return { index: activeNavIndex, thumbPct: 0 };
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return { index: activeNavIndex, thumbPct: 0 };
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const index = Math.min(navItems.length - 1, Math.floor(ratio * navItems.length));
    const slotWidthPct = 100 / navItems.length;
    const rawLeftPct = ratio * 100 - slotWidthPct / 2;
    const thumbPct = Math.max(0, Math.min(100 - slotWidthPct, rawLeftPct));
    return { index, thumbPct };
  };

  const handleNavPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      wasScrubbing: false,
    };
  };

  const handleNavPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (state.pointerId !== e.pointerId) return;

    const dx = Math.abs(e.clientX - state.startX);
    if (!state.wasScrubbing && dx < SCRUB_DRAG_THRESHOLD_PX) return;

    if (!state.wasScrubbing) {
      state.wasScrubbing = true;
      setIsScrubbing(true);
      triggerHaptic();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported in test environments
      }
    }

    const { index, thumbPct } = computeScrubTarget(e.clientX);
    setScrubThumbPct(thumbPct);
    setScrubIndex((prev) => {
      if (prev !== index) {
        triggerHaptic();
      }
      return index;
    });
  };

  const finishScrub = (e: React.PointerEvent<HTMLDivElement>, commitNavigation: boolean) => {
    const state = pointerStateRef.current;
    if (state.pointerId !== e.pointerId) return;

    const wasScrubbing = state.wasScrubbing;
    pointerStateRef.current = { pointerId: null, startX: 0, wasScrubbing: false };

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (wasScrubbing) {
      const { index } = computeScrubTarget(e.clientX);
      const targetItem = navItems[index];
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 180);

      setIsScrubbing(false);
      setScrubIndex(null);

      if (commitNavigation && targetItem && targetItem.path !== location.pathname) {
        triggerHaptic();
        navigate(targetItem.path);
      }
    }
  };

  const slotWidthPct = 100 / Math.max(1, navItems.length);

  return (
    <div className="relative min-h-screen bg-semantic-canvas text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      <AmbientBackdrop variant="app" />

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 w-full max-w-md mx-auto">
        <Outlet />
      </main>

      {/* Local Vite DEV-only dummy data seeder (tree-shaken in production builds) */}
      {import.meta.env.DEV && <DevSeedBar />}

      {/* 1초 급성 통증 입력 플로팅 SOS 위젯 */}
      {settings.quickSosEnabled === true && (
        <aside aria-label="1초 급성 통증 기록 위젯" className="fixed bottom-20 right-4 z-40 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              openAcute();
            }}
            aria-label="지금 너무 아파요 1초 급성 통증 기록"
            className="flex items-center gap-1.5 min-h-[2.5rem] px-3.5 py-2 rounded-full bg-rose-700/90 hover:bg-rose-600 text-white font-bold text-fluid-meta shadow-lg border border-white/25 backdrop-blur-md active:scale-95 transition-all"
          >
            <span>{isEn ? '1-Sec SOS' : '1초 긴급 기록'}</span>
          </button>
        </aside>
      )}

      {/* Mobile Safe Area Bottom Navigation (morphs into floating glass capsule during drag-scrub) */}
      <nav
        aria-label={isEn ? 'Primary Navigation' : '주요 내비게이션'}
        data-scrubbing={isScrubbing ? 'true' : 'false'}
        className={`fixed left-0 right-0 z-50 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isScrubbing
            ? 'bottom-3 px-4 pointer-events-none'
            : 'bottom-0 px-0'
        }`}
      >
        <div
          ref={navTrackRef}
          onPointerDown={handleNavPointerDown}
          onPointerMove={handleNavPointerMove}
          onPointerUp={(e) => finishScrub(e, true)}
          onPointerCancel={(e) => finishScrub(e, false)}
          style={{ touchAction: 'none' }}
          className={`relative mx-auto max-w-md pointer-events-auto transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] select-none ${
            isScrubbing
              ? 'surface-card-elevated rounded-full px-2 py-1.5 scale-[1.03] border-[var(--accent-ring)] shadow-2xl'
              : 'surface-card-glass border-x-0 border-b-0 rounded-none px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
          }`}
        >
          {/* Floating liquid-glass scrub indicator thumb */}
          <div className="relative flex justify-around items-stretch min-h-[3.35rem] gap-1">
            {isScrubbing && (
              <div
                aria-hidden="true"
                data-testid="nav-scrub-thumb"
                className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-ring)] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_14px_-4px_var(--accent-ring)] transition-[left] duration-75 ease-out"
                style={{
                  left: `${scrubThumbPct}%`,
                  width: `${slotWidthPct}%`,
                }}
              />
            )}

            {navItems.map(({ path, icon: Icon, label }, idx) => {
              const isScrubHighlighted = isScrubbing && scrubIndex === idx;
              return (
                <NavLink
                  key={path}
                  to={path}
                  draggable={false}
                  onClick={(e) => {
                    if (suppressNextClickRef.current) {
                      e.preventDefault();
                      return;
                    }
                    triggerHaptic();
                  }}
                  className={({ isActive }) => {
                    const highlighted = isScrubbing ? isScrubHighlighted : isActive;
                    return `relative z-10 flex flex-col items-center justify-center flex-1 min-w-0 min-h-[3.25rem] px-1.5 py-1 rounded-full gap-0.5 transition-all duration-150 select-none ${
                      highlighted
                        ? isScrubbing
                          ? 'text-semantic-accent font-extrabold scale-105'
                          : 'bg-semantic-accent-soft text-semantic-accent font-extrabold'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'
                    }`;
                  }}
                >
                  <div className="relative shrink-0">
                    <Icon size={20} strokeWidth={2.1} />
                    {path === '/history' && unassignedCount > 0 && (
                      <span
                        title={
                          isEn
                            ? `${unassignedCount} unassigned symptoms`
                            : `미분류 증상 ${unassignedCount}건`
                        }
                        className="absolute -top-1.5 -right-2.5 min-w-[1.1rem] min-h-[1.1rem] px-1 rounded-full bg-amber-500 text-white text-[10px] leading-none font-black flex items-center justify-center shadow-sm"
                      >
                        {unassignedCount > 9 ? '9+' : unassignedCount}
                      </span>
                    )}
                  </div>
                  <span className="text-[clamp(0.66rem,0.62rem+0.15vw,0.75rem)] leading-tight text-center tracking-tight break-words max-w-full">
                    {label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
};

export default Layout;
