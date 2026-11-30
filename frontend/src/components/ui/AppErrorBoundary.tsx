import { Component, type ReactNode } from 'react';
import { RefreshCw, Truck } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  override componentDidCatch() {
    // Prevent blank white screens by offering a clean one-tap reload
  }

  async handleReload() {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      /* ignore */
    }
    window.location.reload();
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl bg-[#1E293B] border border-white/15 p-6 text-center space-y-4 shadow-2xl">
          <div className="h-12 w-12 rounded-2xl bg-black border border-white/15 text-white flex items-center justify-center mx-auto shadow">
            <Truck className="h-6 w-6 text-white" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-extrabold">DP FleetCore Updated</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              A new version of the app was deployed. Tap below to reload cleanly.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void this.handleReload()}
            className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Update &amp; Reload App</span>
          </button>
        </div>
      </div>
    );
  }
}
