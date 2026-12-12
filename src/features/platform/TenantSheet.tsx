import { issuedCodes } from '../entities/appointment';
import { useEffect, useRef, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { ENTITY_TYPE, PRODUCT, TENANT_FEATURE, TENANT_STATUS, TENANT_TYPE, type TenantFeature, type TenantStatus } from '../../lib/enums';
import { date } from '../../lib/format';
import { formatAddress } from '../../lib/geo';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { LogoPicker } from '../../ui/LogoPicker';
import { Sheet } from '../../ui/Sheet';
import { Spinner } from '../../ui/Spinner';
import { Switch } from '../../ui/Switch';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { Network } from 'lucide-react';
import {
  useChangeTenantLogo,
  useReactivateTenant,
  useRemoveTenantLogo,
  useResendInvitation,
  useSuspendTenant,
  useTenantEntities,
  useTenantFeatures,
  useUpdateFeatures,
  type Tenant,
} from './api';
import { TenantAddressForm } from './TenantAddressForm';

export const tenantTone = (s: TenantStatus) =>
  s === 'ACTIVE' ? 'success' : s === 'PENDING_ACTIVATION' ? 'brand' : s === 'SUSPENDED' ? 'warn' : 'neutral';

/** One tenant: who to contact, its lifecycle actions, logo, sign-in options and (read-only) business entities. */
export function TenantSheet({ tenant, startSuspending = false, onClose }: { tenant: Tenant; startSuspending?: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const resend = useResendInvitation();
  const suspend = useSuspendTenant();
  const reactivate = useReactivateTenant();
  const reasonFieldRef = useRef<HTMLDivElement>(null);
  const [suspending, setSuspending] = useState(startSuspending);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const canManage = can(PERMS.tenantManage);
  const changeLogo = useChangeTenantLogo();
  const removeLogo = useRemoveTenantLogo();
  // The sheet holds a snapshot of the tenant; track the logo locally so changes show at once.
  const [logoUrl, setLogoUrl] = useState(tenant.logoUrl);
  const [address, setAddress] = useState(tenant.address);
  const [editingAddress, setEditingAddress] = useState(false);

  const fail = (e: unknown) => toast(problemMessage(e), 'error');

  useEffect(() => {
    if (suspending) {
      requestAnimationFrame(() => {
        reasonFieldRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    }
  }, [suspending]);

  const onResend = () =>
    resend.mutate(tenant.id, {
      onSuccess: (r) =>
        toast(r.invitationSent ? `New link sent to ${tenant.contactEmail}` : 'Link created, but the email could not be sent. Try again shortly.', r.invitationSent ? 'success' : 'error'),
      onError: fail,
    });

  const onSuspend = () => {
    const trimmedReason = reason.trim();
    if (trimmedReason.replace(/\s/g, '').length < 10) {
      setReasonError('Reason must contain at least 10 non-space characters.');
      reasonInput.current?.focus();
      return;
    }
    suspend.mutate(
      { id: tenant.id, reason: trimmedReason },
      {
        onSuccess: () => {
          toast(`${tenant.legalName} suspended`);
          onClose();
        },
        onError: fail,
      },
    );
  };

  const onReactivate = () =>
    reactivate.mutate(tenant.id, {
      onSuccess: () => {
        toast(`${tenant.legalName} reactivated`);
        onClose();
      },
      onError: fail,
    });

  const footer = (() => {
    if (tenant.status === 'PENDING_ACTIVATION' && can(PERMS.tenantOnboard)) {
      return (
        <Button size="lg" loading={resend.isPending} onClick={onResend}>
          Resend activation link
        </Button>
      );
    }
    if (tenant.status === 'ACTIVE' && canManage) {
      return suspending ? (
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1 md:flex-none" onClick={() => {
            setSuspending(false);
            setReasonError(undefined);
          }}>
            Keep active
          </Button>
          <Button variant="danger" size="lg" className="flex-2 md:ml-auto md:flex-none" loading={suspend.isPending} onClick={onSuspend}>
            Suspend tenant
          </Button>
        </div>
      ) : (
        <Button variant="danger" size="lg" onClick={() => setSuspending(true)}>
          Suspend
        </Button>
      );
    }
    if (tenant.status === 'SUSPENDED' && canManage) {
      return (
        <Button size="lg" loading={reactivate.isPending} onClick={onReactivate}>
          Reactivate
        </Button>
      );
    }
    return null;
  })();

  return (
    <Sheet open onClose={onClose} title={tenant.legalName} footer={footer}>
      <div className="flex items-center gap-4">
        {logoUrl ? (
          <img src={logoUrl} alt="" className="size-14 shrink-0 rounded-full border border-line bg-white object-contain p-1" />
        ) : (
          <Avatar name={tenant.legalName} size="lg" bordered />
        )}
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{tenant.legalName}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone={tenantTone(tenant.status)}>{TENANT_STATUS[tenant.status]}</Badge>
            <Badge>{PRODUCT[tenant.product]}</Badge>
          </div>
        </div>
      </div>

      {tenant.status === 'PENDING_ACTIVATION' && (
        <div className="mt-5">
          <Alert tone="info">
            {tenant.contactName ?? 'The contact'} hasn’t activated yet. Links expire after 72 hours; resending replaces the old one.
          </Alert>
        </div>
      )}

      {suspending && (
        <div ref={reasonFieldRef} className="mt-5 rounded-xl border border-danger/30 bg-danger-soft/40 p-4">
          <p className="text-sm">Everyone at {tenant.legalName} is signed out on their next request and can’t sign in until you reactivate.</p>
          <Field label="Reason" htmlFor="reason" required error={reasonError} hint="Enter at least 10 non-space characters." feedbackId="reason-feedback" className="mt-3">
            <TextArea
              ref={reasonInput}
              id="reason"
              value={reason}
              maxLength={500}
              invalid={!!reasonError}
              aria-describedby="reason-feedback"
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(undefined);
              }}
              placeholder="For example: subscription unpaid since 1 Oct"
            />
          </Field>
        </div>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-4">
        {[
          ['Code', tenant.code],
          ['Type', TENANT_TYPE[tenant.type]],
          ['Contact', tenant.contactName],
          ['Contact email', tenant.contactEmail],
          ['Contact mobile', tenant.contactMobile],
          ['Onboarded', date(tenant.createdAt)],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[13px] text-muted">{k}</dt>
            <dd className="truncate font-medium">{v || '—'}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Registered address</h2>
          {canManage && (
            <Button variant="secondary" onClick={() => setEditingAddress(true)}>
              {address ? 'Change' : 'Add'}
            </Button>
          )}
        </div>
        <p className={address ? '' : 'text-muted'}>{formatAddress(address) ?? 'Not recorded yet'}</p>
      </section>
      {editingAddress && (
        <TenantAddressForm
          tenant={{ ...tenant, address }}
          onClose={() => setEditingAddress(false)}
          onSaved={(t) => {
            setAddress(t.address);
            setEditingAddress(false);
            toast('Address saved');
          }}
        />
      )}

      <section className="mt-8">
        <h2 className="mb-3 font-semibold">Logo</h2>
        <LogoPicker
          url={logoUrl}
          disabled={!canManage}
          busy={changeLogo.isPending || removeLogo.isPending}
          onPick={(file) =>
            changeLogo.mutate(
              { id: tenant.id, file },
              {
                onSuccess: (t) => {
                  setLogoUrl(t.logoUrl);
                  toast('Logo updated');
                },
                onError: fail,
              },
            )
          }
          onRemove={() =>
            removeLogo.mutate(tenant.id, {
              onSuccess: () => {
                setLogoUrl(undefined);
                toast('Logo removed');
              },
              onError: fail,
            })
          }
        />
      </section>

      <SignInOptions tenantId={tenant.id} editable={canManage} />

      <TenantEntities tenantId={tenant.id} />
    </Sheet>
  );
}

function SignInOptions({ tenantId, editable }: { tenantId: string; editable: boolean }) {
  const toast = useToast();
  const features = useTenantFeatures(tenantId);
  const update = useUpdateFeatures();

  const toggle = (feature: TenantFeature, on: boolean) =>
    update.mutate(
      { id: tenantId, features: { [feature]: on } },
      {
        onSuccess: () => {
          features.refetch();
          toast(`${TENANT_FEATURE[feature].label} turned ${on ? 'on' : 'off'}`);
        },
        onError: (e) => toast(problemMessage(e), 'error'),
      },
    );

  return (
    <section className="mt-8">
      <h2 className="font-semibold">Sign-in options</h2>
      <p className="text-sm text-muted">Password sign-in is always on. Changes reach every server within about 30 seconds.</p>
      {features.isLoading ? (
        <div className="py-6">
          <Spinner className="size-5" />
        </div>
      ) : features.error ? (
        <div className="mt-3">
          <Alert>{problemMessage(features.error)}</Alert>
        </div>
      ) : (
        <div className="mt-1 divide-y divide-line">
          {(Object.keys(TENANT_FEATURE) as TenantFeature[]).map((f) => (
            <Switch
              key={f}
              label={TENANT_FEATURE[f].label}
              hint={TENANT_FEATURE[f].hint}
              checked={!!features.data?.[f]}
              disabled={!editable || update.isPending}
              onChange={(on) => toggle(f, on)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** What the tenant sells through. Read-only: the tenant maintains these itself. */
function TenantEntities({ tenantId }: { tenantId: string }) {
  const entities = useTenantEntities(tenantId);
  const list = entities.data?.pages.flatMap((p) => p.content) ?? [];

  return (
    <section className="mt-8">
      <h2 className="font-semibold">Business entities</h2>
      <p className="text-sm text-muted">Agencies, POS and partners this tenant has recorded. Only the tenant can change them.</p>
      {entities.isLoading ? (
        <div className="py-6">
          <Spinner className="size-5" />
        </div>
      ) : entities.error ? (
        <div className="mt-3">
          <Alert>{problemMessage(entities.error)}</Alert>
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={Network} title="No entities yet" />
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {list.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-3">
              <span className="grid h-9 w-14 shrink-0 place-items-center rounded-lg bg-brand-soft text-xs font-bold text-brand-strong">
                {ENTITY_TYPE[e.type] ?? e.type}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${e.status === 'INACTIVE' ? 'text-muted' : ''}`}>{e.name}</span>
                <span className="block truncate text-sm text-muted">
                  {issuedCodes(e)}
                  {e.licenceNumber ? ` · Licence ${e.licenceNumber}` : ''}
                </span>
              </span>
              {e.status === 'INACTIVE' && <Badge>Inactive</Badge>}
            </li>
          ))}
        </ul>
      )}
      {entities.hasNextPage && (
        <div className="flex justify-center pt-3">
          <Button variant="secondary" onClick={() => entities.fetchNextPage()} loading={entities.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      )}
    </section>
  );
}
