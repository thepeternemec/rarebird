import type { HyperliquidWorkspaceContract } from "@rarebird/api";

type Book = NonNullable<HyperliquidWorkspaceContract["book"]>;
type Levels = Book["asks"];

export function validDepth(book: Book | null): book is Book {
  return !!book && [book.bids, book.asks].every((levels, side) =>
    Array.isArray(levels) && levels.length > 0 && levels.length <= 5 && levels.every((level, index) =>
      Number.isFinite(level?.shares) && level.shares > 0 && Number.isFinite(level.price_cents)
      && level.price_cents > 0 && level.price_cents <= 100
      && (!index || (side === 0 ? level.price_cents < levels[index - 1]!.price_cents : level.price_cents > levels[index - 1]!.price_cents))))
    && book.bids[0]!.price_cents < book.asks[0]!.price_cents;
}

// Keep the decimal precision of the published levels, including fractional shares.
// Scaling each column independently avoids rounding a partial level into a full fill.
function column(values: number[]) {
  const decimals = values.map(value => {
    const [digits, power = "0"] = value.toString().split("e");
    return { units: BigInt(digits!.replace(".", "")), places: (digits!.split(".")[1]?.length ?? 0) - Number(power) };
  });
  const scale = Math.max(0, ...decimals.map(item => item.places));
  return {
    unit: 10n ** BigInt(scale),
    values: decimals.map(item => item.units * 10n ** BigInt(scale - item.places)),
  };
}

export function estimateDepth(book: Book | null, requested: number) {
  if (!validDepth(book) || !Number.isSafeInteger(requested) || requested < 1 || requested > 1_000_000) return null;
  const prices = column(book.asks.map(level => level.price_cents));
  const sizes = column(book.asks.map(level => level.shares));
  let remaining = BigInt(requested) * sizes.unit;
  let cost = 0n;
  const fills: { price: number; shares: number }[] = [];
  for (const [i, level] of book.asks.entries()) {
    const quantity = sizes.values[i]! < remaining ? sizes.values[i]! : remaining;
    cost += quantity * prices.values[i]!;
    remaining -= quantity;
    fills.push({ price: level.price_cents, shares: Number(quantity) / Number(sizes.unit) });
    if (!remaining) break;
  }
  const complete = remaining === 0n;
  const divisor = prices.unit * sizes.unit;
  return {
    fills, complete, filled: Number(BigInt(requested) * sizes.unit - remaining) / Number(sizes.unit),
    total: complete ? Number(cost) / Number(divisor * 100n) : null, average: complete ? Number(cost) / Number(divisor * BigInt(requested)) : null,
  };
}

export function cumulativeDepth(levels: Levels) {
  let total = 0;
  return levels.map(level => ({ ...level, total: total += level.shares }));
}
