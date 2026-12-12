import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Ellipsis } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { SelectField } from '../../ui/SelectField';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useDeleteDraft, useWithdrawCase, useWithdrawReasons } from './api';
import type { CaseAutosave } from './autosave';
import type { CaseDetail } from './types';

const WITHDRAWABLE = ['PROPOSAL_IN_PROGRESS', 'PROPOSAL_SUBMITTED', 'UNDER_REVIEW'];

/** Where to go once the case is closed: its lead, else Today. */
const leadPath = (detail: CaseDetail) => (detail.leadId ? `/leads/${detail.leadId}` : '/');

/** "More" on a case: withdraw it, or delete a draft that was never submitted. Renders nothing when neither applies. */
export function CaseActions({ detail, engine }: { detail: CaseDetail; engine: CaseAutosave | null }) {
  const { can } = useAuth();
  const [open, setOpen] = useState<'withdraw' | 'delete' | null>(null);
  const canWithdraw = can(PERMS.caseSubmit) && WITHDRAWABLE.includes(detail.stage);
  const everSubmitted = detail.history.some((h) => h.toStage === 'PROPOSAL_SUBMITTED');
  const canDelete = can(PERMS.caseCreate) && detail.stage === 'PROPOSAL_IN_PROGRESS' && !everSubmitted;
  if (!canWithdraw && !canDelete) return null;

  return (
    <>
      <Menu>
        <MenuButton className="grid size-11 shrink-0 place-items-center rounded-lg border border-line hover:bg-rail" aria-label="More actions">
          <Ellipsis className="size-5" />
        </MenuButton>
        <MenuItems anchor={{ to: 'bottom end', gap: 8 }} className="z-50 w-56 rounded-xl border border-line bg-canvas py-1  outline-none">
          {canWithdraw && (
            <MenuItem>
              <button type="button" onClick={() => setOpen('withdraw')} className="block w-full px-4 py-3 text-left text-[15px] data-focus:bg-rail">
                Withdraw proposal
              </button>
            </MenuItem>
          )}
          {canDelete && (
            <MenuItem>
              <button type="button" onClick={() => setOpen('delete')} className="block w-full px-4 py-3 text-left text-[15px] text-danger data-focus:bg-rail">
                Delete draft
              </button>
            </MenuItem>
          )}
        </MenuItems>
      </Menu>
      {open === 'withdraw' && <WithdrawSheet detail={detail} engine={engine} onClose={() => setOpen(null)} />}
      <DeleteDraftDialog open={open === 'delete'} detail={detail} engine={engine} onClose={() => setOpen(null)} />
    </>
  );
}

function WithdrawSheet({ detail, engine, onClose }: { detail: CaseDetail; engine: CaseAutosave | null; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const withdraw = useWithdrawCase(detail.id);
  const reasons = useWithdrawReasons(true);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, clearErrors, formState } = useForm<{ reasonCode: string; note: string }>({ defaultValues: { reasonCode: '', note: '' } });
  const reason = useWatch({ control, name: 'reasonCode' });
  // OTHER needs a note in every reason list.
  const noteRequired = reason === 'OTHER';

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    clearErrors();
    // Let any save in flight land first, so the version sent is the current one.
    await engine?.flush();
    try {
      await withdraw.mutateAsync({ reasonCode: v.reasonCode, note: v.note.trim() || undefined, version: engine?.currentVersion() ?? detail.version });
      engine?.discard();
      toast(`Proposal ${detail.caseReference} withdrawn`);
      onClose();
      navigate(leadPath(detail), { replace: true });
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'NOTE_REQUIRED') setError('note', { type: 'server', message: problemMessage(e) });
      else if (e instanceof ApiProblem && e.code === 'INVALID_REASON') setError('reasonCode', { type: 'server', message: problemMessage(e) });
      else {
        if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') await engine?.refresh();
        setBanner(problemMessage(e));
      }
    }
  });

  return (
    <FormSheet title="Withdraw proposal" submitLabel="Withdraw" danger onClose={onClose} onSubmit={submit} submitting={withdraw.isPending} banner={banner ?? (reasons.error ? problemMessage(reasons.error) : undefined)}>
      <p className="text-sm text-muted">
        {detail.caseReference} with {detail.insurerName} closes and can’t be reopened. The lead keeps its other proposals.
      </p>
      <SelectField
        control={control}
        name="reasonCode"
        label="Reason"
        options={(reasons.data ?? []).map((r) => ({ value: r.value, label: r.label }))}
        placeholder={reasons.isLoading ? 'Loading…' : 'Choose a reason'}
        rules={{ required: 'Choose why the proposal is withdrawn' }}
      />
      <Field label={noteRequired ? 'Note' : 'Note (optional)'} htmlFor="withdraw-note" required={noteRequired} error={formState.errors.note?.message}>
        <TextArea
          id="withdraw-note"
          placeholder="Explain why the proposal was withdrawn"
          invalid={!!formState.errors.note}
          maxLength={1000}
          {...register('note', { validate: (v) => !noteRequired || !!v.trim() || 'Add a note for “Other”' })}
        />
      </Field>
    </FormSheet>
  );
}

function DeleteDraftDialog({ open, detail, engine, onClose }: { open: boolean; detail: CaseDetail; engine: CaseAutosave | null; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const del = useDeleteDraft(detail.id);
  const [error, setError] = useState<string>();

  const confirm = async () => {
    setError(undefined);
    await engine?.flush();
    try {
      await del.mutateAsync({ version: engine?.currentVersion() ?? detail.version, leadId: detail.leadId });
      engine?.discard();
      toast('Draft deleted');
      onClose();
      navigate(leadPath(detail), { replace: true });
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') await engine?.refresh();
      setError(problemMessage(e));
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title="Delete this draft?"
      actions={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Keep draft
          </Button>
          <Button variant="danger" size="lg" loading={del.isPending} onClick={confirm}>
            Delete draft
          </Button>
        </>
      }
    >
      {detail.caseReference} and everything entered in it will be removed. This can’t be undone.
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
    </ConfirmDialog>
  );
}
