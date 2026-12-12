import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { PageSpinner } from '../../ui/Spinner';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useInsurerAliases, useSetInsurerAliases, type Insurer } from './api';

/** Alias endpoints require insurer:manage, including read access. */
export function InsurerAliases({ insurer }: { insurer: Insurer }) {
  const aliases = useInsurerAliases(insurer.id);
  const [editing, setEditing] = useState(false);

  return (
    <section aria-labelledby="insurer-aliases" className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="insurer-aliases" className="text-lg font-medium">Aliases</h3>
          <p className="text-sm text-muted">Other names used to identify this insurer on policy documents.</p>
        </div>
        <Button variant="secondary" disabled={!aliases.data || aliases.isError || aliases.isFetching} onClick={() => setEditing(true)}>
          <Pencil className="size-4" /> Edit aliases
        </Button>
      </div>
      {aliases.isLoading ? <PageSpinner /> : aliases.isError ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(aliases.error)}</Alert>
          <Button variant="secondary" onClick={() => void aliases.refetch()}>Try again</Button>
        </div>
      ) : aliases.data?.length ? (
        <ul className="divide-y divide-line">
          {aliases.data.map((name) => <li key={name} className="py-2 text-sm break-words">{name}</li>)}
        </ul>
      ) : <p className="text-sm text-muted">No aliases yet. Add an alternate name to help identify policy documents.</p>}
      {editing && aliases.data && <AliasForm insurer={insurer} names={aliases.data} onClose={() => setEditing(false)} />}
    </section>
  );
}

function AliasForm({ insurer, names, onClose }: { insurer: Insurer; names: string[]; onClose: () => void }) {
  const save = useSetInsurerAliases(insurer.id);
  const toast = useToast();
  const [banner, setBanner] = useState<string>();
  const [discarding, setDiscarding] = useState(false);
  const { register, handleSubmit, formState: { errors, isDirty, isSubmitting } } = useForm({ defaultValues: { names: names.join('\n') } });
  const close = () => {
    if (isSubmitting) return;
    if (isDirty) setDiscarding(true);
    else onClose();
  };
  const submit = handleSubmit(async (values) => {
    if (isSubmitting) return;
    setBanner(undefined);
    try {
      await save.mutateAsync(values.names.split('\n').map((name) => name.trim()).filter(Boolean));
      toast('Aliases saved');
      onClose();
    } catch (error) {
      setBanner(problemMessage(error));
    }
  });

  return (
    <>
      <FormSheet title={`Aliases · ${insurer.name}`} submitLabel="Save aliases" onClose={close} onSubmit={submit} submitting={isSubmitting} submitDisabled={isSubmitting} banner={banner}>
        <Field label="Alias names" htmlFor="alias-names" error={errors.names?.message}>
          <TextArea
            id="alias-names"
            rows={10}
            className="resize-none"
            disabled={isSubmitting}
            invalid={!!errors.names}
            aria-describedby="alias-names-help alias-names-error"
            {...register('names', {
              validate: (value) => {
                const entries = value.split('\n').map((name) => name.trim()).filter(Boolean);
                if (entries.length > 100) return 'Enter at most 100 aliases.';
                if (entries.some((name) => name.length > 200)) return 'Each alias must be at most 200 characters.';
                return true;
              },
            })}
          />
        </Field>
        <p id="alias-names-help" className="text-sm text-muted">Enter one name per line, up to 100 names of 200 characters each. Leave blank to remove all aliases.</p>
        <span id="alias-names-error" className="sr-only">{errors.names?.message}</span>
      </FormSheet>
      <ConfirmDialog
        open={discarding}
        title="Discard alias changes?"
        onClose={() => setDiscarding(false)}
        actions={<>
          <Button variant="secondary" onClick={() => setDiscarding(false)}>Keep editing</Button>
          <Button variant="danger" onClick={onClose}>Discard changes</Button>
        </>}
      >Your changes haven’t been saved.</ConfirmDialog>
    </>
  );
}
