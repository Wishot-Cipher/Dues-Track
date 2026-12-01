/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useAppNav } from '@/hooks/useAppNav';
import { motion } from "framer-motion";
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle,
  CalendarDays,
  Info,
  TrendingUp,
  RefreshCw,
} from "lucide-react";
import { supabase, STORAGE_BUCKETS } from "@/config/supabase";
import { useAuth } from '@/hooks/useAppAuth';
import { useToast } from "@/hooks/useToast";
import { useTheme, getDashboardTokens } from '@/hooks/useTheme';
import GlassCard from "@/components/ui/GlassCard";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { formatCurrency } from "@/utils/formatters";
import { PrivacyMask } from '@/components/ui/PrivacyMask';
import PaymentMethodSelector from "@/components/student/PaymentMethodSelector";
import QRCodeGenerator from "@/components/student/QRCodeGenerator";
import PayForOthersModal from "@/components/student/PayForOthersModal";
import PaymentSubmissionFlow from "@/components/student/PaymentSubmissionFlow";
import Footer from "@/components/Footer";
import notificationService from "@/services/notificationService";
import { SuccessCelebration } from "@/components/ui/Confetti";
import PageWrapper from "@/components/ui/PageWrapper";
import { compressImage, validateFile } from '@/utils/compressImage';
import { getOrgScope } from "@/utils/orgScope";

// ── NEW IMPORTS ───────────────────────────────────────────────────────────────
import PaymentTimeline from "@/components/student/PaymentTimeline";
import { LateFeeWaiverRequest } from "@/components/student/PaymentSocialFeatures";
import { OfflineBanner, useOfflineQueue } from "@/components/student/OfflinePaymentQueue";

type PaymentMethod = "bank_transfer" | "cash" | "pos";

interface PaymentType {
  id: string;
  title: string;
  description: string;
  amount: number;
  deadline: string;
  category: string;
  icon: string;
  color: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  allow_partial: boolean;
  approver_name: string;
}

interface ExistingPayment {
  id: string;
  amount: number;
  status: string;
  transaction_ref: string;
  receipt_url: string;
  notes: string | null;
  payment_method: string;
  rejection_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

interface Student {
  id: string;
  full_name: string;
  reg_number: string;
  level: string;
}

// ── The core submit logic, extracted so it can be wrapped by useOfflineQueue ─
type SubmitPayload = {
  method: PaymentMethod;
  transactionRefValue: string;
  receiptFileValue: File | null;
  notesValue: string;
  paymentOptionValue: "full" | "partial";
  amountValue: number;
};

export default function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { go: navigate } = useAppNav();
  const { user } = useAuth();
  const toast = useToast();
  const { theme } = useTheme();
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';

  const [paymentType, setPaymentType] = useState<PaymentType | null>(null);
  const [existingPayments, setExistingPayments] = useState<ExistingPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [step, setStep] = useState<"method" | "qr" | "upload">("method");
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [showPayForOthers, setShowPayForOthers] = useState(false);
  const [selectedStudents, setSelectedStudents] = useState<Student[]>([]);
  const [includeSelf, setIncludeSelf] = useState(false);

  const [paymentOption] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState<number>(0);

  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationMessage, setCelebrationMessage] = useState("");

  // ── Derived payment status ──────────────────────────────────────────────
  const totalPaid = existingPayments
    .filter((p) => p.status === "approved")
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const paymentTypeAmount = Number(paymentType?.amount) || 0;
  const remainingAmount = paymentTypeAmount - totalPaid;
  const isFullyPaid = remainingAmount <= 0;
  const hasPendingPayment = existingPayments.some((p) => p.status === "pending");
  const isWaived = existingPayments.some(
    (p) => p.status === "approved" && p.transaction_ref?.startsWith("WAIVED-")
  );
  const progressPercentage = paymentTypeAmount > 0 ? (totalPaid / paymentTypeAmount) * 100 : 0;

  // ── Late fee calculation ────────────────────────────────────────────────
  const paymentDeadline = paymentType?.deadline ? new Date(paymentType.deadline) : null;
  const perDayLate = Number((paymentType as any)?.late_fee_per_day || 0);
  let currentUserAccumulatedLate = 0;
  try {
    if (paymentDeadline && new Date() > paymentDeadline && perDayLate > 0) {
      const totalPaidBeforeDeadline = existingPayments
        .filter(p => p.status === 'approved')
        .reduce((sum, p) => {
          try {
            const submittedStr = p.submitted_at || (p as any).created_at || p.reviewed_at;
            const submitted = submittedStr ? new Date(submittedStr) : null;
            if (submitted && submitted.getTime() <= paymentDeadline.getTime()) {
              return sum + (Number(p.amount) || 0);
            }
          } catch (_) { /* ignore */ }
          return sum;
        }, 0);

      const remainingAtDeadline = Math.max(0, paymentTypeAmount - totalPaidBeforeDeadline);
      if (remainingAtDeadline <= 0) {
        currentUserAccumulatedLate = 0;
      } else {
        const daysOverdue = Math.floor((Date.now() - paymentDeadline.getTime()) / (1000 * 60 * 60 * 24));
        if (daysOverdue > 0) currentUserAccumulatedLate = daysOverdue * perDayLate;
      }
    }
  } catch (_) {
    currentUserAccumulatedLate = 0;
  }

  const currentUserOutstanding = Math.max(0, remainingAmount) + currentUserAccumulatedLate;

  // ── Data fetching ───────────────────────────────────────────────────────
  useEffect(() => {
    fetchPaymentDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (paymentType) setAmount(paymentOption === "full" ? currentUserOutstanding : 0);
  }, [paymentOption, paymentType, currentUserOutstanding]);

  const fetchPaymentDetails = async () => {
    if (!navigator.onLine) return;
    try {
      setLoading(true);
      const scope = getOrgScope();

      let typeQ = supabase.from("payment_types").select("*").eq("id", id);
      if (scope) typeQ = typeQ.eq("organization_id", scope.orgId);
      const { data: typeData, error: typeError } = await typeQ.single();
      if (typeError) throw typeError;
      setPaymentType(typeData);

      let pmtQ = supabase
        .from("payments")
        .select("*")
        .eq("payment_type_id", id)
        .eq("member_id", user?.id)
        .order("created_at", { ascending: false });
      if (scope) pmtQ = pmtQ.eq("organization_id", scope.orgId);
      const { data: paymentsData } = await pmtQ;
      setExistingPayments(paymentsData || []);
    } catch (error) {
      console.error("Error fetching payment details:", error);
      toast.error("Failed to load payment details");
    } finally {
      setLoading(false);
    }
  };

  // ── Core submit function (passed into useOfflineQueue) ──────────────────
  const submitPaymentWithData = async (options: SubmitPayload) => {
    const {
      method, transactionRefValue, receiptFileValue,
      notesValue, paymentOptionValue, amountValue,
    } = options;

    if (method !== "cash" && !receiptFileValue) { toast.error("Please upload a receipt"); return false; }
    if (method !== "cash" && !transactionRefValue.trim()) { toast.error("Please enter transaction reference"); return false; }
    if (paymentOptionValue === "partial" && amountValue <= 0) { toast.error("Please enter a valid amount"); return false; }
    if (paymentOptionValue === "partial" && amountValue > currentUserOutstanding) {
      toast.error(`Amount cannot exceed remaining balance of ${formatCurrency(currentUserOutstanding)}`);
      return false;
    }

    try {
      setSubmitting(true);
      if (!user) { toast.error("User not found"); return false; }

      const students: Student[] = [];
      if (selectedStudents.length > 0) students.push(...selectedStudents);
      if (includeSelf || (selectedStudents.length === 0 && !isFullyPaid)) {
        students.push({
          id: user.id, full_name: user.full_name,
          reg_number: user.reg_number, level: user.level,
          ...({ outstanding: currentUserOutstanding } as any),
        } as any);
      }
      if (students.length === 0) { toast.error("No students to pay for"); return false; }

      for (const student of students) {
        let receiptUrl = "";

        if (method !== "cash" && receiptFileValue) {
          // Validate and compress before upload — reduces storage ~10x
          const validationError = validateFile(receiptFileValue);
          if (validationError) { toast.error(validationError); return false; }
          const fileToUpload = await compressImage(receiptFileValue);

          const fileExt = fileToUpload.name.split(".").pop();
          const fileName = `${student.id}_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
          const filePath = `receipts/${fileName}`;

          const { error: uploadError } = await supabase.storage
            .from(STORAGE_BUCKETS.RECEIPTS)
            .upload(filePath, fileToUpload);
          if (uploadError) { toast.error(`Failed to upload receipt: ${uploadError.message}`); throw uploadError; }

          const { data: urlData } = supabase.storage.from(STORAGE_BUCKETS.RECEIPTS).getPublicUrl(filePath);
          receiptUrl = urlData.publicUrl;
        }

        const finalTransactionRef = method === "cash"
          ? `CASH-QR-${student.reg_number}-${Date.now()}`
          : `${transactionRefValue}-${student.reg_number}`;

        const amountToInsert = paymentOptionValue === 'full'
          ? (student as any).outstanding ?? currentUserOutstanding
          : amountValue;

        const scope = getOrgScope();
        let orgId: string | null = scope?.orgId || null;
        let groupId: string | null = null;
        if (!orgId) {
          const { data: memberRow } = await supabase
            .from('organization_members').select('organization_id, group_id').eq('id', student.id).single();
          if (memberRow) { orgId = memberRow.organization_id; groupId = memberRow.group_id; }
        }
        if (orgId && !groupId) {
          const { data: memberRow } = await supabase
            .from('organization_members').select('group_id').eq('id', student.id).single();
          groupId = memberRow?.group_id || null;
        }

        const paymentInsert: Record<string, unknown> = {
          member_id: student.id, payment_type_id: id,
          amount: amountToInsert, transaction_ref: finalTransactionRef,
          receipt_url: receiptUrl || null, notes: notesValue.trim() || null,
          status: "pending", payment_method: method,
          paid_by: student.id !== user.id ? user.id : null,
        };
        if (orgId) paymentInsert.organization_id = orgId;
        if (groupId) paymentInsert.group_id = groupId;

        const { data: insertedPayment, error: insertError } = await supabase
          .from("payments").insert(paymentInsert).select().single();
        if (insertError) throw insertError;

        if (insertedPayment) {
          const notifyAmount = paymentOptionValue === 'full'
            ? ((student as any).outstanding ?? currentUserOutstanding ?? amountValue)
            : amountValue;
          notificationService.sendPaymentPendingNotification(
            student.id, student.full_name, paymentType?.title || "Payment", notifyAmount, insertedPayment.id
          ).catch(err => console.warn("Student notification failed:", err));
          notificationService.notifyApproversOfNewPayment(
            insertedPayment.id, student.id, notifyAmount, id || ""
          ).catch(err => console.warn("Approver notification failed:", err));
        }
      }

      const message = selectedStudents.length > 0
        ? `Payment submitted for ${selectedStudents.length + (includeSelf ? 1 : 0)} student(s)!`
        : "Payment submitted successfully!";

      setCelebrationMessage(message);
      setShowCelebration(true);
      return true;
    } catch (error: unknown) {
      console.error("Error submitting payment:", error);
      if (error && typeof error === "object" && "code" in error) {
        const dbError = error as { code: string; message: string };
        if (dbError.code === "23505") toast.error("This transaction reference has already been used.");
        else toast.error(dbError.message || "Failed to submit payment");
      } else {
        toast.error("Failed to submit payment");
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  // ── Wrap with offline queue ─────────────────────────────────────────────
  const submitPaymentWithDataForQueue = async (data: SubmitPayload): Promise<void> => {
    await submitPaymentWithData(data);
  };

  const { wrappedSubmit, isOnline, queuedCount, flushing } = useOfflineQueue(submitPaymentWithDataForQueue);

  const handleMethodSelect = (method: PaymentMethod) => {
    setSelectedMethod(method);
    if (method === "cash") setStep("qr");
    else setStep("upload");
  };

  const handleResubmitRejected = (_rejectedPayment: ExistingPayment) => {
    setStep("method");
  };
  void handleResubmitRejected;

  // ── Loading / not found states ──────────────────────────────────────────
  if (loading) return <LoadingSpinner fullScreen size="xl" text="Loading payment details..." />;

  if (!paymentType) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: t.bgWash }}
      >
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center max-w-md">
          <motion.div
            initial={{ scale: 0.8 }} animate={{ scale: 1 }}
            transition={{ type: 'spring', damping: 15 }}
            className="w-20 h-20 mx-auto mb-6 rounded-2xl flex items-center justify-center"
            style={{ background: `${t.danger}15`, border: `1px solid ${t.danger}30` }}
          >
            <AlertCircle className="w-10 h-10" style={{ color: t.danger }} />
          </motion.div>
          <h2 className="text-2xl font-bold mb-3" style={{ color: t.text }}>Payment Not Found</h2>
          <p className="text-sm mb-6" style={{ color: t.textSec }}>
            This payment type may have been removed or the link is invalid.
          </p>
          <motion.button
            onClick={() => navigate("/dashboard")}
            className="px-6 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 mx-auto"
            style={{ background: t.gradOrange, color: 'white', boxShadow: `0 4px 20px ${t.primary}40` }}
            whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
          >
            <ArrowLeft size={20} /> Back to Dashboard
          </motion.button>
        </motion.div>
      </div>
    );
  }

  return (
    <PageWrapper noPadding className="py-2 sm:py-6" style={{ background: t.bgWash }}>
      <SuccessCelebration
        isVisible={showCelebration}
        title="Payment Submitted! 🎉"
        subtitle={celebrationMessage + " Awaiting approval."}
        onClose={() => {
          setShowCelebration(false);
          navigate("/dashboard", { state: { refresh: true }, replace: true });
        }}
        autoCloseDuration={4000}
      />

      <div className="w-full max-w-4xl mx-auto px-2 sm:px-6 lg:px-8 overflow-x-hidden">
        <div className="w-full space-y-6 relative z-10">

          {/* ── Offline banner ── */}
          <OfflineBanner isOnline={isOnline} queuedCount={queuedCount} flushing={flushing} />

          {/* ── Header ── */}
          <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
            <button
              onClick={() => navigate("/dashboard")}
              className="flex items-center justify-center sm:justify-start gap-2 mb-4 px-3 py-2 rounded-lg transition-colors w-auto outline outline-orange-500 mt-2"
              style={{ color: t.textSec }}
              onMouseEnter={(e) => (e.currentTarget.style.color = t.primary)}
              onMouseLeave={(e) => (e.currentTarget.style.color = t.textSec)}
            >
              <ArrowLeft size={20} />
              <span className="font-medium">Back to Dashboard</span>
            </button>
          </motion.div>

          {/* ── Payment Type Info ── */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <div
              className="overflow-hidden rounded-3xl"
              style={{
                background: t.card,
                border: `1px solid ${t.cardBorder}`,
                boxShadow: `0 8px 24px ${t.primary}0A`,
              }}
            >
              <div className="h-1" style={{ background: t.gradOrange }} />
              <div className="p-4 sm:p-6">
                <div className="flex items-start gap-3 sm:gap-5">
                  <motion.div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl sm:h-14 sm:w-14 sm:rounded-2xl sm:text-3xl"
                    style={{
                      background: `${paymentType.color}14`,
                      border: `1px solid ${paymentType.color}30`,
                    }}
                    whileHover={{ scale: 1.04 }}
                  >
                    {paymentType.icon}
                  </motion.div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: t.primary }}>
                        {paymentType.category || 'Payment due'}
                      </p>
                      {paymentType.allow_partial && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-semibold sm:py-1 sm:text-[10px]"
                          style={{ background: `${t.mint}14`, color: t.mint, border: `1px solid ${t.mint}30` }}
                        >
                          Partial payments
                        </span>
                      )}
                    </div>
                    <h1 className="mt-1 break-words text-lg font-bold leading-tight tracking-tight sm:text-2xl" style={{ color: t.text }}>
                      {paymentType.title}
                    </h1>
                    <p className="mt-1.5 max-w-2xl text-xs leading-5 sm:mt-2 sm:text-sm sm:leading-6" style={{ color: t.textSec }}>
                      {paymentType.description}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div
                    className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 sm:block sm:min-w-[190px] sm:rounded-2xl sm:p-4"
                    style={{ background: t.primarySoft, border: `1px solid ${t.primaryRing}` }}
                  >
                    <div className="min-w-0">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.1em] sm:text-[10px] sm:tracking-[0.12em]" style={{ color: t.textSec }}>
                        {totalPaid > 0 ? 'Remaining balance' : 'Amount due'}
                      </p>
                      {totalPaid > 0 && (
                        <p className="mt-0.5 text-[10px] sm:mt-1 sm:text-[11px]" style={{ color: t.textSec }}>
                          {formatCurrency(totalPaid)} already approved
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 text-lg font-bold tracking-tight sm:mt-1 sm:text-2xl" style={{ color: t.primary }}>
                      <PrivacyMask>
                        {formatCurrency(paymentOption === 'full' ? currentUserOutstanding : amount)}
                      </PrivacyMask>
                    </p>
                  </div>

                  {paymentType.deadline && (
                    <div
                      className="inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium"
                      style={{
                        background: isLight ? '#F7F3EF' : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${t.cardBorder}`,
                        color: t.textSec,
                      }}
                    >
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" style={{ color: t.textTer }} />
                      Due {new Date(paymentType.deadline).toLocaleDateString('en-NG', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>

          {/* ── Payment Progress ── */}
          {(totalPaid > 0 || existingPayments.length > 0) && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
              <div
                className="rounded-2xl overflow-hidden"
                style={{ background: t.card, border: `1px solid ${t.cardBorder}` }}
              >
                <div
                  className="px-5 py-4 flex items-center gap-3"
                  style={{ borderBottom: `1px solid ${t.cardBorder}` }}
                >
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${t.mint}15` }}>
                    <TrendingUp className="w-5 h-5" style={{ color: t.mint }} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold" style={{ color: t.text }}>Payment Progress</h3>
                    <p className="text-xs" style={{ color: t.textSec }}>Track your payment status</p>
                  </div>
                </div>

                <div className="p-4 sm:p-5">
                  <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-5">
                    {[
                      {
                        label: currentUserAccumulatedLate > 0 ? 'BASE DUE' : 'TOTAL DUE',
                        value: paymentTypeAmount,
                        color: t.primary,
                        gradient: t.gradOrange,
                      },
                      { label: 'PAID', value: totalPaid, color: t.mint, gradient: t.mint },
                      {
                        label: 'REMAINING',
                        value: Math.max(0, currentUserOutstanding),
                        color: currentUserOutstanding <= 0 ? t.mint : t.amber,
                        gradient: currentUserOutstanding <= 0 ? t.mint : t.amber,
                      },
                    ].map((card) => (
                      <motion.div
                        key={card.label}
                        className="text-center p-2.5 sm:p-4 rounded-xl relative overflow-hidden"
                        style={{
                          background: `linear-gradient(135deg, ${card.color}10 0%, ${card.color}05 100%)`,
                          border: `1px solid ${card.color}20`,
                        }}
                        whileHover={{ scale: 1.02 }}
                      >
                        <div className="absolute top-0 left-0 right-0 h-1" style={{ background: card.gradient }} />
                        <p className="text-[10px] sm:text-xs mb-1 font-medium" style={{ color: t.textSec }}>{card.label}</p>
                        <p className="text-sm sm:text-xl font-bold truncate" style={{ color: card.color }}>
                          <PrivacyMask>{formatCurrency(card.value)}</PrivacyMask>
                        </p>
                      </motion.div>
                    ))}
                  </div>

                  {/* ── Late fee breakdown ── */}
                  {currentUserAccumulatedLate > 0 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mb-5 p-4 rounded-xl"
                      style={{
                        background: `linear-gradient(135deg, ${t.danger}08 0%, transparent 100%)`,
                        border: `1px solid ${t.danger}20`,
                      }}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <AlertCircle className="w-4 h-4" style={{ color: t.danger }} />
                        <span className="text-sm font-semibold" style={{ color: t.danger }}>
                          Late Payment Fees Applied
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs" style={{ color: t.textSec }}>Base Amount</p>
                          <p className="font-semibold" style={{ color: t.text }}><PrivacyMask>{formatCurrency(paymentTypeAmount)}</PrivacyMask></p>
                        </div>
                        <div>
                          <p className="text-xs" style={{ color: t.textSec }}>Late Fees</p>
                          <p className="font-semibold" style={{ color: t.danger }}>
                            +<PrivacyMask>{formatCurrency(currentUserAccumulatedLate)}</PrivacyMask>
                          </p>
                        </div>
                        <div className="col-span-2 pt-2 mt-2" style={{ borderTop: `1px solid ${t.cardBorder}` }}>
                          <div className="flex justify-between items-center">
                            <p className="text-xs" style={{ color: t.textSec }}>Total Due (incl. late fees)</p>
                            <p className="font-bold" style={{ color: t.text }}>
                              <PrivacyMask>{formatCurrency(paymentTypeAmount + currentUserAccumulatedLate)}</PrivacyMask>
                            </p>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs mt-3" style={{ color: t.textSec }}>
                        Late fee: <PrivacyMask>{formatCurrency(perDayLate)}</PrivacyMask>/day ×{' '}
                        {Math.floor((Date.now() - (paymentDeadline?.getTime() || 0)) / (1000 * 60 * 60 * 24))} days overdue
                      </p>

                      {/* ── Late fee waiver request ── */}
                      {user && (
                        <LateFeeWaiverRequest
                          paymentTypeId={id!}
                          paymentTypeName={paymentType.title}
                          lateFeeAmount={currentUserAccumulatedLate}
                          memberId={user.id}
                          memberName={user.full_name}
                          className="mt-3"
                        />
                      )}
                    </motion.div>
                  )}

                  {/* ── Progress bar ── */}
                  <div className="relative">
                    <div className="w-full h-4 rounded-full overflow-hidden" style={{ background: isLight ? 'rgba(15,7,3,0.08)' : 'rgba(255, 255, 255, 0.1)' }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, progressPercentage)}%` }}
                        transition={{ duration: 1, delay: 0.5, ease: "easeOut" }}
                        className="h-full rounded-full relative"
                        style={{ background: t.gradOrange }}
                      >
                        <div
                          className="absolute inset-0 opacity-50"
                          style={{
                            background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.3) 50%, transparent 100%)',
                            animation: 'shimmer 2s infinite',
                          }}
                        />
                      </motion.div>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <p className="text-xs font-medium" style={{ color: t.textSec }}>
                        {progressPercentage.toFixed(0)}% Complete
                      </p>
                      {isFullyPaid && (
                        <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: t.mint }}>
                          <CheckCircle className="w-4 h-4" /> Fully Paid
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── Payment Timeline (replaces flat list) ── */}
          {existingPayments.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
              <GlassCard className="w-full min-w-0 overflow-hidden">
                <PaymentTimeline
                  payments={existingPayments}
                  paymentTypeName={paymentType.title}
                />
                {/* Resubmit button for rejected payments */}
                {existingPayments.some(p => p.status === 'rejected') && (
                  <div className="mt-5 pt-4" style={{ borderTop: `1px solid ${t.cardBorder}` }}>
                    <motion.button
                      onClick={() => handleResubmitRejected(existingPayments.find(p => p.status === 'rejected')!)}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-white transition-all"
                      style={{ background: t.gradOrange, boxShadow: `0 4px 16px ${t.primary}30` }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <RefreshCw className="w-4 h-4" />
                      Resubmit Rejected Payment
                    </motion.button>
                  </div>
                )}
              </GlassCard>
            </motion.div>
          )}

          {/* ── Fully paid / waived ── */}
          {isFullyPaid && (
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.4 }}>
              <GlassCard className="w-full">
                <div className="text-center p-8">
                  <CheckCircle className="w-16 h-16 mx-auto mb-4" style={{ color: isWaived ? '#6366F1' : t.mint }} />
                  <h2 className="text-2xl font-bold mb-2" style={{ color: t.text }}>
                    {isWaived ? 'Payment Waived! 🔓' : 'Payment Complete! 🎉'}
                  </h2>
                  <p style={{ color: t.textSec }}>
                    {isWaived
                      ? 'This payment has been waived by the class administration.'
                      : 'You have fully paid for this requirement.'}
                  </p>
                </div>
              </GlassCard>
            </motion.div>
          )}

          {/* ── Pending review warning ── */}
          {!isFullyPaid && hasPendingPayment && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
              <GlassCard className="w-full">
                <div className="flex items-start gap-4 p-4" style={{ background: `${t.amber}10` }}>
                  <Info className="w-6 h-6 shrink-0 mt-1" style={{ color: t.amber }} />
                  <div className="min-w-0">
                    <p className="font-bold mb-1" style={{ color: t.text }}>Payment Pending Review</p>
                    {(() => {
                      // Surface the installment in flight: what they've SUBMITTED
                      // (pending, not yet approved) against the full due, so a
                      // part-payer sees "₦X of ₦Y submitted" instead of a bare
                      // "awaiting approval" with no sense of where they stand.
                      const pendingSubmitted = existingPayments
                        .filter((p) => p.status === 'pending')
                        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
                      const settledPlusPending = totalPaid + pendingSubmitted;
                      const stillRemaining = Math.max(0, paymentTypeAmount - settledPlusPending);
                      return (
                        <>
                          <p className="text-sm" style={{ color: t.textSec }}>
                            You've submitted{' '}
                            <span className="font-bold" style={{ color: t.text }}>
                              <PrivacyMask>{formatCurrency(pendingSubmitted)}</PrivacyMask>
                            </span>{' '}
                            of{' '}
                            <span className="font-bold" style={{ color: t.text }}>
                              <PrivacyMask>{formatCurrency(paymentTypeAmount)}</PrivacyMask>
                            </span>
                            {totalPaid > 0 && (
                              <> (after a prior <PrivacyMask>{formatCurrency(totalPaid)}</PrivacyMask> already approved)</>
                            )}
                            . An admin will review it shortly.
                          </p>
                          {stillRemaining > 0 && (
                            <p className="text-xs mt-1.5" style={{ color: t.amber }}>
                              Once approved, <PrivacyMask>{formatCurrency(stillRemaining)}</PrivacyMask> will remain on this due — you can pay the rest in another installment.
                            </p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          )}

          {/* ── Payment form ── */}
          {!isFullyPaid && !hasPendingPayment && (
            <>
              {step === "method" && (
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
                  <PaymentMethodSelector
                    selectedMethod={selectedMethod}
                    onMethodSelect={handleMethodSelect}
                    onPayForOthers={() => setShowPayForOthers(true)}
                    showPayForOthers={true}
                  />
                </motion.div>
              )}

              {step === "qr" && selectedMethod === "cash" && user && (() => {
                const selectedWithOutstanding = selectedStudents.map(s => ({ ...s, outstanding: currentUserOutstanding }));
                const isSoloPayment = selectedStudents.length === 0 && !includeSelf;
                const studentsForTotal = [...selectedWithOutstanding];
                if ((includeSelf || isSoloPayment) && !studentsForTotal.some(s => s.id === user.id)) {
                  studentsForTotal.push({ id: user.id, full_name: user.full_name, reg_number: user.reg_number, level: user.level, outstanding: currentUserOutstanding } as any);
                }
                const effectiveStudentCount = studentsForTotal.length > 0 ? studentsForTotal.length : 1;
                const totalAmount = paymentOption === 'full'
                  ? studentsForTotal.reduce((sum, s) => sum + (Number((s as any).outstanding ?? currentUserOutstanding ?? amount) || 0), 0)
                  : (effectiveStudentCount * amount);
                return (
                  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                    <QRCodeGenerator
                      studentId={user.id}
                      studentName={user.full_name}
                      studentRegNumber={user.reg_number}
                      paymentTypeId={id!}
                      paymentTypeName={paymentType.title}
                      amount={totalAmount}
                      totalStudents={effectiveStudentCount}
                      selectedStudents={selectedWithOutstanding}
                      includeSelf={isSoloPayment ? true : includeSelf}
                      onBack={() => setStep("method")}
                    />
                  </motion.div>
                );
              })()}

              {step === "upload" && (selectedMethod === "bank_transfer" || selectedMethod === "pos") && (
                <PaymentSubmissionFlow
                  paymentMethod={selectedMethod as "bank_transfer" | "pos"}
                  paymentType={paymentType}
                  currentUserOutstanding={currentUserOutstanding}
                  accumulatedLateFees={currentUserAccumulatedLate}
                  allowPartial={paymentType.allow_partial}
                  selectedStudents={selectedStudents}
                  includeSelf={includeSelf}
                  currentUser={{
                    id: user?.id || "",
                    full_name: user?.full_name || "",
                    reg_number: user?.reg_number || "",
                    level: user?.level,
                  }}
                  onBack={() => setStep("method")}
                  onSubmit={async (data) => {
                    // Block receipt uploads when offline
                    if (!isOnline && data.receiptFile) {
                      toast.error("Receipt upload requires an internet connection. Please reconnect and try again.");
                      return;
                    }
                    await wrappedSubmit({
                      method: selectedMethod as PaymentMethod,
                      transactionRefValue: data.transactionRef,
                      receiptFileValue: data.receiptFile,
                      notesValue: data.notes,
                      paymentOptionValue: data.paymentOption,
                      amountValue: data.amount,
                    });
                  }}
                  submitting={submitting}
                />
              )}
            </>
          )}
        </div>
      </div>

      <PayForOthersModal
        isOpen={showPayForOthers}
        onClose={() => setShowPayForOthers(false)}
        paymentTypeId={id!}
        paymentTypeName={paymentType.title}
        amount={paymentType.amount}
        currentStudentId={user?.id || ""}
        currentUserHasPaid={isFullyPaid}
        onProceed={(students, _totalAmount, includeSelfFlag) => {
          setSelectedStudents(students);
          setIncludeSelf(includeSelfFlag);
          setShowPayForOthers(false);
          setStep("method");
        }}
      />
      <Footer />
    </PageWrapper>
  );
}