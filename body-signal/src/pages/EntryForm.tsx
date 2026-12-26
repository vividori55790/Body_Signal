import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Save,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  FileCheck2,
  ChevronDown,
  ChevronUp,
  Stethoscope,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useHealth } from '../context/HealthContext';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/errors';
import {
  ConditionDomain,
  DiagnosticRecordType,
  MedicationPreset,
  TrackingMode,
  UNASSIGNED_CONDITION_ID,
} from '../types/health';
import {
  NON_PAIN_SYMPTOM_CATEGORIES,
  joinMedicationTokens,
  resolveEntryFormDraft,
  splitMedicationString,
} from '../types/draft';
import BodyMap, { parseMultiRegionParts, formatMultiRegionParts } from '../components/BodyMap';
import DefaultClosedSuggestion from '../components/DefaultClosedSuggestion';
import { triggerHaptic } from '../utils/native';
import {
  formatMedicationPreset,
  isMedicationLinkedToCondition,
  prioritizeConditionMedications,
} from '../utils/medication';
import {
  encryptDraftPhotos,
  loadEncryptedPhoto,
  deleteEncryptedPhoto,
} from '../utils/mediaStorage';
import { toLocalYmd, toLocalDateTimeInput } from '../utils/dateUtils';
import { focusInvalidElement } from '../utils/formFocus';
import { PQRST_CATALOG, getPqrstLabel, resolvePqrstCode } from '../utils/clinicalTaxonomy';
import AddMedicationInline from '../components/AddMedicationInline';
import PainLevelSelector from '../components/PainLevelSelector';
import PhotoAttachmentField from '../components/PhotoAttachmentField';
import TokenChipInput, { TokenSuggestion } from '../components/TokenChipInput';
import {
  saveEncryptedEntryDraft,
  loadEncryptedEntryDraft,
  clearEncryptedEntryDraft,
} from '../utils/entryDraftVault';
import { PageShell, SurfaceCard } from '../components/ui';

const PAIN_QUALITIES = PQRST_CATALOG.quality.map((item) => item.ko);
const RADIATIONS = PQRST_CATALOG.radiation.map((item) => item.ko);
const TRIGGERS = PQRST_CATALOG.triggers.map((item) => item.ko);
const RELIEF_FACTORS = PQRST_CATALOG.reliefFactors.map((item) => item.ko);
const RED_FLAGS = PQRST_CATALOG.redFlags.map((item) => item.ko);

export const EntryFormPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { conditions, logs, diagnosticRecords, saveEntry, updateLog, updateDiagnosticRecord } =
    useHealth();
  const { activeSessionPin } = useAuth();
  const {
    settings,
    resolvedLanguage,
    t,
    setDefaultBodyMapOpen,
    recordCollapsibleDismissal,
    adjustMedicationStock,
  } = useSettings();
  const { showToast } = useToast();
  const isEn = resolvedLanguage === 'en';

  const labelOf = (val: string) => {
    for (const cat of ['quality', 'radiation', 'triggers', 'reliefFactors', 'redFlags'] as const) {
      const code = resolvePqrstCode(cat, val);
      if (code !== val) {
        return getPqrstLabel(cat, code, resolvedLanguage);
      }
    }
    return val;
  };

  // Standardized AI-Ready initialDraft + legacy location.state?.selectedConditionId compatibility
  const initialDraft = useMemo(() => resolveEntryFormDraft(location.state), [location.state]);
  const preselectedConditionId =
    initialDraft.selectedConditionId ||
    (location.state as { selectedConditionId?: string } | null)?.selectedConditionId;

  const editingDiagnostic = initialDraft.editDiagnosticId
    ? diagnosticRecords.find((d) => d.id === initialDraft.editDiagnosticId)
    : undefined;
  const editingLog =
    !editingDiagnostic && initialDraft.editLogId
      ? logs.find((l) => l.id === initialDraft.editLogId)
      : undefined;
  const isEditingDiagnostic = Boolean(editingDiagnostic);
  const isEditingLog = Boolean(editingLog);

  const activeConditions = conditions.filter((c) => !c.isArchived);
  const initialIncludeDiagnostic =
    Boolean(initialDraft.includeDiagnostic) || Boolean(initialDraft.diagnostic) || isEditingDiagnostic;
  const initialDiagnosticOnly =
    Boolean(initialDraft.diagnosticOnly) || isEditingDiagnostic || Boolean(initialDraft.includeDiagnostic && !initialDraft.log);

  // Mode: existing vs unassigned (unknown cause) vs new
  const [mode, setMode] = useState<'existing' | 'unassigned' | 'new'>(() => {
    if (editingDiagnostic) {
      return editingDiagnostic.conditionId ? 'existing' : 'unassigned';
    }
    if (editingLog) {
      return editingLog.conditionId === UNASSIGNED_CONDITION_ID ? 'unassigned' : 'existing';
    }
    if (initialDraft.mode) return initialDraft.mode;
    if (preselectedConditionId) return 'existing';
    return activeConditions.length === 0 ? 'unassigned' : 'existing';
  });
  const [selectedConditionId, setSelectedConditionId] = useState<string>(() => {
    if (editingDiagnostic?.conditionId) return editingDiagnostic.conditionId;
    if (editingLog && editingLog.conditionId !== UNASSIGNED_CONDITION_ID) return editingLog.conditionId;
    return preselectedConditionId || activeConditions[0]?.id || '';
  });
  const [unassignedBodyPart, setUnassignedBodyPart] = useState(
    () => editingLog?.bodyPartOverride || initialDraft.log?.bodyPartOverride || ''
  );

  // New Condition Fields (including non-pain domain & tracking mode)
  const [newLabel, setNewLabel] = useState(() => initialDraft.condition?.label || '');
  const [newBodyPart, setNewBodyPart] = useState(() => initialDraft.condition?.bodyPart || '');
  const [newOnsetDate, setNewOnsetDate] = useState(
    () => initialDraft.condition?.onsetDate || toLocalYmd(new Date())
  );
  const [newDomain, setNewDomain] = useState<ConditionDomain>(
    () => initialDraft.condition?.domain || 'physical'
  );
  const [newTrackingMode, setNewTrackingMode] = useState<TrackingMode>(
    () => initialDraft.condition?.trackingMode || 'pain'
  );
  const [showBodyMap, setShowBodyMap] = useState(settings.defaultBodyMapOpen ?? true);
  const [usedBodyMap, setUsedBodyMap] = useState(false);
  const [showBodyMapPrompt, setShowBodyMapPrompt] = useState(false);

  useEffect(() => {
    setShowBodyMap(settings.defaultBodyMapOpen ?? true);
  }, [settings.defaultBodyMapOpen]);

  const selectedCondition = useMemo(
    () => (mode === 'existing' ? activeConditions.find((c) => c.id === selectedConditionId) : undefined),
    [activeConditions, mode, selectedConditionId]
  );

  const effectiveTrackingMode: TrackingMode = useMemo(() => {
    if (mode === 'new') return newTrackingMode;
    if (selectedCondition?.trackingMode) return selectedCondition.trackingMode;
    if (selectedCondition?.domain === 'mental' || selectedCondition?.domain === 'systemic') {
      return 'symptom_burden';
    }
    if (editingLog?.symptomCategory || initialDraft.log?.symptomCategory) {
      return 'symptom_burden';
    }
    return 'pain';
  }, [
    mode,
    newTrackingMode,
    selectedCondition,
    editingLog?.symptomCategory,
    initialDraft.log?.symptomCategory,
  ]);

  const markBodyMapUsed = () => {
    if (!usedBodyMap) {
      setUsedBodyMap(true);
      setShowBodyMapPrompt(false);
      void recordCollapsibleDismissal('bodyMap', true);
    }
  };

  const handleToggleBodyMap = async () => {
    triggerHaptic();
    if (showBodyMap) {
      setShowBodyMap(false);
      const shouldAsk = await recordCollapsibleDismissal('bodyMap', usedBodyMap);
      if (shouldAsk) {
        setShowBodyMapPrompt(true);
      }
    } else {
      setUsedBodyMap(false);
      setShowBodyMapPrompt(false);
      setShowBodyMap(true);
    }
  };

  // Multi-region BodyMap helper
  const selectedBodyParts = parseMultiRegionParts(newBodyPart);
  const handleToggleBodyPart = (part: string) => {
    triggerHaptic();
    markBodyMapUsed();
    const exists = selectedBodyParts.includes(part);
    const next = exists
      ? selectedBodyParts.filter((p) => p !== part)
      : [...selectedBodyParts, part];
    setNewBodyPart(formatMultiRegionParts(next));
  };

  // Clinical Observation Fields
  const [date, setDate] = useState(() => {
    if (editingLog) return toLocalDateTimeInput(editingLog.date);
    if (initialDraft.log?.date) return toLocalDateTimeInput(initialDraft.log.date);
    return toLocalDateTimeInput(new Date());
  });
  const [intensity, setIntensity] = useState<number>(
    () => editingLog?.intensity ?? initialDraft.log?.intensity ?? 5
  );
  const [medicationTokens, setMedicationTokens] = useState<string[]>(() => {
    if (editingLog?.medication) return splitMedicationString(editingLog.medication);
    if (initialDraft.log?.medicationTokens?.length) return initialDraft.log.medicationTokens;
    if (initialDraft.log?.medication) return splitMedicationString(initialDraft.log.medication);
    return [];
  });
  const [selectedMedIds, setSelectedMedIds] = useState<string[]>(
    () => editingLog?.medicationIds || initialDraft.log?.medicationIds || []
  );
  const [showAddMed, setShowAddMed] = useState(false);
  const [notes, setNotes] = useState(
    () =>
      editingDiagnostic?.notes ||
      editingLog?.notes ||
      initialDraft.diagnostic?.notes ||
      initialDraft.log?.notes ||
      ''
  );
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<
    | 'selectedCondition'
    | 'unassignedBodyPart'
    | 'newLabel'
    | 'newBodyPart'
    | 'newOnsetDate'
    | 'diagnosisName'
    | null
  >(null);

  const selectedConditionRef = useRef<HTMLSelectElement>(null);
  const unassignedBodyPartRef = useRef<HTMLInputElement>(null);
  const newLabelRef = useRef<HTMLInputElement>(null);
  const newBodyPartRef = useRef<HTMLInputElement>(null);
  const newOnsetDateRef = useRef<HTMLInputElement>(null);
  const diagnosisNameRef = useRef<HTMLInputElement>(null);
  const invalidHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Staged Symptom Details (Pain PQRST + Non-Pain Diversified Symptoms)
  const [symptomCategory, setSymptomCategory] = useState<string>(
    () => editingLog?.symptomCategory || initialDraft.log?.symptomCategory || ''
  );
  const [followUpSymptomCodes, setFollowUpSymptomCodes] = useState<string[]>(
    () => editingLog?.followUpSymptomCodes || initialDraft.log?.followUpSymptomCodes || []
  );
  const [selectedQualities, setSelectedQualities] = useState<string[]>(
    () => editingLog?.painQuality || initialDraft.log?.painQuality || []
  );
  const [selectedRadiation, setSelectedRadiation] = useState<string>(
    () => editingLog?.radiation || initialDraft.log?.radiation || ''
  );
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>(
    () => editingLog?.triggers || initialDraft.log?.triggers || []
  );
  const [selectedReliefs, setSelectedReliefs] = useState<string[]>(
    () => editingLog?.reliefFactors || initialDraft.log?.reliefFactors || []
  );
  const [selectedRedFlags, setSelectedRedFlags] = useState<string[]>(
    () => editingLog?.redFlags || initialDraft.log?.redFlags || []
  );
  const [showAdvancedDetails, setShowAdvancedDetails] = useState<boolean>(() =>
    Boolean(
      editingLog?.radiation ||
        editingLog?.triggers?.length ||
        editingLog?.reliefFactors?.length ||
        editingLog?.redFlags?.length ||
        initialDraft.log?.radiation ||
        initialDraft.log?.triggers?.length ||
        initialDraft.log?.reliefFactors?.length ||
        initialDraft.log?.redFlags?.length
    )
  );

  // Integrated Diagnostic / Visit / Checkup Section (with recordType & consultNotes)
  const [includeDiagnostic, setIncludeDiagnostic] = useState(initialIncludeDiagnostic);
  const [diagnosticOnly, setDiagnosticOnly] = useState(initialDiagnosticOnly);
  const [recordType, setRecordType] = useState<DiagnosticRecordType>(
    () => editingDiagnostic?.recordType || initialDraft.diagnostic?.recordType || 'diagnosis'
  );
  const [diagnosisDate, setDiagnosisDate] = useState(
    () => editingDiagnostic?.diagnosisDate || initialDraft.diagnostic?.diagnosisDate || toLocalYmd(new Date())
  );
  const [diagnosisName, setDiagnosisName] = useState(
    () => editingDiagnostic?.diagnosisName || initialDraft.diagnostic?.diagnosisName || ''
  );
  const [hospitalName, setHospitalName] = useState(
    () => editingDiagnostic?.hospitalName || initialDraft.diagnostic?.hospitalName || ''
  );
  const [department, setDepartment] = useState(
    () => editingDiagnostic?.department || initialDraft.diagnostic?.department || ''
  );
  const [amountKrw, setAmountKrw] = useState(() => {
    if (editingDiagnostic?.amountKrw !== undefined) return String(editingDiagnostic.amountKrw);
    if (initialDraft.diagnostic?.amountKrw !== undefined) {
      return String(initialDraft.diagnostic.amountKrw);
    }
    return '';
  });
  const [consultNotes, setConsultNotes] = useState(
    () => editingDiagnostic?.consultNotes || initialDraft.diagnostic?.consultNotes || ''
  );
  const [claimDeadlineYears, setClaimDeadlineYears] = useState(
    () => editingDiagnostic?.claimDeadlineYears || initialDraft.diagnostic?.claimDeadlineYears || 3
  );
  const [draftPhotos, setDraftPhotos] = useState<string[]>(
    () => initialDraft.diagnostic?.photoDrafts || []
  );
  const existingPhotoIdsByDataUrlRef = useRef<Map<string, string[]>>(new Map());
  const undecryptedPhotoIdsRef = useRef<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasExplicitInitialState = Boolean(location.state);
  const draftHydratedRef = useRef(false);

  // Restore session-scoped AES-GCM encrypted draft after short background/lock cycles (#3-B)
  useEffect(() => {
    if (isEditingLog || isEditingDiagnostic || hasExplicitInitialState) {
      draftHydratedRef.current = true;
      return;
    }
    let active = true;
    loadEncryptedEntryDraft()
      .then((restored) => {
        if (!active) return;
        if (restored) {
          setMode(restored.mode);
          if (restored.selectedConditionId) setSelectedConditionId(restored.selectedConditionId);
          setUnassignedBodyPart(restored.unassignedBodyPart);
          setNewLabel(restored.newLabel);
          setNewBodyPart(restored.newBodyPart);
          setNewOnsetDate(restored.newOnsetDate);
          setNewDomain(restored.newDomain);
          setNewTrackingMode(restored.newTrackingMode);
          setDate(restored.date);
          setIntensity(restored.intensity);
          setMedicationTokens(restored.medicationTokens);
          setSelectedMedIds(restored.selectedMedIds);
          setNotes(restored.notes);
          setSymptomCategory(restored.symptomCategory);
          setFollowUpSymptomCodes(restored.followUpSymptomCodes);
          setSelectedQualities(restored.selectedQualities);
          setSelectedRadiation(restored.selectedRadiation);
          setSelectedTriggers(restored.selectedTriggers);
          setSelectedReliefs(restored.selectedReliefs);
          setSelectedRedFlags(restored.selectedRedFlags);
          setIncludeDiagnostic(restored.includeDiagnostic);
          setDiagnosticOnly(restored.diagnosticOnly);
          setRecordType(restored.recordType);
          setDiagnosisDate(restored.diagnosisDate);
          setDiagnosisName(restored.diagnosisName);
          setHospitalName(restored.hospitalName);
          setDepartment(restored.department);
          setAmountKrw(restored.amountKrw);
          setConsultNotes(restored.consultNotes);
          setClaimDeadlineYears(restored.claimDeadlineYears);
          if (
            restored.selectedRadiation ||
            restored.selectedTriggers.length > 0 ||
            restored.selectedReliefs.length > 0 ||
            restored.selectedRedFlags.length > 0
          ) {
            setShowAdvancedDetails(true);
          }
          showToast(
            isEn ? 'Restored unsaved draft.' : '잠금 전 작성 중이던 임시 기록을 복원했습니다.',
            { variant: 'info', durationMs: 2500 }
          );
        }
      })
      .finally(() => {
        if (active) draftHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist AES-GCM encrypted session draft on input change (400ms debounce, zero plaintext stored)
  useEffect(() => {
    if (isEditingLog || isEditingDiagnostic || !draftHydratedRef.current) return;
    const timer = setTimeout(() => {
      void saveEncryptedEntryDraft({
        savedAt: Date.now(),
        mode,
        selectedConditionId,
        unassignedBodyPart,
        newLabel,
        newBodyPart,
        newOnsetDate,
        newDomain,
        newTrackingMode,
        date,
        intensity,
        medicationTokens,
        selectedMedIds,
        notes,
        symptomCategory,
        followUpSymptomCodes,
        selectedQualities,
        selectedRadiation,
        selectedTriggers,
        selectedReliefs,
        selectedRedFlags,
        includeDiagnostic,
        diagnosticOnly,
        recordType,
        diagnosisDate,
        diagnosisName,
        hospitalName,
        department,
        amountKrw,
        consultNotes,
        claimDeadlineYears,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [
    isEditingLog,
    isEditingDiagnostic,
    mode,
    selectedConditionId,
    unassignedBodyPart,
    newLabel,
    newBodyPart,
    newOnsetDate,
    newDomain,
    newTrackingMode,
    date,
    intensity,
    medicationTokens,
    selectedMedIds,
    notes,
    symptomCategory,
    followUpSymptomCodes,
    selectedQualities,
    selectedRadiation,
    selectedTriggers,
    selectedReliefs,
    selectedRedFlags,
    includeDiagnostic,
    diagnosticOnly,
    recordType,
    diagnosisDate,
    diagnosisName,
    hospitalName,
    department,
    amountKrw,
    consultNotes,
    claimDeadlineYears,
  ]);

  // Pre-load decrypted encrypted photos when editing an existing diagnostic record
  useEffect(() => {
    if (!editingDiagnostic?.photoIds?.length) return;
    let active = true;
    const loadExisting = async () => {
      const idMap = new Map<string, string[]>();
      const loadedDrafts: string[] = [];
      const undecryptedIds: string[] = [];

      for (const pid of editingDiagnostic.photoIds || []) {
        try {
          const dataUrl = await loadEncryptedPhoto(pid, activeSessionPin || undefined);
          if (dataUrl) {
            loadedDrafts.push(dataUrl);
            const list = idMap.get(dataUrl) || [];
            list.push(pid);
            idMap.set(dataUrl, list);
          } else {
            undecryptedIds.push(pid);
          }
        } catch {
          undecryptedIds.push(pid);
        }
      }

      if (!active) return;
      existingPhotoIdsByDataUrlRef.current = idMap;
      undecryptedPhotoIdsRef.current = undecryptedIds;
      setDraftPhotos(loadedDrafts);
    };
    void loadExisting();
    return () => {
      active = false;
    };
  }, [editingDiagnostic?.id, activeSessionPin]);

  // Quick Date Helpers
  const setQuickTime = (type: 'now' | '1h' | 'yesterday') => {
    triggerHaptic();
    const d = new Date();
    if (type === '1h') {
      d.setHours(d.getHours() - 1);
    } else if (type === 'yesterday') {
      d.setDate(d.getDate() - 1);
    }
    setDate(toLocalDateTimeInput(d));
  };

  const handleToggleQuality = (q: string) => {
    triggerHaptic();
    setSelectedQualities((prev) => {
      const next = prev.includes(q) ? prev.filter((item) => item !== q) : [...prev, q];
      if (next.length > 0) setShowAdvancedDetails(true);
      return next;
    });
  };

  const handleToggleFollowUpCode = (code: string) => {
    triggerHaptic();
    setFollowUpSymptomCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleToggleRadiation = (rad: string) => {
    triggerHaptic();
    setSelectedRadiation((prev) => (prev === rad ? '' : rad));
  };

  const handleToggleTrigger = (tr: string) => {
    triggerHaptic();
    setSelectedTriggers((prev) =>
      prev.includes(tr) ? prev.filter((item) => item !== tr) : [...prev, tr]
    );
  };

  const handleToggleRelief = (rel: string) => {
    triggerHaptic();
    setSelectedReliefs((prev) =>
      prev.includes(rel) ? prev.filter((item) => item !== rel) : [...prev, rel]
    );
  };

  const handleToggleRedFlag = (rf: string) => {
    triggerHaptic();
    setSelectedRedFlags((prev) =>
      prev.includes(rf) ? prev.filter((item) => item !== rf) : [...prev, rf]
    );
  };

  const activeMedScopeConditionId = mode === 'existing' ? selectedConditionId : undefined;
  const prioritizedMedPresets = useMemo(
    () => prioritizeConditionMedications(settings.medicationPresets, activeMedScopeConditionId),
    [settings.medicationPresets, activeMedScopeConditionId]
  );

  const medSuggestions: TokenSuggestion[] = useMemo(
    () =>
      prioritizedMedPresets.map((preset) => ({
        id: preset.id,
        label: formatMedicationPreset(preset, resolvedLanguage),
        highlighted:
          Boolean(activeMedScopeConditionId) &&
          isMedicationLinkedToCondition(preset, activeMedScopeConditionId),
        badge:
          typeof preset.remainingCount === 'number'
            ? `${preset.remainingCount}${preset.unit || ''}`
            : undefined,
      })),
    [prioritizedMedPresets, resolvedLanguage, activeMedScopeConditionId]
  );

  const activeNonPainCategory = useMemo(
    () => NON_PAIN_SYMPTOM_CATEGORIES.find((cat) => cat.code === symptomCategory),
    [symptomCategory]
  );

  const flagInvalidField = (
    field: NonNullable<typeof invalidField>,
    message: string,
    targetEl: HTMLElement | null
  ) => {
    triggerHaptic();
    setError(message);
    setInvalidField(field);
    if (invalidHighlightTimerRef.current) {
      clearTimeout(invalidHighlightTimerRef.current);
    }
    focusInvalidElement(targetEl);
    invalidHighlightTimerRef.current = setTimeout(() => {
      setInvalidField(null);
    }, 2400);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInvalidField(null);

    if (mode === 'new') {
      if (!newLabel.trim()) {
        flagInvalidField(
          'newLabel',
          isEn ? 'Enter the condition name.' : '질환명을 입력해 주세요.',
          newLabelRef.current
        );
        return;
      }
      if (!newBodyPart.trim()) {
        flagInvalidField(
          'newBodyPart',
          isEn ? 'Select or enter the affected body part.' : '신체 부위를 선택하거나 입력해 주세요.',
          newBodyPartRef.current
        );
        return;
      }
      if (!newOnsetDate) {
        flagInvalidField(
          'newOnsetDate',
          isEn ? 'Select the condition onset date.' : '발병일을 선택해 주세요.',
          newOnsetDateRef.current
        );
        return;
      }
    } else if (mode === 'existing' && !selectedConditionId) {
      flagInvalidField(
        'selectedCondition',
        isEn ? 'Please select a condition to track.' : '추적할 질환을 선택해 주세요.',
        selectedConditionRef.current
      );
      return;
    } else if (mode === 'unassigned' && !diagnosticOnly && !unassignedBodyPart.trim()) {
      flagInvalidField(
        'unassignedBodyPart',
        isEn ? 'Select or enter the affected body part.' : '아픈 부위를 선택하거나 입력해 주세요.',
        unassignedBodyPartRef.current
      );
      return;
    }

    const hasDiagnosticInput =
      includeDiagnostic ||
      diagnosticOnly ||
      Boolean(
        diagnosisName.trim() ||
          hospitalName.trim() ||
          department.trim() ||
          amountKrw.trim() ||
          consultNotes.trim() ||
          draftPhotos.length > 0
      );

    if (hasDiagnosticInput && !diagnosisName.trim()) {
      setIncludeDiagnostic(true);
      setTimeout(() => {
        flagInvalidField(
          'diagnosisName',
          isEn
            ? 'Please enter a diagnosis, visit, or checkup title.'
            : '진단명 또는 진료·검사 내용을 입력해 주세요.',
          diagnosisNameRef.current
        );
      }, 20);
      return;
    }

    setIsSubmitting(true);
    let createdPhotoIds: string[] = [];
    const medication = joinMedicationTokens(medicationTokens);

    try {
      const parsedAmount = amountKrw.trim() ? Number(amountKrw.replace(/,/g, '')) : undefined;
      const normalizedAmount =
        parsedAmount !== undefined && !Number.isNaN(parsedAmount) ? parsedAmount : undefined;

      if (editingDiagnostic) {
        const remainingMap = new Map<string, string[]>();
        existingPhotoIdsByDataUrlRef.current.forEach((ids, dataUrl) => {
          remainingMap.set(dataUrl, [...ids]);
        });
        const reusedIds: string[] = [];
        const newDrafts: string[] = [];
        for (const draft of draftPhotos) {
          const matchingIds = remainingMap.get(draft);
          if (matchingIds && matchingIds.length > 0) {
            reusedIds.push(matchingIds.shift()!);
          } else {
            newDrafts.push(draft);
          }
        }
        const newlyEncrypted = await encryptDraftPhotos(newDrafts, activeSessionPin || undefined);
        createdPhotoIds = newlyEncrypted;
        const finalPhotoIds = [...undecryptedPhotoIdsRef.current, ...reusedIds, ...newlyEncrypted];

        const success = await updateDiagnosticRecord(editingDiagnostic.id, {
          conditionId: mode === 'existing' && selectedConditionId ? selectedConditionId : undefined,
          recordType,
          diagnosisDate,
          diagnosisName: diagnosisName.trim(),
          hospitalName: hospitalName.trim(),
          department: department.trim(),
          amountKrw: normalizedAmount,
          notes: notes.trim(),
          consultNotes: consultNotes.trim() || undefined,
          photoIds: finalPhotoIds,
          claimDeadlineYears,
        });

        if (success) {
          const keptSet = new Set(finalPhotoIds);
          const removedIds = (editingDiagnostic.photoIds || []).filter((pid) => !keptSet.has(pid));
          if (removedIds.length) {
            await Promise.all(removedIds.map((pid) => deleteEncryptedPhoto(pid).catch(() => {})));
          }
          triggerHaptic();
          showToast(isEn ? 'Record updated.' : '기록이 수정되었습니다.', { variant: 'success' });
          navigate(-1);
        } else {
          if (createdPhotoIds.length) {
            await Promise.all(createdPhotoIds.map((pid) => deleteEncryptedPhoto(pid).catch(() => {})));
          }
          setError(
            isEn
              ? 'Failed to update record. Please check your inputs.'
              : '기록 수정에 실패했습니다. 입력값을 확인해 주세요.'
          );
        }
        return;
      }

      if (editingLog) {
        const success = await updateLog(editingLog.id, {
          conditionId: mode === 'unassigned' ? UNASSIGNED_CONDITION_ID : selectedConditionId,
          bodyPartOverride: mode === 'unassigned' ? unassignedBodyPart.trim() : undefined,
          date: new Date(date).toISOString(),
          intensity,
          medication,
          medicationIds: selectedMedIds,
          medTakenAt: medication.trim() ? new Date(date).toISOString() : undefined,
          notes,
          painQuality: selectedQualities,
          radiation: selectedRadiation,
          triggers: selectedTriggers,
          reliefFactors: selectedReliefs,
          redFlags: selectedRedFlags,
          symptomCategory: symptomCategory || undefined,
          severityScore: effectiveTrackingMode === 'symptom_burden' ? intensity : undefined,
          followUpSymptomCodes,
        });
        if (success) {
          triggerHaptic();
          showToast(isEn ? 'Record updated.' : '기록이 수정되었습니다.', { variant: 'success' });
          navigate(-1);
        } else {
          setError(
            isEn
              ? 'Failed to update record. Please check your inputs.'
              : '기록 수정에 실패했습니다. 입력값을 확인해 주세요.'
          );
        }
        return;
      }

      const photoIds = await encryptDraftPhotos(draftPhotos, activeSessionPin || undefined);
      createdPhotoIds = photoIds;

      const payload = {
        isNewCondition: mode === 'new',
        isUnassigned: mode === 'unassigned',
        skipPainLog: diagnosticOnly,
        inputSource: initialDraft.inputSource ?? 'manual',
        conditionData:
          mode === 'new'
            ? {
                label: newLabel,
                bodyPart: newBodyPart,
                onsetDate: newOnsetDate,
                domain: newDomain,
                trackingMode: newTrackingMode,
              }
            : mode === 'unassigned'
            ? {}
            : { id: selectedConditionId },
        logData: {
          date: new Date(date).toISOString(),
          intensity,
          medication,
          medicationIds: selectedMedIds,
          medTakenAt: medication.trim() ? new Date(date).toISOString() : undefined,
          notes,
          bodyPartOverride: mode === 'unassigned' ? unassignedBodyPart.trim() : undefined,
          painQuality: selectedQualities,
          radiation: selectedRadiation,
          triggers: selectedTriggers,
          reliefFactors: selectedReliefs,
          redFlags: selectedRedFlags,
          symptomCategory: symptomCategory || undefined,
          severityScore: effectiveTrackingMode === 'symptom_burden' ? intensity : undefined,
          followUpSymptomCodes,
        },
        diagnosticData: hasDiagnosticInput
          ? {
              recordType,
              diagnosisDate,
              diagnosisName: diagnosisName.trim(),
              hospitalName: hospitalName.trim(),
              department: department.trim(),
              amountKrw: normalizedAmount,
              notes: notes.trim(),
              consultNotes: consultNotes.trim() || undefined,
              photoIds,
              claimDeadlineYears,
            }
          : undefined,
      };

      const success = await saveEntry(payload);
      if (success) {
        clearEncryptedEntryDraft();
        if (!diagnosticOnly && selectedMedIds.length > 0) {
          void adjustMedicationStock(selectedMedIds, -1);
        }
        triggerHaptic();
        showToast(isEn ? 'Record saved securely.' : '기록이 안전하게 저장되었습니다.', {
          variant: 'success',
        });
        navigate('/');
      } else {
        if (createdPhotoIds.length) {
          await Promise.all(createdPhotoIds.map((pid) => deleteEncryptedPhoto(pid).catch(() => {})));
        }
        setError(
          isEn
            ? 'Failed to save record. Please check your inputs.'
            : '기록 저장에 실패했습니다. 입력값을 확인해 주세요.'
        );
      }
    } catch (err: unknown) {
      if (createdPhotoIds.length) {
        await Promise.all(createdPhotoIds.map((pid) => deleteEncryptedPhoto(pid).catch(() => {})));
      }
      setError(
        getErrorMessage(
          err,
          isEn ? 'Failed to save record. Please try again.' : '기록 저장 중 오류가 발생했습니다.'
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const pageTitle = isEditingDiagnostic
    ? t('editDiagnosticTitle')
    : isEditingLog
    ? t('editPainLogTitle')
    : t('entryTitle');

  return (
    <PageShell
      title={pageTitle}
      backTo={() => navigate(-1)}
      backLabel={t('back')}
      stickyFooter={
        <button
          type="submit"
          form="entry-form"
          disabled={isSubmitting}
          className="w-full py-3.5 rounded-xl bg-semantic-accent font-bold text-sm shadow-md active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Save size={17} />
          {isSubmitting
            ? isEn
              ? 'Saving...'
              : '저장 중...'
            : isEditingDiagnostic || isEditingLog
            ? t('saveChangesBtn')
            : t('saveRecordBtn')}
        </button>
      }
    >
      <form id="entry-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs font-bold text-rose-600 dark:text-rose-400"
          >
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Condition Mode & Selector */}
        <SurfaceCard as="section" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {t('conditionContext')}
            </h2>
          </div>

          <div className="ui-segmented auto-grid-3">
            <button
              type="button"
              disabled={activeConditions.length === 0}
              onClick={() => {
                triggerHaptic();
                setMode('existing');
              }}
              className={`ui-segmented-btn ${
                mode === 'existing' ? 'ui-segmented-btn-active' : 'disabled:opacity-40'
              }`}
            >
              {t('followUpMode')}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setMode('unassigned');
              }}
              className={`ui-segmented-btn ${
                mode === 'unassigned' ? 'ui-segmented-btn-active' : ''
              }`}
            >
              {isEn ? 'Unassigned' : '원인 미상'}
            </button>
            <button
              type="button"
              disabled={isEditingDiagnostic || isEditingLog}
              onClick={() => {
                triggerHaptic();
                setMode('new');
              }}
              className={`ui-segmented-btn ${
                mode === 'new' ? 'ui-segmented-btn-active' : 'disabled:opacity-40'
              }`}
            >
              {t('newConditionMode')}
            </button>
          </div>

          {mode === 'existing' ? (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                {t('selectCondition')}
              </label>
              <select
                ref={selectedConditionRef}
                value={selectedConditionId}
                onChange={(e) => {
                  setSelectedConditionId(e.target.value);
                  if (invalidField === 'selectedCondition') setInvalidField(null);
                }}
                className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 ${
                  invalidField === 'selectedCondition'
                    ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                    : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                }`}
              >
                {activeConditions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.bodyPart})
                  </option>
                ))}
              </select>
            </div>
          ) : mode === 'unassigned' ? (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Not sure of the diagnosis yet? Log the area & symptoms first, then group under a condition later.'
                  : '병명이 아직 확정되지 않았다면 부위와 증상만 먼저 기록하고, 나중에 진단된 질병으로 묶을 수 있습니다.'}
              </p>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {isEn ? 'Affected Area' : '증상 부위'}
                  </label>
                  <button
                    type="button"
                    onClick={handleToggleBodyMap}
                    className="text-[11px] font-bold text-semantic-accent underline"
                  >
                    {showBodyMap
                      ? isEn
                        ? 'Hide BodyMap'
                        : '바디맵 닫기'
                      : isEn
                      ? 'Pick on BodyMap'
                      : '바디맵에서 칠하기'}
                  </button>
                </div>
                <input
                  ref={unassignedBodyPartRef}
                  required={!diagnosticOnly}
                  type="text"
                  placeholder={t('bodyPartPlaceholder')}
                  value={unassignedBodyPart}
                  onChange={(e) => {
                    setUnassignedBodyPart(e.target.value);
                    if (invalidField === 'unassignedBodyPart') setInvalidField(null);
                  }}
                  className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 ${
                    invalidField === 'unassignedBodyPart'
                      ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                  }`}
                />
              </div>
              {showBodyMapPrompt && (
                <DefaultClosedSuggestion
                  featureName={isEn ? 'BodyMap' : '인체 바디맵'}
                  onConfirmDefaultClosed={async () => {
                    triggerHaptic();
                    await setDefaultBodyMapOpen(false);
                    setShowBodyMapPrompt(false);
                  }}
                  onKeepOpen={async () => {
                    triggerHaptic();
                    await recordCollapsibleDismissal('bodyMap', true);
                    setShowBodyMapPrompt(false);
                  }}
                />
              )}
              {showBodyMap && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-2">
                  <BodyMap
                    selectedParts={parseMultiRegionParts(unassignedBodyPart)}
                    onTogglePart={(part) => {
                      markBodyMapUsed();
                      const cur = parseMultiRegionParts(unassignedBodyPart);
                      const next = cur.includes(part)
                        ? cur.filter((p) => p !== part)
                        : [...cur, part];
                      setUnassignedBodyPart(formatMultiRegionParts(next));
                    }}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {t('conditionLabel')}
                </label>
                <input
                  ref={newLabelRef}
                  required
                  type="text"
                  placeholder={t('conditionLabelPlaceholder')}
                  value={newLabel}
                  onChange={(e) => {
                    setNewLabel(e.target.value);
                    if (invalidField === 'newLabel') setInvalidField(null);
                  }}
                  className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 ${
                    invalidField === 'newLabel'
                      ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                  }`}
                />
              </div>

              {/* Condition Domain & Tracking Mode (supports non-pain conditions) */}
              <div className="grid grid-cols-1 gap-2">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {isEn ? 'Symptom Tracking Style' : '증상 추적 유형'}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {
                        domain: 'physical' as ConditionDomain,
                        trackingMode: 'pain' as TrackingMode,
                        ko: '통증 중심',
                        en: 'Pain-focused',
                      },
                      {
                        domain: 'systemic' as ConditionDomain,
                        trackingMode: 'symptom_burden' as TrackingMode,
                        ko: '비통증·전신',
                        en: 'Non-pain / Skin',
                      },
                      {
                        domain: 'mental' as ConditionDomain,
                        trackingMode: 'symptom_burden' as TrackingMode,
                        ko: '수면·기분',
                        en: 'Mood / Sleep',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = newDomain === opt.domain && newTrackingMode === opt.trackingMode;
                    return (
                      <button
                        key={`${opt.domain}-${opt.trackingMode}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          setNewDomain(opt.domain);
                          setNewTrackingMode(opt.trackingMode);
                        }}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                          active
                            ? 'bg-semantic-accent-soft border-[var(--accent-ring)]'
                            : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isEn ? opt.en : opt.ko}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {t('bodyPart')}
                  </label>
                  <button
                    type="button"
                    onClick={handleToggleBodyMap}
                    className="text-[11px] font-bold text-semantic-accent underline"
                  >
                    {showBodyMap
                      ? isEn
                        ? 'Hide BodyMap'
                        : '바디맵 닫기'
                      : isEn
                      ? 'Open BodyMap'
                      : '인체 바디맵 열기'}
                  </button>
                </div>
                <input
                  ref={newBodyPartRef}
                  required
                  type="text"
                  placeholder={t('bodyPartPlaceholder')}
                  value={newBodyPart}
                  onChange={(e) => {
                    setNewBodyPart(e.target.value);
                    if (invalidField === 'newBodyPart') setInvalidField(null);
                  }}
                  className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 ${
                    invalidField === 'newBodyPart'
                      ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                  }`}
                />
              </div>

              {showBodyMapPrompt && (
                <DefaultClosedSuggestion
                  featureName={isEn ? 'BodyMap' : '인체 바디맵'}
                  onConfirmDefaultClosed={async () => {
                    triggerHaptic();
                    await setDefaultBodyMapOpen(false);
                    setShowBodyMapPrompt(false);
                  }}
                  onKeepOpen={async () => {
                    triggerHaptic();
                    await recordCollapsibleDismissal('bodyMap', true);
                    setShowBodyMapPrompt(false);
                  }}
                />
              )}

              {showBodyMap && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-2">
                  <BodyMap
                    selectedParts={selectedBodyParts}
                    onTogglePart={handleToggleBodyPart}
                    selectedPart={newBodyPart}
                    onSelectPart={(part) => {
                      markBodyMapUsed();
                      if (!selectedBodyParts.includes(part)) {
                        setNewBodyPart(formatMultiRegionParts([...selectedBodyParts, part]));
                      }
                    }}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {t('onsetDate')}
                </label>
                <input
                  ref={newOnsetDateRef}
                  required
                  type="date"
                  value={newOnsetDate}
                  onChange={(e) => {
                    setNewOnsetDate(e.target.value);
                    if (invalidField === 'newOnsetDate') setInvalidField(null);
                  }}
                  className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 ${
                    invalidField === 'newOnsetDate'
                      ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                  }`}
                />
              </div>
            </div>
          )}
        </SurfaceCard>

        {/* Section 2: Toggle Diagnostic-Only OR Symptom Intensity / Burden */}
        <SurfaceCard as="section" className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {effectiveTrackingMode === 'symptom_burden'
                ? isEn
                  ? 'Symptom Burden (1-10)'
                  : '증상 부담도 (1~10)'
                : t('painRating')}
            </h2>
            <button
              type="button"
              disabled={isEditingDiagnostic || isEditingLog}
              onClick={() => {
                triggerHaptic();
                const next = !diagnosticOnly;
                setDiagnosticOnly(next);
                if (next) setIncludeDiagnostic(true);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border disabled:opacity-40 ${
                diagnosticOnly
                  ? 'bg-semantic-accent border-transparent'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {diagnosticOnly
                ? isEn
                  ? '✓ Visit / Checkup Only'
                  : '✓ 진료·검사만 기록 중'
                : isEn
                ? 'Log Visit/Checkup Only'
                : '진료·검사만 기록'}
            </button>
          </div>

          {!diagnosticOnly && (
            <>
              <PainLevelSelector
                value={intensity}
                onChange={setIntensity}
                variant="auto"
                showDescription={true}
              />

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {t('timestamp')}
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuickTime('now')}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-semantic-accent"
                    >
                      {isEn ? 'Now' : '지금'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickTime('1h')}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-semantic-accent"
                    >
                      {isEn ? '1h ago' : '1시간 전'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickTime('yesterday')}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-semantic-accent"
                    >
                      {isEn ? 'Yesterday' : '어제'}
                    </button>
                  </div>
                </div>
                <input
                  required
                  type="datetime-local"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                />
              </div>
            </>
          )}
        </SurfaceCard>

        {!diagnosticOnly && (
          <>
            {/* Section 3: Staged Symptom Details (Adaptive: Non-Pain vs Pain PQRST) */}
            <SurfaceCard as="section" className="space-y-3.5">
              {effectiveTrackingMode === 'symptom_burden' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {isEn ? 'Primary Symptom Category' : '주 증상 유형 (단계형 선택)'}
                    </h2>
                    <span className="text-[10px] font-bold text-semantic-accent">
                      {isEn ? 'Non-pain / Systemic' : '비통증 · 전신 기록'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {NON_PAIN_SYMPTOM_CATEGORIES.map((cat) => {
                      const active = symptomCategory === cat.code;
                      return (
                        <button
                          key={cat.code}
                          type="button"
                          onClick={() => {
                            triggerHaptic();
                            setSymptomCategory((prev) => (prev === cat.code ? '' : cat.code));
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                            active
                              ? 'bg-semantic-accent border-transparent shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {isEn ? cat.en : cat.ko} {active && '✓'}
                        </button>
                      );
                    })}
                  </div>

                  {activeNonPainCategory && (
                    <div className="space-y-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                        {isEn
                          ? 'Follow-up details (Multi-select)'
                          : '세부 관찰 증상 (다중 선택)'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeNonPainCategory.followUps.map((item) => {
                          const active = followUpSymptomCodes.includes(item.code);
                          return (
                            <button
                              key={item.code}
                              type="button"
                              onClick={() => handleToggleFollowUpCode(item.code)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-semantic-accent-soft border-[var(--accent-ring)]'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {isEn ? item.en : item.ko} {active && '✓'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {isEn ? 'Pain Quality (PQRST)' : '통증 양상 (PQRST)'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setShowAdvancedDetails((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-semantic-accent"
                    >
                      <span>
                        {showAdvancedDetails
                          ? isEn
                            ? 'Hide Details'
                            : '세부 항목 접기'
                          : isEn
                          ? 'More Details'
                          : '방사통 · 유발/완화 펼치기'}
                      </span>
                      {showAdvancedDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>

                  {/* Step 1: Primary Quality Chips */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                      {isEn
                        ? 'How does it feel? (Multi-select)'
                        : '어떤 느낌으로 아픈가요? (다중 선택 가능)'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {PAIN_QUALITIES.map((q) => {
                        const isSelected = selectedQualities.includes(q);
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={() => handleToggleQuality(q)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                              isSelected
                                ? 'bg-semantic-accent shadow-sm'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 active:scale-95'
                            }`}
                          >
                            {labelOf(q)} {isSelected && '✓'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Progressive Follow-up Details (Radiation, Triggers, Relief) */}
                  {showAdvancedDetails && (
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="space-y-1.5">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                          {isEn
                            ? 'Does the pain radiate elsewhere?'
                            : '다른 부위로 뻗치는 방사통이 있나요?'}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {RADIATIONS.map((rad) => {
                            const isSelected = selectedRadiation === rad;
                            return (
                              <button
                                key={rad}
                                type="button"
                                onClick={() => handleToggleRadiation(rad)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                  isSelected
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 active:scale-95'
                                }`}
                              >
                                {labelOf(rad)} {isSelected && '✓'}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                          {isEn ? 'Aggravating Triggers:' : '증상 악화 요인:'}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {TRIGGERS.map((tr) => {
                            const isSelected = selectedTriggers.includes(tr);
                            return (
                              <button
                                key={tr}
                                type="button"
                                onClick={() => handleToggleTrigger(tr)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                  isSelected
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {labelOf(tr)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                          {isEn ? 'Relieving Factors:' : '증상 완화 요인:'}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {RELIEF_FACTORS.map((rel) => {
                            const isSelected = selectedReliefs.includes(rel);
                            return (
                              <button
                                key={rel}
                                type="button"
                                onClick={() => handleToggleRelief(rel)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                  isSelected
                                    ? 'bg-teal-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {labelOf(rel)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </SurfaceCard>

            {/* Section 4: Red Flags Self-Check */}
            <section className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <ShieldAlert size={16} />
                <h2 className="text-xs font-bold uppercase tracking-wider">
                  {isEn ? 'Urgent Warning Signs (Self-Check)' : '주의 증상 체크 (자가 기록)'}
                </h2>
              </div>
              <p className="text-[11px] text-rose-800/80 dark:text-rose-300/80">
                {isEn
                  ? 'Mark any urgent warning signs to highlight in your personal log:'
                  : '해당되는 주의 증상이 있다면 기록에 함께 표시하세요:'}
              </p>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {RED_FLAGS.map((rf) => {
                  const isSelected = selectedRedFlags.includes(rf);
                  return (
                    <button
                      key={rf}
                      type="button"
                      onClick={() => handleToggleRedFlag(rf)}
                      className={`p-2 rounded-xl text-xs font-bold text-left transition-all border ${
                        isSelected
                          ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                          : 'bg-white dark:bg-slate-800 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {labelOf(rf)} {isSelected && '⚠️'}
                    </button>
                  );
                })}
              </div>

              {selectedRedFlags.length > 0 && (
                <div className="p-2.5 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-[11px] font-bold text-rose-900 dark:text-rose-100 flex items-start gap-1.5">
                  <AlertTriangle
                    size={15}
                    className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                  />
                  <span>
                    {isEn
                      ? 'Warning signs noted. If symptoms feel urgent or worsen, seek medical care immediately.'
                      : '주의 증상이 선택되었습니다. 상태가 급격히 악화되거나 응급하다고 느껴지면 즉시 의료기관을 방문하세요.'}
                  </span>
                </div>
              )}
            </section>

            {/* Section 5: Medication TokenChipInput (Deduplicated Toggle + Auto-Tokenization) */}
            <SurfaceCard as="section" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {t('medicationLabel')}
                </label>
                <span className="text-[10px] font-semibold text-slate-400">
                  {isEn ? 'Tap chip or press Space/Comma/Enter' : '칩 탭 또는 공백·콤마·엔터로 추가'}
                </span>
              </div>

              <TokenChipInput
                values={medicationTokens}
                suggestions={medSuggestions}
                inputAriaLabel={t('medicationLabel')}
                placeholder={t('medicationPlaceholder')}
                addLabel={isEn ? 'Add' : '추가'}
                removeLabelPrefix={isEn ? 'Remove' : '제거'}
                onChange={(nextTokens, matchedIds) => {
                  setMedicationTokens(nextTokens);
                  setSelectedMedIds(matchedIds);
                }}
                trailingSuggestionAction={
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setShowAddMed(true);
                    }}
                    className="min-h-[34px] rounded-full bg-semantic-accent-soft border border-dashed border-[var(--accent-ring)] px-3 py-1 text-xs font-bold active:scale-95 transition-all inline-flex items-center gap-1"
                  >
                    {isEn ? '+ Add Med' : '+ 약 추가'}
                  </button>
                }
              />

              <AddMedicationInline
                isOpen={showAddMed}
                onClose={() => setShowAddMed(false)}
                conditionId={activeMedScopeConditionId}
                onAdded={(newMed: string, preset?: MedicationPreset) => {
                  setMedicationTokens((prev) => {
                    const exists = prev.some((item) => item.toLowerCase() === newMed.toLowerCase());
                    return exists ? prev : [...prev, newMed];
                  });
                  if (preset?.id) {
                    setSelectedMedIds((prev) =>
                      prev.includes(preset.id) ? prev : [...prev, preset.id]
                    );
                  }
                  setShowAddMed(false);
                }}
              />
            </SurfaceCard>
          </>
        )}

        {/* Section 6: Integrated Clinical Visit / Checkup / Diagnostic Record */}
        <SurfaceCard as="section" accentBorder={includeDiagnostic || diagnosticOnly} className="space-y-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              if (!diagnosticOnly) {
                setIncludeDiagnostic((prev) => !prev);
              }
            }}
            className="w-full flex items-center justify-between text-left gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1.5 rounded-lg bg-semantic-accent-soft shrink-0">
                <FileCheck2 size={16} />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {isEn
                    ? 'Hospital Visit, Checkup & Diagnostic Record'
                    : '진료 · 검진 · 진단서 기록 통합 (선택)'}
                </h2>
                <p className="text-[10px] text-slate-400">
                  {isEn
                    ? 'Link visit notes, receipt/document photos (EXIF stripped) & claim tracking'
                    : '병원명 · 진료/검사 유형 · 진료 중 메모 · 영수증 사진 · 실손 시효 함께 저장'}
                </p>
              </div>
            </div>
            {!diagnosticOnly && (
              <span className="text-slate-400 shrink-0">
                {includeDiagnostic ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </span>
            )}
          </button>

          {(includeDiagnostic || diagnosticOnly) && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {/* Record Type Selector (diagnosis / exam / visit) */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'diagnosis', ko: '진단', en: 'Diagnosis' },
                    { id: 'exam', ko: '검사', en: 'Exam / Lab' },
                    { id: 'visit', ko: '외래진료', en: 'Clinic Visit' },
                  ] as const
                ).map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setRecordType(rt.id);
                    }}
                    className={`py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                      recordType === rt.id
                        ? 'bg-semantic-accent border-transparent shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isEn ? rt.en : rt.ko}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    {isEn ? 'Visit / Exam Date' : '진료·검사 일자'}
                  </label>
                  <input
                    type="date"
                    value={diagnosisDate}
                    onChange={(e) => setDiagnosisDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    {isEn ? 'Claim Window (Years)' : '실손 청구 시효'}
                  </label>
                  <select
                    value={claimDeadlineYears}
                    onChange={(e) => setClaimDeadlineYears(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value={3}>{isEn ? '3 Years (Standard)' : '3년 (실손 표준)'}</option>
                    <option value={2}>{isEn ? '2 Years' : '2년'}</option>
                    <option value={5}>{isEn ? '5 Years' : '5년'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  {isEn ? 'Diagnosis / Exam Details' : '진단명 / 진료·검사 내용'}
                </label>
                <input
                  ref={diagnosisNameRef}
                  type="text"
                  required={diagnosticOnly}
                  value={diagnosisName}
                  onChange={(e) => {
                    setDiagnosisName(e.target.value);
                    if (invalidField === 'diagnosisName') setInvalidField(null);
                  }}
                  placeholder={
                    isEn
                      ? 'e.g., Lumbar X-ray, Outpatient orthopedic visit'
                      : '예: 요추 X-ray 검사, 정형외과 외래 진료'
                  }
                  className={`w-full p-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 ${
                    invalidField === 'diagnosisName'
                      ? 'border-rose-500 ring-2 ring-rose-500 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-[var(--accent-ring)]'
                  }`}
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    {isEn ? 'Hospital' : '병원명'}
                  </label>
                  <input
                    type="text"
                    value={hospitalName}
                    onChange={(e) => setHospitalName(e.target.value)}
                    placeholder={isEn ? 'Clinic' : '예: OO병원'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    {isEn ? 'Dept.' : '진료과'}
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder={isEn ? 'Ortho' : '예: 정형외과'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    {isEn ? 'Cost' : '진료비(원)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={amountKrw}
                    onChange={(e) => setAmountKrw(e.target.value)}
                    placeholder="35000"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>

              {/* Consultation Notes (진료 중 메모) */}
              <div>
                <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  <Stethoscope size={12} />
                  <span>{isEn ? 'Consultation Notes' : '진료 중 메모 (선택)'}</span>
                </label>
                <textarea
                  rows={2}
                  value={consultNotes}
                  onChange={(e) => setConsultNotes(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Doctor explanation, questions to ask next visit, follow-up schedule...'
                      : '의사 설명 요약, 다음 진료 때 물어볼 질문, 다음 내원 예정일 등...'
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                />
              </div>

              <PhotoAttachmentField
                photos={draftPhotos}
                onChange={setDraftPhotos}
                onError={setError}
              />
            </div>
          )}
        </SurfaceCard>

        {/* Section 7: Notes */}
        <SurfaceCard as="section" className="space-y-2">
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
            {t('notesLabel')}
          </label>
          <textarea
            rows={2}
            placeholder={t('notesPlaceholder')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] resize-none"
          />
        </SurfaceCard>
      </form>
    </PageShell>
  );
};

export default EntryFormPage;
