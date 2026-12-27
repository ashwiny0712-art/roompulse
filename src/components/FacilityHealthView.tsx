import React, { useMemo, useState } from 'react';
import { Check, Plus, Wrench, X } from 'lucide-react';
import { hasPermission } from '../../shared/logic';
import {
  EquipmentIssue,
  ISSUE_CATEGORIES,
  IssueCategory,
  IssueStatus,
  PublicUser,
  RoomRecord,
} from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';
import { formatRelativeTime, getFloorLabel, getRoomFullTitle } from '../lib/format';

interface FacilityHealthViewProps {
  user: PublicUser;
  rooms: RoomRecord[];
  issues: EquipmentIssue[];
  onReportIssue: (input: {
    roomId: string;
    category: IssueCategory;
    description: string;
  }) => Promise<{ merged: boolean }>;
  onUpdateIssueStatus: (issueId: string, status: IssueStatus) => Promise<void>;
}

export const FacilityHealthView: React.FC<FacilityHealthViewProps> = ({
  user,
  rooms,
  issues,
  onReportIssue,
  onUpdateIssueStatus,
}) => {
  const canResolve = hasPermission(user, 'resolve_issues');
  const canReport = hasPermission(user, 'report_issues') || canResolve;

  const [statusFilter, setStatusFilter] = useState<'active' | IssueStatus>('active');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [roomId, setRoomId] = useState(rooms[0]?.id ?? '');
  const [category, setCategory] = useState<IssueCategory>('AC');
  const [description, setDescription] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    let totalReportsMerged = 0;
    for (const i of issues) {
      if (i.status === 'open') open += 1;
      else if (i.status === 'in_progress') inProgress += 1;
      else resolved += 1;
      if (i.reportCount > 1) totalReportsMerged += i.reportCount - 1;
    }
    return { active: open + inProgress, open, inProgress, resolved, totalReportsMerged };
  }, [issues]);

  const visible = useMemo(() => {
    return issues
      .filter((i) => {
        if (statusFilter === 'active') return i.status !== 'resolved';
        return i.status === statusFilter;
      })
      .filter((i) => (categoryFilter === 'all' ? true : i.category === categoryFilter))
      .sort((a, b) => b.reportCount - a.reportCount);
  }, [issues, statusFilter, categoryFilter]);

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (description.trim().length < 4) {
      setError('Describe the issue briefly before submitting.');
      return;
    }
    setFormBusy(true);
    try {
      const res = await onReportIssue({ roomId, category, description: description.trim() });
      setModalOpen(false);
      setDescription('');
      setStatusFilter('active');
      setFeedback(
        res.merged
          ? `Auto-triage merged your report into the active ${category} ticket for this room.`
          : `New ${category} issue ticket logged.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to submit issue report.'));
    } finally {
      setFormBusy(false);
    }
  };

  const handleStatus = async (issue: EquipmentIssue, next: IssueStatus) => {
    setBusyId(issue.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateIssueStatus(issue.id, next);
      setFeedback(`Updated ${issue.category} ticket to ${next.replace('_', ' ')}.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update ticket status.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B2545]">Facility Health</h2>
          <p className="mt-0.5 text-sm text-[#4A5B70]">
            Crowdsourced AC, projector, Wi-Fi, and power flags. Duplicate open reports merge
            automatically ({counts.totalReportsMerged} duplicates clustered).
          </p>
        </div>

        {canReport && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#B45309] px-4 text-sm font-medium text-white hover:bg-[#92400E] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Report issue</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist">
          {(
            [
              { id: 'active', label: 'Active', count: counts.active },
              { id: 'open', label: 'Open', count: counts.open },
              { id: 'in_progress', label: 'In Progress', count: counts.inProgress },
              { id: 'resolved', label: 'Resolved', count: counts.resolved },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === t.id}
              onClick={() => setStatusFilter(t.id)}
              className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                statusFilter === t.id
                  ? 'bg-[#0B2545] text-white'
                  : 'text-[#33465C] hover:bg-[#F4F7FB]'
              }`}
            >
              {t.label}{' '}
              <span className={`ml-1 font-mono tabular-nums ${statusFilter === t.id ? 'text-sky-200' : 'text-[#4A5B70]'}`}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <label htmlFor="issue-cat-filter" className="sr-only">
          Filter by category
        </label>
        <select
          id="issue-cat-filter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | IssueCategory)}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#0B2545]"
        >
          <option value="all">All categories</option>
          {ISSUE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {error && !modalOpen && (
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

      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <Wrench className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm text-[#4A5B70]">No facility tickets match this filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((iss) => {
            const room = roomMap.get(iss.roomId);
            const busy = busyId === iss.id;
            return (
              <article key={iss.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="text-base font-semibold text-[#0B2545]">
                        {room ? getRoomFullTitle(room) : iss.roomId} — {iss.category}
                      </h3>
                      <span
                        className={`text-xs font-semibold ${
                          iss.status === 'resolved'
                            ? 'text-[#15803D]'
                            : iss.status === 'in_progress'
                              ? 'text-[#0077B6]'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {iss.status === 'resolved'
                          ? 'Resolved'
                          : iss.status === 'in_progress'
                            ? 'In progress'
                            : 'Open'}
                      </span>
                    </div>
                    <p className="text-sm text-[#33465C]">{iss.description}</p>
                    <p className="text-xs text-[#4A5B70] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {room && <span>{getFloorLabel(room.floor)}</span>}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums font-medium text-[#0B2545]">
                        {iss.reportCount} {iss.reportCount === 1 ? 'report' : 'reports merged'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Updated {formatRelativeTime(iss.updatedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Reported by {iss.reporters.join(', ')}</span>
                    </p>
                  </div>

                  {canResolve && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {iss.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatus(iss, 'in_progress')}
                          className="min-h-[40px] rounded-lg border border-[#0077B6]/30 bg-[#F4F7FB] px-3 text-xs font-medium text-[#0077B6] whitespace-nowrap"
                        >
                          Start fix
                        </button>
                      )}
                      {iss.status !== 'resolved' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatus(iss, 'resolved')}
                          className="min-h-[40px] rounded-lg bg-[#15803D] px-3 text-xs font-medium text-white whitespace-nowrap"
                        >
                          Mark resolved
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatus(iss, 'open')}
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#33465C] whitespace-nowrap"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Report Issue Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-issue-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="animate-sheet-up w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 id="report-issue-title" className="font-display text-lg font-bold text-[#0B2545]">
                Report facility issue
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close issue form"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleReport} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="ri-room" className="block text-xs font-medium text-[#0B2545]">
                  Room or lab
                </label>
                <select
                  id="ri-room"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {getFloorLabel(r.floor)} — {getRoomFullTitle(r)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-xs font-medium text-[#0B2545]">Category</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ISSUE_CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                        category === c
                          ? 'border-[#0B2545] bg-[#0B2545] text-white'
                          : 'border-slate-200 bg-white text-[#33465C]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="ri-desc" className="block text-xs font-medium text-[#0B2545]">
                  Description
                </label>
                <textarea
                  id="ri-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what's broken or intermittent. Duplicate open reports merge automatically."
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm text-[#0B2545]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-11 rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="h-11 rounded-lg bg-[#B45309] px-5 text-sm font-medium text-white disabled:opacity-60"
                >
                  {formBusy ? 'Submitting...' : 'Submit report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
