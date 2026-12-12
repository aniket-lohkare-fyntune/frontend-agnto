import { Link } from 'react-router';
import { ApiProblem } from '../../lib/api';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Field } from '../../ui/Field';
import { TextArea } from '../../ui/TextInput';

export interface DuplicateCandidate {
  recordId: string | null;
  policyNumber: string | null;
  insurerName: string | null;
  productName: string | null;
  coverStartsOn: string | null;
  coverEndsOn: string | null;
  matchedOn: 'VEHICLE' | 'INSURED_PERSON' | 'PROPOSER';
  visible: boolean;
}

export interface PossibleDuplicate {
  detail: string;
  candidates: DuplicateCandidate[];
  /** Sent back with the reason; ties it to these candidates. */
  overrideToken: string;
  /** A resend found different matches than the ones shown before. */
  changed?: boolean;
}

/** The retry body fields for a flagged duplicate: the reason and the token of the candidates it was given for. */
export const duplicateOverride = (d: PossibleDuplicate | undefined, reason: string) =>
  d ? { duplicateOverrideReason: reason.trim(), duplicateOverrideToken: d.overrideToken } : {};

/** The 409 `POSSIBLE_DUPLICATE_POLICY` problem: the existing policies that look like this one. */
export function possibleDuplicate(e: unknown): PossibleDuplicate | undefined {
  if (!(e instanceof ApiProblem) || e.code !== 'POSSIBLE_DUPLICATE_POLICY') return undefined;
  const candidates = Array.isArray(e.body.candidates) ? (e.body.candidates as DuplicateCandidate[]) : [];
  return { detail: e.message, candidates, overrideToken: typeof e.body.overrideToken === 'string' ? e.body.overrideToken : '' };
}

export const DUPLICATE_REASON_MAX = 500;

const MATCH: Record<DuplicateCandidate['matchedOn'], string> = { VEHICLE: 'Same vehicle', INSURED_PERSON: 'Same insured person', PROPOSER: 'Same customer' };

/** The matching policies and the reason box: shown above the form once the server says this may be a duplicate. */
export function DuplicateWarning({ duplicate, reason, onReason, error, anyway }: { duplicate: PossibleDuplicate; reason: string; onReason: (v: string) => void; error?: string; anyway: string }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert>
        {duplicate.changed && <p className="mb-1 font-semibold">The matching policies changed; check them again.</p>}
        <p className="font-semibold">{duplicate.detail || 'This may be a policy we already have.'}</p>
        {duplicate.candidates.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {duplicate.candidates.map((c, i) => {
              const text = [c.policyNumber, c.insurerName, c.productName, c.coverStartsOn && c.coverEndsOn ? `${date(c.coverStartsOn)} – ${date(c.coverEndsOn)}` : undefined].filter(Boolean).join(' · ');
              return (
                <li key={c.recordId ?? i} className="text-ink">
                  <span className="text-[13px] font-semibold text-danger">{MATCH[c.matchedOn] ?? c.matchedOn}</span>
                  <br />
                  {c.visible && c.recordId ? (
                    <Link to={`/policies/${c.recordId}`} target="_blank" className="font-medium underline">{text || 'Open policy'}</Link>
                  ) : (
                    <span>A policy you can’t open</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Alert>
      <Field label="Why is this not a duplicate?" htmlFor="duplicate-reason" required error={error} hint={`Needed to ${anyway.toLowerCase()}. Your reason is recorded in the audit log.`}>
        <TextArea id="duplicate-reason" maxLength={DUPLICATE_REASON_MAX} value={reason} invalid={!!error} onChange={(e) => onReason(e.target.value)} />
      </Field>
    </div>
  );
}
