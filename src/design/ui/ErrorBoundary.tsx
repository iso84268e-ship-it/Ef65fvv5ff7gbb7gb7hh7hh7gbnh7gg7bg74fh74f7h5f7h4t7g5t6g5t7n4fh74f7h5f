import React from 'react';
import { Button } from './Button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-3">
          <h2 className="font-amiri text-lg font-bold text-[var(--ink)]">
            {this.props.fallbackTitle || 'حدث عارض غير متوقع في هذه الصفحة'}
          </h2>
          <p className="text-xs text-[var(--ink-2)] max-w-sm">
            يمكنك إعادة المحاولة الآن دون فقدان بياناتك أو إعداداتك المحفوظة.
          </p>
          <Button variant="secondary" size="sm" onClick={this.handleRetry}>
            إعادة المحاولة
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
