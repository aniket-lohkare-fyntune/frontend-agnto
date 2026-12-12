import { Field as HField, Label, Description, Switch as HSwitch } from '@headlessui/react';

interface SwitchProps {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/** An on/off setting with its label on the left, sized for thumbs. */
export function Switch({ checked, onChange, label, hint, disabled }: SwitchProps) {
  return (
    <HField disabled={disabled} className="flex items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <Label className="block font-medium">{label}</Label>
        {hint && <Description className="block text-sm text-muted">{hint}</Description>}
      </span>
      <HSwitch
        checked={checked}
        onChange={onChange}
        className="group relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full bg-line transition-colors data-checked:bg-brand data-disabled:cursor-not-allowed data-disabled:opacity-50"
      >
        <span className="pointer-events-none inline-block size-5 translate-x-1 translate-y-1 rounded-full bg-canvas shadow transition-transform group-data-checked:translate-x-6" />
      </HSwitch>
    </HField>
  );
}
