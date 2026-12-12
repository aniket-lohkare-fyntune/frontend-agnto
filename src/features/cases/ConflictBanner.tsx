import { Users } from 'lucide-react';
import { useWatch, type Path, type UseFormReturn } from 'react-hook-form';
import { Button } from '../../ui/Button';
import type { FormDefinition, FormSection, FormValues, SectionValues } from '../forms/types';
import { caseFormValues, displayValue } from './progress';
import type { CaseSection } from './types';

interface Props {
  def: FormDefinition;
  form: UseFormReturn<FormValues>;
  code: string;
  theirs: CaseSection;
  onKeepMine: () => void;
  onUseTheirs: () => void;
  onOpen?: () => void;
}

/** Up to five fields whose values differ, as label / theirs / yours. */
function differences(section: FormSection, theirs: SectionValues, mine: SectionValues | undefined) {
  if (section.repeatable) {
    const noun = section.itemLabel ?? 'item';
    const a = theirs.items?.length ?? 0;
    const b = mine?.items?.length ?? 0;
    return [{ label: `${noun[0].toUpperCase()}${noun.slice(1)}s`, theirs: `${a}`, mine: `${b}` }];
  }
  return section.fields
    .map((f) => ({ label: f.label, theirs: displayValue(f, theirs.values[f.key]) ?? '—', mine: displayValue(f, mine?.values?.[f.key]) ?? '—' }))
    .filter((d) => d.theirs !== d.mine)
    .slice(0, 5);
}

/** "Someone else changed this section": what differs, and Keep mine / Use theirs. */
export function ConflictBanner({ def, form, code, theirs, onKeepMine, onUseTheirs, onOpen }: Props) {
  const section = def.sections.find((s) => s.code === code);
  const mine = useWatch({ control: form.control, name: code as Path<FormValues> }) as unknown as SectionValues | undefined;
  if (!section) return null;
  const server = caseFormValues({ ...def, sections: [section] }, { [code]: theirs })[code];
  const diffs = differences(section, server, mine);

  return (
    <div role="alert" className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3">
      <p className="flex items-start gap-2 font-semibold text-warn">
        <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Someone else changed {section.label} while you were editing
        </span>
      </p>
      <p className="mt-1 text-sm text-ink">Your changes to this section are not saved yet. Choose which version to keep.</p>
      {diffs.length > 0 && (
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr className="text-[13px] text-muted">
              <th className="py-1 pr-3 font-medium">Field</th>
              <th className="py-1 pr-3 font-medium">Theirs</th>
              <th className="py-1 font-medium">Yours</th>
            </tr>
          </thead>
          <tbody>
            {diffs.map((d) => (
              <tr key={d.label} className="border-t border-warn/20 align-top">
                <td className="py-1.5 pr-3 text-muted">{d.label}</td>
                <td className="py-1.5 pr-3 break-words">{d.theirs}</td>
                <td className="py-1.5 font-medium break-words">{d.mine}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="h-11" onClick={onKeepMine}>
          Keep mine
        </Button>
        <Button variant="secondary" className="h-11" onClick={onUseTheirs}>
          Use theirs
        </Button>
        {onOpen && (
          <Button variant="ghost" className="h-11" onClick={onOpen}>
            Go to {section.label}
          </Button>
        )}
      </div>
    </div>
  );
}
