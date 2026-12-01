import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme, getDashboardTokens } from '@/hooks/useTheme';
import { formatCurrency } from '@/utils/formatters';
import GlassCard from '@/components/ui/GlassCard';
import HoldToConfirm from '@/components/student/HoldToConfirm';
import FileUploader from '@/components/ui/FileUploader';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  Copy,
  Check,
  Upload,
  FileText,
  Users,
  AlertTriangle,
  CheckCircle,
  Receipt,
  Banknote,
  ArrowRight,
} from 'lucide-react';

interface Student {
  id: string;
  full_name: string;
  reg_number: string;
  level?: string;
  outstanding?: number;
}

interface PaymentSubmissionFlowProps {
  paymentMethod: 'bank_transfer' | 'pos';
  paymentType: {
    id: string;
    title: string;
    amount: number;
    bank_name?: string;
    account_name?: string;
    account_number?: string;
    deadline?: string;
    late_fee_per_day?: number;
  };
  currentUserOutstanding: number;
  accumulatedLateFees: number;
  allowPartial: boolean;
  selectedStudents: Student[];
  includeSelf: boolean;
  currentUser: Student;
  onBack: () => void;
  onSubmit: (data: {
    transactionRef: string;
    receiptFile: File | null;
    notes: string;
    paymentOption: 'full' | 'partial';
    amount: number;
  }) => Promise<void>;
  submitting: boolean;
}

export default function PaymentSubmissionFlow({
  paymentMethod,
  paymentType,
  currentUserOutstanding,
  accumulatedLateFees,
  allowPartial,
  selectedStudents,
  includeSelf,
  currentUser,
  onBack,
  onSubmit,
  submitting,
}: PaymentSubmissionFlowProps) {
  const { theme } = useTheme();
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';

  // Theme-aware surface helpers — replaces the old hardcoded dark glass so
  // the manual flow reads cleanly in BOTH light and dark mode (it used to be
  // white-on-white in light mode).
  const fieldBg = isLight ? '#F7F3EF' : 'rgba(255,255,255,0.05)';
  const subtleBg = isLight ? 'rgba(15,7,3,0.03)' : 'rgba(255,255,255,0.03)';
  const hairline = t.cardBorder;

  const [currentStep, setCurrentStep] = useState(1);
  const [paymentOption, setPaymentOption] = useState<'full' | 'partial'>('full');
  const [partialAmount, setPartialAmount] = useState(0);
  const [transactionRef, setTransactionRef] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [validationError, setValidationError] = useState('');

  const isTransfer = paymentMethod === 'bank_transfer';

  // Calculate total based on all students being paid for
  const studentsPayingFor = [...selectedStudents];
  if (includeSelf || selectedStudents.length === 0) {
    studentsPayingFor.push({ ...currentUser, outstanding: currentUserOutstanding });
  }

  const totalOutstanding = studentsPayingFor.reduce(
    (sum, s) => sum + (s.outstanding ?? currentUserOutstanding),
    0
  );

  const totalToPay = paymentOption === 'full' ? totalOutstanding : partialAmount;

  const steps = isTransfer
    ? [
        { id: 1, title: 'Account', icon: Building2 },
        { id: 2, title: 'Amount', icon: Banknote },
        { id: 3, title: 'Proof', icon: Upload },
        { id: 4, title: 'Review', icon: CheckCircle },
      ]
    : [
        { id: 1, title: 'POS', icon: CreditCard },
        { id: 2, title: 'Amount', icon: Banknote },
        { id: 3, title: 'Receipt', icon: Receipt },
        { id: 4, title: 'Review', icon: CheckCircle },
      ];

  const copyAccountNumber = async () => {
    try {
      await navigator.clipboard.writeText(paymentType.account_number || '');
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const canProceedToNext = () => {
    switch (currentStep) {
      case 1:
        return true;
      case 2:
        return paymentOption === 'full' || (paymentOption === 'partial' && partialAmount > 0);
      case 3:
        return transactionRef.trim().length > 0 && receiptFile !== null;
      case 4:
        return true;
      default:
        return false;
    }
  };

  // Get validation message for current step
  const getValidationMessage = () => {
    if (currentStep === 3) {
      const missing: string[] = [];
      if (!transactionRef.trim()) missing.push('transaction reference');
      if (!receiptFile) missing.push('receipt image');
      if (missing.length > 0) {
        return `Please provide: ${missing.join(' and ')}`;
      }
    }
    if (currentStep === 2 && paymentOption === 'partial' && partialAmount <= 0) {
      return 'Please enter a valid partial amount';
    }
    return '';
  };

  // Handle continue with validation feedback
  const handleContinue = () => {
    const message = getValidationMessage();
    if (message) {
      setValidationError(message);
      return;
    }
    setValidationError('');
    setCurrentStep(currentStep + 1);
  };

  const handleSubmit = async () => {
    await onSubmit({
      transactionRef,
      receiptFile,
      notes,
      paymentOption,
      amount: totalToPay,
    });
  };

  return (
    <div className="space-y-6 relative" style={{ color: t.text }}>
      {/* Loading Overlay */}
      <AnimatePresence>
        {submitting && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0, 0, 0, 0.55)', backdropFilter: 'blur(8px)' }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex flex-col items-center gap-4 p-8 rounded-2xl"
              style={{ background: t.card, border: `1px solid ${hairline}` }}
            >
              <motion.div
                className="w-12 h-12 border-3 rounded-full"
                style={{ borderColor: `${t.primary}30`, borderTopColor: t.primary }}
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              />
              <div className="text-center">
                <p className="font-semibold text-lg" style={{ color: t.text }}>Processing Payment</p>
                <p className="text-sm mt-1" style={{ color: t.textSec }}>Please wait while we submit your payment...</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header with Back Button */}
      <div className="flex items-center gap-4">
        <motion.button
          onClick={onBack}
          disabled={submitting}
          className="flex items-center justify-center w-10 h-10 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: fieldBg, border: `1px solid ${hairline}` }}
          whileHover={submitting ? {} : { scale: 1.05 }}
          whileTap={submitting ? {} : { scale: 0.95 }}
        >
          <ArrowLeft className="w-5 h-5" style={{ color: t.textSec }} />
        </motion.button>
        <div>
          <h2 className="text-xl font-bold" style={{ color: t.text }}>
            {isTransfer ? 'Bank Transfer' : 'POS Payment'}
          </h2>
          <p className="text-sm" style={{ color: t.textSec }}>
            {paymentType.title}
          </p>
        </div>
      </div>

      {/* Compact, responsive progress indicator */}
      <div
        className="rounded-2xl p-4"
        style={{ background: t.card, border: `1px solid ${hairline}` }}
        role="group"
        aria-label="Payment submission progress"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: t.textTer }}>
              Step {currentStep} of {steps.length}
            </p>
            <p className="mt-0.5 text-sm font-semibold" style={{ color: t.text }}>
              {steps[currentStep - 1].title}
            </p>
          </div>
          <span className="text-xs font-medium" style={{ color: t.textSec }}>
            {currentStep === steps.length ? 'Almost done' : `${steps.length - currentStep} steps left`}
          </span>
        </div>
        <div
          className="mt-3 grid grid-cols-4 gap-1.5"
          role="progressbar"
          aria-label="Payment steps completed"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={currentStep}
        >
          {steps.map((step) => (
            <div
              key={step.id}
              className="h-1.5 rounded-full transition-colors"
              style={{ background: currentStep >= step.id ? t.primary : fieldBg }}
            />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {steps.map((step) => (
            <span
              key={step.id}
              className="truncate text-[10px]"
              style={{ color: currentStep === step.id ? t.primary : t.textTer }}
            >
              {step.title}
            </span>
          ))}
        </div>
      </div>

      {/* Amount Summary Banner */}
      <motion.div
        className="p-4 rounded-xl relative overflow-hidden"
        style={{
          background: t.primarySoft,
          border: `1px solid ${t.primaryRing}`,
        }}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="absolute top-0 left-0 w-full h-1" style={{ background: t.gradOrange }} />
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider" style={{ color: t.textSec }}>
              Total to Pay
            </p>
            <p className="text-xl sm:text-2xl font-bold truncate" style={{ color: t.text }}>{formatCurrency(totalToPay)}</p>
            {accumulatedLateFees > 0 && (
              <p className="text-xs mt-1" style={{ color: t.amber }}>
                Includes {formatCurrency(accumulatedLateFees)} in late fees
              </p>
            )}
          </div>
          <div className="text-right">
            <div className="flex items-center gap-2 justify-end">
              <Users className="w-4 h-4" style={{ color: t.mint }} />
              <span className="text-sm font-semibold" style={{ color: t.text }}>
                {studentsPayingFor.length} Student{studentsPayingFor.length > 1 ? 's' : ''}
              </span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Step Content */}
      <AnimatePresence mode="wait">
        {/* Step 1: Bank/POS Details */}
        {currentStep === 1 && (
          <motion.div
            key="step1"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
          >
            <GlassCard>
              {isTransfer ? (
                <>
                  <div className="mb-5">
                    <h3 className="text-lg font-bold" style={{ color: t.text }}>Make your bank transfer</h3>
                    <p className="mt-1 text-sm" style={{ color: t.textSec }}>
                      Use these details in your banking app and send the exact amount below.
                    </p>
                  </div>

                  <div
                    className="overflow-hidden rounded-2xl"
                    style={{ background: subtleBg, border: `1px solid ${hairline}` }}
                  >
                    <div className="grid grid-cols-2">
                      <div className="border-r p-4" style={{ borderColor: hairline }}>
                        <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: t.textTer }}>
                          Bank
                        </p>
                        <p className="mt-1 text-sm font-semibold" style={{ color: t.text }}>
                          {paymentType.bank_name || 'Not provided'}
                        </p>
                      </div>
                      <div className="p-4">
                        <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: t.textTer }}>
                          Account name
                        </p>
                        <p className="mt-1 text-sm font-semibold break-words" style={{ color: t.text }}>
                          {paymentType.account_name || 'Not provided'}
                        </p>
                      </div>
                    </div>

                    <div
                      className="p-4 sm:p-5"
                      style={{ background: t.primarySoft, borderTop: `1px solid ${t.primaryRing}` }}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: t.primary }}>
                        Account number
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-3">
                        <p className="min-w-0 truncate font-mono text-xl sm:text-2xl font-bold tracking-wide" style={{ color: t.text }}>
                          {paymentType.account_number || 'Not provided'}
                        </p>
                        <motion.button
                          type="button"
                          onClick={copyAccountNumber}
                          aria-label={copied ? 'Account number copied' : 'Copy account number'}
                          className="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors"
                          style={{
                            background: copied ? `${t.mint}18` : t.card,
                            border: `1px solid ${copied ? `${t.mint}50` : t.cardBorder}`,
                            color: copied ? t.mint : t.primary,
                          }}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          {copied ? (
                            <>
                              <Check className="w-4 h-4" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              Copy
                            </>
                          )}
                        </motion.button>
                      </div>
                      {copyError && (
                        <p className="mt-2 text-xs" role="status" style={{ color: t.danger }}>
                          Could not copy automatically. Select the account number to copy it manually.
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="mt-4 flex items-center justify-between gap-4 rounded-2xl p-4 sm:p-5"
                    style={{ background: `${t.mint}10`, border: `1px solid ${t.mint}35` }}
                  >
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: t.textSec }}>
                        Amount to send
                      </p>
                      <p className="mt-1 text-2xl font-bold tracking-tight" style={{ color: t.text }}>
                        {formatCurrency(totalToPay)}
                      </p>
                    </div>
                    <Banknote className="h-6 w-6 shrink-0" style={{ color: t.mint }} />
                  </div>
                  <p className="mt-3 text-xs leading-5" style={{ color: t.textTer }}>
                    After the transfer, continue to enter the transaction reference and attach your receipt.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-3 mb-6">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ background: `${t.primary}20` }}
                    >
                      <CreditCard className="w-6 h-6" style={{ color: t.primary }} />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold" style={{ color: t.text }}>POS Payment</h3>
                      <p className="text-sm" style={{ color: t.textSec }}>
                        Pay via POS terminal and upload the receipt
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {/* Instructions */}
                    <div className="p-4 rounded-xl" style={{ background: subtleBg }}>
                      <h4 className="font-semibold mb-3" style={{ color: t.text }}>How to Pay</h4>
                      <ol className="space-y-3">
                        {[
                          'Locate a Financial Secretary or Class Rep with POS',
                          `Request to pay ${formatCurrency(totalToPay)} for ${paymentType.title}`,
                          'Complete the POS transaction',
                          'Collect and photograph your receipt',
                          'Upload the receipt in the next step',
                        ].map((instruction, i) => (
                          <li key={i} className="flex items-start gap-3">
                            <span
                              className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                              style={{ background: `${t.primary}20`, color: t.primary }}
                            >
                              {i + 1}
                            </span>
                            <span className="text-sm" style={{ color: t.textSec }}>
                              {instruction}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Amount Box */}
                    <div
                      className="p-4 rounded-xl text-center"
                      style={{ background: 'rgba(48,255,172,0.10)', border: `1px solid ${isLight ? '#CCF2DE' : 'rgba(48,255,172,0.30)'}` }}
                    >
                      <p className="text-xs uppercase tracking-wider mb-1" style={{ color: t.mint }}>
                        Amount to Pay
                      </p>
                      <p className="text-2xl sm:text-3xl font-bold" style={{ color: t.mint }}>
                        {formatCurrency(totalToPay)}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </GlassCard>
          </motion.div>
        )}

        {/* Step 2: Amount Selection */}
        {currentStep === 2 && (
          <motion.div
            key="step2"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
          >
            <GlassCard>
              <div className="flex items-center gap-3 mb-6">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center"
                  style={{ background: `${t.primary}20` }}
                >
                  <Banknote className="w-6 h-6" style={{ color: t.primary }} />
                </div>
                <div>
                  <h3 className="text-lg font-bold" style={{ color: t.text }}>Payment Amount</h3>
                  <p className="text-sm" style={{ color: t.textSec }}>
                    {allowPartial && selectedStudents.length === 0 ? 'Choose full or partial payment' : 'Confirm your payment amount'}
                  </p>
                </div>
              </div>

              {/* Students List */}
              {studentsPayingFor.length > 0 && (
                <div className="mb-6 p-4 rounded-xl" style={{ background: subtleBg }}>
                  <p className="text-xs uppercase tracking-wider mb-3" style={{ color: t.textSec }}>
                    Paying for {studentsPayingFor.length} Student{studentsPayingFor.length > 1 ? 's' : ''}
                  </p>
                  <div className="space-y-2">
                    {studentsPayingFor.map((s, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-2 rounded-lg"
                        style={{ background: subtleBg }}
                      >
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-4 h-4" style={{ color: t.mint }} />
                          <span className="text-sm" style={{ color: t.text }}>{s.full_name}</span>
                        </div>
                        <span className="text-sm font-semibold" style={{ color: t.primary }}>
                          {formatCurrency(s.outstanding ?? currentUserOutstanding)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Payment Option */}
              <motion.button
                type="button"
                onClick={() => setPaymentOption('full')}
                aria-pressed={paymentOption === 'full'}
                className="w-full p-4 rounded-xl mb-3 text-left relative overflow-hidden"
                style={{
                  background: paymentOption === 'full' ? t.primarySoft : subtleBg,
                  border: `2px solid ${paymentOption === 'full' ? t.primary : hairline}`,
                }}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
              >
                {paymentOption === 'full' && (
                  <motion.div
                    className="absolute top-0 left-0 w-1 h-full"
                    style={{ background: t.primary }}
                    layoutId="paymentIndicator"
                  />
                )}
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold" style={{ color: t.text }}>Pay full amount</p>
                    <p className="text-sm mt-1" style={{ color: t.textSec }}>
                      Complete payment in one transaction
                    </p>
                  </div>
                  <div className="text-right">
                    {paymentOption === 'full' && (
                      <span className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: t.primary }}>
                        <Check className="h-3 w-3" /> Selected
                      </span>
                    )}
                    <p className="text-xl font-bold" style={{ color: t.primary }}>
                      {formatCurrency(totalOutstanding)}
                    </p>
                  </div>
                </div>
              </motion.button>

              {/* Partial Payment Option */}
              {allowPartial && selectedStudents.length === 0 && (
                <>
                  <motion.button
                    type="button"
                    onClick={() => setPaymentOption('partial')}
                    aria-pressed={paymentOption === 'partial'}
                    className="w-full p-4 rounded-xl text-left relative overflow-hidden"
                    style={{
                      background: paymentOption === 'partial' ? t.primarySoft : subtleBg,
                      border: `2px solid ${paymentOption === 'partial' ? t.primary : hairline}`,
                    }}
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                  >
                    {paymentOption === 'partial' && (
                      <motion.div
                        className="absolute top-0 left-0 w-1 h-full"
                        style={{ background: t.primary }}
                        layoutId="paymentIndicator"
                      />
                    )}
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold" style={{ color: t.text }}>Pay a partial amount</p>
                        <p className="text-sm mt-1" style={{ color: t.textSec }}>
                          Choose an amount to pay now; the balance remains due
                        </p>
                      </div>
                      {paymentOption === 'partial'
                        ? <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: t.primary }}><Check className="h-3 w-3" /> Selected</span>
                        : <span className="text-sm" style={{ color: t.textSec }}>Custom</span>}
                    </div>
                  </motion.button>

                  {/* Partial Amount Input */}
                  <AnimatePresence>
                    {paymentOption === 'partial' && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="mt-4"
                      >
                        <label htmlFor="partial-payment-amount" className="block text-sm font-medium mb-2" style={{ color: t.text }}>
                          Amount to pay now
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold" style={{ color: t.textTer }}>₦</span>
                          <input
                            id="partial-payment-amount"
                            type="number"
                            inputMode="decimal"
                            value={partialAmount || ''}
                            onChange={(e) =>
                              setPartialAmount(
                                Math.min(parseFloat(e.target.value) || 0, totalOutstanding)
                              )
                            }
                            max={totalOutstanding}
                            min={0}
                            aria-describedby="partial-payment-hint"
                            className="w-full rounded-xl py-3 pl-9 pr-4 text-lg font-semibold focus:outline-none focus:ring-2"
                            style={{
                              background: fieldBg,
                              border: `1px solid ${hairline}`,
                              color: t.text,
                            }}
                            placeholder="0.00"
                          />
                        </div>
                        <p id="partial-payment-hint" className="mt-2 text-xs" style={{ color: t.textSec }}>
                          Maximum {formatCurrency(totalOutstanding)}
                          {partialAmount > 0 && (
                            <> · Remaining after this payment: {formatCurrency(Math.max(0, totalOutstanding - partialAmount))}</>
                          )}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )}
            </GlassCard>
          </motion.div>
        )}

        {/* Step 3: Upload Proof */}
        {currentStep === 3 && (
          <motion.div
            key="step3"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
          >
            <GlassCard>
              <div className="flex items-center gap-3 mb-6">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center"
                  style={{ background: `${t.primary}20` }}
                >
                  <Upload className="w-6 h-6" style={{ color: t.primary }} />
                </div>
                <div>
                  <h3 className="text-lg font-bold" style={{ color: t.text }}>Upload Payment Proof</h3>
                  <p className="text-sm" style={{ color: t.textSec }}>
                    Add the reference from your {isTransfer ? 'bank confirmation' : 'POS receipt'} and attach a clear copy.
                  </p>
                </div>
              </div>

              <div
                className="mb-5 flex items-start gap-2.5 rounded-xl p-3"
                style={{ background: `${t.primary}08`, border: `1px solid ${t.primary}25` }}
              >
                <Receipt className="mt-0.5 h-4 w-4 shrink-0" style={{ color: t.primary }} />
                <p className="text-xs leading-5" style={{ color: t.textSec }}>
                  Both the transaction reference and receipt are required so the reviewer can match this payment.
                </p>
              </div>

              <div className="space-y-5">
                {/* Transaction Reference */}
                <div>
                  <label htmlFor="payment-transaction-reference" className="block text-sm font-medium mb-2" style={{ color: t.text }}>
                    Transaction Reference <span style={{ color: t.danger }}>*</span>
                  </label>
                  <input
                    id="payment-transaction-reference"
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    autoComplete="off"
                    aria-required="true"
                    className="w-full px-4 py-3 rounded-xl focus:outline-none focus:ring-2"
                    style={{
                      background: fieldBg,
                      border: `1px solid ${transactionRef ? t.mint + '80' : hairline}`,
                      color: t.text,
                    }}
                    placeholder={isTransfer ? 'Enter your bank transfer reference' : 'Enter your POS transaction ID'}
                  />
                  <p className="text-xs mt-1" style={{ color: t.textSec }}>
                    {isTransfer
                      ? 'The reference number from your bank transfer confirmation'
                      : 'The transaction ID on your POS receipt'}
                  </p>
                </div>

                {/* Receipt Upload */}
                <div>
                  <FileUploader
                    onFileSelect={(file) => {
                      setReceiptFile(file && !Array.isArray(file) ? file : null);
                    }}
                    accept="image/jpeg,image/jpg,image/png,application/pdf"
                    maxSize={5 * 1024 * 1024}
                    label={`Upload ${isTransfer ? 'Transfer Receipt' : 'POS Receipt'} *`}
                    description="Accepted: JPG, PNG, PDF (Max 5MB)"
                    showPreview={true}
                    multiple={false}
                  />
                  {/* Receipt upload status */}
                  {receiptFile && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-3 p-3 rounded-xl flex items-center gap-3"
                      style={{
                        background: 'rgba(48,255,172,0.10)',
                        border: `1px solid ${isLight ? '#CCF2DE' : 'rgba(48,255,172,0.30)'}`,
                      }}
                    >
                      <CheckCircle className="w-5 h-5" style={{ color: t.mint }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate" style={{ color: t.text }}>{receiptFile.name}</p>
                        <p className="text-xs" style={{ color: t.textSec }}>
                          {(receiptFile.size / 1024).toFixed(1)} KB • Ready to upload
                        </p>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-sm font-medium mb-2" style={{ color: t.text }}>
                    Additional Notes <span style={{ color: t.textSec }}>(Optional)</span>
                  </label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    className="w-full px-4 py-3 rounded-xl focus:outline-none focus:ring-2"
                    style={{
                      background: fieldBg,
                      border: `1px solid ${hairline}`,
                      color: t.text,
                    }}
                    placeholder="Any additional information for the reviewer..."
                  />
                </div>
              </div>
            </GlassCard>
          </motion.div>
        )}

        {/* Step 4: Confirmation */}
        {currentStep === 4 && (
          <motion.div
            key="step4"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
          >
            <GlassCard>
              <div className="flex items-center gap-3 mb-6">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center"
                  style={{ background: 'rgba(48,255,172,0.18)' }}
                >
                  <CheckCircle className="w-6 h-6" style={{ color: t.mint }} />
                </div>
                <div>
                  <h3 className="text-lg font-bold" style={{ color: t.text }}>Review & Submit</h3>
                  <p className="text-sm" style={{ color: t.textSec }}>
                    Verify your payment details before submitting
                  </p>
                </div>
              </div>

              {/* Summary Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                <div className="p-3 rounded-xl" style={{ background: subtleBg }}>
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: t.textSec }}>
                    Payment Method
                  </p>
                  <p className="text-sm font-semibold" style={{ color: t.text }}>
                    {isTransfer ? 'Bank Transfer' : 'POS'}
                  </p>
                </div>
                <div className="p-3 rounded-xl" style={{ background: subtleBg }}>
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: t.textSec }}>
                    Amount
                  </p>
                  <p className="text-sm font-semibold" style={{ color: t.primary }}>
                    {formatCurrency(totalToPay)}
                  </p>
                </div>
                <div className="p-3 rounded-xl sm:col-span-2" style={{ background: subtleBg }}>
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: t.textSec }}>
                    Transaction Reference
                  </p>
                  <p className="text-sm font-semibold break-all" style={{ color: t.text }}>{transactionRef}</p>
                </div>
                {notes.trim() && (
                  <div className="p-3 rounded-xl sm:col-span-2" style={{ background: subtleBg }}>
                    <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: t.textSec }}>
                      Note for reviewer
                    </p>
                    <p className="text-sm whitespace-pre-wrap break-words" style={{ color: t.text }}>
                      {notes.trim()}
                    </p>
                  </div>
                )}
              </div>

              {/* Students Summary */}
              <div className="mb-6 p-4 rounded-xl" style={{ background: t.primarySoft }}>
                <p className="text-xs uppercase tracking-wider mb-2" style={{ color: t.primary }}>
                  Payment For
                </p>
                <div className="space-y-1">
                  {studentsPayingFor.map((s, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4" style={{ color: t.mint }} />
                      <span className="text-sm" style={{ color: t.text }}>{s.full_name}</span>
                      <span className="text-xs" style={{ color: t.textSec }}>
                        ({s.reg_number})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Receipt Preview */}
              {receiptFile && (
                <div className="mb-6 p-4 rounded-xl" style={{ background: subtleBg }}>
                  <div className="flex items-center gap-2 mb-2">
                    <FileText className="w-4 h-4" style={{ color: t.mint }} />
                    <p className="text-sm font-medium" style={{ color: t.text }}>Receipt Attached</p>
                  </div>
                  <p className="text-xs truncate" style={{ color: t.textSec }}>
                    {receiptFile.name}
                  </p>
                </div>
              )}

              {/* Review expectation */}
              <div
                className="p-4 rounded-xl flex items-start gap-3"
                style={{ background: subtleBg, border: `1px solid ${hairline}` }}
              >
                <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: t.mint }} />
                <div>
                  <p className="text-sm font-medium" style={{ color: t.text }}>What happens next</p>
                  <p className="text-xs mt-1" style={{ color: t.textSec }}>
                    Your proof will be sent securely for admin review. Your payment is marked complete after it is approved.
                  </p>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Validation Error Message */}
      <AnimatePresence>
        {validationError && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-3 rounded-xl flex items-center gap-2"
            style={{
              background: isLight ? 'rgba(239,68,68,0.08)' : 'rgba(239,68,68,0.12)',
              border: `1px solid ${t.danger}40`,
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: t.danger }} />
            <p className="text-sm" style={{ color: t.danger }}>{validationError}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Buttons */}
      <div className="flex gap-2 sm:gap-3">
        {currentStep > 1 && (
          <motion.button
            onClick={() => {
              setValidationError('');
              setCurrentStep(currentStep - 1);
            }}
            disabled={submitting}
            className="flex-1 py-3 px-4 sm:py-4 sm:px-6 rounded-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed min-w-0"
            style={{
              background: fieldBg,
              border: `1px solid ${hairline}`,
              color: t.textSec,
            }}
            whileHover={submitting ? {} : { scale: 1.02 }}
            whileTap={submitting ? {} : { scale: 0.98 }}
          >
            Back
          </motion.button>
        )}

        {currentStep < 4 ? (
          <motion.button
            onClick={handleContinue}
            className="flex-1 py-3 px-4 sm:py-4 sm:px-6 rounded-xl font-semibold flex items-center justify-center gap-2 min-w-0"
            style={{
              background: canProceedToNext() ? t.gradOrange : fieldBg,
              color: canProceedToNext() ? 'white' : t.textSec,
            }}
            whileHover={canProceedToNext() ? { scale: 1.02 } : {}}
            whileTap={canProceedToNext() ? { scale: 0.98 } : {}}
          >
            {currentStep === 1
              ? isTransfer ? 'I’ve made the transfer' : 'Continue to amount'
              : currentStep === 2 ? 'Continue to proof' : 'Review submission'}
            <ArrowRight className="w-5 h-5" />
          </motion.button>
        ) : (
          <HoldToConfirm
            onConfirm={handleSubmit}
            loading={submitting}
            holdDuration={1500}
            label="Hold to submit for review"
            color={t.primary}
            className="flex-1 min-w-0"
          />
        )}
      </div>
    </div>
  );
}
