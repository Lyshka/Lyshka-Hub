import { balancesOf, isRealDate, settlingEntries } from './debts.service';

const e = (kind: string, amountCents: number, currency = 'BYN') => ({
  kind,
  amountCents,
  currency,
});

describe('balancesOf', () => {
  it('частичный возврат уменьшает долг', () => {
    expect(balancesOf([e('lent', 5000), e('repaid', 2000)])).toEqual([
      { currency: 'BYN', cents: 3000 },
    ]);
  });

  it('мой долг — с минусом, возврат его уменьшает', () => {
    expect(balancesOf([e('borrowed', 1000), e('returned', 400)])).toEqual([
      { currency: 'BYN', cents: -600 },
    ]);
  });

  it('валюты не смешиваются, нулевые пропускаются', () => {
    expect(
      balancesOf([e('lent', 100, 'USD'), e('borrowed', 100, 'EUR'), e('lent', 5), e('repaid', 5)]),
    ).toEqual([
      { currency: 'USD', cents: 100 },
      { currency: 'EUR', cents: -100 },
    ]);
  });
});

describe('settlingEntries', () => {
  it('обнуляет все валюты в обе стороны', () => {
    const entries = [e('lent', 1234), e('borrowed', 500, 'USD')];
    const settling = settlingEntries(entries);
    expect(settling.map((s) => s.kind)).toEqual(['repaid', 'returned']);
    expect(balancesOf([...entries, ...settling])).toEqual([]);
  });

  it('закрывать нечего — записей нет', () => {
    expect(settlingEntries([])).toEqual([]);
  });
});

describe('isRealDate', () => {
  it('отсекает несуществующие даты', () => {
    expect(isRealDate('2027-02-28')).toBe(true);
    expect(isRealDate('2027-02-31')).toBe(false);
    expect(isRealDate('2027-13-01')).toBe(false);
  });
});
