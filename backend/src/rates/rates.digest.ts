/** Курсы, из которых складывается вывод: USD → EUR (Visa) → BYN (покупка EUR в Приорбанке). */
export type PayoutRates = { visa: number | null; eurBuy: number | null };

export function formatRate(value: number): string {
  return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

export function buildSnapshot(rates: PayoutRates): string {
  const part = (value: number | null) => (value == null ? '' : formatRate(value));
  return `visa:${part(rates.visa)}|eur:${part(rates.eurBuy)}`;
}

/** Понимает и старый формат `usd:покупка:продажа|eur:покупка:продажа`. */
export function parseSnapshot(snapshot: string | null | undefined): PayoutRates {
  const read = (name: string) => {
    const match = new RegExp(`(?:^|\\|)${name}:([\\d.]+)`).exec(snapshot ?? '');
    return match ? Number(match[1]) : null;
  };
  return { visa: read('visa'), eurBuy: read('eur') };
}

/** Оценка «лучше/хуже» — только для итога: важно, сколько рублей придёт, а не каждый курс сам по себе. */
function line(label: string, value: number, previous: number | null, rated = false) {
  const text = `${label}: ${formatRate(value)}`;
  if (previous == null || formatRate(previous) === formatRate(value)) {
    return text;
  }
  const delta = value - previous;
  const change = delta > 0 ? `↑ +${formatRate(delta)}` : `↓ ${formatRate(delta)}`;
  const rating = rated ? (delta > 0 ? ' лучше' : ' хуже') : '';
  return `${text} (было ${formatRate(previous)}, ${change}${rating})`;
}

export function buildDigest(rates: PayoutRates, previous: PayoutRates): string {
  const { visa, eurBuy } = rates;
  const lines = ['Курс вывода', ''];
  if (visa != null) {
    lines.push(line('Visa, USD → EUR', visa, previous.visa));
  }
  if (eurBuy != null) {
    lines.push(line('Приорбанк, EUR → BYN', eurBuy, previous.eurBuy));
  }
  if (visa != null && eurBuy != null) {
    const before =
      previous.visa != null && previous.eurBuy != null ? previous.visa * previous.eurBuy : null;
    lines.push('', line('Итого за 1 USD, BYN', visa * eurBuy, before, true));
  }
  return lines.join('\n');
}
