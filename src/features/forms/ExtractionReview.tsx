import { useState } from 'react';
import { Button } from '../../ui/Button';
import { extractionCounts, fallbackWarnings, flaggedReadings, missingDetails, warningsFor, type ExtractionView } from './extraction';

export interface ReviewTarget { section: string; key: string; itemKey: string; page?: number }

const SHOWN = 5;

/**
 * The one place to act: required details the copy did not supply, then readings flagged for review. Each entry jumps
 * to its field and, when known, its source page.
 */
export function ExtractionReview({ extraction, labelOf, onJump }: {
  extraction: ExtractionView;
  labelOf: (section: string, key: string) => string;
  onJump: (target: ReviewTarget) => void;
}) {
  const [allMissing, setAllMissing] = useState(false);
  const [allFlagged, setAllFlagged] = useState(false);
  const flagged = flaggedReadings(extraction);
  const missing = missingDetails(extraction);
  const fallback = fallbackWarnings(extraction);
  if (!flagged.length && !missing.length && !fallback.length) return null;
  const { toCheck, toEnter } = extractionCounts(extraction);
  const masked = warningsFor(extraction, 'field').find(w => w.code === 'POLICY_NUMBER_MASKED');
  const item = 'min-h-9 cursor-pointer text-left text-brand underline';
  const more = (all: boolean, total: number, toggle: () => void) => total > SHOWN && (
    <Button variant="ghost" className="self-start" aria-expanded={all} onClick={toggle}>{all ? 'Show fewer' : `Show all ${total}`}</Button>
  );
  const flaggedShown = allFlagged ? flagged : flagged.slice(0, SHOWN);
  const missingShown = allMissing ? missing : missing.slice(0, SHOWN);
  return (
    <section aria-labelledby="extraction-review" className="flex flex-col gap-3 rounded-xl border border-warn bg-warn-soft p-4 text-sm">
      <div>
        <h3 id="extraction-review" className="font-semibold">Check before booking</h3>
        <p>{toCheck} to check · {toEnter} to enter</p>
        <p className="text-muted">Confidence is the model's own estimate — verify against the copy.</p>
      </div>
      {missing.length > 0 && (
        <div className="flex flex-col">
          <p className="text-muted">To enter — not found on the copy:</p>
          <ul className="mt-1 flex flex-col">
            {missingShown.map(m => (
              <li key={m.field}>
                {m.section && m.key
                  ? <button type="button" className={item} onClick={() => onJump({ section: m.section!, key: m.key!, itemKey: '' })}>{m.label ?? m.key}</button>
                  : <span>{m.label ?? m.message}</span>}
                {masked && m.key === 'policy_number' && <span className="text-muted"> — {masked.message}</span>}
              </li>
            ))}
          </ul>
          {more(allMissing, missing.length, () => setAllMissing(v => !v))}
        </div>
      )}
      {flagged.length > 0 && (
        <div className="flex flex-col">
          <p className="text-muted">To check — against the copy:</p>
          <ul className="mt-1 flex flex-col">
            {flaggedShown.map(a => (
              <li key={`${a.section}.${a.itemKey}.${a.key}`}>
                <button type="button" className={item} onClick={() => onJump({ section: a.section, key: a.key, itemKey: a.itemKey, page: a.page })}>
                  {labelOf(a.section, a.key)}{a.page ? ` · page ${a.page}` : ''}
                </button>
              </li>
            ))}
          </ul>
          {more(allFlagged, flagged.length, () => setAllFlagged(v => !v))}
        </div>
      )}
      {fallback.map(w => <p key={w.code + w.message} className="text-muted">{w.message}</p>)}
    </section>
  );
}
