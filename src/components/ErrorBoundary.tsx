import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * Страховка от «белого экрана»: любая ошибка рендера показывает
 * понятное сообщение и кнопку восстановления вместо пустой страницы.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // В консоли остаётся след для отладки, но интерфейс не падает целиком
    console.error('Render error:', error, info.componentStack);
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-screen studio-mesh flex items-center justify-center p-6">
        <div className="card max-w-md w-full p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-accent-soft text-accent grid place-items-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-ink">Что-то пошло не так</h1>
            <p className="text-[13px] text-ink-muted">
              Интерфейс споткнулся на неожиданной ошибке. Данные не потеряны — попробуйте обновить
              экран.
            </p>
          </div>
          <pre className="text-left text-[11px] font-mono-num text-ink-soft bg-accent-soft border border-line rounded-xl p-3 overflow-x-auto max-h-28">
            {error.message}
          </pre>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={this.reset}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface hover:bg-accent-soft text-accent-strong border border-line-strong text-sm font-semibold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Попробовать снова
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl brand-gradient text-white text-sm font-semibold cursor-pointer"
            >
              Перезагрузить
            </button>
          </div>
        </div>
      </div>
    );
  }
}
