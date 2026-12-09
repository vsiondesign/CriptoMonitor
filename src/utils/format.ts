import type { CurrencyCode } from '../types/crypto.ts';

export function getPrecision(priceUsd: number): number {
  if (priceUsd >= 1000) return 2;
  if (priceUsd >= 10) return 2;
  if (priceUsd >= 1) return 3;
  return 4;
}

export function formatPrice(
  priceUsd: number,
  currency: CurrencyCode,
  usdBrl: number,
  decimalsOverride?: number,
): string {
  if (!Number.isFinite(priceUsd)) return '—';
  const safeUsdBrl = Number.isFinite(usdBrl) && usdBrl > 0 ? usdBrl : 5.75;
  const converted = currency === 'BRL' ? priceUsd * safeUsdBrl : priceUsd;
  if (!Number.isFinite(converted)) return '—';
  const rawDecimals = decimalsOverride ?? getPrecision(priceUsd);
  const decimals = Math.max(0, Math.min(8, Math.floor(rawDecimals)));
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(converted);

  return currency === 'BRL' ? `R$ ${formatted}` : `US$ ${formatted}`;
}

export function formatCompactPrice(
  priceUsd: number,
  currency: CurrencyCode,
  usdBrl: number,
  decimalsOverride?: number,
): string {
  if (!Number.isFinite(priceUsd)) return '—';
  const safeUsdBrl = Number.isFinite(usdBrl) && usdBrl > 0 ? usdBrl : 5.75;
  const converted = currency === 'BRL' ? priceUsd * safeUsdBrl : priceUsd;
  if (!Number.isFinite(converted)) return '—';
  const rawDecimals = decimalsOverride ?? getPrecision(priceUsd);
  const decimals = Math.max(0, Math.min(8, Math.floor(rawDecimals)));
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(converted);
}

export function formatVolume(
  volumeUsd: number,
  currency: CurrencyCode,
  usdBrl: number,
): string {
  if (!Number.isFinite(volumeUsd)) return '—';
  const safeUsdBrl = Number.isFinite(usdBrl) && usdBrl > 0 ? usdBrl : 5.75;
  const converted = currency === 'BRL' ? volumeUsd * safeUsdBrl : volumeUsd;
  if (!Number.isFinite(converted)) return '—';
  const prefix = currency === 'BRL' ? 'R$ ' : 'US$ ';

  if (converted >= 1_000_000_000) {
    return `${prefix}${(converted / 1_000_000_000).toFixed(2).replace('.', ',')} bi`;
  }
  if (converted >= 1_000_000) {
    return `${prefix}${(converted / 1_000_000).toFixed(2).replace('.', ',')} mi`;
  }
  if (converted >= 1_000) {
    return `${prefix}${(converted / 1_000).toFixed(1).replace('.', ',')} mil`;
  }
  return `${prefix}${converted.toFixed(0)}`;
}

export function formatPercent(change: number, showSign = true): string {
  if (!Number.isFinite(change)) return '0,00%';
  const value = showSign ? change : Math.abs(change);
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2).replace('.', ',')}%`;
}

export function formatQuantity(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  }).format(amount);
}

export function formatCandleAxisLabel(
  unixSeconds: number,
  interval: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w' | '1M',
  visibleSpanSeconds = 0,
): string {
  const d = new Date(unixSeconds * 1000);
  if (
    interval === '1m' ||
    interval === '5m' ||
    interval === '15m' ||
    interval === '30m' ||
    interval === '1h'
  ) {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    if (visibleSpanSeconds > 20 * 86400) {
      return `${day}/${month}`;
    }
    if (visibleSpanSeconds > 1.5 * 86400) {
      return `${day}/${month} ${hours}:${mins}`;
    }
    return `${hours}:${mins}`;
  }
  if (interval === '4h') {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    if (visibleSpanSeconds > 90 * 86400) {
      const year = String(d.getFullYear()).slice(-2);
      return `${day}/${month}/${year}`;
    }
    return `${day}/${month} ${hours}h`;
  }
  if (interval === '1M') {
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const year = String(d.getUTCFullYear()).slice(-2);
    return `${month}/${year}`;
  }
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  if (visibleSpanSeconds > 220 * 86400) {
    const year = String(d.getUTCFullYear()).slice(-2);
    return `${day}/${month}/${year}`;
  }
  return `${day}/${month}`;
}

export function formatCandleFullDate(
  unixSeconds: number,
  interval: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w' | '1M',
): string {
  const d = new Date(unixSeconds * 1000);
  if (
    interval === '1m' ||
    interval === '5m' ||
    interval === '15m' ||
    interval === '30m' ||
    interval === '1h' ||
    interval === '4h'
  ) {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month} ${hours}:${mins}`;
  }
  if (interval === '1M') {
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const year = d.getUTCFullYear();
    return `${month}/${year}`;
  }
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

export function formatTimeClock(timestampMs: number): string {
  if (!timestampMs) return '--:--:--';
  return new Date(timestampMs).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDurationSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);

  if (days >= 365) {
    const years = Math.floor(days / 365);
    const remDays = days % 365;
    return remDays > 0 ? `${years}a ${remDays}d` : `${years}a`;
  }
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${Math.max(1, mins)}m`;
}
