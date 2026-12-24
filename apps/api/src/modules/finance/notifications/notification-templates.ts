import { FinNotificationEventType, FinNotificationChannel } from '@schoolos/database';

export interface TemplateContext {
  schoolName: string;
  guardianName: string;
  studentName?: string;
  studentNumber?: string;
  amount?: number | string;
  currency?: string;
  reference?: string;
  invoiceNumber?: string;
  receiptNumber?: string;
  walletNumber?: string;
  walletBalance?: number | string;
  dueDate?: string | Date;
  reason?: string;
  portalUrl?: string;
  paymentChannel?: string;
}

export interface RenderedNotification {
  subject?: string;
  title: string;
  body: string;
}

function fmt(amount: number | string | undefined, currency = '₦'): string {
  const n = Number(amount) || 0;
  return `${currency}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export class NotificationTemplates {
  static render(
    eventType: FinNotificationEventType,
    channel: FinNotificationChannel,
    ctx: TemplateContext
  ): RenderedNotification {
    const school = ctx.schoolName || 'CortexEdu Academy';
    const guardian = ctx.guardianName || 'Parent/Guardian';
    const ward = ctx.studentName ? `${ctx.studentName}${ctx.studentNumber ? ` (${ctx.studentNumber})` : ''}` : 'your ward';
    const formattedAmount = fmt(ctx.amount, ctx.currency ? (ctx.currency === 'NGN' ? '₦' : ctx.currency) : '₦');
    const formattedBalance = ctx.walletBalance !== undefined ? fmt(ctx.walletBalance, '₦') : undefined;
    const ref = ctx.reference || ctx.receiptNumber || ctx.invoiceNumber || 'N/A';
    const portalUrl = ctx.portalUrl || 'http://localhost:3002/dashboard/finance/portal';

    switch (eventType) {
      case FinNotificationEventType.PAYMENT_SUCCESS: {
        const title = `Payment Confirmed: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Payment Receipt Confirmation*\n\nDear ${guardian},\n\nWe have successfully received your payment of *${formattedAmount}* for *${ward}*.\n\n• Reference: ${ref}\n• Channel: ${ctx.paymentChannel || 'Online'}\n• Date: ${new Date().toLocaleDateString('en-NG')}\n\nYour official electronic receipt is now available in your portal:\n${portalUrl}\n\nThank you for your prompt partnership!`,
          };
        }
        return {
          subject: `${school} — Payment Confirmation (${formattedAmount}) for ${ward}`,
          title,
          body: `Dear ${guardian},\n\nThis is to confirm that your payment of ${formattedAmount} for ${ward} has been successfully verified and credited to ${school}.\n\nTransaction Details:\n- Payment Reference: ${ref}\n- Method: ${ctx.paymentChannel || 'Online Gateway'}\n- Date: ${new Date().toLocaleDateString('en-NG')}\n\nYou may view and print your official receipt anytime via the Guardian Finance Portal:\n${portalUrl}\n\nBest regards,\nBursary & Accounts\n${school}`,
        };
      }

      case FinNotificationEventType.PAYMENT_FAILED: {
        const title = `Payment Unsuccessful: ${formattedAmount}`;
        const reasonText = ctx.reason || 'Transaction could not be completed by the bank/provider.';
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Payment Notification*\n\nDear ${guardian},\n\nYour payment attempt of *${formattedAmount}* for *${ward}* (Ref: ${ref}) was not successful.\n\n• Reason: ${reasonText}\n\nNo charges were applied to your school balance. Please try again via your portal or contact your bank:\n${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Payment Attempt Failed (Ref: ${ref})`,
          title,
          body: `Dear ${guardian},\n\nWe regret to inform you that your online payment attempt of ${formattedAmount} for ${ward} was not completed.\n\nReason: ${reasonText}\nReference: ${ref}\n\nIf funds were deducted from your bank account, they will typically be reversed automatically within 24-48 hours. You may attempt the payment again securely at:\n${portalUrl}\n\nWarm regards,\nAccounts Office\n${school}`,
        };
      }

      case FinNotificationEventType.PAYMENT_ABANDONED: {
        const title = `Checkout Session Expired (Ref: ${ref})`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Incomplete Payment Session*\n\nDear ${guardian},\n\nYour checkout session of *${formattedAmount}* for *${ward}* (Ref: ${ref}) was incomplete or expired.\n\nIf you did not complete this transaction, you can restart checkout at:\n${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Incomplete Payment Session (Ref: ${ref})`,
          title,
          body: `Dear ${guardian},\n\nThe payment checkout session for ${formattedAmount} on invoice ${ctx.invoiceNumber || ''} for ${ward} timed out before completion.\n\nIf your account was not debited, please log in to restart your payment: ${portalUrl}\n\nWarm regards,\n${school}`,
        };
      }

      case FinNotificationEventType.WALLET_TOPUP_SUCCESS: {
        const title = `Family Wallet Credited: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Family Wallet Deposit*\n\nDear ${guardian},\n\nYour Family Wallet (*#${ctx.walletNumber || 'WAL'}*) has been credited with *${formattedAmount}*.\n\n• New Wallet Balance: *${formattedBalance || formattedAmount}*\n• Reference: ${ref}\n\nYou can now allocate these funds toward tuition and levies anytime without gateway surcharges:\n${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Family Wallet Top-Up Confirmation (${formattedAmount})`,
          title,
          body: `Dear ${guardian},\n\nWe confirm a successful top-up of ${formattedAmount} to your Family Stored-Value Wallet (${ctx.walletNumber || ''}).\n\n- Amount Credited: ${formattedAmount}\n- Updated Wallet Balance: ${formattedBalance || formattedAmount}\n- Reference: ${ref}\n\nYour credits are safely preserved under CortexEdu Stored-Value protections and can be applied toward school fees at your convenience:\n${portalUrl}\n\nThank you,\n${school}`,
        };
      }

      case FinNotificationEventType.WALLET_SPEND_SUCCESS: {
        const title = `Wallet Payment Applied: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Fee Settlement via Wallet*\n\nDear ${guardian},\n\n*${formattedAmount}* from your Family Wallet was applied to settle invoice *${ctx.invoiceNumber || 'fees'}* for *${ward}*.\n\n• Remaining Wallet Balance: *${formattedBalance || '₦0.00'}*\n• Receipt Number: ${ctx.receiptNumber || ref}\n\nView updated statements:\n${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Invoice Settlement from Family Wallet (${formattedAmount})`,
          title,
          body: `Dear ${guardian},\n\nThis notice confirms that ${formattedAmount} has been debited from your Family Wallet to settle invoice ${ctx.invoiceNumber || ''} for ${ward}.\n\n- Amount Settled: ${formattedAmount}\n- Remaining Wallet Balance: ${formattedBalance || '₦0.00'}\n- Official Receipt: ${ctx.receiptNumber || ref}\n\nAccess your receipt in the Parent Portal:\n${portalUrl}\n\nBest regards,\n${school}`,
        };
      }

      case FinNotificationEventType.WALLET_REFUND_CREDIT: {
        const title = `Wallet Credit Refund: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Credit Note / Refund*\n\nDear ${guardian},\n\nA credit refund of *${formattedAmount}* has been processed and credited to your Family Wallet for *${ward}*.\n\n• Updated Balance: *${formattedBalance}*\n• Note Ref: ${ref}\n\nPortal: ${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Wallet Credit Adjustment (${formattedAmount})`,
          title,
          body: `Dear ${guardian},\n\nA formal adjustment of ${formattedAmount} has been credited to your Family Wallet regarding ${ward}.\n\n- Adjusted Amount: ${formattedAmount}\n- Updated Wallet Balance: ${formattedBalance}\n- Reference: ${ref}\n\nView details: ${portalUrl}\n\nRegards,\n${school}`,
        };
      }

      case FinNotificationEventType.WALLET_REVERSAL: {
        const title = `Wallet Transaction Reversal: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Transaction Reversal Notice*\n\nDear ${guardian},\n\nA reversal of *${formattedAmount}* (Ref: ${ref}) was completed on your Family Wallet.\n\n• Current Wallet Balance: *${formattedBalance}*\n\nFor inquiries, contact the bursary: ${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Wallet Reversal Notification (Ref: ${ref})`,
          title,
          body: `Dear ${guardian},\n\nPlease be advised that wallet transaction ${ref} in the amount of ${formattedAmount} has been reversed.\n\n- Reversal Amount: ${formattedAmount}\n- Adjusted Balance: ${formattedBalance}\n\nPortal: ${portalUrl}\n\nAccounts Office\n${school}`,
        };
      }

      case FinNotificationEventType.REFUND_COMPLETED: {
        const title = `Disbursement Refund Processed: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Refund Confirmation*\n\nDear ${guardian},\n\nA refund of *${formattedAmount}* for invoice *${ctx.invoiceNumber || ''}* (${ward}) has been approved and processed.\n\n• Refund Ref: ${ref}\n\nThank you,\n${school}`,
          };
        }
        return {
          subject: `${school} — Refund Processed (${formattedAmount})`,
          title,
          body: `Dear ${guardian},\n\nWe have approved and processed a refund of ${formattedAmount} regarding invoice ${ctx.invoiceNumber || ''} for ${ward}.\n\nReference: ${ref}\n\nIf you have any questions, please reach out via ${portalUrl}.\n\nSincerely,\n${school}`,
        };
      }

      case FinNotificationEventType.RECEIPT_AVAILABLE: {
        const title = `Official Receipt Available: ${ctx.receiptNumber || ref}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Electronic Receipt Issued*\n\nDear ${guardian},\n\nOfficial receipt *${ctx.receiptNumber || ref}* for *${formattedAmount}* (${ward}) is ready to download.\n\nDownload link:\n${portalUrl}`,
          };
        }
        return {
          subject: `${school} — Official Receipt ${ctx.receiptNumber || ref} Available`,
          title,
          body: `Dear ${guardian},\n\nYour official stamped receipt ${ctx.receiptNumber || ref} for payment of ${formattedAmount} (${ward}) is available in your account.\n\nDownload or print anytime: ${portalUrl}\n\n${school}`,
        };
      }

      case FinNotificationEventType.INVOICE_DUE_REMINDER: {
        const title = `Upcoming Fee Due: ${formattedAmount}`;
        const due = ctx.dueDate ? new Date(ctx.dueDate).toLocaleDateString('en-NG') : 'soon';
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Friendly Fee Reminder*\n\nDear ${guardian},\n\nThis is a gentle reminder that invoice *${ctx.invoiceNumber || 'School Fees'}* for *${ward}* of *${formattedAmount}* is due on *${due}*.\n\nAvoid queues by settling easily online or via your Family Wallet:\n${portalUrl}\n\nThank you for supporting your child's education!`,
          };
        }
        return {
          subject: `${school} — Upcoming Fee Due (${formattedAmount}) for ${ward}`,
          title,
          body: `Dear ${guardian},\n\nThis is a polite reminder that invoice ${ctx.invoiceNumber || ''} for ${ward} in the amount of ${formattedAmount} is due for settlement on ${due}.\n\nYou may view line items and make secure payment online or apply wallet credits at:\n${portalUrl}\n\nThank you for your prompt attention.\n\nWarm regards,\n${school}`,
        };
      }

      case FinNotificationEventType.INVOICE_OVERDUE_REMINDER: {
        const title = `Overdue Fee Notice: ${formattedAmount}`;
        if (channel === FinNotificationChannel.WHATSAPP) {
          return {
            title,
            body: `*${school} — Urgent: Overdue School Fees*\n\nDear ${guardian},\n\nOur records show an outstanding balance of *${formattedAmount}* on invoice *${ctx.invoiceNumber || ''}* for *${ward}* which is currently overdue.\n\nPlease arrange settlement promptly via your Parent Portal:\n${portalUrl}\n\nIf you have already paid, kindly ignore this notice.`,
          };
        }
        return {
          subject: `${school} — Notice of Overdue Balance (${formattedAmount}) for ${ward}`,
          title,
          body: `Dear ${guardian},\n\nAccording to our records, invoice ${ctx.invoiceNumber || ''} for ${ward} remains outstanding in the amount of ${formattedAmount} and is now overdue.\n\nPlease settle this balance online through the Guardian Finance Portal: ${portalUrl}\n\nIf you have already processed payment, kindly forward your proof of payment or check your receipt archive.\n\nBursary & Accounts\n${school}`,
        };
      }

      default:
        return {
          title: `Notification from ${school}`,
          body: `Dear ${guardian}, you have a new financial notification from ${school}. Details: ${ref}`,
        };
    }
  }
}
