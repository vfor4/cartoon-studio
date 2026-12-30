// A delete button that asks first, inside the page: some places that host the studio block pop-up questions.
import { useEffect, useState } from 'react';

export function ConfirmButton({ label, onConfirm, disabled, title }: { label: string; onConfirm: () => void; disabled?: boolean; title?: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <button className="danger" disabled={disabled} title={asking ? 'You cannot undo this' : title} aria-live="polite"
      onClick={() => { if (asking) { setAsking(false); onConfirm(); } else setAsking(true); }}>{asking ? 'Really delete?' : label}</button>
  );
}
