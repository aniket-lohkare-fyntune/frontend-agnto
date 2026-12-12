import { Landmark, Pencil, Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { INSURER_CATEGORY, MASTER_STATUS, optionsOf, type InsurerCategory, type MasterStatus } from '../../lib/enums';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { RadioCards } from '../../ui/RadioCards';
import { SelectField } from '../../ui/SelectField';
import { PageSpinner } from '../../ui/Spinner';
import { TextInput, controlClass } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { Facts } from '../../ui/Facts';
import { FormSheet } from '../../ui/FormSheet';
import { Sheet } from '../../ui/Sheet';
import { InsurerProducts } from './InsurerProducts';
import { InsurerAliases } from './InsurerAliases';
import { useCreateInsurer, useInsurers, useOpenProductNameCount, useUpdateInsurer, type Insurer } from './api';
import { ProductNamesQueue } from './ProductNames';

/**
 * The insurer master that every tenant appoints agencies and POS from, and (for product managers) the review queue of
 * product names tenants typed that the catalogue lacks. The tab is in the URL (`?tab=names`).
 */
export function InsurersPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const canProducts = can(PERMS.productManage);
  const openNames = useOpenProductNameCount(canProducts);
  const tab = canProducts && params.get('tab') === 'names' ? 'names' : 'insurers';
  const tabs = canProducts ? (
    <div className="mb-3 border-b border-line">
      <FilterChips
        label="Insurer pages"
        variant="underline"
        value={tab}
        onChange={(v) =>
          setParams(v === 'names' ? { tab: 'names' } : {})
        }
        options={[
          { value: 'insurers', label: 'Insurers' },
          { value: 'names', label: 'Unknown product names', count: openNames.data, tone: 'warn' },
        ]}
      />
    </div>
  ) : null;
  return tab === 'names' ? (
    <>
      <PageHeader title="Unknown product names" subtitle="Names agents typed that match no catalogue product. Link, create or dismiss them." />
      {tabs}
      <ProductNamesQueue />
    </>
  ) : (
    <InsurerDirectory tabs={tabs} />
  );
}

function InsurerDirectory({ tabs }: { tabs: ReactNode }) {
  const { can } = useAuth();
  const insurers = useInsurers();
  const [category, setCategory] = useState<InsurerCategory>();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const canManage = can(PERMS.insurerManage);
  const canProducts = can(PERMS.productManage);

  const all = insurers.data ?? [];
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((i) => (!category || i.category === category) && (!needle || i.name.toLowerCase().includes(needle) || i.code.toLowerCase().includes(needle)));
  }, [all, category, q]);
  const opened = openId ? all.find((i) => i.id === openId) : undefined;
  const count = (c: InsurerCategory) => all.filter((i) => i.category === c).length;

  return (
    <>
      <PageHeader
        title="Insurers"
        subtitle="Shared by every tenant. Retired insurers stay on existing appointments."
        actions={
          canManage && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add insurer
            </Button>
          )
        }
      />
      {tabs}
      <div className="flex flex-col gap-3 pb-3">
        <label className="relative">
          <span className="sr-only">Search insurers</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" className={controlClass(false, 'h-12 pl-9 md:h-11')} />
        </label>
        <FilterChips
          label="Category"
          value={category}
          onChange={setCategory}
          options={[
            { value: undefined, label: `All ${all.length || ''}`.trim() },
            ...(Object.keys(INSURER_CATEGORY) as InsurerCategory[]).map((c) => ({ value: c, label: count(c) ? `${INSURER_CATEGORY[c]} ${count(c)}` : INSURER_CATEGORY[c] })),
          ]}
        />
      </div>

      {insurers.isLoading ? (
        <PageSpinner />
      ) : insurers.error ? (
        <Alert>{problemMessage(insurers.error)}</Alert>
      ) : list.length === 0 ? (
        <EmptyState icon={Landmark} title={all.length ? 'No insurers match' : 'No insurers yet'}>
          {all.length ? 'Try another search or category.' : 'Add life, general and health insurers so tenants can record their appointments.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                disabled={!canManage && !canProducts}
                onClick={() => setOpenId(i.id)}
                className="flex w-full items-center gap-3 py-3 text-left enabled:hover:bg-rail/60 md:px-2"
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${i.status === 'INACTIVE' ? 'text-muted' : ''}`}>{i.name}</span>
                  <span className="block truncate text-sm text-muted">{i.code}</span>
                </span>
                {i.status === 'INACTIVE' && <Badge>Retired</Badge>}
                <Badge tone="brand">{INSURER_CATEGORY[i.category]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding && <InsurerForm onClose={() => setAdding(false)} />}
      {opened && <InsurerSheet insurer={opened} canManage={canManage} canProducts={canProducts} onClose={() => setOpenId(undefined)} />}
    </>
  );
}

/** One insurer: its facts, an edit action and its products. */
function InsurerSheet({ insurer, canManage, canProducts, onClose }: { insurer: Insurer; canManage: boolean; canProducts: boolean; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <Sheet open onClose={onClose} title={insurer.name}>
      <div className="flex flex-col gap-6">
        <Facts
          rows={[
            ['Code', insurer.code],
            ['Category', INSURER_CATEGORY[insurer.category]],
            ['Status', MASTER_STATUS[insurer.status] ?? insurer.status],
          ]}
        />
        {canManage && (
          <div>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit insurer
            </Button>
          </div>
        )}
        {canManage && <InsurerAliases key={insurer.id} insurer={insurer} />}
        {canProducts && (
          <div className="border-t border-line pt-5">
            <InsurerProducts insurer={insurer} />
          </div>
        )}
      </div>
      {editing && <InsurerForm insurer={insurer} onClose={() => setEditing(false)} />}
    </Sheet>
  );
}

interface Values {
  code: string;
  name: string;
  category: InsurerCategory;
  status: MasterStatus;
}

function InsurerForm({ insurer, onClose }: { insurer?: Insurer; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateInsurer();
  const update = useUpdateInsurer();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: insurer ?? { category: 'GENERAL', status: 'ACTIVE' },
  });
  const { errors } = formState;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      if (insurer) {
        await update.mutateAsync({ id: insurer.id, name: v.name.trim(), status: v.status });
        toast(`${v.name.trim()} saved`);
      } else {
        await create.mutateAsync({ code: v.code.trim(), name: v.name.trim(), category: v.category });
        toast(`${v.name.trim()} added`);
      }
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet
      title={insurer ? insurer.name : 'Add an insurer'}
      submitLabel={insurer ? 'Save changes' : 'Add insurer'}
      onClose={onClose}
      onSubmit={submit}
      submitting={create.isPending || update.isPending}
      banner={banner}
    >
      <Field label="Name" htmlFor="name" required error={errors.name?.message}>
        <TextInput id="name" autoCapitalize="words" invalid={!!errors.name} {...register('name', { required: 'Enter the insurer’s name', maxLength: 200 })} />
      </Field>
      {insurer ? (
        <>
          <dl className="grid grid-cols-2 gap-4 rounded-xl bg-rail p-4">
            <div>
              <dt className="text-[13px] text-muted">Code</dt>
              <dd className="font-medium">{insurer.code}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Category</dt>
              <dd className="font-medium">{INSURER_CATEGORY[insurer.category]}</dd>
            </div>
          </dl>
          <SelectField
            control={control}
            name="status"
            label="Status"
            rules={{ required: true }}
            options={optionsOf(MASTER_STATUS)}
            hint="Inactive insurers can’t be picked for new appointments. Existing ones keep them."
          />
        </>
      ) : (
        <>
          <Field label="Code" htmlFor="code" required error={errors.code?.message} hint="Short and permanent, for example HDFC-LIFE">
            <TextInput
              id="code"
              autoCapitalize="characters"
              spellCheck={false}
              invalid={!!errors.code}
              {...register('code', {
                required: 'Enter a code',
                maxLength: { value: 30, message: 'At most 30 characters' },
                pattern: { value: /^[A-Za-z0-9][A-Za-z0-9_-]*$/, message: 'Letters, digits, - and _ only' },
              })}
            />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium">Category</p>
            <RadioCards control={control} name="category" label="Category" cols={3} options={optionsOf(INSURER_CATEGORY)} />
            <p className="mt-1.5 text-[13px] text-muted">Can’t be changed later.</p>
          </div>
        </>
      )}
    </FormSheet>
  );
}
