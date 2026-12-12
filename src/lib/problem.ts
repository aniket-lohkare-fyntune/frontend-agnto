import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiProblem, problemMessage } from './api';

/**
 * Puts server field errors next to their inputs and returns the message for the form banner.
 * `prefix` maps nested API paths (e.g. "opportunities[0].purchaseTimeline") onto form paths when they differ.
 */
export function applyProblem<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  prefix: (field: string) => string = (f) => f,
): string {
  if (error instanceof ApiProblem && error.errors.length) {
    for (const { field, message } of error.errors) {
      const path = prefix(field).replace(/\[(\d+)\]/g, '.$1');
      setError(path as Path<T>, { type: 'server', message });
    }
    return 'Fix the highlighted fields and try again.';
  }
  return problemMessage(error);
}
