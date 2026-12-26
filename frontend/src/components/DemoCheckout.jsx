import { useState, useEffect } from 'react';
import Icon from './Icons';
import logoIcon from '../assets/logo-icon.png';
import { registerCheckout } from '../utils/payment';
import { formatPrice } from '../utils/hallHelpers';

// Simulated payment window for booking advances.
// No money moves and no card details are collected.
export default function DemoCheckout() {
  const [pending, setPending] = useState(null); // { amount, hallName, resolve }
  const [isPaying, setIsPaying] = useState(false);

  useEffect(
    () => registerCheckout((details) => new Promise((resolve) => setPending({ ...details, resolve }))),
    []
  );

  if (!pending) return null;

  const finish = (accepted) => {
    pending.resolve(accepted);
    setPending(null);
    setIsPaying(false);
  };

  const pay = () => {
    setIsPaying(true);
    setTimeout(() => finish(true), 1200); // feels like a real gateway
  };

  return (
    <div className="fixed inset-0 z-[60] flex animate-fade-in items-center justify-center bg-walnut-dark/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Demo checkout" className="w-full max-w-sm animate-pop overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="relative overflow-hidden bg-walnut px-6 py-5 text-white">
          <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-3">
            <img src={logoIcon} alt="" className="h-9 w-auto" />
            <div>
              <p className="font-serif text-xl font-bold">GatherHall Checkout</p>
              <p className="text-xs text-white/70">Secure booking advance</p>
            </div>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <div className="rounded-xl bg-glow-light px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-glow-dark">
            Demo mode · no real money is charged
          </div>

          <div className="space-y-2 rounded-2xl border border-walnut/10 bg-cream p-4 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-walnut/60">Booking</span>
              <span className="text-right font-semibold text-walnut">{pending.hallName}</span>
            </div>
            <div className="flex justify-between gap-3 border-t border-walnut/10 pt-2">
              <span className="text-walnut/60">Advance to pay</span>
              <span className="text-lg font-bold text-glow">{formatPrice(pending.amount)}</span>
            </div>
          </div>

          <button onClick={pay} disabled={isPaying} className="btn-primary !text-base">
            {isPaying ? 'Processing...' : (
              <span className="inline-flex items-center justify-center gap-2">
                <Icon name="check" className="h-5 w-5" /> Pay {formatPrice(pending.amount)}
              </span>
            )}
          </button>
          <button onClick={() => finish(false)} disabled={isPaying} className="w-full text-sm font-semibold text-walnut/70 hover:text-walnut disabled:opacity-50">
            Cancel payment
          </button>
        </div>
      </div>
    </div>
  );
}
