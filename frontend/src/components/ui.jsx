import { useEffect } from 'react';

const ICONS = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  user: 'M20 21a8 8 0 0 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  x: 'M18 6 6 18M6 6l12 12',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};

export function Icon({ name, size = 20, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

const BUTTON = {
  primary: 'bg-brand text-white active:bg-brand-dark',
  dark: 'bg-brand-dark text-white',
  outline: 'bg-white text-ink border border-line active:bg-bg',
  danger: 'bg-danger-soft text-danger',
};
export function Button({ variant = 'primary', className = '', ...props }) {
  return (
    <button
      type="button"
      className={`rounded-xl px-5 py-3.5 text-[15px] font-semibold disabled:opacity-50 ${BUTTON[variant]} ${className}`}
      {...props}
    />
  );
}

const CHIP = {
  green: 'bg-brand-soft text-brand-dark',
  amber: 'bg-amber-soft text-ink',
  gray: 'bg-bg text-muted',
  solid: 'bg-brand text-white',
  white: 'bg-white text-muted border border-line',
};
export function Chip({ tone = 'green', className = '', ...props }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${CHIP[tone]} ${className}`}
      {...props}
    />
  );
}

export function Card({ tone, className = '', ...props }) {
  const border = tone === 'amber' ? 'border-amber bg-amber-soft' : 'border-line bg-card';
  return <div className={`rounded-2xl border p-4 ${border} ${className}`} {...props} />;
}

export function Field({ label, hint, error, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-[10px] border border-line bg-bg px-3.5 py-3 text-[15px] outline-none focus:border-brand';

export function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
      {error.message ?? String(error)}
    </div>
  );
}

export function Spinner({ label = 'Carregando…' }) {
  return <p className="py-10 text-center text-sm text-muted">{label}</p>;
}

export function TopBar({ title, subtitle, back, right }) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-card px-4 py-3.5">
      {back}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[17px] font-bold">{title}</h1>
        {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

// Bottom sheet: slides over the screen, closes on the dim area or Escape.
export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="mx-auto max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-card p-5 pb-8"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="p-1 text-muted">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
