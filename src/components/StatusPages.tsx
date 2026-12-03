import { ShieldAlert, Compass } from 'lucide-react';
import type { AppPageId } from '../types';

export function AccessDenied403View({
  requiredRole,
  currentRole,
  onReturnOverview,
}: {
  requiredRole: string;
  currentRole: string | null;
  onReturnOverview: () => void;
}) {
  return (
    <div className="rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto my-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-[#B94B49]/15 text-[#B94B49]">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="font-mono text-xs text-[#B94B49]">HTTP 403 · Access Restricted</div>
      <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
        Insufficient Workspace Role
      </h1>
      <p className="text-sm opacity-75 leading-relaxed">
        This action or section requires the{' '}
        <span className="font-mono font-semibold uppercase">{requiredRole}</span> role or higher.
        Your current role in this workspace is{' '}
        <span className="font-mono font-semibold uppercase">{currentRole ?? 'viewer'}</span>.
      </p>
      <button
        type="button"
        onClick={onReturnOverview}
        className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
      >
        Return to Workspace Overview
      </button>
    </div>
  );
}

export function NotFound404View({
  onNavigate,
}: {
  onNavigate: (page: AppPageId) => void;
}) {
  return (
    <div className="rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto my-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-[#354D36] text-[#F5F6EC]">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
        HTTP 404 · Route Not Found
      </div>
      <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight">
        Page Not Found
      </h1>
      <p className="text-sm opacity-75 leading-relaxed">
        The console view you requested does not exist or has moved.
      </p>
      <button
        type="button"
        onClick={() => onNavigate('overview')}
        className="rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
      >
        Return to Overview
      </button>
    </div>
  );
}
