import { BriefcaseBusiness, Clock3, KeyRound, LogOut, Mail, Pencil, Phone } from 'lucide-react';
import { useState } from 'react';
import { useAuth, useMe } from '../../lib/auth';
import { dateTime } from '../../lib/format';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { PageHeader } from '../../ui/PageHeader';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { ChangePasswordForm } from '../auth/ChangePasswordForm';
import { EditProfileForm } from './EditProfileForm';

export function MePage() {
  const me = useMe();
  const { reload, signOut } = useAuth();
  const toast = useToast();
  const [changing, setChanging] = useState(false);
  const [editing, setEditing] = useState(false);
  const   u = me.user;

  return (
    <>
      <PageHeader title="My account" subtitle="Manage your profile and account security." />

      <section className="flex flex-col gap-5 rounded-2xl border border-line bg-canvas p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Avatar name={u.fullName} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold">{u.fullName}</p>
            <p className="mt-1 truncate text-sm text-muted">{me.tenantName}</p>
            {u.roles?.length ? <p className="mt-2 truncate text-xs text-muted">{u.roles.join(' · ')}</p> : null}
          </div>
        </div>
        <Button variant="secondary" size="lg" onClick={() => setEditing(true)} className="w-full sm:w-auto">
          <Pencil className="size-4" /> Edit profile
        </Button>
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-canvas p-5 sm:p-6">
        <h2 className="font-semibold">Profile details</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            { label: 'Email', value: u.email, icon: Mail },
            { label: 'Mobile', value: u.mobile, icon: Phone },
            { label: 'Employee code', value: u.employeeCode, icon: BriefcaseBusiness },
            { label: 'Last signed in', value: u.lastLoginAt ? dateTime(u.lastLoginAt) : 'Never', icon: Clock3 },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex min-w-0 items-start gap-3 rounded-xl bg-rail/50 p-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-canvas text-muted">
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 pt-0.5">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 wrap-break-word font-medium">{value || '—'}</dd>
              </div>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-4 flex flex-col gap-4 rounded-2xl border border-line bg-canvas p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-semibold">Account security</h2>
            <p className="mt-1 text-sm text-muted">Update your password to keep your account secure.</p>
          </div>
        </div>
        <Button variant="secondary" size="lg" onClick={() => setChanging(true)} className="w-full sm:w-auto">
          Change password
        </Button>
      </section>

      <div className="mt-4 flex justify-end">
        <Button variant="ghost" size="lg" onClick={signOut} className="text-danger hover:bg-danger-soft">
          <LogOut className="size-4" /> Sign out
        </Button>
      </div>

      <Sheet open={changing} onClose={() => setChanging(false)} title="Change password">
        <ChangePasswordForm
          requireCurrent={me.user.hasPassword}
          onDone={() => {
            toast('Password changed');
            setChanging(false);
          }}
        />
      </Sheet>

      {editing && (
        <EditProfileForm
          user={{ employeeCode: u.employeeCode, fullName: u.fullName, email: u.email, mobile: u.mobile }}
          userId={u.id}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            await reload();
            toast('Profile updated');
            setEditing(false);
          }}
        />
      )}
    </>
  );
}
