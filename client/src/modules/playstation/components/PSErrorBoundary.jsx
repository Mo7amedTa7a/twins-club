import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Fault-isolation boundary for the PlayStation module.
 * Guarantees that any runtime UI error inside PlayStation cannot crash Pitches or the host site.
 */
export class PSErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع داخل قسم البلايستيشن.',
    };
  }

  componentDidCatch(error, info) {
    console.error('[PSErrorBoundary]', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl border border-red-200 bg-red-50/70 p-6 sm:p-8 text-center space-y-4 max-w-xl mx-auto my-8">
          <div className="h-12 w-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-red-950">
              تعذر تحميل قسم البلايستيشن مؤقتاً
            </h2>
            <p className="text-xs sm:text-sm text-red-800 leading-relaxed">
              لا تقلق — باقي خدمات الموقع وحجز الملاعب تعمل بشكل طبيعي تماماً. يمكنك إعادة المحاولة الآن.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>إعادة المحاولة</span>
            </button>
            <Link
              to="/book"
              className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-white border border-line text-ink text-xs font-extrabold hover:bg-slate-50 transition-colors"
            >
              العودة لحجز الملاعب
            </Link>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
