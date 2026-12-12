import { Ban, FilePlus2, Link2, RotateCcw, TextSearch } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { LOB, LOB_GROUP, LOB_INFO, lobsByGroup, type Lob } from '../../lib/enums';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState } from '../../ui/EmptyState';
import { Facts } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { SearchSelect, type SearchOption } from '../../ui/SearchSelect';
import { RowActions } from '../../ui/RowActions';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import {
  useCreateProductFromName,
  useDismissProductName,
  useInsurerProducts,
  useInsurers,
  useLinkProductName,
  useProductNameRequest,
  useProductNameRequests,
  useReopenProductName,
  type InsuranceProduct,
  type ProductNameRequest,
  type ProductNameStatus,
} from './api';
import { DidYouMean, scoreText, SimilarRow, useSimilarFor } from './SimilarProducts';

/** The UINs a product is known by, joined, for a picker line; none when it has none. */
const knownUins = (p: InsuranceProduct) => {
  const uins = [...new Set((p.versions ?? (p.currentVersion ? [p.currentVersion] : [])).map((v) => v.uin))];
  return uins.length ? `UIN ${uins.join(', ')}` : undefined;
};

const STATUS: Record<ProductNameStatus, string> = { OPEN: 'Open', LINKED: 'Linked', CREATED: 'Created', DISMISSED: 'Dismissed' };
const statusTone = (s: ProductNameStatus) => (s === 'OPEN' ? 'warn' : s === 'DISMISSED' ? 'neutral' : 'success');
type Do = 'link' | 'create';

/**
 * Names tenants typed that match no catalogue product, one row per insurer, LOB and name across all tenants. Filters
 * and paging are the server's; a row opens its sheet, where a name is linked to a product, made into one, or dismissed
 * (`?open=<id>&do=link|create` reaches those forms directly).
 */
export function ProductNamesQueue() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<ProductNameStatus | undefined>('OPEN');
  const [insurerId, setInsurerId] = useState<string>();
  const [lob, setLob] = useState<Lob>();
  const [dismissing, setDismissing] = useState<ProductNameRequest>();
  const insurers = useInsurers();
  const queue = useProductNameRequests({ status, insurerId, lob });
  const dismiss = useDismissProductName();
  const reopen = useReopenProductName();
  const list = queue.data?.pages.flatMap((p) => p.content) ?? [];
  const total = queue.data?.pages[0]?.totalElements;
  const filtered = !!(insurerId || lob || status !== 'OPEN');
  const openId = params.get('open') ?? undefined;
  const action = (params.get('do') as Do | null) ?? undefined;

  const insurerOptions = useMemo<SearchOption[]>(() => (insurers.data ?? []).map((i) => ({ value: i.id, label: i.name, description: i.code })), [insurers.data]);
  const lobOptions = useMemo<SearchOption<Lob>[]>(
    () => lobsByGroup().flatMap(([group, lobs]) => lobs.map((l) => ({ value: l, label: LOB[l] ?? l, group: LOB_GROUP[group] }))),
    [],
  );

  const open = (id: string, doing?: Do) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set('open', id);
      if (doing) next.set('do', doing);
      else next.delete('do');
      return next;
    });
  const close = () =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.delete('open');
      next.delete('do');
      return next;
    });

  const confirmDismiss = () => {
    if (!dismissing) return;
    dismiss.mutate(dismissing.id, {
      onSuccess: () => {
        toast(`“${dismissing.name}” dismissed`);
        setDismissing(undefined);
      },
      onError: (e) => {
        toast(problemMessage(e), 'error');
        setDismissing(undefined);
      },
    });
  };

  return (
    <>
      <section aria-label="Product name filters" className="mb-4 overflow-hidden rounded-xl border border-line bg-canvas">
        <div className="border-b border-line px-3">
          <FilterChips
            label="Status"
            variant="underline"
            value={status}
            onChange={setStatus}
            options={[
              { value: undefined, label: 'All' },
              ...(Object.keys(STATUS) as ProductNameStatus[]).map((s) => ({ value: s, label: STATUS[s] })),
            ]}
          />
        </div>
        <div className="grid gap-3 p-3 md:grid-cols-2">
          <SearchSelect value={insurerId} onChange={(v) => setInsurerId(v ?? undefined)} options={insurerOptions} placeholder="All insurers" clearable id="names-insurer" />
          <SearchSelect<Lob> value={lob} onChange={(v) => setLob(v ?? undefined)} options={lobOptions} placeholder="All lines of business" clearable id="names-lob" />
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span role="status">{queue.isLoading ? 'Loading names…' : queue.error ? 'Names unavailable' : `Showing ${list.length} of ${total ?? 0}`}</span>
        <span className="flex items-center gap-3">
          {filtered && (
            <Button
              variant="ghost"
              onClick={() => {
                setStatus('OPEN');
                setInsurerId(undefined);
                setLob(undefined);
              }}
            >
              Clear filters
            </Button>
          )}
          <span>Most seen first</span>
        </span>
      </div>

      {queue.isLoading ? (
        <PageSpinner />
      ) : queue.error ? (
        <Alert>
          {problemMessage(queue.error)} <Button variant="secondary" onClick={() => queue.refetch()}>Try again</Button>
        </Alert>
      ) : list.length === 0 ? (
        <EmptyState icon={TextSearch} title={filtered ? 'No names match' : 'Nothing to review'}>
          {filtered ? 'Try another status, insurer or line of business.' : 'Product names that agents type and the catalogue lacks will wait here.'}
        </EmptyState>
      ) : (
        <ul aria-label="Unknown product names" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
          {list.map((r) => (
            <li key={r.id} className="flex items-center hover:bg-rail/60">
              <button type="button" onClick={() => open(r.id)} className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 text-left md:grid-cols-[minmax(0,1fr)_9rem_auto]">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{r.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {r.insurerName} · {LOB[r.lob] ?? r.lob}
                  </span>
                  <span className="block truncate text-[13px] text-muted">
                    {r.sampleUin ? `UIN ${r.sampleUin} · ` : ''}
                    {r.occurrences} {r.occurrences === 1 ? 'time' : 'times'} · last seen {date(r.lastSeenAt)}
                  </span>
                </span>
                <span className="hidden text-right text-sm tabular-nums text-muted md:block">{r.occurrences} seen</span>
                <Badge tone={statusTone(r.status)}>{STATUS[r.status]}</Badge>
              </button>
              <span className="grid w-12 shrink-0 place-items-center">
                <RowActions
                  label={r.name}
                  actions={[
                    { key: 'link', label: 'Link to product…', icon: Link2, onSelect: () => open(r.id, 'link'), hidden: r.status !== 'OPEN' },
                    { key: 'create', label: 'Create product…', icon: FilePlus2, onSelect: () => open(r.id, 'create'), hidden: r.status !== 'OPEN' },
                    { key: 'dismiss', label: 'Dismiss', icon: Ban, danger: true, onSelect: () => setDismissing(r), hidden: r.status !== 'OPEN' },
                    { key: 'reopen', label: 'Reopen', icon: RotateCcw, onSelect: () => reopen.mutate(r.id, { onSuccess: () => toast(`“${r.name}” is open again`), onError: (e) => toast(problemMessage(e), 'error') }), hidden: r.status !== 'DISMISSED' },
                  ]}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {queue.hasNextPage && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" onClick={() => queue.fetchNextPage()} loading={queue.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      )}

      {openId && <NameSheet key={openId} id={openId} doing={action === 'link' || action === 'create' ? action : undefined} onDo={(d) => open(openId, d)} onClose={close} />}

      <ConfirmDialog
        open={!!dismissing}
        title="Dismiss this name?"
        onClose={() => setDismissing(undefined)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDismissing(undefined)}>
              Keep it open
            </Button>
            <Button variant="danger" loading={dismiss.isPending} onClick={confirmDismiss}>
              Dismiss
            </Button>
          </>
        }
      >
        “{dismissing?.name}” is not a product name. Later sightings are still counted but never reopen it; you can reopen it from the Dismissed list.
      </ConfirmDialog>
    </>
  );
}

/** One queued name: its facts and what can be done with it; the link and create forms open inside. */
function NameSheet({ id, doing, onDo, onClose }: { id: string; doing?: Do; onDo: (d?: Do) => void; onClose: () => void }) {
  const toast = useToast();
  const query = useProductNameRequest(id);
  const dismiss = useDismissProductName();
  const reopen = useReopenProductName();
  const [confirming, setConfirming] = useState(false);
  const r = query.data;
  const fail = (e: unknown) => toast(problemMessage(e), 'error');

  return (
    <Sheet open onClose={onClose} title={r?.name ?? 'Product name'}>
      {query.isLoading ? (
        <PageSpinner />
      ) : query.error || !r ? (
        <Alert>{problemMessage(query.error)}</Alert>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(r.status)}>{STATUS[r.status]}</Badge>
            <span className="text-sm text-muted">
              {r.insurerName} · {LOB[r.lob] ?? r.lob}
            </span>
          </div>
          <Facts
            cols={2}
            rows={[
              ['Name as typed', <span className="break-words">{r.name}</span>],
              ['UIN last seen', r.sampleUin],
              ['Times seen', String(r.occurrences)],
              ['First seen', date(r.firstSeenAt)],
              ['Last seen', date(r.lastSeenAt)],
              ...(r.resolvedProductName ? ([['Resolved to', r.resolvedProductName]] as [string, ReactNode][]) : []),
            ]}
          />

          {r.status === 'OPEN' && !doing && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted">Link the name to a product that already exists, make a new product from it, or dismiss it when it is not a product name. Tenants’ records with this name follow shortly after.</p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => onDo('link')}>
                  <Link2 className="size-4" /> Link to product…
                </Button>
                <Button variant="secondary" onClick={() => onDo('create')}>
                  <FilePlus2 className="size-4" /> Create product…
                </Button>
                <Button variant="secondary" className="text-danger" onClick={() => setConfirming(true)}>
                  <Ban className="size-4" /> Dismiss
                </Button>
              </div>
            </div>
          )}
          {r.status === 'DISMISSED' && (
            <div>
              <Button variant="secondary" loading={reopen.isPending} onClick={() => reopen.mutate(r.id, { onSuccess: () => toast('Back in the open list'), onError: fail })}>
                <RotateCcw className="size-4" /> Reopen
              </Button>
            </div>
          )}
          {(r.status === 'LINKED' || r.status === 'CREATED') && (
            <p className="text-sm text-muted">
              {r.status === 'LINKED' ? 'Added as an alias of' : 'Created as'} {r.resolvedProductName ?? 'a product'}
              {r.resolvedAt ? ` on ${date(r.resolvedAt)}` : ''}.
            </p>
          )}

          {r.status === 'OPEN' && doing === 'link' && <LinkPanel request={r} onBack={() => onDo()} onDone={onClose} />}
          {r.status === 'OPEN' && doing === 'create' && <CreatePanel request={r} onBack={() => onDo()} onDone={onClose} />}

          <ConfirmDialog
            open={confirming}
            title="Dismiss this name?"
            onClose={() => setConfirming(false)}
            actions={
              <>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Keep it open
                </Button>
                <Button
                  variant="danger"
                  loading={dismiss.isPending}
                  onClick={() =>
                    dismiss.mutate(r.id, {
                      onSuccess: () => {
                        setConfirming(false);
                        toast(`“${r.name}” dismissed`);
                      },
                      onError: (e) => {
                        setConfirming(false);
                        fail(e);
                      },
                    })
                  }
                >
                  Dismiss
                </Button>
              </>
            }
          >
            “{r.name}” is not a product name. Later sightings are still counted but never reopen it.
          </ConfirmDialog>
        </div>
      )}
    </Sheet>
  );
}

/** Link the name to an existing product: the likely matches first, then a search over the insurer's products. */
function LinkPanel({ request, onBack, onDone }: { request: ProductNameRequest; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const link = useLinkProductName();
  const [productId, setProductId] = useState<string>();
  const [error, setError] = useState<string>();
  const similar = useSimilarFor(request.insurerId, request.lob, request.name);
  const products = useInsurerProducts(request.insurerId, { lob: request.lob });
  const options = useMemo<SearchOption[]>(
    () => (products.data ?? []).map((p) => ({ value: p.id, label: `${p.name}${p.status === 'WITHDRAWN' ? ' · Withdrawn' : ''}`, description: knownUins(p) })),
    [products.data],
  );

  const doLink = (id: string, name: string) => {
    setError(undefined);
    link.mutate(
      { id: request.id, productId: id },
      {
        onSuccess: () => {
          toast(`“${request.name}” is now an alias of ${name}`);
          onDone();
        },
        onError: (e) => setError(problemMessage(e)),
      },
    );
  };
  const chosen = products.data?.find((p) => p.id === productId);

  return (
    <section aria-labelledby="link-title" className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="link-title" className="text-lg font-medium">
          Link to a product
        </h3>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div>
        <p className="mb-1 text-sm font-medium">Likely matches</p>
        {similar.loading && similar.items.length === 0 ? (
          <p className="text-sm text-muted">Looking…</p>
        ) : similar.items.length === 0 ? (
          <p className="text-sm text-muted">Nothing similar in this insurer’s {LOB[request.lob] ?? request.lob} products. Search below.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line px-3">
            {similar.items.map((s) => (
              <SimilarRow
                key={s.productId}
                item={s}
                action={
                  <Button variant="secondary" disabled={link.isPending} aria-label={`Link to ${s.name} (${scoreText(s)})`} onClick={() => doLink(s.productId, s.name)}>
                    Link
                  </Button>
                }
              />
            ))}
          </ul>
        )}
      </div>
      <Field label="Or search this insurer’s products" htmlFor="link-product" hint={`Only ${request.insurerName} · ${LOB[request.lob] ?? request.lob} products are listed.`}>
        <SearchSelect value={productId} onChange={(v) => setProductId(v ?? undefined)} options={options} id="link-product" placeholder="Type to search products" clearable />
      </Field>
      <Button disabled={!chosen} loading={link.isPending} onClick={() => chosen && doLink(chosen.id, chosen.name)}>
        {chosen ? `Link to ${chosen.name}` : 'Link to product'}
      </Button>
      <p className="text-[13px] text-muted">The typed name becomes an alias of the product, so the same text is matched next time.</p>
    </section>
  );
}

/** Create a product from the name: editable name, plan types of the LOB, and a check for lookalikes first. */
function CreatePanel({ request, onBack, onDone }: { request: ProductNameRequest; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const create = useCreateProductFromName();
  const [name, setName] = useState(request.name);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const planTypes = LOB_INFO[request.lob]?.planTypes ?? [];
  const similar = useSimilarFor(request.insurerId, request.lob, name);
  const trimmed = name.trim();
  const lookalikes = similar.items.length > 0;

  const submit = () => {
    setError(undefined);
    create.mutate(
      { id: request.id, ...(trimmed !== request.name ? { name: trimmed } : {}), planTypeCodes: codes },
      {
        onSuccess: (done) => {
          toast(`${done.resolvedProductName ?? trimmed} created`);
          onDone();
        },
        onError: (e) => setError(problemMessage(e)),
      },
    );
  };

  return (
    <section aria-labelledby="create-title" className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="create-title" className="text-lg font-medium">
          Create a product
        </h3>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
      <Field label="Product name" htmlFor="create-name" required hint={trimmed !== request.name ? `“${request.name}” is kept as an alias.` : undefined}>
        <TextInput id="create-name" value={name} maxLength={200} autoCapitalize="words" onChange={(e) => setName(e.target.value)} />
      </Field>
      {planTypes.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Plan types it offers (optional)</legend>
          <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
            {planTypes.map((p) => (
              <label key={p.code} className="flex min-h-11 cursor-pointer items-center gap-3 px-3">
                <input
                  type="checkbox"
                  className="size-5 accent-(--brand)"
                  checked={codes.includes(p.code)}
                  onChange={(e) => setCodes((c) => (e.target.checked ? [...c, p.code] : c.filter((x) => x !== p.code)))}
                />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <DidYouMean items={similar.items} />
      <Button disabled={!trimmed} loading={create.isPending} onClick={submit}>
        {lookalikes ? 'Create anyway' : 'Create product'}
      </Button>
      {lookalikes && <p className="-mt-2 text-[13px] text-muted">Similar products exist. Create a new one only if it really is different; otherwise go back and link the name to one of them.</p>}
    </section>
  );
}
