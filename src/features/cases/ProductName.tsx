import { Badge } from '../../ui/Badge';

/**
 * A record's product name in a detail view: the catalogue name as it is, typed text with a muted "not in catalogue"
 * badge, and "—" when the record has no name.
 */
export function ProductName({ name, inCatalogue }: { name?: string; inCatalogue?: boolean }) {
  if (!name) return <span className="text-muted">—</span>;
  if (inCatalogue !== false) return <>{name}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="break-words">{name}</span>
      <Badge>not in catalogue</Badge>
    </span>
  );
}

/** The same for a one-line summary where a badge would not fit: "Name (not in catalogue)", or undefined. */
export function productText(name?: string, inCatalogue?: boolean): string | undefined {
  if (!name) return undefined;
  return inCatalogue === false ? `${name} (not in catalogue)` : name;
}
