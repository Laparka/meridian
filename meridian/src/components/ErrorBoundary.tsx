import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/Button.tsx';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-component="ErrorBoundary"
          className="flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-surface-container-low p-8"
        >
          <span className="material-symbols-outlined text-5xl text-error/60">error</span>
          <p className="text-sm font-semibold text-on-surface">Something went wrong</p>
          <Button variant="secondary" size="md" onClick={this.handleReset}>
            Reload
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
