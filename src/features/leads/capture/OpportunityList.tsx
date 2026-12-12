import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useFormContext } from 'react-hook-form';
import { LOB, type Lob } from '../../../lib/enums';
import { Button } from '../../../ui/Button';
import { OpportunityFields } from '../OpportunityFields';
import type { CaptureValues } from './CaptureLeadPage';

const MAX = 10;

/** One enquiry can cover several products (e.g. motor + health); each becomes its own lead. */
export function OpportunityList() {
  const { control, watch } = useFormContext<CaptureValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'opportunities' });

  return (
    <>
      {fields.map((f, i) => {
        const lob = watch(`opportunities.${i}.lob`) as Lob | '';
        return (
          <div key={f.id} className={fields.length > 1 ? 'rounded-xl border border-line p-4' : ''}>
            {fields.length > 1 && (
              <div className="mb-3 flex items-center justify-between">
                <p className="font-semibold">{lob ? LOB[lob] : `Product ${i + 1}`}</p>
                <Button variant="ghost" onClick={() => remove(i)} aria-label={`Remove ${lob ? LOB[lob] : `product ${i + 1}`}`}>
                  <Trash2 className="size-4" /> Remove
                </Button>
              </div>
            )}
            <OpportunityFields prefix={`opportunities.${i}.`} />
          </div>
        );
      })}
      {fields.length < MAX && (
        <Button variant="secondary" className="self-start" onClick={() => append({ lob: '', priority: 'MEDIUM' } as never, { shouldFocus: false })}>
          <Plus className="size-4" /> Add another product
        </Button>
      )}
    </>
  );
}
