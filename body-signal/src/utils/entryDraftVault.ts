/**
 * Session-scoped AES-GCM-256 encrypted draft persistence for EntryForm.
 * Preserves unsaved form input across short app background/lock cycles without
 * ever storing plaintext health inputs in DOM, localStorage, or sessionStorage.
 * Decryption requires the active non-extractable vault session key + dedicated AAD.
 */
import {
  EncryptedPackage,
  encryptWithActiveSessionKey,
  decryptWithActiveSessionKey,
  hasActiveSessionCryptoKey,
} from './crypto';
import { ConditionDomain, DiagnosticRecordType, TrackingMode } from '../types/health';

const ENTRY_DRAFT_STORAGE_KEY = 'bignal_enc_entry_draft_v1';
export const ENTRY_DRAFT_AAD = 'bignal:v3|entry_draft_v1';
const MAX_DRAFT_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface EncryptedEntryDraftPayload {
  savedAt: number;
  mode: 'existing' | 'unassigned' | 'new';
  selectedConditionId: string;
  unassignedBodyPart: string;
  newLabel: string;
  newBodyPart: string;
  newOnsetDate: string;
  newDomain: ConditionDomain;
  newTrackingMode: TrackingMode;
  date: string;
  intensity: number;
  medicationTokens: string[];
  selectedMedIds: string[];
  notes: string;
  symptomCategory: string;
  followUpSymptomCodes: string[];
  selectedQualities: string[];
  selectedRadiation: string;
  selectedTriggers: string[];
  selectedReliefs: string[];
  selectedRedFlags: string[];
  includeDiagnostic: boolean;
  diagnosticOnly: boolean;
  recordType: DiagnosticRecordType;
  diagnosisDate: string;
  diagnosisName: string;
  hospitalName: string;
  department: string;
  amountKrw: string;
  consultNotes: string;
  claimDeadlineYears: number;
}

export function isMeaningfulEntryDraft(draft: EncryptedEntryDraftPayload): boolean {
  return Boolean(
    draft.notes.trim() ||
      draft.unassignedBodyPart.trim() ||
      draft.newLabel.trim() ||
      draft.newBodyPart.trim() ||
      draft.medicationTokens.length > 0 ||
      draft.selectedMedIds.length > 0 ||
      draft.selectedQualities.length > 0 ||
      draft.selectedRadiation.trim() ||
      draft.selectedTriggers.length > 0 ||
      draft.selectedReliefs.length > 0 ||
      draft.selectedRedFlags.length > 0 ||
      draft.diagnosisName.trim() ||
      draft.hospitalName.trim() ||
      draft.department.trim() ||
      draft.amountKrw.trim() ||
      draft.consultNotes.trim() ||
      draft.symptomCategory.trim() ||
      draft.followUpSymptomCodes.length > 0
  );
}

export async function saveEncryptedEntryDraft(
  draft: EncryptedEntryDraftPayload
): Promise<boolean> {
  if (typeof sessionStorage === 'undefined') return false;
  if (!hasActiveSessionCryptoKey()) return false;
  if (!isMeaningfulEntryDraft(draft)) {
    clearEncryptedEntryDraft();
    return false;
  }
  try {
    const pkg = await encryptWithActiveSessionKey(JSON.stringify(draft), ENTRY_DRAFT_AAD);
    sessionStorage.setItem(ENTRY_DRAFT_STORAGE_KEY, JSON.stringify(pkg));
    return true;
  } catch {
    return false;
  }
}

export async function loadEncryptedEntryDraft(): Promise<EncryptedEntryDraftPayload | null> {
  if (typeof sessionStorage === 'undefined') return null;
  if (!hasActiveSessionCryptoKey()) return null;
  const raw = sessionStorage.getItem(ENTRY_DRAFT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const pkg = JSON.parse(raw) as EncryptedPackage;
    const plain = await decryptWithActiveSessionKey(pkg, ENTRY_DRAFT_AAD);
    const parsed = JSON.parse(plain) as EncryptedEntryDraftPayload;
    if (!parsed || typeof parsed.savedAt !== 'number') {
      clearEncryptedEntryDraft();
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_DRAFT_AGE_MS) {
      clearEncryptedEntryDraft();
      return null;
    }
    return parsed;
  } catch {
    clearEncryptedEntryDraft();
    return null;
  }
}

export function clearEncryptedEntryDraft(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(ENTRY_DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}
