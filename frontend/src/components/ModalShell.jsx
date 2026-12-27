import { useEffect } from 'react';
import Icon from './Icons';

// Shared walnut-header modal used by Login, Profile, Booking and the Map.
export default function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-md',
  bodyClass = 'p-5 sm:p-8',
  headerClass = 'bg-walnut',
}) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-walnut-dark/60 p-3 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92dvh] w-full ${maxWidth} animate-pop flex-col overflow-hidden rounded-3xl bg-white shadow-2xl`}
      >
        <div className={`relative shrink-0 overflow-hidden px-5 py-5 text-white sm:px-8 sm:py-7 ${headerClass}`}>
          <div className="absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-5 top-5 z-10 rounded-full p-1.5 text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            <Icon name="x" className="h-5 w-5" />
          </button>
          <h3 className="relative pr-8 font-serif text-2xl font-bold sm:text-3xl">{title}</h3>
          {subtitle && <p className="relative mt-1 text-white/80">{subtitle}</p>}
        </div>
        <div className={`overflow-y-auto ${bodyClass}`}>{children}</div>
      </div>
    </div>
  );
}
