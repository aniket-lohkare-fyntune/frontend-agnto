import { Label, Radio, RadioGroup } from '@headlessui/react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import type { Option } from './SelectField';

interface RadioCardsProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  options: Option[];
  label: string;
  cols?: 2 | 3;
  rules?: RegisterOptions<T, Path<T>>;
}

/** Big tappable choice cards, as used for Individual / Company. */
export function RadioCards<T extends FieldValues>({ control, name, options, label, cols = 2, rules }: RadioCardsProps<T>) {
  const { field } = useController({ control, name, rules });
  return (
    <RadioGroup value={field.value} onChange={field.onChange} aria-label={label} className={`grid gap-3 ${cols === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {options.map((o) => (
        <Radio
          key={o.value}
          value={o.value}
          className="group flex h-12 cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-line text-[15px] data-checked:border-brand data-checked:bg-brand-soft data-checked:text-brand-strong data-focus:ring-2 data-focus:ring-brand"
        >
          <span className="grid size-4 place-items-center rounded-full border border-muted group-data-checked:border-brand">
            <span className="invisible size-2 rounded-full bg-brand group-data-checked:visible" />
          </span>
          <Label as="span">{o.label}</Label>
        </Radio>
      ))}
    </RadioGroup>
  );
}
