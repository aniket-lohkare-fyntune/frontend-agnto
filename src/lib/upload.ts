import { ApiProblem, authHeaders, refreshSession } from './api';

export interface UploadOptions {
  /** Extra multipart parts, e.g. `{ documentType: 'RC_COPY' }`. */
  fields?: Record<string, string>;
  /** Name of the file part; default `file`. */
  fileField?: string;
  signal?: AbortSignal;
}

/**
 * POSTs one file as multipart to `/api/v1<path>` with XMLHttpRequest, so upload progress (0–1) can be shown.
 * Carries the bearer token, refreshes once on 401, and throws ApiProblem on an error status like `api` does.
 */
export async function uploadWithProgress<T>(path: string, file: File, onProgress: (fraction: number) => void, options: UploadOptions = {}): Promise<T> {
  const first = await send<T>(path, file, onProgress, options);
  if (first.status === 401 && (await refreshSession())) return unwrap(await send<T>(path, file, onProgress, options));
  return unwrap(first);
}

interface XhrResult<T> {
  status: number;
  body: T | Record<string, unknown> | undefined;
}

function unwrap<T>(r: XhrResult<T>): T {
  if (r.status >= 200 && r.status < 300) return r.body as T;
  throw new ApiProblem(r.status, (r.body ?? {}) as ConstructorParameters<typeof ApiProblem>[1]);
}

function send<T>(path: string, file: File, onProgress: (fraction: number) => void, { fields = {}, fileField = 'file', signal }: UploadOptions): Promise<XhrResult<T>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/v1${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: XhrResult<T>['body'];
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        body = undefined;
      }
      resolve({ status: xhr.status, body });
    };
    // Same shape as a failed fetch, so problemMessage says "Can't reach the server".
    xhr.onerror = () => reject(new TypeError('Network error'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });

    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append(fileField, file);
    xhr.send(form);
  });
}
