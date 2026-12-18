import { useState } from 'react';

/** The company's own icon; a lettered tile when it can't load. */
export function Logo({ domain, label }: { domain?: string; label: string }) {
  const [failed, setFailed] = useState(!domain);
  return (
    <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/[0.06]">
      {failed ? <span className="text-sm font-semibold text-mutedtext">{label.charAt(0).toUpperCase()}</span>
        : <img src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`} alt="" className="size-5" onError={() => setFailed(true)} />}
    </div>
  );
}
