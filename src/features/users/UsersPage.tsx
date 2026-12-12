import { FileUp, Search, UserPlus, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { USER_STATUS, type UserStatus } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';
import { controlClass } from '../../ui/TextInput';
import { useRoleNames } from '../access/api';
import { useUsers, type User } from './api';
import { CreateUserForm } from './CreateUserForm';
import { UserRowActions } from './UserRowActions';
import { UserSheet } from './UserSheet';
import { SetupSection } from '../setup/SetupLayout';

const FILTERS: (UserStatus | undefined)[] = [undefined, 'ACTIVE', 'INVITED', 'DISABLED'];

export function UsersPage() {
  const { can } = useAuth();
  const [status, setStatus] = useState<UserStatus>();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<User | null>(null);
  const users = useUsers(status, debounced || undefined);
  const roleNames = useRoleNames();
  const list = users.data?.pages.flatMap((p) => p.content) ?? [];

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
   
    <SetupSection
      title="Team"
      description="Add agents, see who has signed in, and manage access"
      action={
        <>
          {can(PERMS.userImport) && (
            <ButtonLink to="/users/import" variant="secondary" aria-label="Import from CSV">
              <FileUp className="size-4" /> <span className="hidden md:inline">Import CSV</span>
            </ButtonLink>
          )}
          {can(PERMS.userManage) && (
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="size-4" /> Add
            </Button>
          )}
        </>
      }
    >

      <div className="flex flex-col gap-3 pb-3">
        <label className="relative">
          <span className="sr-only">Search team</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or code" className={controlClass(false, 'h-12 pl-9 md:h-11')} />
        </label>
        <div className="flex gap-2 overflow-x-auto">
          {FILTERS.map((s) => (
            <button
              key={s ?? 'all'}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium ${status === s ? 'bg-brand text-brand-ink' : 'bg-rail hover:bg-line'}`}
            >
              {s ? USER_STATUS[s] : 'Everyone'}
            </button>
          ))}
        </div>
      </div>

      {users.isLoading ? (
        <PageSpinner />
      ) : users.error ? (
        <Alert>{problemMessage(users.error)}</Alert>
      ) : list.length === 0 ? (
        <EmptyState icon={UsersRound} title={debounced ? 'No matching team members' : 'No one here yet'}>
          {debounced ? 'Try a different search.' : can(PERMS.userManage) ? 'Add your first agent, or import your team from a CSV.' : 'Try a different search.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((u) => (
            <li key={u.id} className="flex items-center gap-1 hover:bg-rail/60">
              <button type="button" onClick={() => setSelected(u)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left md:px-2">
                <Avatar name={u.fullName} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{u.fullName}</span>
                  <span className="block truncate text-sm text-muted">{[u.employeeCode, roleNames(u.roles)].filter(Boolean).join(' / ') || u.email}</span>
                </span>
                {u.locked && <Badge tone="danger">Locked</Badge>}
                <Badge tone={u.status === 'ACTIVE' ? 'success' : u.status === 'INVITED' ? 'brand' : 'neutral'}>{USER_STATUS[u.status]}</Badge>
              </button>
              <UserRowActions user={u} />
            </li>
          ))}
        </ul>
      )}
      {users.hasNextPage && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" onClick={() => users.fetchNextPage()} loading={users.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      )}

      {adding && <CreateUserForm onClose={() => setAdding(false)} />}
      {selected && <UserSheet user={selected} onClose={() => setSelected(null)} />}
    </SetupSection>
  );
}
