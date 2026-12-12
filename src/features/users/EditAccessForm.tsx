import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '../../ui/Button';
import { ComboField } from '../../ui/ComboField';
import { useToast } from '../../ui/Toast';
import { accessFailed, useChangeManager, useReplaceUserRoles } from '../access/api';
import { RoleChecklist } from '../access/RoleChecklist';
import { FormSheet } from '../../ui/FormSheet';
import { searchUsers, useUser, type User } from './api';

interface Values {
  roleCodes: string[];
  managerId: string;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((c) => b.includes(c));

/** Changes someone's roles and who they report to; only the parts that changed are saved. */
export function EditAccessForm({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const managerName = useUser(user.managerId).data?.fullName;
  const toast = useToast();
  const replaceRoles = useReplaceUserRoles(user.id);
  const changeManager = useChangeManager(user.id);
  const [banner, setBanner] = useState<string>();
  // Remounts the picker when the manager is cleared, so it drops the name it shows.
  const [pickerKey, setPickerKey] = useState(0);
  const { control, handleSubmit, setError, setValue, watch } = useForm<Values>({
    defaultValues: { roleCodes: user.roles ?? [], managerId: user.managerId ?? '' },
  });
  const managerId = watch('managerId');

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    const rolesChanged = !sameSet(v.roleCodes, user.roles ?? []);
    const managerChanged = (v.managerId || undefined) !== user.managerId;
    if (v.managerId === user.id) {
      setError('managerId', { message: 'Someone can’t report to themselves' });
      return;
    }
    if (!rolesChanged && !managerChanged) {
      onClose();
      return;
    }
    try {
      if (rolesChanged) await replaceRoles.mutateAsync(v.roleCodes);
      if (managerChanged) await changeManager.mutateAsync(v.managerId || null);
      toast(`${user.fullName}’s access updated`);
      onSaved();
    } catch (e) {
      setBanner(accessFailed(e, setError));
    }
  });

  return (
    <FormSheet
      title={`Access for ${user.fullName}`}
      submitLabel="Save access"
      onClose={onClose}
      onSubmit={submit}
      submitting={replaceRoles.isPending || changeManager.isPending}
      banner={banner}
    >
      <RoleChecklist control={control} name="roleCodes" held={user.roles} />
      <div>
        <ComboField
          // Also remount once the current manager's name arrives, so the picker shows it.
          key={`${pickerKey}-${managerName ?? ''}`}
          control={control}
          name="managerId"
          label="Reports to"
          queryKey="managers"
          search={(q) => searchUsers(q).then((os) => os.filter((o) => o.value !== user.id))}
          placeholder="Search by name"
          initialLabel={managerId === user.managerId ? managerName : undefined}
          hint="Their manager sees their records when the manager’s role covers their team"
        />
        {managerId && (
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => {
              setValue('managerId', '');
              setPickerKey((k) => k + 1);
            }}
          >
            No manager (top level)
          </Button>
        )}
      </div>
    </FormSheet>
  );
}
