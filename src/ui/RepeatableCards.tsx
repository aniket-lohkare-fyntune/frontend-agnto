import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  useFieldArray,
  useWatch,
  type ArrayPath,
  type Control,
  type FieldArray,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { Button } from './Button';

interface RepeatableCardsProps<T extends FieldValues, N extends ArrayPath<T>> {
  control: Control<T>;
  name: N;
  /** A fresh item for "Add". */
  newItem: () => FieldArray<T, N>;
  /** The fields of item `index`; register them under `${name}.${index}.…`. */
  renderItem: (index: number) => ReactNode;
  /** Card heading from the item's current values, e.g. "Priya Sharma · Spouse". */
  title: (item: FieldArray<T, N> | undefined, index: number) => ReactNode;
  /** Singular noun for buttons and confirmations, e.g. "member". */
  itemNoun?: string;
  min?: number;
  max?: number;
  /** Per card: may it be removed? Applied on top of `min`. */
  canRemoveItem?: (index: number, count: number) => boolean;
  /** Decides whether removing needs a confirmation; default: any non-blank value anywhere in the item. */
  isEmpty?: (item: FieldArray<T, N> | undefined) => boolean;
  disabled?: boolean;
  /** Error for the list as a whole, e.g. "Add at least one member". */
  error?: string;
}

/** True when every leaf of a value is blank: '', null, undefined, false or an empty array. Item ids (and client tags) are ignored. */
export function isBlankDeep(v: unknown, key?: string): boolean {
  if (key === 'id' || key === '_key' || key === '_cid') return true;
  if (v === null || v === undefined || v === '' || v === false) return true;
  if (Array.isArray(v)) return v.every((x) => isBlankDeep(x));
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).every(([k, x]) => isBlankDeep(x, k));
  return false;
}

/**
 * A list of cards over react-hook-form's useFieldArray: add, remove (with an inline confirmation when the card has
 * data), a heading per card, and min/max counts. Uses `_key` as the array key so a server `id` on items is kept.
 */
export function RepeatableCards<T extends FieldValues, N extends ArrayPath<T>>({
  control,
  name,
  newItem,
  renderItem,
  title,
  itemNoun = 'item',
  min = 0,
  max = Infinity,
  canRemoveItem,
  isEmpty = (item) => isBlankDeep(item),
  disabled,
  error,
}: RepeatableCardsProps<T, N>) {
  const { fields, append, remove } = useFieldArray({ control, name, keyName: '_key' as 'id' });
  const items = (useWatch({ control, name: name as unknown as Path<T> }) ?? []) as (FieldArray<T, N> | undefined)[];
  const [confirming, setConfirming] = useState<string | null>(null);
  const baseId = useId();
  const keyOf = (f: (typeof fields)[number]) => (f as unknown as { _key: string })._key;
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(false);

  // A card just added: move focus to its first control, so keyboard and screen-reader users land in it.
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    const cards = list.current?.querySelectorAll<HTMLElement>('[data-card-body]');
    const last = cards?.[cards.length - 1];
    last?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]')?.focus();
  }, [fields.length]);

  return (
    <div ref={list} className="flex flex-col gap-3">
      {fields.map((f, i) => {
        const key = keyOf(f);
        const headingId = `${baseId}-${i}`;
        const canRemove = !disabled && fields.length > min && (canRemoveItem?.(i, fields.length) ?? true);
        return (
          <section key={key} aria-labelledby={headingId} className="rounded-xl border border-line p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 id={headingId} className="min-w-0 truncate font-semibold">
                {title(items[i], i)}
              </h3>
              {canRemove && confirming !== key && (
                <Button
                  variant="ghost"
                  className="-mr-2 h-11 shrink-0"
                  aria-label={`Remove ${itemNoun} ${i + 1}`}
                  onClick={() => (isEmpty(items[i]) ? remove(i) : setConfirming(key))}
                >
                  <Trash2 className="size-4" /> Remove
                </Button>
              )}
            </div>
            {confirming === key && (
              <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                <span>Remove this {itemNoun} and what you entered?</span>
                <span className="flex gap-2">
                  <Button variant="secondary" className="h-11" onClick={() => setConfirming(null)} autoFocus>
                    Keep
                  </Button>
                  <Button
                    variant="danger"
                    className="h-11"
                    onClick={() => {
                      setConfirming(null);
                      remove(i);
                    }}
                  >
                    Remove
                  </Button>
                </span>
              </div>
            )}
            <div data-card-body className="flex flex-col gap-4">
              {renderItem(i)}
            </div>
          </section>
        );
      })}
      {error && (
        <p className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      )}
      {!disabled && fields.length < max && (
        <Button
          variant="secondary"
          className="h-11 self-start"
          onClick={() => {
            added.current = true;
            append(newItem(), { shouldFocus: false });
          }}
        >
          <Plus className="size-4" /> Add {fields.length ? 'another ' : ''}
          {itemNoun}
        </Button>
      )}
      {!disabled && Number.isFinite(max) && fields.length >= max && <p className="text-[13px] text-muted">You can add up to {max}.</p>}
    </div>
  );
}
