export function Spinner({ className = 'size-5' }: { className?: string }) {
  return <span aria-hidden className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} />;
}

export function PageSpinner() {
  return (
    <div className="grid min-h-[40vh] place-items-center text-brand" role="status" aria-label="Loading">
      <Spinner className="size-7" />
    </div>
  );
}
