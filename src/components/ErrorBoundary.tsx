import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || '應用程式發生非預期錯誤。',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      let friendlyMessage = '資料存取或畫面渲染發生異常，請重新整理或重試。';
      if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendlyMessage = '雲端資料庫權限驗證未通過，請重新登入 Google 帳號後再試一次。';
      } else if (this.state.errorMessage.includes('Quota exceeded')) {
        friendlyMessage = '今日雲端資料庫免費額度已達上限，系統將於隔日重置配額。';
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-slate-900">系統暫時遇到問題</h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{friendlyMessage}</p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                重新載入畫面
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
