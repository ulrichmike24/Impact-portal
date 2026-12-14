import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { getUserErrorMessage, type AppLanguage } from '../../utils/exceptions';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function resolvePreferredLang(): AppLanguage {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem('impact_lang');
      if (stored === 'en' || stored === 'fr') return stored;
    } catch {
      // Ignore storage restrictions
    }
  }
  return 'fr';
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
    const lang = resolvePreferredLang();
    return {
      hasError: true,
      message: getUserErrorMessage(
        error,
        lang,
        'Une interruption momentanée est survenue. Veuillez recharger la page.',
        'A temporary interruption occurred. Please reload the page.',
      ),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('UI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const isEn = resolvePreferredLang() === 'en';
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <div className="flex items-center gap-3 text-[#142B4A] mb-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
              <h2 className="text-lg font-semibold">
                {isEn ? 'Interface interruption' : 'Interruption de l’interface'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 mb-6 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#142B4A] text-white text-sm font-medium rounded-lg hover:bg-[#1e3d68] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              {isEn ? 'Reload application' : 'Recharger l’application'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
