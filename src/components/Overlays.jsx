import { useEffect, useRef } from 'react';
import { IClose } from './Icons.jsx';

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [onClose]);
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="sheet-grab" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IClose /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </section>
    </>
  );
}

export function ConfirmDialog({ title, body, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger, resolve }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = e => { if (e.key === 'Escape') resolve(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [resolve]);
  return (
    <>
      <div className="backdrop" style={{ zIndex: 59 }} onClick={() => resolve(false)} />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h2>{title}</h2>
        <div className="muted" style={{ fontSize: 15 }}>{body}</div>
        <div className="actions">
          <button className="btn ghost" onClick={() => resolve(false)}>{cancelLabel}</button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => resolve(true)}>{confirmLabel}</button>
        </div>
      </div>
    </>
  );
}

export function Toasts({ toasts, dismiss }) {
  return (
    <div className="toasts" aria-live="polite" role="status">
      {toasts.map(t => (
        <div className="toast" key={t.id}>
          <span className="msg">{t.message}</span>
          {t.action && <button onClick={() => { t.action.run(); dismiss(t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
