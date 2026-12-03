import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DeployShield ErrorBoundary caught:', error, info);
  }

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyMessage = this.state.errorMessage ?? 'Application encountered a runtime error.';
    let structuredContext: string | null = null;
    try {
      const parsed = JSON.parse(friendlyMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && typeof parsed === 'object' && parsed.error) {
        friendlyMessage = parsed.error;
        structuredContext = `Operation: ${parsed.operationType ?? 'unknown'} · Path: ${parsed.path ?? 'unknown'}`;
      }
    } catch {
      // plain string error
    }

    return (
      <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-lg border border-[#B94B49]/40 bg-[#F5F6EC] dark:bg-[#19201A] p-7 space-y-4">
          <div className="flex items-center gap-2.5 text-[#B94B49]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold uppercase tracking-tight">
              DeployShield Runtime Boundary
            </h1>
          </div>
          <p className="text-sm leading-relaxed">{friendlyMessage}</p>
          {structuredContext && (
            <p className="font-mono text-xs opacity-75">{structuredContext}</p>
          )}
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: null })}
            className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-4 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recover Console View</span>
          </button>
        </div>
      </div>
    );
  }
}
