import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  UserSettings,
  MedicationPreset,
  FilterPreset,
  LogoVariant,
  ThemeAccentId,
  LanguagePreference,
  VisualQualityPreference,
} from '../types/health';
import {
  loadUserSettings,
  saveUserSettings,
  DEFAULT_SETTINGS,
  scrubPrivateSettingsFromMemory,
} from '../utils/storage';
import {
  collectDeviceCapabilitySignals,
  resolveVisualQuality,
  type ResolvedVisualQuality,
} from '../utils/visualQuality';
import {
  deactivateConditionMedications,
  deductMedicationStock,
  getMedicationConditionIds,
  migrateConditionMedicationLinks,
  normalizeMedicationConditionLinks,
  normalizeMedicationNameDosage,
  refillMedicationStock,
} from '../utils/medication';
import { toLocalYmd } from '../utils/dateUtils';
import {
  translations,
  translate,
  LocaleId,
  TranslationKey,
  resolveActiveLocale,
  getLocaleDirection,
  loadLocalePack,
} from '../i18n/translations';
import { cancelDailyReminder, triggerHaptic, setHapticsEnabled } from '../utils/native';

interface SettingsContextValue {
  settings: UserSettings;
  resolvedLanguage: LocaleId;
  resolvedVisualQuality: ResolvedVisualQuality;
  isSettingsLoaded: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  setLanguage: (lang: LanguagePreference) => Promise<void>;
  setTheme: (theme: 'light' | 'dark' | 'system') => Promise<void>;
  setThemeAccent: (accent: ThemeAccentId) => Promise<void>;
  setVisualQuality: (quality: VisualQualityPreference) => Promise<void>;
  setLogoVariant: (variant: LogoVariant) => Promise<void>;
  setHaptics: (enabled: boolean) => Promise<void>;
  setLockScreenAnimation: (enabled: boolean) => Promise<void>;
  setQuickSos: (enabled: boolean) => Promise<void>;
  setShowDiagnosticsTab: (enabled: boolean) => Promise<void>;
  setDefaultQuickLoggerOpen: (enabled: boolean) => Promise<void>;
  setDefaultBodyMapOpen: (enabled: boolean) => Promise<void>;
  recordCollapsibleDismissal: (
    target: 'quickLogger' | 'bodyMap',
    didUseSinceOpen: boolean
  ) => Promise<boolean>;
  setReminder: (enabled: boolean, time?: string) => Promise<void>;
  acceptDisclaimer: () => Promise<void>;
  addMedicationPreset: (
    name: string,
    dosage?: string,
    options?: Partial<Omit<MedicationPreset, 'id' | 'name' | 'dosage'>>
  ) => Promise<MedicationPreset | null>;
  updateMedicationPreset: (id: string, updates: Partial<MedicationPreset>) => Promise<void>;
  removeMedicationPreset: (id: string) => Promise<void>;
  adjustMedicationStock: (medicationIds: string[], delta: number) => Promise<void>;
  deactivateMedicationsForCondition: (
    conditionId: string,
    endedAt?: string,
    otherActiveConditionIds?: string[]
  ) => Promise<void>;
  migrateMedicationCondition: (sourceConditionId: string, targetConditionId: string) => Promise<void>;
  addSymptomPreset: (name: string) => Promise<void>;
  removeSymptomPreset: (name: string) => Promise<void>;
  addFilterPreset: (preset: Omit<FilterPreset, 'id' | 'createdAt'> & { id?: string }) => Promise<FilterPreset>;
  removeFilterPreset: (id: string) => Promise<void>;
  reloadSettings: () => Promise<UserSettings>;
  updateLocalLlm: (configUpdates: Partial<UserSettings['localLlm']>) => Promise<void>;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [isSettingsLoaded, setIsSettingsLoaded] = useState(false);
  const [systemLocaleTick, setSystemLocaleTick] = useState(0);
  const [viewportQualityTick, setViewportQualityTick] = useState(0);
  const [localePackVersion, setLocalePackVersion] = useState(0);

  const applyTheme = (theme: 'light' | 'dark' | 'system', accent: ThemeAccentId = 'emerald') => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    let isDark = false;

    if (theme === 'dark') {
      isDark = true;
    } else if (theme === 'light') {
      isDark = false;
    } else if (theme === 'system') {
      if (typeof window !== 'undefined' && window.matchMedia) {
        isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    }

    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.accent = accent || 'emerald';
  };

  useEffect(() => {
    loadUserSettings()
      .then((loaded) => {
        settingsRef.current = loaded;
        setSettings(loaded);
        applyTheme(loaded.theme, loaded.themeAccent);
        setHapticsEnabled(loaded.hapticsEnabled);
        try {
          window.localStorage?.setItem(
            'bignal_ui_lock_anim',
            loaded.lockScreenAnimationEnabled === false ? '0' : '1'
          );
        } catch {
          // Ignore storage unavailability in restricted WebViews
        }
      })
      .finally(() => {
        setIsSettingsLoaded(true);
      });
  }, []);

  // Synchronize sensitive clinical settings (medicationPresets, symptomPresets, filterPresets, localLlm)
  // with AuthContext lock/unlock transitions so PHI never stays in memory while locked.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAuthSession = (ev: Event) => {
      const unlocked = Boolean((ev as CustomEvent<{ unlocked?: boolean }>).detail?.unlocked);
      if (unlocked) {
        void loadUserSettings().then((loaded) => {
          settingsRef.current = loaded;
          setSettings(loaded);
          applyTheme(loaded.theme, loaded.themeAccent);
          setHapticsEnabled(loaded.hapticsEnabled);
        });
      } else {
        const scrubbed = scrubPrivateSettingsFromMemory(settingsRef.current);
        settingsRef.current = scrubbed;
        setSettings(scrubbed);
      }
    };
    window.addEventListener('bignal:auth-session-changed', handleAuthSession);
    return () => {
      window.removeEventListener('bignal:auth-session-changed', handleAuthSession);
    };
  }, []);

  // Real-time OS language change listener when settings.language === 'system'
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleLocaleChange = () => {
      setSystemLocaleTick((v) => v + 1);
    };
    window.addEventListener('languagechange', handleLocaleChange);
    return () => {
      window.removeEventListener('languagechange', handleLocaleChange);
    };
  }, []);

  const resolvedLanguage = useMemo(() => {
    void systemLocaleTick;
    return resolveActiveLocale(settings.language);
  }, [settings.language, systemLocaleTick]);

  // Re-evaluate auto visual quality on viewport resize or reduced-motion / transparency changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setViewportQualityTick((v) => v + 1);
    const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const transpMq = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
    window.addEventListener('resize', bump);
    motionMq?.addEventListener?.('change', bump);
    transpMq?.addEventListener?.('change', bump);
    return () => {
      window.removeEventListener('resize', bump);
      motionMq?.removeEventListener?.('change', bump);
      transpMq?.removeEventListener?.('change', bump);
    };
  }, []);

  const resolvedVisualQuality = useMemo<ResolvedVisualQuality>(() => {
    void viewportQualityTick;
    return resolveVisualQuality(settings.visualQuality, collectDeviceCapabilitySignals());
  }, [settings.visualQuality, viewportQualityTick]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.visualQuality = resolvedVisualQuality;
  }, [resolvedVisualQuality]);

  // Lazy-load dynamic locale pack if an external/N-locale pack is selected
  useEffect(() => {
    let active = true;
    loadLocalePack(resolvedLanguage).then((loaded) => {
      if (active && loaded) {
        setLocalePackVersion((v) => v + 1);
      }
    });
    return () => {
      active = false;
    };
  }, [resolvedLanguage]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = resolvedLanguage;
    document.documentElement.dataset.lang = resolvedLanguage;
    document.documentElement.dir = getLocaleDirection(resolvedLanguage);
  }, [resolvedLanguage]);

  useEffect(() => {
    applyTheme(settings.theme, settings.themeAccent);
  }, [settings.theme, settings.themeAccent]);

  // Real-time dynamic theme sync with OS preference changes (F4)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (e: MediaQueryListEvent) => {
      if (settings.theme === 'system') {
        const root = document.documentElement;
        if (e && typeof e.matches === 'boolean') {
          if (e.matches) {
            root.classList.add('dark');
          } else {
            root.classList.remove('dark');
          }
        } else {
          applyTheme('system');
        }
      }
    };

    mediaQuery.addEventListener('change', handleSystemThemeChange);
    return () => {
      mediaQuery.removeEventListener('change', handleSystemThemeChange);
    };
  }, [settings.theme]);

  const updateAndSave = async (updater: (prev: UserSettings) => UserSettings) => {
    const next = updater(settingsRef.current);
    settingsRef.current = next;
    setSettings(next);
    setHapticsEnabled(next.hapticsEnabled);
    if (next.hapticsEnabled) {
      triggerHaptic();
    }
    const task = saveQueueRef.current.then(() => saveUserSettings(next));
    saveQueueRef.current = task.catch(() => {});
    await task;
  };

  const t = (key: TranslationKey, params?: Record<string, string | number>): string => {
    void translations;
    void localePackVersion;
    return translate(resolvedLanguage, key, params);
  };

  const setLanguage = async (language: LanguagePreference) => {
    await updateAndSave((prev) => ({ ...prev, language }));
  };

  const setTheme = async (theme: 'light' | 'dark' | 'system') => {
    applyTheme(theme, settingsRef.current.themeAccent);
    await updateAndSave((prev) => ({ ...prev, theme }));
  };

  const setThemeAccent = async (themeAccent: ThemeAccentId) => {
    applyTheme(settingsRef.current.theme, themeAccent);
    await updateAndSave((prev) => ({ ...prev, themeAccent }));
  };

  const setVisualQuality = async (visualQuality: VisualQualityPreference) => {
    await updateAndSave((prev) => ({ ...prev, visualQuality }));
  };

  const setLogoVariant = async (logoVariant: LogoVariant) => {
    await updateAndSave((prev) => ({ ...prev, logoVariant }));
  };

  const setHaptics = async (hapticsEnabled: boolean) => {
    setHapticsEnabled(hapticsEnabled);
    await updateAndSave((prev) => ({ ...prev, hapticsEnabled }));
  };

  const setLockScreenAnimation = async (lockScreenAnimationEnabled: boolean) => {
    try {
      window.localStorage?.setItem('bignal_ui_lock_anim', lockScreenAnimationEnabled ? '1' : '0');
    } catch {
      // Ignore storage unavailability
    }
    await updateAndSave((prev) => ({ ...prev, lockScreenAnimationEnabled }));
  };

  const setQuickSos = async (quickSosEnabled: boolean) => {
    await updateAndSave((prev) => ({ ...prev, quickSosEnabled }));
  };

  const setShowDiagnosticsTab = async (showDiagnosticsTab: boolean) => {
    await updateAndSave((prev) => ({ ...prev, showDiagnosticsTab }));
  };

  const setDefaultQuickLoggerOpen = async (defaultQuickLoggerOpen: boolean) => {
    await updateAndSave((prev) => ({
      ...prev,
      defaultQuickLoggerOpen,
      quickLoggerUnusedCloseCount: 0,
    }));
  };

  const setDefaultBodyMapOpen = async (defaultBodyMapOpen: boolean) => {
    await updateAndSave((prev) => ({
      ...prev,
      defaultBodyMapOpen,
      bodyMapUnusedCloseCount: 0,
    }));
  };

  const recordCollapsibleDismissal = async (
    target: 'quickLogger' | 'bodyMap',
    didUseSinceOpen: boolean
  ): Promise<boolean> => {
    const keyMap = {
      quickLogger: {
        defaultKey: 'defaultQuickLoggerOpen',
        countKey: 'quickLoggerUnusedCloseCount',
      },
      bodyMap: {
        defaultKey: 'defaultBodyMapOpen',
        countKey: 'bodyMapUnusedCloseCount',
      },
    } as const;
    const { defaultKey, countKey } = keyMap[target];

    if (didUseSinceOpen) {
      if ((settings[countKey] || 0) > 0) {
        await updateAndSave((prev) => ({ ...prev, [countKey]: 0 }));
      }
      return false;
    }

    if (!settings[defaultKey]) {
      return false;
    }

    const nextCount = (settings[countKey] || 0) + 1;
    const shouldPrompt = nextCount >= 2;
    await updateAndSave((prev) => ({
      ...prev,
      [countKey]: shouldPrompt ? 0 : nextCount,
    }));
    return shouldPrompt;
  };

  const setReminder = async (_reminderEnabled: boolean, reminderTime?: string) => {
    // Deferred to v4: keep reminders disabled and avoid LocalNotifications permission prompts in v2/v3.
    const time = reminderTime || settings.reminderTime;
    await cancelDailyReminder();
    await updateAndSave((prev) => ({
      ...prev,
      reminderEnabled: false,
      reminderTime: time,
    }));
  };

  const addMedicationPreset = async (
    name: string,
    dosage?: string,
    options?: Partial<Omit<MedicationPreset, 'id' | 'name' | 'dosage'>>
  ): Promise<MedicationPreset | null> => {
    const trimmed = (name || '').trim();
    if (!trimmed) return null;
    const normalized = normalizeMedicationNameDosage(trimmed.slice(0, 80), dosage?.trim().slice(0, 40));
    if (!normalized.name) return null;

    const targetConditionIds = getMedicationConditionIds({
      conditionId: options?.conditionId,
      conditionIds: options?.conditionIds,
    });
    const targetScopeKey = [...targetConditionIds].sort().join('|');
    // Deduplicate case-insensitively within the same scope (conditionIds or global)
    const existing = settingsRef.current.medicationPresets.find(
      (p) =>
        p.isActive !== false &&
        p.name.trim().toLowerCase() === normalized.name.toLowerCase() &&
        [...getMedicationConditionIds(p)].sort().join('|') === targetScopeKey
    );
    if (existing) {
      return existing;
    }

    const newPreset: MedicationPreset = normalizeMedicationConditionLinks({
      id: crypto.randomUUID(),
      name: normalized.name,
      dosage: normalized.dosage,
      isActive: options?.isActive ?? true,
      ...(targetConditionIds.length > 0
        ? { conditionId: targetConditionIds[0], conditionIds: targetConditionIds }
        : {}),
      ...(options?.startedAt ? { startedAt: options.startedAt } : {}),
      ...(options?.endedAt ? { endedAt: options.endedAt } : {}),
      ...(options?.scheduleSlots ? { scheduleSlots: options.scheduleSlots } : {}),
      ...(options?.isPrn !== undefined ? { isPrn: options.isPrn } : {}),
      ...(options?.remainingCount !== undefined ? { remainingCount: options.remainingCount } : {}),
      ...(options?.totalCount !== undefined ? { totalCount: options.totalCount } : {}),
      ...(options?.unit ? { unit: options.unit } : {}),
      ...(options?.lowStockThreshold !== undefined
        ? { lowStockThreshold: options.lowStockThreshold }
        : {}),
    });
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: [...prev.medicationPresets, newPreset],
    }));
    return newPreset;
  };

  const updateMedicationPreset = async (id: string, updates: Partial<MedicationPreset>) => {
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: prev.medicationPresets.map((p) => {
        if (p.id !== id) return p;
        const merged: MedicationPreset = { ...p, ...updates };
        return updates.conditionId !== undefined || updates.conditionIds !== undefined
          ? normalizeMedicationConditionLinks(merged)
          : merged;
      }),
    }));
  };

  const removeMedicationPreset = async (id: string) => {
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: prev.medicationPresets.filter((p) => p.id !== id),
    }));
  };

  const adjustMedicationStock = async (medicationIds: string[], delta: number) => {
    if (!medicationIds.length || delta === 0) return;
    const idSet = new Set(medicationIds);
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: prev.medicationPresets.map((p) => {
        if (!idSet.has(p.id)) return p;
        return delta < 0 ? deductMedicationStock(p, Math.abs(delta)) : refillMedicationStock(p, delta);
      }),
    }));
  };

  const deactivateMedicationsForCondition = async (
    conditionId: string,
    endedAt?: string,
    otherActiveConditionIds?: string[]
  ) => {
    const closeDate = endedAt || toLocalYmd(new Date());
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: deactivateConditionMedications(
        prev.medicationPresets,
        conditionId,
        closeDate,
        otherActiveConditionIds
      ),
    }));
  };

  const migrateMedicationCondition = async (
    sourceConditionId: string,
    targetConditionId: string
  ) => {
    await updateAndSave((prev) => ({
      ...prev,
      medicationPresets: migrateConditionMedicationLinks(
        prev.medicationPresets,
        sourceConditionId,
        targetConditionId
      ),
    }));
  };

  const addSymptomPreset = async (name: string) => {
    if (!name.trim()) return;
    await updateAndSave((prev) => ({
      ...prev,
      symptomPresets: Array.from(new Set([...prev.symptomPresets, name.trim()])),
    }));
  };

  const removeSymptomPreset = async (name: string) => {
    await updateAndSave((prev) => ({
      ...prev,
      symptomPresets: prev.symptomPresets.filter((s) => s !== name),
    }));
  };

  const addFilterPreset = async (
    preset: Omit<FilterPreset, 'id' | 'createdAt'> & { id?: string }
  ): Promise<FilterPreset> => {
    const cleanName = (preset.name || '').trim().slice(0, 80);
    const nextPreset: FilterPreset = {
      ...preset,
      id: preset.id || crypto.randomUUID(),
      name: cleanName || 'Saved Filter',
      createdAt: new Date().toISOString(),
    };
    await updateAndSave((prev) => {
      const existing = prev.filterPresets || [];
      const replaced = existing.some((f) => f.id === nextPreset.id)
        ? existing.map((f) => (f.id === nextPreset.id ? nextPreset : f))
        : [...existing, nextPreset];
      return { ...prev, filterPresets: replaced };
    });
    return nextPreset;
  };

  const removeFilterPreset = async (id: string) => {
    await updateAndSave((prev) => ({
      ...prev,
      filterPresets: (prev.filterPresets || []).filter((f) => f.id !== id),
    }));
  };

  const reloadSettings = async (): Promise<UserSettings> => {
    const loaded = await loadUserSettings();
    settingsRef.current = loaded;
    setSettings(loaded);
    applyTheme(loaded.theme, loaded.themeAccent);
    setHapticsEnabled(loaded.hapticsEnabled);
    return loaded;
  };

  const updateLocalLlm = async (configUpdates: Partial<UserSettings['localLlm']>) => {
    await updateAndSave((prev) => ({
      ...prev,
      localLlm: { ...prev.localLlm, ...configUpdates },
    }));
  };

  const acceptDisclaimer = async () => {
    triggerHaptic();
    await updateAndSave((prev) => ({
      ...prev,
      disclaimerAcceptedAt: new Date().toISOString(),
    }));
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        resolvedLanguage,
        resolvedVisualQuality,
        isSettingsLoaded,
        t,
        setLanguage,
        setTheme,
        setThemeAccent,
        setVisualQuality,
        setLogoVariant,
        setHaptics,
        setLockScreenAnimation,
        setQuickSos,
        setShowDiagnosticsTab,
        setDefaultQuickLoggerOpen,
        setDefaultBodyMapOpen,
        recordCollapsibleDismissal,
        setReminder,
        acceptDisclaimer,
        addMedicationPreset,
        updateMedicationPreset,
        removeMedicationPreset,
        adjustMedicationStock,
        deactivateMedicationsForCondition,
        migrateMedicationCondition,
        addSymptomPreset,
        removeSymptomPreset,
        addFilterPreset,
        removeFilterPreset,
        reloadSettings,
        updateLocalLlm,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return context;
};
