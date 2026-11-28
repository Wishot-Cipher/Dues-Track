import { getStoredAccessToken, supabase } from '@/config/supabase';
import { getOrgScope } from '@/utils/orgScope';
import { toAppUrl } from '@/utils/notificationLinks';

export type NotificationType = 'welcome' | 'payment_approved' | 'payment_rejected' | 'payment_pending' | 'payment_waived' | 'system';

interface CreateNotificationParams {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedPaymentId?: string;
  pushBody?: string;
}

/**
 * Send a push notification to a user via the server API
 */
async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  url?: string,
  tag?: string
): Promise<boolean> {
  try {
    // Current logged-in user is the caller
    const callerId = localStorage.getItem('pvx_member_id');
    const accessToken = getStoredAccessToken();
    if (!callerId || !accessToken) return false;
    
    const res = await fetch('/api/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'send-push',
        callerId,
        userId,
        title,
        body,
        url: toAppUrl(url || '/dashboard'),
        tag: tag || 'general',
      }),
    });

    const result = await res.json();

    if (!res.ok) {
      return false;
    }

    return result.sent > 0;
  } catch {
    return false;
  }
}

class NotificationService {
  /**
   * Create a new notification for a user
   */
  async createNotification(params: CreateNotificationParams): Promise<boolean> {
    try {
      const link = params.relatedPaymentId ? `/payment/${params.relatedPaymentId}` : null;
      const scope = getOrgScope();

      const insertData: Record<string, unknown> = {
        member_id: params.recipientId,
        type: params.type,
        title: params.title,
        message: params.message,
        link,
        is_read: false,
      };
      if (params.relatedPaymentId) {
        insertData.related_type = 'payment';
        insertData.related_id = params.relatedPaymentId;
      }
      if (scope) {
        insertData.organization_id = scope.orgId;
        insertData.group_id = scope.groupId;
      }

      const { error } = await supabase.from('notifications').insert(insertData);

      if (error) {
        if (
          params.type === 'payment_pending' &&
          params.relatedPaymentId &&
          error.code === '23505' &&
          error.message.includes('notifications_payment_event_once')
        ) {
          return true;
        }
        console.error('Error creating notification:', error);
        return false;
      }

      // Best-effort "top of phone" push for EVERY notification created
      // through here (welcome, role, ticket, handover…), not just the
      // hardcoded payment ones. In-app sound + the unread badge come
      // from the realtime subscription; this reaches the device when
      // the app is backgrounded or closed. Non-blocking — a push miss
      // never fails the notification.
      void sendPushNotification(
        params.recipientId,
        params.title,
        params.pushBody ?? params.message,
        link || '/notifications',
        `${params.type}:${params.relatedPaymentId ?? 'general'}`,
      );

      return true;
    } catch (error) {
      console.error('Error creating notification:', error);
      return false;
    }
  }

  /**
   * Send welcome notification to new user
   */
  async sendWelcomeNotification(userId: string, userName: string): Promise<boolean> {
    return this.createNotification({
      recipientId: userId,
      type: 'welcome',
      title: 'Welcome to Payvexo! 🎉',
      message: `Hi ${userName}! Your profile has been completed successfully. You can now view and manage your payments. Check your dashboard for active payment types.`,
    });
  }

  /**
   * Send payment approved notification
   */
  async sendPaymentApprovedNotification(
    userId: string,
    userName: string,
    paymentTypeName: string,
    amount: number,
    paymentId: string
  ): Promise<boolean> {
    const title = 'Payment Approved ✅';
    const message = `Great news ${userName}! Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" has been approved by the admin. Keep up the good work!`;
    
    // Send in-app notification
    return this.createNotification({
      recipientId: userId,
      type: 'payment_approved',
      title,
      message,
      relatedPaymentId: paymentId,
      pushBody: `Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" has been approved!`,
    });
  }

  /**
   * Send payment rejected notification
   */
  async sendPaymentRejectedNotification(
    userId: string,
    userName: string,
    paymentTypeName: string,
    amount: number,
    rejectionReason: string,
    paymentId: string
  ): Promise<boolean> {
    const title = 'Payment Rejected ❌';
    const message = `Hi ${userName}, your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" was rejected. Reason: ${rejectionReason}. You can resubmit your payment from the payment details page.`;
    
    // Send in-app notification
    return this.createNotification({
      recipientId: userId,
      type: 'payment_rejected',
      title,
      message,
      relatedPaymentId: paymentId,
      pushBody: `Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" was rejected. Reason: ${rejectionReason}`,
    });
  }

  /**
   * Send payment pending notification
   */
  async sendPaymentPendingNotification(
    userId: string,
    userName: string,
    paymentTypeName: string,
    amount: number,
    paymentId: string
  ): Promise<boolean> {
    const title = 'Payment Submitted ⏳';
    const message = `Hi ${userName}! Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" has been submitted successfully and is awaiting admin review. You'll be notified once it's processed.`;
    
    // Send in-app notification
    const inAppResult = await this.createNotification({
      recipientId: userId,
      type: 'payment_pending',
      title,
      message,
      relatedPaymentId: paymentId,
    });

    // Push notification is optional for pending (less urgent)
    return inAppResult;
  }

  /**
   * Send payment waived notification
   */
  async sendPaymentWaivedNotification(
    userId: string,
    userName: string,
    paymentTypeName: string,
    amount: number,
    waiverReason: string
  ): Promise<boolean> {
    const title = 'Payment Waived 🎁';
    const message = `Hi ${userName}! Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" has been waived. Reason: ${waiverReason}. You don't need to make this payment.`;
    
    // Send in-app notification
    return this.createNotification({
      recipientId: userId,
      type: 'payment_waived',
      title,
      message,
      pushBody: `Your payment of ₦${amount.toLocaleString()} for "${paymentTypeName}" has been waived!`,
    });
  }

  /**
   * Notify all approvers (admins/finsec) that a new payment was submitted
   */
  async notifyApproversOfNewPayment(paymentId: string, studentId: string, amount: number, paymentTypeId: string): Promise<boolean> {
    try {
      console.log('📩 Notifying approvers of new payment:', { paymentId, studentId, amount, paymentTypeId });
      
      // Call server API which uses Supabase service role to insert notifications
      // No auth token needed - API validates payment exists in database
      const res = await fetch('/api/notify-approvers', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ paymentId, studentId, amount, paymentTypeId }),
      });

      const result = await res.json();
      console.log('📩 notify-approvers response:', result);

      if (!res.ok) {
        console.error('notify-approvers API failed:', result);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error calling notify-approvers API:', error);
      return false;
    }
  }

  /**
   * Mark notification as read
   */
  async markAsRead(notificationId: string): Promise<boolean> {
    try {
      const userId = localStorage.getItem('pvx_member_id') || localStorage.getItem('current_user_id');
      if (!userId) throw new Error('Not authenticated');

      // Update Supabase DIRECTLY. A member marking THEIR OWN notification
      // read is allowed by RLS (notifications_update: member_id =
      // auth.uid()), so we don't need the serverless API for this — and
      // relying on it broke dev: Vite's SPA fallback serves index.html
      // with 200 OK for /api/* so `res.ok` was true while nothing was
      // ever updated. Match on id + member_id only (NEVER group_id — a
      // notification's group is often a different tier than the reader's
      // active group, which silently matched 0 rows).
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('member_id', userId);
      if (error) {
        console.error('Error marking notification as read:', error);
        return false;
      }
      // Tell the bell (and any open list) to refresh its unread count
      // instantly — realtime can lag or be disabled, and the user
      // shouldn't have to refresh the page to see the badge drop.
      try { window.dispatchEvent(new CustomEvent('pvx:notifications-changed')); } catch { /* noop */ }
      return true;
    } catch (error) {
      console.error('Error marking notification as read:', error);
      return false;
    }
  }

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(userId: string): Promise<boolean> {
    try {
      const currentUserId = localStorage.getItem('pvx_member_id') || localStorage.getItem('current_user_id');
      if (!currentUserId || currentUserId !== userId) {
        throw new Error('Not authenticated or mismatched user');
      }

      // Direct Supabase update (see markAsRead for why we don't use the
      // serverless API). Member-scoped only — NOT group-scoped, so every
      // unread notification across all tiers clears and the bell count
      // actually reaches zero.
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('member_id', userId)
        .eq('is_read', false);
      if (error) {
        console.error('Error marking all notifications as read:', error);
        return false;
      }
      try { window.dispatchEvent(new CustomEvent('pvx:notifications-changed')); } catch { /* noop */ }
      return true;
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
      return false;
    }
  }

  /**
   * Delete a notification
   */
  async deleteNotification(notificationId: string): Promise<boolean> {
    try {
      const dScope = getOrgScope();
      let delQ = supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId);
      if (dScope) {
        delQ = delQ.eq('organization_id', dScope.orgId);
        delQ = delQ.eq('group_id', dScope.groupId);
      }
      const { error } = await delQ;

      if (error) {
        console.error('Error deleting notification:', error);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error deleting notification:', error);
      return false;
    }
  }

  /**
   * Delete all read notifications for a user
   * Safe to call — payment proof lives in the payments table, not notifications.
   */
  async deleteAllRead(userId: string): Promise<boolean> {
    try {
      const dScope = getOrgScope();
      let delQ = supabase
        .from('notifications')
        .delete()
        .eq('member_id', userId)
        .eq('is_read', true);
      if (dScope) {
        delQ = delQ.eq('organization_id', dScope.orgId);
        delQ = delQ.eq('group_id', dScope.groupId);
      }
      const { error } = await delQ;

      if (error) {
        console.error('Error deleting read notifications:', error);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error deleting read notifications:', error);
      return false;
    }
  }
}

export const notificationService = new NotificationService();
export default notificationService;