/**
 * Unsaved proposal edits kept on the device (the autosave's safety net for a killed tab or a dead battery).
 *
 * Privacy policy — these copies hold proposer and insured details (names, dates of birth, addresses, health
 * answers), so they are kept as briefly and narrowly as the safety net allows:
 * - only sections with edits not yet on the server are written; a section is removed once it saves;
 * - identifiers (PAN, Aadhaar) are never written;
 * - one key per tenant + user + case, so another person signing in on the same phone never sees them;
 * - an entry older than {@link DEVICE_DRAFT_TTL_MS} (7 days) is dropped unread, and expired entries are swept
 *   whenever a proposal opens;
 * - an explicit sign-out removes every entry. A session that merely expires keeps them, so an agent who is signed
 *   out mid-proposal gets the edits back after signing in again.
 */

const PREFIX = 'brocore:case-unsaved:';
export const DEVICE_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const deviceDraftKey = (tenantId: string, userId: string, caseId: string) => `${PREFIX}${tenantId}:${userId}:${caseId}`;

function keys(): string[] {
  try {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) out.push(k);
    }
    return out;
  } catch {
    return [];
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing to remove */
  }
}

/** Reads an entry; an expired or unreadable one is removed and reads as null. */
export function readDeviceDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as { savedAt?: number; data?: T };
    if (!entry.savedAt || Date.now() - entry.savedAt > DEVICE_DRAFT_TTL_MS || !entry.data) {
      remove(key);
      return null;
    }
    return entry.data;
  } catch {
    remove(key);
    return null;
  }
}

export function writeDeviceDraft(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    /* storage full or blocked: the in-memory edits still save */
  }
}

export const removeDeviceDraft = remove;

/** Drops every entry past its expiry (any user, any case). */
export function purgeExpiredDeviceDrafts() {
  for (const k of keys()) readDeviceDraft(k);
}

/** Explicit sign-out: forget every unsaved proposal edit on this device. */
export function clearDeviceDrafts() {
  for (const k of keys()) remove(k);
}
