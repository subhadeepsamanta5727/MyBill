import { formatINR } from '@mybill/shared';

interface CurrencyProps {
  paise: number;
  showSign?: boolean;
  className?: string;
}

export function Currency({ paise, showSign = false, className = '' }: CurrencyProps) {
  return <span className={`tabular-nums ${className}`}>{formatINR(paise, showSign)}</span>;
}
