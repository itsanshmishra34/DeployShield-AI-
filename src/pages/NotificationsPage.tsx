import { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';
import { markAllNotificationsRead, markNotificationRead } from '../lib/firestoreService';
import type { NotificationType } from '../types';

const TYPE_LABELS: Record<NotificationType, string> = {
  deployment_started: 'Deployment Started',
  deployment_promoted: 'Deployment Promoted',
  transaction_failed: 'Transaction Failed',
  auto_rollback: 'Automatic Rollback',
  recovery_verified: 'Recovery Verified',
  incident_escalated: 'Incident Escalated',
  team_invitation: 'Team Invitation',
  integration_failure: 'Integration Failure',
  security_alert: 'Security Alert',
  approval_requested: 'Approval Requested',
};

export function NotificationsPage() {
  const { activeWorkspaceId, notifications, unreadNotificationCount, pushToast } = useAuthWorkspace();
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | NotificationType>('all');
  const [markingAll, setMarkingAll] = useState(false);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === 'unread' && n.read) return false;
      if (readFilter === 'read' && !n.read) return false;
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      return true;
    });
  }, [notifications, readFilter, typeFilter]);

  const handleMarkAll = async () => {
    if (!activeWorkspaceId) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(activeWorkspaceId, notifications);
      pushToast({ title: 'All notifications marked as read', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to update notifications',
        description: err instanceof Error ? err.message : 'Error updating read state.',
        variant: 'error',
      });
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggle = async (id: string, currentRead: boolean) => {
    if (!activeWorkspaceId) return;
    try {
      await markNotificationRead(activeWorkspaceId, id, !currentRead);
    } catch {
      pushToast({ title: 'Could not update notification state', variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#354D36]/15 dark:border-[#789575]/20">
        <div>
          <p className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
            Real-Time Workspace Events · {unreadNotificationCount} unread
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
            Notification Center
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void handleMarkAll()}
          disabled={unreadNotificationCount === 0 || markingAll}
          className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3.5 py-2 text-xs font-medium hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24] disabled:opacity-40 whitespace-nowrap"
        >
          <CheckCheck className="h-4 w-4" aria-hidden="true" />
          <span>Mark All as Read</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-1">
          {(['all', 'unread', 'read'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setReadFilter(f)}
              className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                readFilter === f
                  ? 'bg-[#354D36] text-[#F5F6EC]'
                  : 'text-[#151A16]/70 dark:text-[#EDF0E0]/70'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | NotificationType)}
          aria-label="Filter notification event type"
          className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-3 py-1.5 text-xs"
        >
          <option value="all">All Event Types</option>
          {(Object.keys(TYPE_LABELS) as NotificationType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-10 text-center space-y-2">
          <Bell className="h-6 w-6 mx-auto text-[#354D36]/60 dark:text-[#A9C7A5]/60" aria-hidden="true" />
          <p className="font-display text-2xl font-bold uppercase">No notifications yet</p>
          <p className="text-xs text-[#151A16]/70 dark:text-[#EDF0E0]/70 max-w-md mx-auto">
            Notifications appear automatically when releases deploy, transactions fail, rollbacks
            execute, recoveries verify, or teammates are invited.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#354D36]/12 dark:divide-[#789575]/20 rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A]">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 ${
                !item.read ? 'bg-[#354D36]/[0.04] dark:bg-[#789575]/[0.08]' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span
                    className={
                      item.severity === 'error'
                        ? 'text-[#B94B49] font-semibold'
                        : item.severity === 'warning'
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-[#354D36] dark:text-[#A9C7A5] font-semibold'
                    }
                  >
                    {TYPE_LABELS[item.type]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#151A16]/60 dark:text-[#EDF0E0]/60 tabular-nums">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                  {!item.read && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#354D36] dark:text-[#A9C7A5]">Unread</span>
                    </>
                  )}
                </div>
                <h2 className="text-sm font-semibold">{item.title}</h2>
                <p className="text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 leading-relaxed">
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggle(item.id, item.read)}
                className="text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline whitespace-nowrap shrink-0 self-start"
              >
                {item.read ? 'Mark unread' : 'Mark read'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
