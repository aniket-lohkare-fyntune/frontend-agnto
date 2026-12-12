import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm, type Path } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { Button } from '../../../ui/Button';
import { FormSheet } from '../../../ui/FormSheet';
import { useToast } from '../../../ui/Toast';
import { useFormDefinition } from '../../forms/api';
import { isStale, useCaseCommand, useCaseOptions } from '../api';
import type { CaseDetail, Requirement } from '../types';
import { RequirementFields, type RequirementsForm } from './RequirementFields';
import { blankRequirement, formToRequirement, insuredItemOptions, requirementErrorIndex, requirementErrorPath, requirementToForm } from './requirementForm';

type Mode = { kind: 'nstp' } | { kind: 'add' } | { kind: 'edit'; requirement: Requirement };

interface Props {
  detail: CaseDetail;
  mode: Mode;
  onClose: () => void;
}

/**
 * Raises requirements (Mark NSTP needs at least one, and may raise several at once), adds one to a case under
 * review, or changes one that is still outstanding.
 */
export function RequirementSheet({ detail, mode, onClose }: Props) {
  const toast = useToast();
  const command = useCaseCommand(detail.id);
  const kinds = useCaseOptions('UNDERWRITING_REQUIREMENT_KIND');
  const def = useFormDefinition(detail.lob, 'PROPOSAL');
  const members = insuredItemOptions(def.data, detail);
  const [banner, setBanner] = useState<string>();
  const editing = mode.kind === 'edit' ? mode.requirement : undefined;
  const { control, handleSubmit, setError, clearErrors, setValue } = useForm<RequirementsForm>({
    defaultValues: { requirements: [editing ? requirementToForm(editing) : blankRequirement()] },
  });
  const list = useFieldArray({ control, name: 'requirements' });

  const placeErrors = (e: unknown) => {
    if (!(e instanceof ApiProblem) || !e.errors.length) return false;
    for (const { field, message } of e.errors) {
      const i = mode.kind === 'nstp' ? requirementErrorIndex(field) : 0;
      setError(requirementErrorPath(field, `requirements.${i}`) as Path<RequirementsForm>, { type: 'server', message });
    }
    return true;
  };

  const submit = handleSubmit(async ({ requirements }) => {
    setBanner(undefined);
    clearErrors();
    try {
      if (mode.kind === 'nstp') {
        await command.mutateAsync({ path: 'nstp', body: { requirements: requirements.map(formToRequirement) } });
        toast(`${detail.caseReference} is under review · ${requirements.length} ${requirements.length === 1 ? 'requirement' : 'requirements'} raised`);
      } else if (mode.kind === 'add') {
        await command.mutateAsync({ path: 'requirements', body: { ...formToRequirement(requirements[0]) } });
        toast('Requirement added');
      } else {
        const v = requirements[0];
        const body = formToRequirement(v);
        await command.mutateAsync({
          path: `requirements/${mode.requirement.id}`,
          method: 'PATCH',
          body: { description: body.description ?? '', pendingWith: body.pendingWith, dueOn: body.dueOn, insuredItemId: body.insuredItemId, details: body.details, status: v.status, documentIds: body.documentIds },
        });
        toast('Requirement updated');
      }
      onClose();
    } catch (e) {
      if (placeErrors(e)) setBanner('Fix the highlighted fields and try again.');
      else setBanner(isStale(e) ? 'This proposal changed while you were here. The latest version is loaded — check it and try again.' : problemMessage(e));
    }
  });

  const title = mode.kind === 'nstp' ? 'Mark NSTP' : mode.kind === 'add' ? 'Add requirement' : 'Edit requirement';
  const submitLabel = mode.kind === 'nstp' ? `Mark NSTP${list.fields.length > 1 ? ` · ${list.fields.length} requirements` : ''}` : mode.kind === 'add' ? 'Add requirement' : 'Save changes';

  return (
    <FormSheet title={title} submitLabel={submitLabel} onClose={onClose} onSubmit={submit} submitting={command.isPending} banner={banner ?? (kinds.error ? problemMessage(kinds.error) : undefined)}>
      {mode.kind === 'nstp' && (
        <p className="text-sm text-muted">
          The insurer can’t issue straight through. Record what it needs — the case moves to <span className="font-semibold text-ink">Under review</span> and can be issued once every requirement is closed or waived.
        </p>
      )}
      {list.fields.map((f, i) => (
        <section key={f.id} aria-label={`Requirement ${i + 1}`} className={list.fields.length > 1 ? 'rounded-xl border border-line p-4' : ''}>
          {list.fields.length > 1 && (
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">Requirement {i + 1}</h3>
              <Button variant="ghost" className="h-11 text-danger hover:bg-danger-soft" onClick={() => list.remove(i)} aria-label={`Remove requirement ${i + 1}`}>
                <Trash2 className="size-4" /> Remove
              </Button>
            </div>
          )}
          <RequirementFields
            control={control}
            setValue={setValue}
            index={i}
            kinds={kinds.data ?? []}
            members={members}
            editing={editing ? { raisedOn: editing.raisedOn, kindLabel: editing.kindLabel } : undefined}
          />
        </section>
      ))}
      {mode.kind === 'nstp' && (
        <Button variant="secondary" size="lg" onClick={() => list.append(blankRequirement())} className="self-start">
          <Plus className="size-4" /> Add another requirement
        </Button>
      )}
    </FormSheet>
  );
}
