import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BarChart3, ChevronDown, Clock, Plus, Upload, Users } from 'lucide-react';
import { useAppNav } from '@/hooks/useAppNav';
import { useThemeTokens } from '@/hooks/useThemeTokens';

export interface AdminActionItem {
  label: string;
  description: string;
  icon: ReactNode;
  color: string;
  available: boolean;
  path?: string;
  onClick?: () => void;
}

interface AdminWeeklyActionsProps {
  canCreateDue: boolean;
  canReviewPayments: boolean;
  canSeeUnpaidMembers: boolean;
  canRecordExpense: boolean;
  canUploadResults?: boolean;
  createDuePath?: string;
  uploadResultsPath?: string;
  pendingReviewCount?: number;
  moreActions?: AdminActionItem[];
}

export default function AdminWeeklyActions({
  canCreateDue,
  canReviewPayments,
  canSeeUnpaidMembers,
  canRecordExpense,
  canUploadResults = false,
  createDuePath = '/admin/create-payment',
  uploadResultsPath = '/results/upload',
  pendingReviewCount,
  moreActions = [],
}: AdminWeeklyActionsProps) {
  const { go } = useAppNav();
  const tk = useThemeTokens();
  const [showMore, setShowMore] = useState(false);
  const actions: AdminActionItem[] = [
    {
      label: 'Create a due',
      description: 'Publish a new payment request.',
      path: createDuePath,
      icon: <Plus className="w-5 h-5" />,
      color: tk.primary,
      available: canCreateDue,
    },
    {
      label: 'Upload results',
      description: 'Post a result sheet for your class.',
      path: uploadResultsPath,
      icon: <Upload className="w-5 h-5" />,
      color: tk.primary,
      available: canUploadResults,
    },
    {
      label: 'Review payments',
      description: pendingReviewCount
        ? `${pendingReviewCount} waiting for review.`
        : 'Approve or reject submissions.',
      path: '/admin/review',
      icon: <Clock className="w-5 h-5" />,
      color: tk.amber,
      available: canReviewPayments,
    },
    {
      label: 'Unpaid members',
      description: 'See who still needs to pay.',
      path: '/admin/collected',
      icon: <Users className="w-5 h-5" />,
      color: tk.blue,
      available: canSeeUnpaidMembers,
    },
    {
      label: 'Record an expense',
      description: 'Log spending for this scope.',
      path: '/admin/expenses',
      icon: <BarChart3 className="w-5 h-5" />,
      color: tk.mint,
      available: canRecordExpense,
    },
  ].filter((action) => action.available);
  const secondaryActions = moreActions.filter((action) => action.available);

  if (actions.length === 0 && secondaryActions.length === 0) return null;

  const renderAction = (action: AdminActionItem) => (
    <motion.button
      key={action.path ?? action.label}
      type="button"
      onClick={() => action.onClick ? action.onClick() : action.path && go(action.path)}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
      className="flex items-center gap-3 rounded-2xl p-4 text-left transition-colors"
      style={{
        background: tk.card,
        border: `1px solid ${tk.cardBorder}`,
        boxShadow: tk.shadow,
      }}
    >
      <span
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `${action.color}18`, color: action.color, border: `1px solid ${action.color}35` }}
      >
        {action.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: tk.text }}>{action.label}</span>
        <span className="block text-xs mt-0.5" style={{ color: tk.textSec }}>{action.description}</span>
      </span>
      <ArrowRight className="w-4 h-4 shrink-0" style={{ color: action.color }} />
    </motion.button>
  );

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      aria-label="Weekly admin jobs"
    >
      <div className="mb-3">
        <h2 className="text-sm font-bold" style={{ color: tk.text }}>Weekly jobs</h2>
        <p className="text-xs mt-0.5" style={{ color: tk.textSec }}>The tasks you’re most likely to need.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {actions.map(renderAction)}
      </div>
      {secondaryActions.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            aria-expanded={showMore}
            onClick={() => setShowMore((open) => !open)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors"
            style={{ background: tk.card, border: `1px solid ${tk.cardBorder}`, color: tk.textSec }}
          >
            {showMore ? 'Show fewer actions' : `See more actions (${secondaryActions.length})`}
            <motion.span animate={{ rotate: showMore ? 180 : 0 }} transition={{ duration: 0.18 }}>
              <ChevronDown className="w-4 h-4" style={{ color: tk.textTer }} />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {showMore && (
              <motion.div
                key="more-actions"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-3">
                  {secondaryActions.map(renderAction)}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.section>
  );
}
