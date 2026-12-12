import { ArrowDown, ArrowUp, FileText, GitMerge, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB, LOB_GROUP, LOB_INFO, lobsByGroup, type Lob } from '../../lib/enums';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { RowActions } from '../../ui/RowActions';
import { DateField, todayIso } from '../../ui/DateField';
import { EmptyState } from '../../ui/EmptyState';
import { Facts } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { SearchSelect, SearchSelectField, type SearchOption } from '../../ui/SearchSelect';
import { SearchInput } from '../../ui/SearchInput';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { Switch } from '../../ui/Switch';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import {
  useAddProductAlias,
  useMergeProduct,
  useProductAliases,
  useRemoveProductAlias,
  type ProductMergeResult,
  useChangeProductStatus,
  useChangeVariantStatus,
  useCreateProduct,
  useDeleteVersion,
  useInsuranceProduct,
  useInsurerProducts,
  useProductServicingRule,
  useRemoveProductServicingRule,
  useSaveProductServicingRule,
  useSaveVariant,
  useSaveVersion,
  useSetPlanTypes,
  useUpdateProduct,
  type Insurer,
  type InsuranceProduct,
  type ProductVariant,
  type ProductVersion,
} from './api';
import { RuleSourceBadge, ServicingRuleFacts, ServicingRuleSheet } from './ServicingRuleForm';
import { DidYouMean, useSimilarFor } from './SimilarProducts';

// ISO dates parse as UTC midnight, so format them in UTC to show the same calendar day everywhere.
const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const day = (iso: string) => dayFmt.format(new Date(iso));

const period = (v: ProductVersion) => (v.withdrawnOn ? `${day(v.effectiveOn)} – ${day(v.withdrawnOn)}` : `Filed ${day(v.effectiveOn)}`);

function versionBadge(v: ProductVersion) {
  if (v.current) return <Badge tone="success">Current</Badge>;
  if (v.effectiveOn > todayIso()) return <Badge tone="brand">Upcoming</Badge>;
  return <Badge>Older</Badge>;
}

const statusBadge = (p: InsuranceProduct) =>
  p.status === 'MERGED' ? <Badge>Merged</Badge> : p.status === 'WITHDRAWN' ? <Badge>Withdrawn</Badge> : <Badge tone="success">On sale</Badge>;

/** The UINs a product is known by, for a list line: the first one and how many more; "No UIN" when it has none. */
function uinLine(p: InsuranceProduct) {
  const uins = [...new Set((p.versions ?? (p.currentVersion ? [p.currentVersion] : [])).map((v) => v.uin))];
  return uins.length === 0 ? 'No UIN' : uins.length === 1 ? uins[0] : `${uins[0]} +${uins.length - 1}`;
}

/** A long product list shows this many rows until it is searched or "Show all" is pressed. */
const SHOWN = 30;

/** The products section of an insurer: list, add, open, merge. */
export function InsurerProducts({ insurer }: { insurer: Insurer }) {
  const [showMerged, setShowMerged] = useState(false);
  const products = useInsurerProducts(insurer.id, { includeMerged: showMerged });
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [merging, setMerging] = useState<InsuranceProduct>();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const everything = useMemo(() => products.data ?? [], [products.data]);
  const needle = q.trim().toLowerCase();
  const matching = useMemo(
    () => (needle ? everything.filter((p) => p.name.toLowerCase().includes(needle) || (p.versions ?? []).some((v) => v.uin.toLowerCase().includes(needle))) : everything),
    [everything, needle],
  );
  const list = all || needle ? matching : matching.slice(0, SHOWN);
  const nameOf = (id?: string) => everything.find((p) => p.id === id)?.name;

  return (
    <section aria-labelledby="insurer-products" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="insurer-products" className="text-lg font-medium">
            Products
          </h3>
          <p className="text-sm text-muted">What this insurer sells, with the UINs it is known by and its plan types.</p>
        </div>
        <Button variant="secondary" onClick={() => setAdding(true)} className="shrink-0">
          <Plus className="size-4" /> Add product
        </Button>
      </div>
      {(everything.length > 8 || q) && (
        <SearchInput label="Search products" placeholder="Search name or UIN" clearLabel="Clear product search" value={search} onChange={setSearch} onSearch={setQ} />
      )}
      <Switch checked={showMerged} onChange={setShowMerged} label="Show merged products" hint="Merged products are hidden everywhere else." />

      {products.isLoading ? (
        <PageSpinner />
      ) : products.error ? (
        <Alert>{problemMessage(products.error)}</Alert>
      ) : matching.length === 0 ? (
        <EmptyState icon={FileText} title={needle ? 'No products match' : 'No products yet'}>
          {needle ? 'Try another name or UIN.' : 'Add the products this insurer sells so agents can propose and book them.'}
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {list.map((p) => (
              <li key={p.id} className="flex items-center">
                <button type="button" onClick={() => setOpenId(p.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left hover:bg-rail/60">
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${p.status !== 'ACTIVE' ? 'text-muted' : ''}`}>{p.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {LOB[p.lob] ?? p.lob} · {p.status === 'MERGED' ? `merged into ${nameOf(p.mergedIntoId) ?? 'another product'}` : uinLine(p)}
                    </span>
                  </span>
                  {statusBadge(p)}
                </button>
                <span className="grid w-12 shrink-0 place-items-center">
                  <RowActions label={p.name} actions={[{ key: 'merge', label: 'Merge into…', icon: GitMerge, onSelect: () => setMerging(p), hidden: p.status === 'MERGED' }]} />
                </span>
              </li>
            ))}
          </ul>
          {!all && !needle && matching.length > SHOWN && (
            <Button variant="secondary" onClick={() => setAll(true)}>
              Show all {matching.length} products
            </Button>
          )}
        </>
      )}

      {adding && <ProductForm insurer={insurer} onClose={() => setAdding(false)} onSaved={(p) => setOpenId(p.id)} />}
      {openId && <ProductSheet productId={openId} insurer={insurer} onClose={() => setOpenId(undefined)} />}
      {merging && <MergeSheet source={merging} insurer={insurer} onClose={() => setMerging(undefined)} />}
    </section>
  );
}

interface ProductValues {
  lob: Lob | '';
  name: string;
  code: string;
  certificateUnderMaster: boolean;
  paymentBeforeSubmit: boolean;
}

/** Adds a product, or edits its name, code and flags (insurer and LOB are fixed once created). */
function ProductForm({ insurer, product, onClose, onSaved }: { insurer: Insurer; product?: InsuranceProduct; onClose: () => void; onSaved?: (p: InsuranceProduct) => void }) {
  const toast = useToast();
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<ProductValues>({
    defaultValues: {
      lob: product?.lob ?? '',
      name: product?.name ?? '',
      code: product?.code ?? '',
      certificateUnderMaster: product?.certificateUnderMaster ?? false,
      paymentBeforeSubmit: product?.paymentBeforeSubmit ?? false,
    },
  });
  const { errors } = formState;
  const [lobChoice, nameText] = useWatch({ control, name: ['lob', 'name'] });
  // "Did you mean…?" while adding: a warning only; the product can still be added.
  const similar = useSimilarFor(product ? undefined : insurer.id, lobChoice || undefined, nameText ?? '');

  // Only the LOBs this insurer's category may sell (lob_insurer_category), grouped as in the LOB picker.
  const lobOptions = useMemo<SearchOption<Lob>[]>(
    () =>
      lobsByGroup((lob) => !!LOB_INFO[lob]?.insurerCategories.includes(insurer.category)).flatMap(([group, lobs]) =>
        lobs.map((lob) => ({ value: lob, label: LOB[lob] ?? lob, group: LOB_GROUP[group] })),
      ),
    [insurer.category],
  );

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    const body = { name: v.name.trim(), code: v.code.trim() || undefined, certificateUnderMaster: v.certificateUnderMaster, paymentBeforeSubmit: v.paymentBeforeSubmit };
    try {
      const saved = product
        ? await update.mutateAsync({ id: product.id, version: product.version, ...body })
        : await create.mutateAsync({ insurerId: insurer.id, lob: v.lob as Lob, ...body });
      toast(`${saved.name} ${product ? 'saved' : 'added'}`);
      onClose();
      onSaved?.(saved);
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'PRODUCT_NAME_TAKEN') setError('name', { type: 'server', message: e.message });
      else if (e instanceof ApiProblem && e.code === 'INSURER_CATEGORY_NOT_ALLOWED') setError('lob', { type: 'server', message: e.message });
      else setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet
      title={product ? `Edit ${product.name}` : `Add a product for ${insurer.name}`}
      submitLabel={product ? 'Save changes' : 'Add product'}
      onClose={onClose}
      onSubmit={submit}
      submitting={create.isPending || update.isPending}
      banner={banner}
    >
      {product ? (
        <Facts cols={2} rows={[['Line of business', LOB[product.lob] ?? product.lob], ['Insurer', insurer.name]]} />
      ) : (
        <SearchSelectField
          control={control}
          name="lob"
          label="Line of business"
          options={lobOptions}
          rules={{ required: 'Choose a line of business' }}
          placeholder="Type to search, for example car"
          hint={`Only lines a ${insurer.category.toLowerCase()} insurer may sell. Can’t be changed later.`}
        />
      )}
      <Field label="Product name" htmlFor="name" required error={errors.name?.message}>
        <TextInput id="name" autoCapitalize="words" invalid={!!errors.name} {...register('name', { required: 'Enter the product name', maxLength: { value: 200, message: 'At most 200 characters' } })} />
      </Field>
      {!product && <DidYouMean items={similar.items} />}
      <Field label="Insurer’s product code" htmlFor="code" error={errors.code?.message} hint="Optional. As the insurer writes it.">
        <TextInput
          id="code"
          autoCapitalize="characters"
          spellCheck={false}
          invalid={!!errors.code}
          {...register('code', {
            maxLength: { value: 50, message: 'At most 50 characters' },
            pattern: { value: /^[A-Za-z0-9][A-Za-z0-9_/-]*$/, message: 'Letters, digits, -, / and _ only' },
          })}
        />
      </Field>
      <div className="divide-y divide-line">
        <Controller
          control={control}
          name="certificateUnderMaster"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={field.onChange}
              label="Certificate under a master policy"
              hint="Each policy is a certificate issued under the insurer’s master policy."
            />
          )}
        />
        <Controller
          control={control}
          name="paymentBeforeSubmit"
          render={({ field }) => (
            <Switch checked={field.value} onChange={field.onChange} label="Payment before submission" hint="The premium must be recorded before a proposal can be submitted." />
          )}
        />
      </div>
    </FormSheet>
  );
}

/** One product: details, withdraw or reactivate, UIN versions, variants and offered plan types. */
function ProductSheet({ productId, insurer, onClose }: { productId: string; insurer: Insurer; onClose: () => void }) {
  const product = useInsuranceProduct(productId);
  const changeStatus = useChangeProductStatus();
  const removeVersion = useDeleteVersion();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState<ProductVersion | 'new' | null>(null);
  const [merging, setMerging] = useState(false);
  const p = product.data;
  const merged = useInsuranceProduct(product.data?.mergedIntoId ?? '', !!product.data?.mergedIntoId);
  const isMerged = p?.status === 'MERGED';

  const toggleStatus = () => {
    if (!p) return;
    const status = p.status === 'ACTIVE' ? 'WITHDRAWN' : 'ACTIVE';
    changeStatus.mutate(
      { id: p.id, status },
      {
        onSuccess: (saved) => toast(status === 'WITHDRAWN' ? `${saved.name} withdrawn` : `${saved.name} is on sale again`),
        onError: (e) => toast(problemMessage(e), 'error'),
      },
    );
  };

  const remove = (v: ProductVersion) => {
    if (!p || !window.confirm(`Remove UIN ${v.uin}? Only do this for a version entered by mistake.`)) return;
    removeVersion.mutate({ productId: p.id, versionId: v.id }, { onSuccess: () => toast(`${v.uin} removed`), onError: (e) => toast(problemMessage(e), 'error') });
  };

  return (
    <Sheet open onClose={onClose} title={p?.name ?? 'Product'}>
      {product.isLoading ? (
        <PageSpinner />
      ) : product.error || !p ? (
        <Alert>{problemMessage(product.error)}</Alert>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            {statusBadge(p)}
            <span className="text-sm text-muted">{insurer.name}</span>
          </div>
          <Facts
            rows={[
              ['Line of business', LOB[p.lob] ?? p.lob],
              ['Product code', p.code],
              ['Known UINs', (p.versions ?? []).length ? (p.versions ?? []).map((v) => v.uin).join(', ') : <span className="text-muted">No UIN</span>],
              ['Certificate under master', p.certificateUnderMaster ? 'Yes' : 'No'],
              ['Payment before submission', p.paymentBeforeSubmit ? 'Yes' : 'No'],
            ]}
          />
          {isMerged && (
            <Alert tone="info">
              Merged into {merged.data?.name ?? 'another product'}. It is hidden from agents and the catalogue; its name is an alias of that product.
            </Alert>
          )}
          {!isMerged && (
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Edit details
              </Button>
              <Button variant={p.status === 'ACTIVE' ? 'secondary' : 'primary'} loading={changeStatus.isPending} onClick={toggleStatus}>
                {p.status === 'ACTIVE' ? 'Withdraw product' : 'Put back on sale'}
              </Button>
              <Button variant="secondary" onClick={() => setMerging(true)}>
                <GitMerge className="size-4" /> Merge into…
              </Button>
            </div>
          )}
          {p.status === 'WITHDRAWN' && <p className="-mt-3 text-sm text-muted">Withdrawn products can’t be picked for new cases. Existing cases keep them.</p>}

          <section aria-labelledby="product-versions" className="flex flex-col gap-3 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="product-versions" className="text-lg font-medium">
                  Known UINs
                </h3>
                <p className="text-sm text-muted">The UINs this product is printed under. They are data: a UIN never decides whether a policy can be booked.</p>
              </div>
              <Button variant="secondary" className="shrink-0" onClick={() => setVersion('new')}>
                <Plus className="size-4" /> Add UIN
              </Button>
            </div>
            {(p.versions ?? []).length === 0 ? (
              <p className="rounded-xl bg-rail p-4 text-sm text-muted">No UIN. The product can still be sold and booked; add a UIN when you know one.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {(p.versions ?? []).map((v) => (
                  <li key={v.id} className="flex items-center gap-2 py-2 pr-1 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{v.uin}</span>
                      <span className="block text-sm text-muted">{period(v)}</span>
                    </span>
                    {versionBadge(v)}
                    <button type="button" onClick={() => setVersion(v)} aria-label={`Edit ${v.uin}`} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink">
                      <Pencil className="size-4" />
                    </button>
                    <button type="button" onClick={() => remove(v)} aria-label={`Remove ${v.uin}`} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!isMerged && (
            <>
              <Variants product={p} />

              <PlanTypes product={p} />

              <ProductAliases product={p} />

              <ProductServicing product={p} />
            </>
          )}
        </div>
      )}
      {editing && p && <ProductForm insurer={insurer} product={p} onClose={() => setEditing(false)} />}
      {merging && p && <MergeSheet source={p} insurer={insurer} onClose={() => setMerging(false)} />}
      {version && p && <VersionForm product={p} version={version === 'new' ? undefined : version} onClose={() => setVersion(null)} />}
    </Sheet>
  );
}

/**
 * The product's variants (e.g. Signature, Edge): add, rename, reorder, withdraw. Optional: a product without variants
 * is sold as it is; with active variants every case must name one before submit and issue.
 */
function Variants({ product }: { product: InsuranceProduct }) {
  const save = useSaveVariant();
  const changeStatus = useChangeVariantStatus();
  const toast = useToast();
  const [editing, setEditing] = useState<ProductVariant | 'new' | null>(null);
  const [moving, setMoving] = useState(false);
  const variants = product.variants ?? [];

  // Renumber 0..n-1 in the new order and save the ones whose position changed.
  const move = async (index: number, delta: -1 | 1) => {
    const order = [...variants];
    const [moved] = order.splice(index, 1);
    order.splice(index + delta, 0, moved);
    setMoving(true);
    try {
      for (const [position, v] of order.entries()) {
        if (v.sortOrder !== position) {
          await save.mutateAsync({ productId: product.id, variantId: v.id, name: v.name, code: v.code, sortOrder: position });
        }
      }
    } catch (e) {
      toast(problemMessage(e), 'error');
    } finally {
      setMoving(false);
    }
  };

  const toggle = (v: ProductVariant) => {
    const status = v.status === 'ACTIVE' ? 'WITHDRAWN' : 'ACTIVE';
    changeStatus.mutate(
      { productId: product.id, variantId: v.id, status },
      {
        onSuccess: () => toast(status === 'WITHDRAWN' ? `${v.name} withdrawn` : `${v.name} is on sale again`),
        onError: (e) => toast(problemMessage(e), 'error'),
      },
    );
  };

  return (
    <section aria-labelledby="product-variants" className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="product-variants" className="text-lg font-medium">
            Variants
          </h3>
          <p className="text-sm text-muted">Optional. Variants share this product’s UIN and plan types.</p>
        </div>
        <Button variant="secondary" className="shrink-0" onClick={() => setEditing('new')}>
          <Plus className="size-4" /> Add variant
        </Button>
      </div>
      {variants.length === 0 ? (
        <p className="rounded-xl bg-rail p-4 text-sm text-muted">No variants. Agents pick the product itself.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {variants.map((v, i) => (
            <li key={v.id} className="flex items-center gap-1 py-2 pr-1 pl-3">
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${v.status === 'WITHDRAWN' ? 'text-muted' : ''}`}>{v.name}</span>
                {v.code && <span className="block truncate text-sm text-muted">{v.code}</span>}
              </span>
              {v.status === 'WITHDRAWN' && <Badge>Withdrawn</Badge>}
              <button
                type="button"
                onClick={() => move(i, -1)}
                disabled={i === 0 || moving}
                aria-label={`Move ${v.name} up`}
                className="grid size-11 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink disabled:opacity-40"
              >
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => move(i, 1)}
                disabled={i === variants.length - 1 || moving}
                aria-label={`Move ${v.name} down`}
                className="grid size-11 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink disabled:opacity-40"
              >
                <ArrowDown className="size-4" />
              </button>
              <button type="button" onClick={() => setEditing(v)} aria-label={`Edit ${v.name}`} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink">
                <Pencil className="size-4" />
              </button>
              <Button variant="secondary" className="ml-1 shrink-0" loading={changeStatus.isPending && changeStatus.variables?.variantId === v.id} onClick={() => toggle(v)}>
                {v.status === 'ACTIVE' ? 'Withdraw' : 'Reactivate'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <VariantForm
          product={product}
          variant={editing === 'new' ? undefined : editing}
          nextOrder={variants.reduce((max, v) => Math.max(max, v.sortOrder + 1), 0)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

interface VariantValues {
  name: string;
  code: string;
}

/** Adds or renames a variant; a new one goes to the end of the list. */
function VariantForm({ product, variant, nextOrder, onClose }: { product: InsuranceProduct; variant?: ProductVariant; nextOrder: number; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveVariant();
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<VariantValues>({
    defaultValues: { name: variant?.name ?? '', code: variant?.code ?? '' },
  });
  const { errors } = formState;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await save.mutateAsync({
        productId: product.id,
        variantId: variant?.id,
        name: v.name.trim(),
        code: v.code.trim() || undefined,
        sortOrder: variant?.sortOrder ?? nextOrder,
      });
      toast(`${v.name.trim()} saved`);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'VARIANT_NAME_TAKEN') setError('name', { type: 'server', message: e.message });
      else setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title={variant ? `Edit ${variant.name}` : `Add a variant to ${product.name}`} submitLabel={variant ? 'Save variant' : 'Add variant'} onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <Field label="Variant name" htmlFor="variant-name" required error={errors.name?.message} hint="For example Signature or Edge.">
        <TextInput id="variant-name" autoCapitalize="words" invalid={!!errors.name} {...register('name', { required: 'Enter the variant name', maxLength: { value: 200, message: 'At most 200 characters' } })} />
      </Field>
      <Field label="Insurer’s variant code" htmlFor="variant-code" error={errors.code?.message} hint="Optional. As the insurer writes it.">
        <TextInput
          id="variant-code"
          autoCapitalize="characters"
          spellCheck={false}
          invalid={!!errors.code}
          {...register('code', {
            maxLength: { value: 50, message: 'At most 50 characters' },
            pattern: { value: /^[A-Za-z0-9][A-Za-z0-9_/-]*$/, message: 'Letters, digits, -, / and _ only' },
          })}
        />
      </Field>
    </FormSheet>
  );
}

/**
 * The servicing rule this product's policies follow: the LOB default, or the product's own override, which replaces
 * the default as a whole (later changes to the default do not reach it).
 */
function ProductServicing({ product }: { product: InsuranceProduct }) {
  const rule = useProductServicingRule(product.id);
  const save = useSaveProductServicingRule(product.id);
  const remove = useRemoveProductServicingRule(product.id);
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const r = rule.data;
  const overridden = r?.source === 'PRODUCT';

  const revert = () => {
    if (!window.confirm(`Use the ${LOB[product.lob] ?? product.lob} default for ${product.name}?`)) return;
    remove.mutate(undefined, { onSuccess: () => toast('Product now follows the LOB default'), onError: (e) => toast(problemMessage(e), 'error') });
  };

  return (
    <section aria-labelledby="product-servicing" className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="product-servicing" className="flex flex-wrap items-center gap-2 text-lg font-medium">
            Servicing rules {r && <RuleSourceBadge source={r.source} />}
          </h3>
          <p className="text-sm text-muted">Renewal window, premium grace, free look and refund bases for this product’s policies.</p>
        </div>
      </div>
      {rule.isLoading ? (
        <PageSpinner />
      ) : rule.error || !r ? (
        <Alert>{problemMessage(rule.error)}</Alert>
      ) : (
        <>
          {r.source === 'NONE' ? (
            <p className="rounded-xl bg-rail p-4 text-sm text-muted">Neither the product nor its LOB has a rule.</p>
          ) : (
            <ServicingRuleFacts rule={r} />
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {overridden ? 'Edit override' : 'Override for this product'}
            </Button>
            {overridden && (
              <Button variant="secondary" loading={remove.isPending} onClick={revert}>
                Use LOB default
              </Button>
            )}
          </div>
        </>
      )}
      {editing && r && (
        <ServicingRuleSheet
          title={`${product.name}: servicing override`}
          rule={r}
          submitLabel="Save override"
          saving={save.isPending}
          onSave={(input) => save.mutateAsync({ ...input, version: overridden ? r.version : undefined }).then(() => toast('Override saved'))}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}

/** Plan-type checkboxes from the LOB's active plan types; a retired one the product still offers stays listed. */
function PlanTypes({ product }: { product: InsuranceProduct }) {
  const save = useSetPlanTypes();
  const toast = useToast();
  const saved = useMemo(() => product.planTypes.map((t) => t.code), [product.planTypes]);
  const [chosen, setChosen] = useState<string[]>(saved);
  const [base, setBase] = useState(saved);
  // Follow the server after a save or refetch, unless the user has unsaved ticks.
  if (base !== saved) {
    setBase(saved);
    setChosen(saved);
  }
  const options = useMemo(() => {
    const lobTypes = LOB_INFO[product.lob]?.planTypes ?? [];
    const known = new Set(lobTypes.map((t) => t.code));
    return [...lobTypes, ...product.planTypes.filter((t) => !known.has(t.code))];
  }, [product.lob, product.planTypes]);
  const dirty = chosen.length !== saved.length || chosen.some((c) => !saved.includes(c));
  const toggle = (code: string) => setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]));

  return (
    <section aria-labelledby="product-plan-types" className="flex flex-col gap-3 border-t border-line pt-5">
      <div>
        <h3 id="product-plan-types" className="text-lg font-medium">
          Plan types offered
        </h3>
        <p className="text-sm text-muted">Agents can only pick the ticked variants for this product.</p>
      </div>
      {options.length === 0 ? (
        <p className="rounded-xl bg-rail p-4 text-sm text-muted">{LOB[product.lob] ?? product.lob} has no plan types.</p>
      ) : (
        <fieldset className="divide-y divide-line rounded-xl border border-line">
          <legend className="sr-only">Plan types offered</legend>
          {options.map((t) => (
            <label key={t.code} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-rail/60">
              <input type="checkbox" className="size-5 accent-(--brand)" checked={chosen.includes(t.code)} onChange={() => toggle(t.code)} />
              {t.label}
            </label>
          ))}
        </fieldset>
      )}
      {dirty && (
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => setChosen(saved)}>
            Undo
          </Button>
          <Button
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { productId: product.id, planTypeCodes: options.map((o) => o.code).filter((c) => chosen.includes(c)) },
                { onSuccess: () => toast('Plan types saved'), onError: (e) => toast(problemMessage(e), 'error') },
              )
            }
          >
            Save plan types
          </Button>
        </div>
      )}
    </section>
  );
}

interface VersionValues {
  uin: string;
  effectiveOn: string;
  withdrawnOn: string;
}

/** Adds or corrects a UIN version; set a withdrawal date to close it before filing the next one. */
function VersionForm({ product, version, onClose }: { product: InsuranceProduct; version?: ProductVersion; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveVersion();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, watch, formState } = useForm<VersionValues>({
    defaultValues: { uin: version?.uin ?? '', effectiveOn: version?.effectiveOn ?? '', withdrawnOn: version?.withdrawnOn ?? '' },
  });
  const { errors } = formState;
  const effectiveOn = watch('effectiveOn');

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await save.mutateAsync({
        productId: product.id,
        versionId: version?.id,
        uin: v.uin.trim().toUpperCase(),
        effectiveOn: v.effectiveOn,
        withdrawnOn: v.withdrawnOn || undefined,
      });
      toast(`${v.uin.trim().toUpperCase()} saved`);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'DUPLICATE_UIN') setError('uin', { type: 'server', message: e.message });
      else if (e instanceof ApiProblem && e.code === 'INVALID_VERSION_PERIOD') setError('withdrawnOn', { type: 'server', message: e.message });
      else setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title={version ? `Edit ${version.uin}` : `Add a known UIN to ${product.name}`} submitLabel={version ? 'Save UIN' : 'Add UIN'} onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <Field label="UIN" htmlFor="uin" required error={errors.uin?.message} hint="As printed on policies of this product.">
        <TextInput
          id="uin"
          autoCapitalize="characters"
          spellCheck={false}
          invalid={!!errors.uin}
          {...register('uin', {
            required: 'Enter the UIN',
            maxLength: { value: 40, message: 'At most 40 characters' },
            pattern: { value: /^[A-Za-z0-9][A-Za-z0-9_/-]*$/, message: 'Letters, digits, -, / and _ only' },
          })}
        />
      </Field>
      <DateField control={control} name="effectiveOn" label="Filed from" hint="The date this UIN was filed; for your records only." rules={{ required: 'Choose the date' }} />
      <DateField
        control={control}
        name="withdrawnOn"
        label="No longer used from"
        hint="Optional. For your records only."
        rules={{ validate: (w: string) => !w || !effectiveOn || w > effectiveOn || 'Must be after the effective date' }}
      />
    </FormSheet>
  );
}

/** Other names the product is printed under: tenants' typed names matching one of them are linked to the product. */
function ProductAliases({ product }: { product: InsuranceProduct }) {
  const aliases = useProductAliases(product.id);
  const add = useAddProductAlias(product.id);
  const remove = useRemoveProductAlias(product.id);
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState<string>();

  const submit = () => {
    const text = name.trim();
    if (!text) return;
    setError(undefined);
    add.mutate(text, {
      onSuccess: () => {
        setName('');
        toast(`“${text}” added`);
      },
      onError: (e) => setError(problemMessage(e)),
    });
  };

  return (
    <section aria-labelledby="product-aliases" className="flex flex-col gap-3 border-t border-line pt-5">
      <div>
        <h3 id="product-aliases" className="text-lg font-medium">
          Aliases
        </h3>
        <p className="text-sm text-muted">Other names this product is printed under. A typed name that matches one is linked to the product.</p>
      </div>
      {aliases.isLoading ? (
        <PageSpinner />
      ) : aliases.error ? (
        <Alert>{problemMessage(aliases.error)}</Alert>
      ) : (aliases.data ?? []).length === 0 ? (
        <p className="rounded-xl bg-rail p-4 text-sm text-muted">No aliases yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {(aliases.data ?? []).map((a) => (
            <li key={a.nameKey} className="flex items-center gap-2 py-1 pr-1 pl-3">
              <span className="min-w-0 flex-1 break-words py-2">{a.name}</span>
              <button type="button" onClick={() => setRemoving(a.name)} aria-label={`Remove alias ${a.name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <Alert>{error}</Alert>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="alias-name">
          New alias
        </label>
        <TextInput id="alias-name" value={name} maxLength={200} placeholder="Another name, as printed" onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" disabled={!name.trim()} loading={add.isPending} className="h-12 shrink-0 md:h-11">
          <Plus className="size-4" /> Add
        </Button>
      </form>
      <ConfirmDialog
        open={!!removing}
        title="Remove this alias?"
        onClose={() => setRemoving(undefined)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setRemoving(undefined)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                removing &&
                remove.mutate(removing, {
                  onSuccess: () => {
                    toast(`“${removing}” removed`);
                    setRemoving(undefined);
                  },
                  onError: (e) => {
                    toast(problemMessage(e), 'error');
                    setRemoving(undefined);
                  },
                })
              }
            >
              Remove
            </Button>
          </>
        }
      >
        “{removing}” will no longer be matched to {product.name}. Records already linked through it stay linked.
      </ConfirmDialog>
    </section>
  );
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Merge a duplicate product into another of the same insurer and LOB: pick the target, see what moves, confirm. */
function MergeSheet({ source, insurer, onClose }: { source: InsuranceProduct; insurer: Insurer; onClose: () => void }) {
  const merge = useMergeProduct();
  const candidates = useInsurerProducts(insurer.id, { lob: source.lob });
  const [targetId, setTargetId] = useState<string>();
  const [sure, setSure] = useState(false);
  const [banner, setBanner] = useState<string>();
  const [result, setResult] = useState<ProductMergeResult>();
  const target = useInsuranceProduct(targetId ?? '', !!targetId);
  const sourceAliases = useProductAliases(source.id);
  const sourceFull = useInsuranceProduct(source.id);
  const sourceRule = useProductServicingRule(source.id);
  const targetRule = useProductServicingRule(targetId ?? '', !!targetId);
  const options = useMemo<SearchOption[]>(
    () =>
      (candidates.data ?? [])
        .filter((p) => p.id !== source.id && p.status !== 'MERGED')
        .map((p) => ({ value: p.id, label: `${p.name}${p.status === 'WITHDRAWN' ? ' · Withdrawn' : ''}`, description: uinLine(p) })),
    [candidates.data, source.id],
  );
  const src = sourceFull.data ?? source;
  const tgt = target.data;

  const plan = useMemo(() => {
    if (!tgt) return undefined;
    const variants = src.variants.map((v) => ({ v, into: tgt.variants.find((t) => sameName(t.name, v.name)) }));
    const newPlanTypes = src.planTypes.filter((pt) => !tgt.planTypes.some((t) => t.code === pt.code));
    // The server refuses these; say so before the button.
    const refusals = [
      src.status === 'ACTIVE' && tgt.status === 'WITHDRAWN' ? `${tgt.name} is withdrawn but ${src.name} is on sale. Put ${tgt.name} back on sale first, or withdraw ${src.name}.` : undefined,
      src.paymentBeforeSubmit !== tgt.paymentBeforeSubmit ? `The two differ on “Payment before submission”. Make them match first.` : undefined,
      src.certificateUnderMaster !== tgt.certificateUnderMaster ? `The two differ on “Certificate under a master policy”. Make them match first.` : undefined,
    ].filter((m): m is string => !!m);
    return { variants, newPlanTypes, refusals };
  }, [src, tgt]);
  const rules = (sourceRule.data?.source === 'PRODUCT') ? (targetRule.data?.source === 'PRODUCT' ? 'KEPT_TARGET' : 'MOVED') : 'NONE';

  const submit = () => {
    if (!targetId) return;
    setBanner(undefined);
    merge.mutate(
      { sourceId: source.id, targetId },
      { onSuccess: setResult, onError: (e) => setBanner(problemMessage(e)) },
    );
  };

  if (result)
    return (
      <Sheet open onClose={onClose} title="Merged" footer={<Button size="lg" className="w-full md:w-auto" onClick={onClose}>Done</Button>}>
        <div className="flex flex-col gap-4">
          <Alert tone="info">
            {result.source.name} is now hidden and its name is an alias of {result.target.name}. Every tenant’s records follow in the background; policies are moved through a System correction.
          </Alert>
          <Facts
            cols={2}
            rows={[
              ['UINs moved', String(result.versionsMoved)],
              ['Variants matched by name', String(result.variantsMapped)],
              ['Variants added to the target', String(result.variantsCopied)],
              ['Plan types added', String(result.planTypesAdded)],
              ['Aliases added', String(result.aliasesAdded)],
              ['Servicing rule', { KEPT_TARGET: 'Target’s kept', MOVED: 'Moved to the target', NONE: 'None' }[result.servicingRule]],
              ['Seed identities repointed', String(result.seedIdentitiesRepointed)],
              ['Queued names repointed', String(result.nameRequestsRepointed)],
            ]}
          />
        </div>
      </Sheet>
    );

  return (
    <FormSheet
      title={`Merge ${source.name}`}
      submitLabel="Merge products"
      danger
      onClose={onClose}
      onSubmit={submit}
      submitting={merge.isPending}
      submitDisabled={!targetId || !tgt || !sure || (plan?.refusals.length ?? 0) > 0}
      banner={banner}
    >
      <p className="text-sm text-muted">
        Use this when {source.name} and another product are the same product under two names. Both must be {insurer.name} · {LOB[source.lob] ?? source.lob}.
      </p>
      <Field label="Merge into" htmlFor="merge-target" hint="Only this insurer’s products in the same line of business are listed.">
        <SearchSelect value={targetId} onChange={(v) => { setTargetId(v ?? undefined); setSure(false); }} options={options} id="merge-target" placeholder="Type to search products" clearable />
      </Field>

      {targetId && target.isLoading && <PageSpinner />}
      {targetId && target.error && <Alert>{problemMessage(target.error)}</Alert>}
      {tgt && plan && (
        <section aria-label="What moves" className="flex flex-col gap-3 rounded-xl border border-line p-4 text-sm">
          <h3 className="font-semibold">What moves into {tgt.name}</h3>
          <Facts
            cols={2}
            rows={[
              ['UINs', (src.versions ?? []).length ? (src.versions ?? []).map((v) => v.uin).join(', ') : <span className="text-muted">None</span>],
              [
                'Aliases',
                <span className="break-words">
                  {[src.name, ...(sourceAliases.data ?? []).map((a) => a.name)].filter((n) => !sameName(n, tgt.name)).join(', ')}
                </span>,
              ],
              ['Servicing rule', rules === 'KEPT_TARGET' ? `${tgt.name} keeps its own; the one on ${src.name} is dropped` : rules === 'MOVED' ? `The rule on ${src.name} moves to ${tgt.name}` : 'No product rule on either; the line of business default applies'],
              ['Plan types added', plan.newPlanTypes.length ? plan.newPlanTypes.map((t) => t.label).join(', ') : <span className="text-muted">None new</span>],
            ]}
          />
          <div>
            <p className="mb-1 font-medium">Variants</p>
            {plan.variants.length === 0 ? (
              <p className="text-muted">No variants.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line px-3">
                {plan.variants.map(({ v, into }) => (
                  <li key={v.id} className="py-2">
                    <span className="break-words font-medium">{v.name}</span>
                    <span className="block text-[13px] text-muted">{into ? `Becomes ${into.name} on the target` : 'No namesake: added to the target as a new variant'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {plan.refusals.map((m) => (
            <Alert key={m}>{m}</Alert>
          ))}
          <Alert tone="info">
            {src.name} will be hidden; its name becomes an alias of {tgt.name}. Every tenant’s policies, cases and renewals that use {src.name} move to {tgt.name}. This can’t be undone.
          </Alert>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--brand)" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>
              I have checked this. Merge {src.name} into {tgt.name}.
            </span>
          </label>
        </section>
      )}
    </FormSheet>
  );
}
