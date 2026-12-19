import { pluralRu } from './plural';

export function formatNumber(value: number) {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value);
}

export function formatDose(med: { tabletsCount: number; mgPerTablet: number }) {
  return `${formatNumber(med.tabletsCount)} шт × ${formatNumber(med.mgPerTablet)} мг`;
}

export function formatInterval(days: number) {
  if (days === 1) {
    return 'каждый день';
  }
  if (days === 2) {
    return 'через день';
  }
  return `раз в ${days} ${pluralRu(days, 'день', 'дня', 'дней')}`;
}
