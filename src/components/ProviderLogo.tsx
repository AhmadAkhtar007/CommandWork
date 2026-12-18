import type { ModelProvider } from '@/lib/providers';
import { MARKS } from '@/lib/provider-marks';
import { cn } from '@/lib/utils';

export function ProviderLogo({ provider, className }: { provider: ModelProvider; className?: string }) {
  const paths = provider.mark ? MARKS[provider.mark] : undefined;
  if (!paths) {
    return (
      <span aria-hidden="true" className={cn('grid size-4 shrink-0 place-items-center', className)}>
        <span className="grid size-3 place-items-center rounded-[3px] border border-current text-[8px] font-medium leading-none">{provider.letter}</span>
      </span>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={cn('size-4 shrink-0', className)}>
      {paths.map((path) => (
        <path key={path.d} d={path.d} {...(path.evenOdd ? { fillRule: 'evenodd', clipRule: 'evenodd' } : {})} />
      ))}
    </svg>
  );
}
