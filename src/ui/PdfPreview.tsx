import { Download, ExternalLink, FileText } from 'lucide-react';
import { buttonClass } from './Button';
import { useState } from 'react';

interface PdfPreviewProps {
  page?:number;
  onPageChange?:(page:number)=>void;
  pageCount?:number;
  /** A server URL or an object URL from a picked file. */
  url: string;
  /** MIME type when known; otherwise guessed from the URL or name. */
  contentType?: string;
  /** File name, for the title and the download link. */
  name?: string;
  /** CSS height of the embedded viewer; default 70vh on desktop, 60vh on phones. */
  className?: string;
}

const isImage = (type?: string, name?: string) => (type ? type.startsWith('image/') : /\.(png|jpe?g|webp|gif|heic)$/i.test(name ?? ''));

/**
 * Shows a PDF with the browser's own viewer (no PDF library), or an image inline. Browsers that can't embed PDFs
 * (most phones) get the fallback inside the object, and every case keeps Open and Download links underneath.
 */
export function PdfPreview({ url, contentType, name, className = 'h-[60vh] md:h-[70vh]', page:controlled,onPageChange,pageCount }: PdfPreviewProps) {
  const [ownPage,setPage]=useState(1);
  const page=controlled??ownPage;
  const change=(next:number)=>{const safe=Math.max(1,Math.min(pageCount??10000,next));setPage(safe);onPageChange?.(safe);};
  const title = name ?? 'Document';
  const image = isImage(contentType, name ?? url);

  return (
    <figure className="flex flex-col gap-2">
      {!image&&<nav aria-label="Document pages" className="flex items-center gap-2 text-sm">
        <button type="button" className={buttonClass('secondary','md')} disabled={page<=1} onClick={()=>change(page-1)}>Previous page</button>
        <label className="flex items-center gap-1">Page <input aria-label="Document page" className="w-16 rounded border border-line bg-canvas p-2" type="number" min={1} max={pageCount} value={page} onChange={e=>{if(e.target.value)change(Number(e.target.value));}}/>{pageCount?` of ${pageCount}`:''}</label>
        <button type="button" className={buttonClass('secondary','md')} disabled={!!pageCount&&page>=pageCount} onClick={()=>change(page+1)}>Next page</button>
      </nav>}
      {image ? (
        <div className={`grid place-items-center overflow-auto rounded-xl border border-line bg-rail ${className}`}>
          <img src={url} alt={title} className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <object key={`${url}-${page}`} data={`${url.split('#')[0]}#page=${page}`} type={contentType ?? 'application/pdf'} aria-label={title} className={`w-full rounded-xl border border-line bg-rail ${className}`}>
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <FileText className="size-8 text-muted" aria-hidden />
            <p className="text-sm text-muted">This browser can’t show the PDF here.</p>
            <a href={url} target="_blank" rel="noopener" className={buttonClass('primary', 'lg')}>
              <ExternalLink className="size-4" /> Open {title}
            </a>
          </div>
        </object>
      )}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{title}</span>
        <span className="flex gap-1">
          <a href={url} target="_blank" rel="noopener" className={buttonClass('ghost', 'md', 'h-11')}>
            <ExternalLink className="size-4" /> Open
          </a>
          <a href={url} download={name ?? true} className={buttonClass('ghost', 'md', 'h-11')}>
            <Download className="size-4" /> Download
          </a>
        </span>
      </figcaption>
    </figure>
  );
}
