const ROUNDING_RADIUS = 0.005;
const EPS = 1e-9;

/** Check whether independently two-decimal-rounded probabilities can describe a unit
 * distribution, optionally with an independently rounded expected zero-indexed score.
 * The feasible weighted means form an interval: start at every probability's lower
 * bound, then allocate the remaining unit mass to lowest/highest indices greedily.
 * This validates existence only. Never normalizes, reconstructs or changes wire values.
 */
export function consistentRoundedProbabilities(values: number[], score?: number): boolean {
  if (!values.length) return false;
  const lower: number[] = [], upper: number[] = [];
  let lowMass = 0, highMass = 0, lowMean = 0;
  for (const value of values) {
    if (!Number.isFinite(value) || value < 0 || value > 1) return false;
    const low = Math.max(0, value - ROUNDING_RADIUS), high = Math.min(1, value + ROUNDING_RADIUS);
    lowMean += lower.length * low;
    lower.push(low); upper.push(high);
    lowMass += low; highMass += high;
  }
  if (lowMass > 1 + EPS || highMass < 1 - EPS) return false;
  if (score === undefined) return true;
  if (!Number.isFinite(score) || score < 0 || score > values.length - 1) return false;
  const extremeMean = (highest: boolean): number => {
    let remaining = Math.max(0, 1 - lowMass), mean = lowMean;
    for (let position = 0; position < values.length; position++) {
      const index = highest ? values.length - 1 - position : position;
      const allocated = Math.min(remaining, upper[index]! - lower[index]!);
      mean += index * allocated;
      remaining -= allocated;
    }
    return mean;
  };
  return extremeMean(false) <= score + ROUNDING_RADIUS + EPS
    && extremeMean(true) >= score - ROUNDING_RADIUS - EPS;
}
