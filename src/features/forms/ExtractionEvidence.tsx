import { useState } from 'react';
import { confidenceBand, sameExtractedValue, type ExtractionAnnotation } from './extraction';

/**
 * A field's reading provenance. Confident, matched readings stay quiet; one needing review links to its page in red
 * and still says why it was flagged and what was printed (an unmatched reading may have left the field blank).
 */
export function ExtractionEvidence({ annotation, value, onPage, edited: wasEdited }: {
  annotation: ExtractionAnnotation;
  value: unknown;
  onPage?: (page: number) => void;
  edited?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!annotation.reading) return null;
  const edited = wasEdited ?? !sameExtractedValue(value, annotation.normalizedValue);
  const page = annotation.page;
  const review = annotation.needsReview && !edited;
  const percent = annotation.confidence == null ? undefined : Math.round(annotation.confidence * 100);
  const match = annotation.matchStatus !== 'MATCHED' ? annotation.matchStatus.toLowerCase().replaceAll('_', ' ') : undefined;
  const reason = [annotation.confidence != null && `${confidenceBand(annotation.confidence)} estimate`, match].filter(Boolean).join(' · ');
  const details = (
    <div className="border-l-2 border-line py-1 pl-3 text-muted">
      {review && reason && <p className="text-warn">{reason}</p>}
      <p>Original reading: {typeof annotation.reading.value === 'string' ? annotation.reading.value : JSON.stringify(annotation.reading.value)}</p>
      <p>{percent != null && `${percent}% model estimate · `}page {page}</p>
      <blockquote className="my-1 break-words">{annotation.evidence}</blockquote>
      {!review && onPage && page && (
        <button type="button" className="min-h-9 cursor-pointer text-brand underline" onClick={() => onPage(page)}>
          View source page {page}
        </button>
      )}
    </div>
  );
  if (review)
    return (
      <div className="mt-1 text-xs">
        <p className="flex flex-wrap items-center gap-x-3">
          {page && onPage ? (
            <button type="button" className="min-h-8 cursor-pointer font-medium text-danger underline underline-offset-2" onClick={() => onPage(page)}
              aria-label={`Verify this value on page ${page}`}>
              Verify p. {page}
            </button>
          ) : <span className="font-medium text-danger">{page ? `Verify p. ${page}` : 'Verify'}</span>}
          <button type="button" className="min-h-8 cursor-pointer text-muted underline underline-offset-2" aria-expanded={open} onClick={() => setOpen(!open)}>
            Why?
          </button>
        </p>
        {open && details}
      </div>
    );
  return (
    <details className="mt-1 text-xs text-muted">
      <summary className="min-h-8 cursor-pointer py-1">{edited ? 'Edited' : `Read from page ${page}`}</summary>
      {details}
    </details>
  );
}
