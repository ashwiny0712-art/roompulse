import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Something went wrong while loading RoomPulse.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error.toLowerCase().includes('permission')
          ? 'Your account does not have permission to access this data right now.'
          : parsed.error;
      }
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('RoomPulse ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="flex items-center justify-center gap-2.5">
            <BrandLogo size="lg" />
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </span>
          </div>
          <h1 className="mt-4 font-display text-xl font-bold text-[#0B2545]">
            Unable to display this view
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#4A5B70]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white hover:bg-[#133661]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Reload RoomPulse</span>
          </button>
        </div>
      </div>
    );
  }
}
