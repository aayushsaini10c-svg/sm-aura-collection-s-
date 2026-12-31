import { useState } from 'react';
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { AlertCircle, Loader2, Lock, ShieldCheck } from 'lucide-react';

interface InnerStripeFormProps {
  amountFormatted: string;
  paymentIntentId: string;
  receipt: string;
  customerEmail: string;
  onVerified: (result: { paymentIntentId: string; receipt: string }) => void;
  onCancel: () => void;
}

function InnerStripeForm({
  amountFormatted,
  paymentIntentId,
  receipt,
  customerEmail,
  onVerified,
  onCancel,
}: InnerStripeFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setSubmitting(true);
    setErrorMsg(null);

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: {
        receipt_email: customerEmail,
      },
    });

    if (error) {
      setSubmitting(false);
      setErrorMsg(error.message ?? 'Your card could not be charged. Please check your details and try again.');
      return;
    }

    const intentId = paymentIntent?.id ?? paymentIntentId;
    if (paymentIntent && paymentIntent.status !== 'succeeded') {
      setSubmitting(false);
      setErrorMsg(`Payment status: ${paymentIntent.status}. Please complete authentication or retry.`);
      return;
    }

    try {
      const verifyRes = await fetch('/api/payments/stripe/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentIntentId: intentId }),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        paymentIntentId?: string;
        receipt?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(
          verifyData.error || 'Could not verify Stripe payment. Please contact support.',
        );
      }

      onVerified({
        paymentIntentId: verifyData.paymentIntentId ?? intentId,
        receipt: verifyData.receipt ?? receipt,
      });
    } catch (err) {
      setSubmitting(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Verification failed. Please contact support.',
      );
    }
  };

  return (
    <form onSubmit={handleConfirm} className="space-y-4 flex-1 flex flex-col">
      <div className="p-4 sm:p-5 space-y-4 flex-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="text-xs font-medium text-[#9C1B57] hover:underline cursor-pointer disabled:opacity-50"
        >
          ← Back to delivery &amp; payment options
        </button>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#FFF9FB] border border-[#EED9E2] flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-[#5E2841] font-medium">
            <ShieldCheck className="w-4 h-4 text-[#9C1B57] shrink-0" />
            Secured by Stripe
          </span>
          <span className="font-bold text-[#1E1E1E] tabular-nums">{amountFormatted}</span>
        </div>

        <div className="p-3.5 rounded-xl border border-[#DED8D0] bg-white">
          <PaymentElement
            options={{
              layout: 'tabs',
            }}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-3 py-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[11.5px] text-[#B91C1C] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-[#EFEAE4] bg-white shrink-0">
        <button
          type="submit"
          disabled={!stripe || !elements || submitting}
          className="w-full py-3 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] disabled:bg-[#C67B9B] disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer tabular-nums flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Confirming payment...
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5" />
              {`Pay ${amountFormatted} with Stripe`}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

const stripePromiseCache = new Map<string, Promise<Stripe | null>>();

function getStripePromise(publishableKey: string): Promise<Stripe | null> {
  if (!stripePromiseCache.has(publishableKey)) {
    stripePromiseCache.set(publishableKey, loadStripe(publishableKey));
  }
  return stripePromiseCache.get(publishableKey)!;
}

interface StripePaymentFormProps {
  publishableKey: string;
  clientSecret: string;
  paymentIntentId: string;
  receipt: string;
  amountFormatted: string;
  customerEmail: string;
  onVerified: (result: { paymentIntentId: string; receipt: string }) => void;
  onCancel: () => void;
}

export function StripePaymentForm({
  publishableKey,
  clientSecret,
  paymentIntentId,
  receipt,
  amountFormatted,
  customerEmail,
  onVerified,
  onCancel,
}: StripePaymentFormProps) {
  const stripePromise = getStripePromise(publishableKey);

  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret,
        appearance: {
          theme: 'stripe',
          variables: {
            colorPrimary: '#9C1B57',
            colorBackground: '#FFFFFF',
            colorText: '#222222',
            colorDanger: '#B91C1C',
            fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
            borderRadius: '10px',
          },
        },
      }}
    >
      <InnerStripeForm
        amountFormatted={amountFormatted}
        paymentIntentId={paymentIntentId}
        receipt={receipt}
        customerEmail={customerEmail}
        onVerified={onVerified}
        onCancel={onCancel}
      />
    </Elements>
  );
}
