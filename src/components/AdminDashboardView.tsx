import React, { useMemo, useState } from 'react';
import { Check, Search, Shield, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  ALL_PERMISSIONS,
  Permission,
  PublicUser,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  UserRole,
} from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';
import { formatRelativeTime } from '../lib/format';

interface AdminDashboardViewProps {
  currentUser: PublicUser;
  users: PublicUser[];
  rolePermissions: Record<UserRole, Permission[]>;
  onUpdateUser: (
    userId: string,
    input: {
      name?: string;
      department?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: Permission[];
    },
  ) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onUpdateRoleTemplate: (
    role: UserRole,
    permissions: Permission[],
    applyToExisting: boolean,
  ) => Promise<void>;
}

const ROLES_ORDER: UserRole[] = ['student', 'committee', 'faculty', 'staff', 'admin'];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  users,
  rolePermissions,
  onUpdateUser,
  onDeleteUser,
  onUpdateRoleTemplate,
}) => {
  const [subTab, setSubTab] = useState<'users' | 'matrix'>('users');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [query, setQuery] = useState('');

  const [permDrawerUser, setPermDrawerUser] = useState<PublicUser | null>(null);
  const [draftPerms, setDraftPerms] = useState<Permission[]>([]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<UserRole, number> = { student: 0, committee: 0, faculty: 0, staff: 0, admin: 0 };
    for (const u of users) map[u.role] += 1;
    return map;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users
      .filter((u) => (roleFilter === 'all' ? true : u.role === roleFilter))
      .filter((u) => {
        if (!q) return true;
        return `${u.name} ${u.email} ${u.department} ${ROLE_LABELS[u.role]}`
          .toLowerCase()
          .includes(q);
      });
  }, [users, roleFilter, query]);

  const openPermDrawer = (u: PublicUser) => {
    setPermDrawerUser(u);
    setDraftPerms([...u.permissions]);
    setError(null);
  };

  const handleRoleChange = async (u: PublicUser, role: UserRole) => {
    setBusyId(u.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateUser(u.id, { role });
      setFeedback(`Updated ${u.name}'s role to ${ROLE_LABELS[role]}.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update role.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (u: PublicUser) => {
    setBusyId(u.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateUser(u.id, { active: !u.active });
      setFeedback(`${u.name}'s account is now ${u.active ? 'suspended' : 'active'}.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update account status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePermissions = async () => {
    if (!permDrawerUser) return;
    setBusyId(permDrawerUser.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateUser(permDrawerUser.id, { permissions: draftPerms });
      setFeedback(`Saved custom permissions for ${permDrawerUser.name}.`);
      setPermDrawerUser(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save permissions.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (u: PublicUser) => {
    setBusyId(u.id);
    setError(null);
    setFeedback(null);
    try {
      await onDeleteUser(u.id);
      setFeedback(`Removed ${u.name}.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to delete user.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMatrixCell = async (role: UserRole, perm: Permission) => {
    if (perm === 'view_availability') return;
    if (perm === 'change_availability' && role !== 'faculty') return;
    if (role === 'admin' && perm === 'manage_users') return;
    const current = rolePermissions[role] ?? [];
    const next = current.includes(perm)
      ? current.filter((p) => p !== perm)
      : [...current, perm];
    setError(null);
    setFeedback(null);
    try {
      await onUpdateRoleTemplate(role, next, true);
      setFeedback(`Updated default ${ROLE_LABELS[role]} permissions across active members.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update role template.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B2545]">
            Administrator Dashboard
          </h2>
          <p className="mt-0.5 text-sm text-[#4A5B70]">
            Manage campus accounts, assign roles, and fine-tune granular permissions in real time.
          </p>
        </div>

        <p className="max-w-xs text-xs leading-relaxed text-[#4A5B70]">
          New members appear here automatically after signing in with Email &amp; Password or Google.
        </p>
      </div>

      {/* Role Summary Strip */}
      <section className="mx-auto grid w-full max-w-4xl grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white text-center sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {ROLES_ORDER.map((role, idx) => (
          <div
            key={role}
            className={`p-3.5 ${idx % 2 === 1 ? 'border-l border-slate-200 sm:border-l-0' : ''} ${
              idx === 4 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <div className="text-xs text-[#4A5B70]">{ROLE_LABELS[role]}</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-[#0B2545]">
              {counts[role]}
            </div>
          </div>
        ))}
      </section>

      {/* Sub-navigation */}
      <div className="flex justify-center">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'users'}
            onClick={() => setSubTab('users')}
            className={`min-h-[38px] rounded-md px-3.5 text-sm font-medium whitespace-nowrap ${
              subTab === 'users' ? 'bg-[#0B2545] text-white' : 'text-[#33465C]'
            }`}
          >
            User directory ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'matrix'}
            onClick={() => setSubTab('matrix')}
            className={`min-h-[38px] rounded-md px-3.5 text-sm font-medium whitespace-nowrap ${
              subTab === 'matrix' ? 'bg-[#0B2545] text-white' : 'text-[#33465C]'
            }`}
          >
            Role permissions matrix
          </button>
        </div>
      </div>

      {error && !permDrawerUser && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {subTab === 'users' ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="admin-user-search" className="sr-only">
                Search users
              </label>
              <input
                id="admin-user-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, email, or department..."
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm text-[#0B2545]"
              />
            </div>
            <label htmlFor="admin-role-filter" className="sr-only">
              Filter by role
            </label>
            <select
              id="admin-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#0B2545] sm:min-w-[168px]"
            >
              <option value="all">All roles</option>
              {ROLES_ORDER.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-[#0B2545] text-xs font-semibold text-white">
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Sign-in</th>
                  <th className="px-4 py-3">Capabilities</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredUsers.map((u) => {
                  const busy = busyId === u.id;
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="even:bg-[#F4F7FB]/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0B2545]">
                          {u.name} {isSelf && <span className="font-normal text-[#0077B6]">(You)</span>}
                        </div>
                        <div className="text-[#4A5B70]">{u.email}</div>
                      </td>
                      <td className="px-4 py-3 text-[#33465C]">{u.department}</td>
                      <td className="px-4 py-3">
                        <label htmlFor={`role-${u.id}`} className="sr-only">
                          Role for {u.name}
                        </label>
                        <select
                          id={`role-${u.id}`}
                          disabled={busy}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                          className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#0B2545]"
                        >
                          {ROLES_ORDER.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-[#33465C]">
                        <div className="font-medium text-[#0B2545]">RoomPulse account</div>
                        {u.lastLoginAt && (
                          <div className="text-[11px] font-mono tabular-nums text-[#4A5B70]">
                            Last in: {formatRelativeTime(u.lastLoginAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#33465C]">
                        {u.permissions.length} / {ALL_PERMISSIONS.length} enabled
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() => handleToggleActive(u)}
                          className={`font-semibold ${
                            u.active ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          } disabled:opacity-60`}
                        >
                          {u.active ? 'Active' : 'Suspended'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openPermDrawer(u)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0B2545] hover:bg-[#F4F7FB] whitespace-nowrap"
                          >
                            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                            <span>Permissions</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(u)}
                              aria-label={`Remove ${u.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-[#4A5B70]">
            Toggle any capability below to update the baseline template for that role and apply it
            immediately to all members holding that role.
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#0B2545] text-white">
                  <th className="px-4 py-3 font-semibold">Permission</th>
                  {ROLES_ORDER.map((r) => (
                    <th key={r} className="px-3 py-3 text-center font-semibold">
                      {ROLE_LABELS[r]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ALL_PERMISSIONS.map((perm) => (
                  <tr key={perm.key} className="even:bg-[#F4F7FB]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0B2545]">{perm.label}</div>
                      <div className="text-[#4A5B70]">{perm.description}</div>
                    </td>
                    {ROLES_ORDER.map((role) => {
                      const facultyOnlyLocked =
                        perm.key === 'change_availability' && role !== 'faculty';
                      const enabled = facultyOnlyLocked
                        ? false
                        : (rolePermissions[role] ?? []).includes(perm.key);
                      const locked =
                        perm.key === 'view_availability' ||
                        facultyOnlyLocked ||
                        (role === 'admin' && perm.key === 'manage_users');
                      return (
                        <td key={role} className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={locked}
                            onChange={() => handleToggleMatrixCell(role, perm.key)}
                            aria-label={`${perm.label} for ${ROLE_LABELS[role]}`}
                            title={facultyOnlyLocked ? 'Faculty only' : undefined}
                            className="h-4 w-4 rounded border-slate-300 text-[#0077B6] disabled:opacity-40"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Per-User Granular Permissions Drawer */}
      {permDrawerUser && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#0B2545]/40 lg:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-labelledby="perm-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPermDrawerUser(null);
          }}
        >
          <div className="animate-sheet-up lg:animate-drawer-in flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl lg:max-h-screen lg:w-[440px] lg:rounded-none">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 id="perm-drawer-title" className="font-display text-lg font-bold text-[#0B2545]">
                  {permDrawerUser.name}
                </h3>
                <p className="text-xs text-[#4A5B70]">
                  {ROLE_LABELS[permDrawerUser.role]} · {ROLE_DESCRIPTIONS[permDrawerUser.role]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermDrawerUser(null)}
                aria-label="Close permissions editor"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-slate-100">
              {ALL_PERMISSIONS.map((perm) => {
                const facultyOnlyLocked =
                  perm.key === 'change_availability' && permDrawerUser.role !== 'faculty';
                const checked = facultyOnlyLocked ? false : draftPerms.includes(perm.key);
                const locked = perm.key === 'view_availability' || facultyOnlyLocked;
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start justify-between gap-3 py-3 ${
                      locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-medium text-[#0B2545]">
                        {perm.label}{' '}
                        {facultyOnlyLocked && (
                          <span className="ml-1 text-[11px] font-normal text-[#B45309]">
                            · Faculty only
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#4A5B70]">{perm.description}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() =>
                        setDraftPerms((prev) =>
                          prev.includes(perm.key)
                            ? prev.filter((p) => p !== perm.key)
                            : [...prev, perm.key],
                        )
                      }
                      className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0077B6] disabled:opacity-40"
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setDraftPerms([...(rolePermissions[permDrawerUser.role] ?? [])])}
                className="text-xs font-medium text-[#0077B6] hover:underline"
              >
                Reset to role default
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPermDrawerUser(null)}
                  className="h-10 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId === permDrawerUser.id}
                  onClick={handleSavePermissions}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0B2545] px-4 text-xs font-medium text-white hover:bg-[#133661] disabled:opacity-60"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save permissions</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
