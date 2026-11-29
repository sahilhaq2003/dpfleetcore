import { CheckCircle2, Clock, PauseCircle, Truck, Wrench, AlertTriangle, FileText, XCircle, CircleDot } from 'lucide-react';

const STYLES: Record<string, { cls: string; icon: typeof CheckCircle2; fr: string; en: string }> = {
  DRAFT: { cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300', icon: FileText, fr: 'Brouillon', en: 'Draft' },
  ASSIGNED: { cls: 'bg-blue-500/15 text-blue-600 dark:text-blue-400', icon: Truck, fr: 'Assigné', en: 'Assigned' },
  EN_ROUTE: { cls: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400', icon: Truck, fr: 'En route', en: 'En route' },
  IN_PROGRESS: { cls: 'bg-teal-500/15 text-teal-600 dark:text-teal-400', icon: CircleDot, fr: 'En cours', en: 'In progress' },
  ON_BREAK: { cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', icon: PauseCircle, fr: 'En pause', en: 'On break' },
  COMPLETED: { cls: 'border border-green-600/50 text-green-600 dark:text-green-400', icon: CheckCircle2, fr: 'Terminé', en: 'Completed' },
  UNDER_REVIEW: { cls: 'bg-violet-500/15 text-violet-600 dark:text-violet-400', icon: Clock, fr: 'En révision', en: 'Under review' },
  REVIEW_REQUIRED: { cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', icon: AlertTriangle, fr: 'À réviser', en: 'Review required' },
  VERIFIED: { cls: 'bg-green-600 text-white', icon: CheckCircle2, fr: 'Vérifié', en: 'Verified' },
  APPROVED: { cls: 'bg-green-600 text-white', icon: CheckCircle2, fr: 'Approuvé', en: 'Approved' },
  SUBMITTED: { cls: 'bg-blue-500/15 text-blue-600 dark:text-blue-400', icon: Clock, fr: 'Soumis', en: 'Submitted' },
  RETURNED: { cls: 'bg-orange-500/15 text-orange-600 dark:text-orange-400', icon: AlertTriangle, fr: 'Retourné', en: 'Returned' },
  UNREADABLE: { cls: 'bg-red-500/15 text-red-600 dark:text-red-400', icon: XCircle, fr: 'Illisible', en: 'Unreadable' },
  CANCELLED: { cls: 'bg-slate-500/15 text-slate-500 line-through', icon: XCircle, fr: 'Annulé', en: 'Cancelled' },
  AVAILABLE: { cls: 'bg-green-500/15 text-green-600 dark:text-green-400', icon: CheckCircle2, fr: 'Disponible', en: 'Available' },
  IN_GARAGE: { cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', icon: Wrench, fr: 'Au garage', en: 'In garage' },
  OUT_OF_SERVICE: { cls: 'bg-red-500/15 text-red-600 dark:text-red-400', icon: AlertTriangle, fr: 'Hors service', en: 'Out of service' },
  OPEN: { cls: 'bg-blue-500/15 text-blue-600 dark:text-blue-400', icon: Wrench, fr: 'Ouvert', en: 'Open' },
  WAITING_FOR_PARTS: { cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', icon: Clock, fr: 'Attente pièces', en: 'Waiting parts' },
};

export function StatusBadge({ status, locale }: { status: string; locale: 'fr-CA' | 'en-CA' }) {
  const s = STYLES[status] ?? { cls: 'bg-slate-500/15 text-slate-600', icon: CircleDot, fr: status, en: status };
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${s.cls}`}>
      <Icon className="h-3 w-3 shrink-0" />
      <span>{locale === 'fr-CA' ? s.fr : s.en}</span>
    </span>
  );
}
