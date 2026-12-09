import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled silently with clean recovery UI
  }

  handleRecover = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#111113] px-4 text-[#F4F4F5]">
          <div className="flex max-w-sm flex-col items-center gap-3 rounded-md border border-[#27272A] bg-[#18181B] p-6 text-center">
            <p className="text-sm font-medium text-[#E4E4E7]">
              Ocorreu uma falha temporária na interface.
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center gap-2 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 px-4 py-2 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/20"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Recarregar painel
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
