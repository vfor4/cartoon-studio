// Copies a text for another program. When the browser does not allow it, the text is shown to copy by hand.
import { useEffect, useState } from 'react';

export function CopyButton({ label, text, className, title, disabled }: { label: string; text: () => string; className?: string; title?: string; disabled?: boolean }) {
  const [state, setState] = useState<'' | 'copied' | 'show'>('');
  useEffect(() => { if (state !== 'copied') return; const t = setTimeout(() => setState(''), 1800); return () => clearTimeout(t); }, [state]);
  return (<>
    <button className={className} title={title} disabled={disabled} onClick={async () => {
      try { await navigator.clipboard.writeText(text()); setState('copied'); } catch { setState(state === 'show' ? '' : 'show'); }
    }}>{state === 'copied' ? 'Copied ✓' : label}</button>
    {state === 'show' && <textarea readOnly autoFocus rows={6} value={text()} aria-label="Text to copy" onFocus={(e) => e.target.select()} />}
  </>);
}
