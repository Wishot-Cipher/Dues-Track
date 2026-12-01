import { motion } from 'framer-motion';
import { ArrowRight, Building2, CheckCircle2, CreditCard, Users, Wallet } from 'lucide-react';
import { useTheme, getDashboardTokens } from '@/hooks/useTheme';

export type PaymentMethod = 'bank_transfer' | 'cash' | 'pos';
type MethodColor = 'primary' | 'mint' | 'amber';

interface PaymentMethodSelectorProps {
  selectedMethod: PaymentMethod | null;
  onMethodSelect: (method: PaymentMethod) => void;
  onPayForOthers?: () => void;
  showPayForOthers?: boolean;
}

const methods = [
  {
    id: 'bank_transfer' as const,
    name: 'Bank transfer',
    description: 'Transfer the amount, then submit your reference and receipt for review.',
    icon: Building2,
    colorToken: 'primary' as const,
  },
  {
    id: 'cash' as const,
    name: 'Cash',
    description: 'Generate a payment QR code and show it to your treasurer.',
    icon: Wallet,
    colorToken: 'mint' as const,
  },
  {
    id: 'pos' as const,
    name: 'POS',
    description: 'Pay at a POS terminal, then submit the receipt for review.',
    icon: CreditCard,
    colorToken: 'amber' as const,
  },
];

export default function PaymentMethodSelector({
  selectedMethod,
  onMethodSelect,
  onPayForOthers,
  showPayForOthers = true,
}: PaymentMethodSelectorProps) {
  const { theme } = useTheme();
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';
  const cardBackground = isLight ? '#FBF7F3' : 'rgba(255,255,255,0.03)';
  const mutedBackground = isLight ? '#F7F3EF' : 'rgba(255,255,255,0.04)';

  const colorFor = (token: MethodColor) => {
    if (token === 'mint') return t.mint;
    if (token === 'amber') return t.amber;
    return t.primary;
  };

  return (
    <div className="space-y-5 w-full" style={{ color: t.text }}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: t.primary }}>
          Payment options
        </p>
        <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight" style={{ color: t.text }}>
          Choose how you’ll pay
        </h2>
        <p className="mt-1 text-sm" style={{ color: t.textSec }}>
          Choose a method to continue. Bank transfers and POS payments require a receipt; cash is confirmed by your treasurer.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="group" aria-label="Payment methods">
        {methods.map((method, index) => {
          const Icon = method.icon;
          const color = colorFor(method.colorToken);
          const isSelected = selectedMethod === method.id;

          return (
            <motion.button
              key={method.id}
              type="button"
              onClick={() => onMethodSelect(method.id)}
              aria-pressed={isSelected}
              aria-label={`Choose ${method.name} and continue`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.06 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              className="group relative w-full rounded-2xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              style={{
                background: isSelected ? `${color}0D` : cardBackground,
                border: `1px solid ${isSelected ? `${color}70` : t.cardBorder}`,
                boxShadow: isSelected ? `0 8px 24px ${color}14` : 'none',
              }}
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    color,
                    background: `${color}15`,
                    border: `1px solid ${color}30`,
                  }}
                >
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1 text-base font-bold" style={{ color: t.text }}>
                  {method.name}
                </span>
                {isSelected
                  ? <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color }} />
                  : <ArrowRight className="h-4 w-4 shrink-0" style={{ color: t.textTer }} />}
              </div>
              <span className="mt-3 block min-h-10 text-xs leading-5" style={{ color: t.textSec }}>
                {method.description}
              </span>
              <span
                className="mt-2 block text-[11px] font-semibold"
                style={{ color: isSelected ? color : t.textTer }}
              >
                {isSelected ? 'Continue with this method' : 'Tap to continue'}
              </span>
            </motion.button>
          );
        })}
      </div>

      {showPayForOthers && onPayForOthers && (
        <button
          type="button"
          onClick={onPayForOthers}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:brightness-[0.98]"
          style={{ background: mutedBackground, border: `1px solid ${t.cardBorder}` }}
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
            style={{ background: `${t.primary}12`, color: t.primary }}
          >
            <Users className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold" style={{ color: t.text }}>
              Paying for fellow students?
            </span>
            <span className="block text-xs mt-0.5" style={{ color: t.textSec }}>
              Add them before choosing a payment method.
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0" style={{ color: t.textTer }} />
        </button>
      )}
    </div>
  );
}
