import { CircleCheck, CircleX, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, problemMessage } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/Toast';
import { useImports, useUploadImport, type UserImport } from './api';

const COLUMNS = 'employee_code, full_name, email, mobile, role_codes, manager_employee_code';

export function ImportUsersPage() {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string>();
  const download = async () => {
    setDownloading(true);
    setDownloadError(undefined);
    try {
      const csv = await api<string>('/users/imports/template.csv', { responseType: 'text' });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'team-import-template.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setDownloadError(problemMessage(error)); }
    finally { setDownloading(false); }
  };
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const upload = useUploadImport();
  const imports = useImports();

  const send = () =>
    file &&
    upload.mutate(file, {
      onSuccess: () => {
        toast('Import started');
        setFile(null);
        if (input.current) input.current.value = '';
      },
    });

  return (
    <>
      <PageHeader title="Import team" subtitle={<Link to="/users" className="text-brand hover:underline">Back to team</Link>} />

      <section className="rounded-xl border border-dashed border-line p-5 md:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
            <FileSpreadsheet className="size-6" />
          </span>
          <p className="font-semibold">{file ? file.name : 'Choose a CSV file'}</p>
          <p className="max-w-md text-sm text-muted">
            One person per row with the columns <span className="font-medium text-ink">{COLUMNS}</span>. Separate multiple role codes with |. employee_code, full_name and role_codes are required. Add an email or mobile for each person. Save as CSV before uploading.
          </p>
          <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" id="csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="flex flex-wrap justify-center gap-3">
            <Button variant="ghost" loading={downloading} onClick={download}>Download CSV template</Button>
            <label htmlFor="csv" className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-rail">
              {file ? 'Choose another' : 'Browse files'}
            </label>
            <Button onClick={send} disabled={!file} loading={upload.isPending}>
              <Upload className="size-4" /> Upload and import
            </Button>
          </div>
          {downloadError && <Alert>{downloadError}</Alert>}
          {upload.error && <Alert>{problemMessage(upload.error)}</Alert>}
        </div>
      </section>

      <h2 className="mt-8 mb-3 text-lg font-medium">Recent imports</h2>
      {imports.data?.length ? (
        <ul className="flex flex-col gap-3">
          {imports.data.map((i) => (
            <ImportRow key={i.id} item={i} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No imports yet.</p>
      )}
    </>
  );
}

function ImportRow({ item }: { item: UserImport }) {
  const running = item.status === 'PENDING' || item.status === 'PROCESSING';
  const failed = item.status === 'FAILED';
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex items-center gap-3">
        {running ? <LoaderCircle className="size-5 animate-spin text-brand" /> : failed ? <CircleX className="size-5 text-danger" /> : <CircleCheck className="size-5 text-stage-done" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{item.fileName}</p>
          <p className="text-[13px] text-muted">{dateTime(item.submittedAt)}</p>
        </div>
        <Badge tone={running ? 'brand' : failed ? 'danger' : item.errors?.length ? 'warn' : 'success'}>
          {running ? 'Importing' : failed ? 'Failed' : item.errors?.length ? `${item.errors.length} rows skipped` : 'Done'}
        </Badge>
      </div>
      {(item.failureReason || item.message) && <p className="mt-2 text-sm text-muted">{item.failureReason ?? item.message}</p>}
      {!!item.errors?.length && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-brand">See skipped rows</summary>
          <ul className="mt-2 space-y-1">
            {item.errors.map((e) => (
              <li key={e.row}>
                <span className="font-medium">Row {e.row}:</span> {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
