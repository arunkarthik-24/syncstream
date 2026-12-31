import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const STYLES = {
  success: {
    icon: CheckCircle2,
    classes: 'border-[#23a559]/40 bg-[#1e1f22]/95 text-[#f2f3f5]',
    iconColor: 'text-[#23a559]',
  },
  error: {
    icon: AlertCircle,
    classes: 'border-[#da373c]/50 bg-[#1e1f22]/95 text-[#f2f3f5]',
    iconColor: 'text-[#f23f43]',
  },
  info: {
    icon: Info,
    classes: 'border-[#5865f2]/40 bg-[#1e1f22]/95 text-[#f2f3f5]',
    iconColor: 'text-[#5865f2]',
  },
};

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed right-4 top-16 z-50 flex flex-col gap-2">
      {toasts.map((toast) => {
        const cfg = STYLES[toast.type] || STYLES.info;
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex max-w-xs items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-2xl backdrop-blur-md animate-fade-in ${cfg.classes}`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${cfg.iconColor}`} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="rounded p-0.5 text-[#949ba4] transition hover:bg-white/10 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
