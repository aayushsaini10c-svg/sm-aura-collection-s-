import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Inbox,
  Link2,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Reply,
  Search,
  Send,
  Unlink,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  clearCachedGmailToken,
  fetchGmailMessages,
  GmailAuthError,
  sendGmailMessage,
  STORE_EMAIL,
  type GmailMessageSummary,
} from '../lib/gmailAuth';
import {
  fetchSpreadsheetMeta,
  parseSpreadsheetId,
  SheetsAuthError,
  syncOrdersToGoogleSheet,
  type GoogleSheetConfig,
  type SpreadsheetMeta,
} from '../lib/googleSheets';
import { exportOrdersToExcel } from '../lib/exportOrders';
import type { OrderRecord } from '../types';

export interface ComposeDraft {
  to: string;
  subject: string;
  body: string;
  threadId?: string;
}

interface GmailDrawerProps {
  open: boolean;
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authNotice: string | null;
  orders: OrderRecord[];
  initialDraft?: ComposeDraft | null;
  sheetConfig: GoogleSheetConfig | null;
  onUpdateSheetConfig: (config: GoogleSheetConfig | null) => void;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRequireReauth: (message: string) => void;
}

export function buildOrderConfirmationDraft(order: OrderRecord): ComposeDraft {
  const itemLines = order.items
    .map((item) => {
      const variant = item.variantLabel ? ` (${item.variantLabel})` : '';
      return `• ${item.title}${variant} × ${item.quantity} — ₹${(
        item.price * item.quantity
      ).toLocaleString('en-IN')}`;
    })
    .join('\n');

  const paymentLine =
    order.paymentProvider === 'razorpay'
      ? `Paid online via Razorpay (${order.customer.paymentMethod})${
          order.razorpayPaymentId ? ` · Ref: ${order.razorpayPaymentId}` : ''
        }`
      : order.paymentProvider === 'stripe'
      ? `Paid online via Stripe (Card)${
          order.stripePaymentIntentId ? ` · Ref: ${order.stripePaymentIntentId}` : ''
        }`
      : 'Cash on Delivery (COD)';

  const body = [
    `Hi ${order.customer.name},`,
    '',
    `Thank you for shopping with SM Aura Collection's! Your order ${order.id} has been received.`,
    '',
    'Order Summary:',
    itemLines,
    '',
    `Subtotal: ₹${order.subtotal.toLocaleString('en-IN')}`,
    order.discount > 0 ? `Savings Applied: -₹${order.discount.toLocaleString('en-IN')}` : null,
    order.freeGift ? 'Free Gift: Surprise Jewellery Gift Box (Included FREE)' : null,
    `Shipping: ${order.shipping === 0 ? 'FREE' : `₹${order.shipping}`}`,
    `Total: ₹${order.total.toLocaleString('en-IN')}`,
    '',
    `Payment: ${paymentLine}`,
    `Delivery Address: ${order.customer.address}, ${order.customer.city}, ${order.customer.state} - ${order.customer.pincode}`,
    order.giftMessage ? `Gift Card Note: "${order.giftMessage}"` : null,
    '',
    'Warm regards,',
    "SM Aura Collection's",
    '191 Subhash Khand, Giri Nagar, Kalkaji, New Delhi',
    STORE_EMAIL,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  return {
    to: order.customer.email,
    subject: `SM Aura Collection's — Order Confirmation ${order.id}`,
    body,
  };
}

function formatEmailDate(raw: string): string {
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  return match ? match[1].trim() : fromHeader.trim();
}

export function GmailDrawer({
  open,
  user,
  accessToken,
  isCheckingAuth,
  isSigningIn,
  authNotice,
  orders,
  initialDraft,
  sheetConfig,
  onUpdateSheetConfig,
  onClose,
  onSignIn,
  onSignOut,
  onRequireReauth,
}: GmailDrawerProps) {
  const [tab, setTab] = useState<'inbox' | 'compose' | 'sheet'>('inbox');
  const [searchInput, setSearchInput] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedMessage, setSelectedMessage] = useState<GmailMessageSummary | null>(null);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [draft, setDraft] = useState<ComposeDraft>({ to: '', subject: '', body: '' });
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Google Sheets state
  const [sheetUrlInput, setSheetUrlInput] = useState(sheetConfig?.spreadsheetUrl ?? '');
  const [pendingMeta, setPendingMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTabName, setSelectedTabName] = useState(sheetConfig?.sheetName ?? '');
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [sheetFeedback, setSheetFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadInbox = useCallback(
    async (query = '') => {
      if (!accessToken) return;
      setLoadingInbox(true);
      setInboxError(null);
      try {
        const list = await fetchGmailMessages(accessToken, query, 15);
        setMessages(list);
      } catch (err) {
        if (err instanceof GmailAuthError) {
          clearCachedGmailToken();
          onRequireReauth(err.message);
          return;
        }
        setInboxError(
          err instanceof Error ? err.message : 'Unable to fetch Gmail messages right now.',
        );
      } finally {
        setLoadingInbox(false);
      }
    },
    [accessToken, onRequireReauth],
  );

  // Sync incoming pre-filled draft (e.g., from Order Confirmation receipt)
  useEffect(() => {
    if (open && initialDraft) {
      setDraft(initialDraft);
      setTab('compose');
      setSendFeedback(null);
    }
  }, [open, initialDraft]);

  // Fetch real inbox when opened & authenticated
  useEffect(() => {
    if (open && accessToken && tab === 'inbox' && messages.length === 0 && !loadingInbox) {
      loadInbox(searchInput);
    }
  }, [open, accessToken, tab]);

  useEffect(() => {
    if (!open) {
      setConfirmSendOpen(false);
      setConfirmSyncOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (sheetConfig?.spreadsheetUrl) {
      setSheetUrlInput(sheetConfig.spreadsheetUrl);
      setSelectedTabName(sheetConfig.sheetName);
    }
  }, [sheetConfig]);

  if (!open) return null;

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.to.trim())) {
      setSendFeedback({ type: 'error', text: 'Please enter a valid recipient email address.' });
      return;
    }
    if (!draft.subject.trim() || !draft.body.trim()) {
      setSendFeedback({ type: 'error', text: 'Please include both a subject and a message.' });
      return;
    }
    // Always require explicit user confirmation before sending any email
    setConfirmSendOpen(true);
  };

  const handleConfirmedSend = async () => {
    if (!accessToken) {
      setConfirmSendOpen(false);
      onRequireReauth('Please sign in with Google to send emails.');
      return;
    }
    setSending(true);
    setSendFeedback(null);
    try {
      await sendGmailMessage(accessToken, draft);
      setConfirmSendOpen(false);
      setSendFeedback({
        type: 'success',
        text: `Email sent successfully to ${draft.to.trim()}.`,
      });
      setDraft({ to: '', subject: '', body: '' });
      setSelectedMessage(null);
      loadInbox(searchInput);
    } catch (err) {
      setConfirmSendOpen(false);
      if (err instanceof GmailAuthError) {
        clearCachedGmailToken();
        onRequireReauth(err.message);
        return;
      }
      setSendFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send email right now.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleLoadSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      onRequireReauth('Please sign in with Google to connect a spreadsheet.');
      return;
    }
    const id = parseSpreadsheetId(sheetUrlInput);
    if (!id) {
      setSheetFeedback({
        type: 'error',
        text: 'Please paste a valid Google Sheets URL (docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    setLoadingSheet(true);
    setSheetFeedback(null);
    setPendingMeta(null);
    try {
      const meta = await fetchSpreadsheetMeta(accessToken, id);
      setPendingMeta(meta);
      setSelectedTabName(meta.sheets[0]);
      // If only one tab exists, connect right away with clear feedback
      if (meta.sheets.length === 1) {
        onUpdateSheetConfig({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetUrl: meta.spreadsheetUrl,
          spreadsheetTitle: meta.title,
          sheetName: meta.sheets[0],
          autoSync: true,
          lastSyncedAt: null,
        });
        setPendingMeta(null);
        setSheetFeedback({
          type: 'success',
          text: `Connected "${meta.title}" (${meta.sheets[0]}). Every new order will append automatically.`,
        });
      }
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedGmailToken();
        onRequireReauth(err.message);
        return;
      }
      setSheetFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to access that Google Sheet.',
      });
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleConfirmSheetTab = () => {
    if (!pendingMeta || !selectedTabName) return;
    onUpdateSheetConfig({
      spreadsheetId: pendingMeta.spreadsheetId,
      spreadsheetUrl: pendingMeta.spreadsheetUrl,
      spreadsheetTitle: pendingMeta.title,
      sheetName: selectedTabName,
      autoSync: true,
      lastSyncedAt: null,
    });
    setSheetFeedback({
      type: 'success',
      text: `Connected "${pendingMeta.title}" → tab "${selectedTabName}". New orders will append live!`,
    });
    setPendingMeta(null);
  };

  const handleConfirmedSyncOrders = async () => {
    if (!accessToken || !sheetConfig) {
      setConfirmSyncOpen(false);
      onRequireReauth('Please sign in with Google to sync orders.');
      return;
    }
    setSyncingSheet(true);
    setSheetFeedback(null);
    try {
      const result = await syncOrdersToGoogleSheet(accessToken, sheetConfig, orders);
      const nowIso = new Date().toISOString();
      onUpdateSheetConfig({ ...sheetConfig, lastSyncedAt: nowIso });
      setConfirmSyncOpen(false);
      setSheetFeedback({
        type: 'success',
        text:
          result.appendedCount > 0
            ? `Appended ${result.appendedCount} new order row${result.appendedCount === 1 ? '' : 's'} to "${sheetConfig.sheetName}".${result.skippedCount > 0 ? ` (${result.skippedCount} already present.)` : ''}`
            : `All ${result.skippedCount} recorded order${result.skippedCount === 1 ? '' : 's'} are already in "${sheetConfig.sheetName}".`,
      });
    } catch (err) {
      setConfirmSyncOpen(false);
      if (err instanceof SheetsAuthError) {
        clearCachedGmailToken();
        onRequireReauth(err.message);
        return;
      }
      setSheetFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not sync orders to Google Sheet.',
      });
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleDownloadBackupExcel = async () => {
    if (orders.length === 0) return;
    setExportingExcel(true);
    setSheetFeedback(null);
    try {
      const fileName = await exportOrdersToExcel(orders, { sortDir: 'desc' });
      setSheetFeedback({ type: 'success', text: `Downloaded backup: ${fileName}` });
    } catch {
      setSheetFeedback({ type: 'error', text: 'Could not generate Excel file.' });
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px] animate-fade-in"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="SM Aura Collection's Gmail"
        className="relative z-10 w-full max-w-[460px] bg-white h-full flex flex-col shadow-2xl animate-slide-in-right"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EFEAE4] bg-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="w-5 h-5 text-[#9C1B57] shrink-0" strokeWidth={1.75} />
            <h2 className="font-serif text-[22px] font-semibold text-[#1E1E1E] truncate">
              Gmail &amp; Google Sheet
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close workspace drawer"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#555] hover:text-[#111] hover:bg-[#F5F1ED] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Check Spinner */}
        {isCheckingAuth ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#666] gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#9C1B57]" />
            <p className="text-sm">Checking Google connection...</p>
          </div>
        ) : !accessToken || !user ? (
          /* Signed-Out Connect Screen (zero fake/seeded email or sheet data) */
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#FFF5F8] border border-[#F2BFD2] flex items-center justify-center mb-5">
              <FileSpreadsheet className="w-8 h-8 text-[#9C1B57]" strokeWidth={1.6} />
            </div>
            <h3 className="font-serif text-[28px] text-[#1E1E1E] leading-tight">
              Connect Gmail &amp; Sheets
            </h3>
            <p className="text-[13.5px] text-[#555] mt-2.5 max-w-xs leading-relaxed">
              Sign in with Google ({STORE_EMAIL}) to send order confirmations via Gmail and automatically append every new order row to your Google Sheet in real time.
            </p>

            {authNotice && (
              <div
                role="alert"
                className="mt-4 w-full max-w-xs px-3.5 py-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-start gap-2 text-left"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {/* Official Google Sign-In Styled Button */}
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="mt-6 inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-full bg-white hover:bg-[#F8FAFC] border border-[#DADCE0] text-[#3C4043] text-sm font-medium shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <p className="text-[11px] text-[#888] mt-5 max-w-xs">
              We always ask for your confirmation before sending any email, and never store your sign-in token in browser storage.
            </p>
          </div>
        ) : (
          /* Authenticated Live Gmail Workspace */
          <>
            {/* Connected Account Bar */}
            <div className="px-4 sm:px-5 py-2.5 bg-[#FFF9FB] border-b border-[#F2E0E7] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#9C1B57] uppercase tracking-wide">
                  Connected Gmail
                </p>
                <p className="text-xs text-[#333] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#666] hover:text-[#9C1B57] px-2.5 py-1 rounded-full border border-[#E5D2D9] bg-white cursor-pointer shrink-0"
              >
                <LogOut className="w-3 h-3" />
                Sign out
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-[#EFEAE4] bg-white shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTab('inbox');
                  setSelectedMessage(null);
                }}
                className={`py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  tab === 'inbox'
                    ? 'border-[#9C1B57] text-[#9C1B57]'
                    : 'border-transparent text-[#666] hover:text-[#222]'
                }`}
              >
                <Inbox className="w-3.5 h-3.5" />
                Inbox
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('compose');
                  setSendFeedback(null);
                }}
                className={`py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  tab === 'compose'
                    ? 'border-[#9C1B57] text-[#9C1B57]'
                    : 'border-transparent text-[#666] hover:text-[#222]'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                Send Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('sheet');
                  setSheetFeedback(null);
                }}
                className={`py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  tab === 'sheet'
                    ? 'border-[#15803D] text-[#15803D]'
                    : 'border-transparent text-[#666] hover:text-[#222]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Google Sheet
              </button>
            </div>

            {tab === 'inbox' ? (
              selectedMessage ? (
                /* Message Detail View (plain-text only — XSS safe) */
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col">
                  <button
                    type="button"
                    onClick={() => setSelectedMessage(null)}
                    className="self-start text-xs font-medium text-[#9C1B57] hover:underline mb-3 cursor-pointer"
                  >
                    ← Back to inbox
                  </button>
                  <h3 className="text-[16px] font-semibold text-[#1E1E1E] leading-snug">
                    {selectedMessage.subject}
                  </h3>
                  <div className="mt-2 pb-3 border-b border-[#EFEAE4] text-xs text-[#666] space-y-0.5">
                    <p>
                      <span className="font-semibold text-[#333]">From:</span> {selectedMessage.from}
                    </p>
                    {selectedMessage.date && (
                      <p>
                        <span className="font-semibold text-[#333]">Date:</span> {selectedMessage.date}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 text-[13px] leading-relaxed text-[#333] whitespace-pre-wrap break-words flex-1">
                    {selectedMessage.bodyText || selectedMessage.snippet || '(No message text)'}
                  </div>
                  <div className="pt-4 mt-4 border-t border-[#EFEAE4]">
                    <button
                      type="button"
                      onClick={() => {
                        const cleanSubject = selectedMessage.subject.startsWith('Re:')
                          ? selectedMessage.subject
                          : `Re: ${selectedMessage.subject}`;
                        setDraft({
                          to: extractEmailAddress(selectedMessage.from),
                          subject: cleanSubject,
                          body: '',
                          threadId: selectedMessage.threadId,
                        });
                        setSendFeedback(null);
                        setTab('compose');
                      }}
                      className="w-full py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      Reply via Gmail
                    </button>
                  </div>
                </div>
              ) : (
                /* Inbox List View */
                <div className="flex-1 overflow-y-auto flex flex-col">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadInbox(searchInput);
                    }}
                    className="p-3.5 border-b border-[#EFEAE4] flex gap-2 shrink-0"
                  >
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#888] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search Gmail messages..."
                        aria-label="Search Gmail messages"
                        className="w-full pl-8 pr-3 py-2 text-xs border border-[#DED8D0] rounded-full focus:outline-none focus:border-[#E91E73]"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Refresh inbox"
                      onClick={() => loadInbox(searchInput)}
                      className="p-2 rounded-full border border-[#DED8D0] hover:border-[#9C1B57] text-[#444] hover:text-[#9C1B57] cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingInbox ? 'animate-spin' : ''}`} />
                    </button>
                  </form>

                  {inboxError && (
                    <div className="m-4 p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-center justify-between gap-2">
                      <span>{inboxError}</span>
                      <button
                        type="button"
                        onClick={() => loadInbox(searchInput)}
                        className="font-semibold underline shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {loadingInbox ? (
                    <div className="p-4 space-y-3">
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl border border-[#EFEAE4] animate-pulse space-y-2"
                        >
                          <div className="h-3 bg-[#EFEAE4] rounded w-1/3" />
                          <div className="h-3.5 bg-[#EFEAE4] rounded w-3/4" />
                          <div className="h-3 bg-[#F6F3EF] rounded w-full" />
                        </div>
                      ))}
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                      <Inbox className="w-10 h-10 text-[#CBB284] mb-2.5" strokeWidth={1.4} />
                      <p className="font-serif text-xl text-[#222]">No emails found</p>
                      <p className="text-xs text-[#777] mt-1">
                        {searchInput.trim()
                          ? 'Try a different search keyword or clear your search.'
                          : 'Your connected Gmail inbox currently has no messages to display.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EFEAE4]">
                      {messages.map((msg) => (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => setSelectedMessage(msg)}
                          className="w-full text-left px-4 py-3.5 hover:bg-[#FFF9FB] transition-colors cursor-pointer block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                msg.unread ? 'font-bold text-[#1E1E1E]' : 'font-medium text-[#444]'
                              }`}
                            >
                              {msg.from}
                            </span>
                            <span className="text-[11px] text-[#888] shrink-0 tabular-nums">
                              {formatEmailDate(msg.date)}
                            </span>
                          </div>
                          <p
                            className={`text-[13px] truncate mt-0.5 ${
                              msg.unread ? 'font-semibold text-[#9C1B57]' : 'text-[#222]'
                            }`}
                          >
                            {msg.subject}
                          </p>
                          <p className="text-[11.5px] text-[#777] line-clamp-1 mt-0.5">
                            {msg.snippet}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            ) : tab === 'sheet' ? (
              /* Real-time Google Sheets Connection Tab */
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                <div className="space-y-1">
                  <h3 className="font-serif text-xl text-[#1E1E1E]">
                    Live Google Sheet Order Sync
                  </h3>
                  <p className="text-xs text-[#666] leading-relaxed">
                    Every completed order automatically appends a new row to your Google Sheet in real time—including date, time, order ID, customer name, phone, email, items ordered, address, payment status &amp; total.
                  </p>
                </div>

                <div className="p-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#166534] leading-relaxed">
                    <p className="font-semibold">Live Order Sync Connected</p>
                    <p className="text-[11px] text-[#15803D]/90 mt-0.5">
                      New orders are sent straight to your Google Apps Script Web App. Make sure it is deployed with <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>.
                    </p>
                  </div>
                </div>

                {/* Connected Sheet Card */}
                {sheetConfig && (
                  <div className="p-3.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#15803D] flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Connected
                        </p>
                        <p className="text-sm font-semibold text-[#1E1E1E] truncate mt-0.5">
                          {sheetConfig.spreadsheetTitle}
                        </p>
                        <p className="text-xs text-[#444]">
                          Tab: <span className="font-semibold">{sheetConfig.sheetName}</span>
                        </p>
                        {sheetConfig.lastSyncedAt && (
                          <p className="text-[10.5px] text-[#555] mt-0.5">
                            Last synced:{' '}
                            {new Date(sheetConfig.lastSyncedAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        )}
                      </div>
                      <a
                        href={sheetConfig.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#86EFAC] text-[11px] font-semibold text-[#15803D] hover:bg-[#DCFCE7] shrink-0"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    {/* Auto-sync Toggle */}
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#BBF7D0]">
                      <span className="text-xs font-medium text-[#1E1E1E]">
                        Auto-append new orders live
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={sheetConfig.autoSync}
                        aria-label="Toggle automatic Google Sheet row append on new order"
                        onClick={() =>
                          onUpdateSheetConfig({
                            ...sheetConfig,
                            autoSync: !sheetConfig.autoSync,
                          })
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          sheetConfig.autoSync ? 'bg-[#15803D]' : 'bg-[#C9C1BC]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                            sheetConfig.autoSync ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={orders.length === 0 || syncingSheet}
                        onClick={() => setConfirmSyncOpen(true)}
                        className="flex-1 py-2 px-3 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`} />
                        Sync {orders.length} Order{orders.length === 1 ? '' : 's'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSheetConfig(null);
                          setSheetUrlInput('');
                          setPendingMeta(null);
                          setSheetFeedback({ type: 'success', text: 'Disconnected Google Sheet.' });
                        }}
                        className="py-2 px-3 rounded-full border border-[#D8C5BC] bg-white hover:bg-[#FEF2F2] hover:border-[#FCA5A5] text-[#555] hover:text-[#B91C1C] text-xs font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        Unlink
                      </button>
                    </div>
                  </div>
                )}

                {/* Paste URL Form */}
                <form onSubmit={handleLoadSpreadsheet} className="space-y-2.5">
                  <label className="block text-xs font-semibold text-[#333]">
                    {sheetConfig ? 'Switch Google Sheet URL' : 'Google Sheet URL'}
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Link2 className="w-3.5 h-3.5 text-[#888] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        required
                        value={sheetUrlInput}
                        onChange={(e) => setSheetUrlInput(e.target.value)}
                        placeholder="https://docs.google.com/spreadsheets/d/..."
                        aria-label="Google Sheet URL"
                        className="w-full pl-8 pr-3 py-2 text-xs border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#15803D]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loadingSheet}
                      className="px-4 py-2 rounded-lg bg-[#9C1B57] hover:bg-[#7D1545] text-white text-xs font-semibold shrink-0 disabled:opacity-60 cursor-pointer"
                    >
                      {loadingSheet ? 'Checking...' : 'Connect'}
                    </button>
                  </div>
                </form>

                {/* Tab Picker when spreadsheet has multiple tabs */}
                {pendingMeta && pendingMeta.sheets.length > 1 && (
                  <div className="p-3.5 rounded-xl border border-[#E4D3B3] bg-[#FCFBF9] space-y-2.5">
                    <p className="text-xs font-semibold text-[#222]">
                      Choose tab in “{pendingMeta.title}”
                    </p>
                    <select
                      value={selectedTabName}
                      onChange={(e) => setSelectedTabName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#DED8D0] rounded-lg bg-white focus:outline-none focus:border-[#15803D]"
                    >
                      {pendingMeta.sheets.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleConfirmSheetTab}
                      className="w-full py-2 rounded-full bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer"
                    >
                      Use This Tab for Orders
                    </button>
                  </div>
                )}

                {sheetFeedback && (
                  <div
                    role={sheetFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`px-3 py-2.5 rounded-lg text-xs flex items-start gap-2 ${
                      sheetFeedback.type === 'success'
                        ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C]'
                    }`}
                  >
                    {sheetFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{sheetFeedback.text}</span>
                  </div>
                )}

                {/* Optional Manual Excel Export */}
                <div className="pt-3 border-t border-[#EFEAE4]">
                  <button
                    type="button"
                    disabled={orders.length === 0 || exportingExcel}
                    onClick={() => void handleDownloadBackupExcel()}
                    className="w-full py-2 rounded-full border border-[#D8C5BC] bg-white hover:bg-[#FFF5F8] disabled:opacity-45 disabled:cursor-not-allowed text-[#333] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingExcel
                      ? 'Preparing Excel...'
                      : `Download Excel Copy (.xlsx)${orders.length > 0 ? ` (${orders.length})` : ''}`}
                  </button>
                </div>
              </div>
            ) : (
              /* Compose & Send Email Tab */
              <form onSubmit={handleRequestSend} className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col space-y-3.5">
                {orders.length > 0 && (
                  <div className="pb-2 border-b border-[#EFEAE4]">
                    <label className="block text-[11px] font-semibold text-[#666] mb-1.5">
                      Quick Fill from Recent Order
                    </label>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const found = orders.find((o) => o.id === e.target.value);
                        if (found) {
                          setDraft(buildOrderConfirmationDraft(found));
                          setSendFeedback(null);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-[#DED8D0] rounded-lg bg-white focus:outline-none focus:border-[#E91E73]"
                    >
                      <option value="">Choose an order receipt...</option>
                      {orders.map((ord) => (
                        <option key={ord.id} value={ord.id}>
                          {ord.id} — {ord.customer.name} (₹{ord.total.toLocaleString('en-IN')})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#333] mb-1">To</label>
                  <input
                    type="email"
                    required
                    value={draft.to}
                    onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                    placeholder={STORE_EMAIL}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#333] mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={draft.subject}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                    placeholder="SM Aura Collection's — Order Update"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                </div>

                <div className="flex-1 flex flex-col min-h-[160px]">
                  <label className="block text-xs font-semibold text-[#333] mb-1">Message</label>
                  <textarea
                    required
                    rows={8}
                    value={draft.body}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                    placeholder="Write your email message..."
                    className="w-full flex-1 px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73] resize-none leading-relaxed"
                  />
                </div>

                {sendFeedback && (
                  <div
                    role={sendFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`px-3 py-2 rounded-lg text-xs flex items-start gap-2 ${
                      sendFeedback.type === 'success'
                        ? 'bg-[#FFF5F8] border border-[#F2BFD2] text-[#9C1B57]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C]'
                    }`}
                  >
                    {sendFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{sendFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Review &amp; Send Email
                </button>
              </form>
            )}
          </>
        )}

        {/* Mandatory Explicit Confirmation Modal before sending any email */}
        {confirmSendOpen && (
          <div className="absolute inset-0 z-20 bg-black/50 flex items-center justify-center p-5 animate-fade-in">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-[#EFEAE4] space-y-3.5">
              <h3 className="font-serif text-2xl text-[#1E1E1E]">Confirm send email?</h3>
              <p className="text-xs text-[#555] leading-relaxed">
                This will send the following email directly from{' '}
                <span className="font-semibold text-[#222]">{user?.email}</span>:
              </p>
              <div className="p-3 rounded-xl bg-[#FAF8F6] border border-[#EAE4DD] text-xs space-y-1.5 text-[#333]">
                <p className="truncate">
                  <span className="font-semibold">To:</span> {draft.to}
                </p>
                <p className="truncate">
                  <span className="font-semibold">Subject:</span> {draft.subject}
                </p>
                <p className="text-[#666] line-clamp-3 whitespace-pre-wrap pt-1 border-t border-[#EAE4DD]">
                  {draft.body}
                </p>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setConfirmSendOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#DED8D0] text-xs font-semibold text-[#444] hover:bg-[#F5F1ED] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleConfirmedSend}
                  className="flex-1 py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-[#C67B9B]"
                >
                  {sending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    'Confirm & Send'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mandatory Explicit Confirmation Modal before bulk-syncing orders to Google Sheet */}
        {confirmSyncOpen && sheetConfig && (
          <div className="absolute inset-0 z-20 bg-black/50 flex items-center justify-center p-5 animate-fade-in">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-[#EFEAE4] space-y-3.5">
              <h3 className="font-serif text-2xl text-[#1E1E1E]">Update Google Sheet?</h3>
              <p className="text-xs text-[#555] leading-relaxed">
                This will check <span className="font-semibold text-[#222]">{orders.length}</span> recorded order{orders.length === 1 ? '' : 's'} and append any missing rows into{' '}
                <span className="font-semibold text-[#15803D]">{sheetConfig.spreadsheetTitle}</span> (tab:{' '}
                <span className="font-semibold text-[#222]">{sheetConfig.sheetName}</span>). Existing Order IDs will not be duplicated.
              </p>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={syncingSheet}
                  onClick={() => setConfirmSyncOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#DED8D0] text-xs font-semibold text-[#444] hover:bg-[#F5F1ED] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={syncingSheet}
                  onClick={() => void handleConfirmedSyncOrders()}
                  className="flex-1 py-2.5 rounded-full bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {syncingSheet ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Syncing...
                    </>
                  ) : (
                    'Confirm & Sync'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
