import type { ReactNode } from 'react';
import { Badge } from '../../ui/Badge';
import { displayValue } from '../cases/progress';
import type { FormContext, FormDefinition, FormField, FormSection, FormValues, ItemValues } from '../forms/types';
import { fieldVisible, itemTitle, sectionVisible } from '../forms/values';
import { addedIds, originalMark, removedIn, type Reading } from './endorsed';
import type { PolicyOriginalValues } from './types';

interface Props {
  def: FormDefinition;
  /** The sections to show: the policy now, the original (see `originalFormValues`), or a past version. */
  values: FormValues;
  context: FormContext;
  /** `original` and `current` need `ov`; leave both off for a plain read-only version. */
  reading?: Reading;
  ov?: PolicyOriginalValues | null;
}

/**
 * The policy's recorded sections, read-only. In the current reading a field an endorsement changed is green with
 * "Original: x", an added member carries "Added by endorsement" and a removed one is listed struck through. The original
 * reading shows the values as issued, with the members an endorsement later removed marked.
 */
export function PolicySections({ def, values, context, reading, ov }: Props) {
  const added = addedIds(ov);
  const sections = def.sections.filter((s) => sectionVisible(def, values, s, context));
  return (
    <div className="flex flex-col gap-4">
      {sections.map((s) => {
        const items = values[s.code]?.items ?? [];
        const removed = reading === 'original' ? new Set(removedIn(ov, s.code).map((r) => r.itemId)) : new Set<string>();
        const gone = reading === 'current' ? removedIn(ov, s.code) : [];
        return (
          <section key={s.code} aria-labelledby={`policy-${s.code}`} className="rounded-xl border border-line p-4">
            <h2 id={`policy-${s.code}`} className="mb-3 text-lg font-medium">{s.label}</h2>
            {s.repeatable ? (
              items.length || gone.length ? (
                <div className="flex flex-col gap-4">
                  {items.map((it, i) => {
                    const isAdded = reading === 'current' && !!it.id && added.has(it.id);
                    const isRemoved = !!it.id && removed.has(it.id);
                    return (
                      <ItemBlock key={it.id ?? i} title={itemTitle(s, it, i)} tag={isAdded ? <Badge tone="success">Added by endorsement</Badge> : isRemoved ? <Badge tone="danger">Removed by endorsement</Badge> : undefined} struck={isRemoved}>
                        <Rows def={def} values={values} section={s} context={context} index={i} item={it} reading={reading} ov={ov} />
                      </ItemBlock>
                    );
                  })}
                  {gone.map((r, i) => {
                    const it: ItemValues = { id: r.itemId, values: { ...(r.values ?? {}) } };
                    return (
                      <ItemBlock key={r.itemId} title={itemTitle(s, it, items.length + i)} tag={<Badge tone="danger">Removed by endorsement</Badge>} struck>
                        <Rows def={def} values={{ ...values, [s.code]: { values: {}, items: [it] } }} section={s} context={context} index={0} item={it} />
                      </ItemBlock>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted">Nothing recorded here.</p>
              )
            ) : (
              <Rows def={def} values={values} section={s} context={context} reading={reading} ov={ov} />
            )}
          </section>
        );
      })}
    </div>
  );
}

function ItemBlock({ title, tag, struck, children }: { title: string; tag?: ReactNode; struck?: boolean; children: ReactNode }) {
  return (
    <div className={`border-t border-line pt-3 first:border-0 first:pt-0 ${struck ? 'opacity-70' : ''}`}>
      <h3 className={`mb-2 flex flex-wrap items-center gap-2 font-semibold ${struck ? 'text-muted line-through decoration-muted/60' : ''}`}>
        {title} {tag}
      </h3>
      {children}
    </div>
  );
}

function Rows({ def, values, section, context, index, item, reading, ov }: { def: FormDefinition; values: FormValues; section: FormSection; context: FormContext; index?: number; item?: ItemValues; reading?: Reading; ov?: PolicyOriginalValues | null }) {
  const scope = index === undefined ? values[section.code]?.values : item?.values;
  const fields = section.fields.filter((f) => fieldVisible(def, values, section, f, index, context));
  const shown = (f: FormField) => displayValue(f, scope?.[f.key]);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3">
      {fields.map((f) => {
        const mark = reading === 'current' ? originalMark(ov, section.code, index === undefined ? undefined : item?.id, f.key) : undefined;
        const was = mark ? displayValue(f, mark.original ?? null) : undefined;
        return (
          <div key={f.key} className="min-w-0">
            <dt className="text-[13px] text-muted">{f.label}</dt>
            <dd className={`mt-0.5 break-words font-medium ${mark ? 'text-stage-done' : ''}`}>
              {shown(f) ?? '—'}
              {mark && <span className="block text-[13px] font-normal text-muted">Original: {was ?? 'blank'}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
