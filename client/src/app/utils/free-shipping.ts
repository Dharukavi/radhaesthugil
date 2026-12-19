// Free shipping by country and state, as set in DigiSmartShoppe
// (Settings > Shipping). A state's threshold wins over its country's; a
// country with no threshold of its own is free only in the listed states.
import { stateKey } from './shipping';

export interface FreeShippingRule {
  /** Order amount from which delivery is free; null = only the listed states. */
  threshold: number | null;
  states: { name: string; threshold: number }[];
}

/** Free shipping for the shopper's country, or null when there is none. */
export const storefrontFreeShipping = (shipping: {
  freeShippingEnabled?: boolean;
  freeShippingThreshold?: number;
  freeShipping?: FreeShippingRule | null;
} | null | undefined): FreeShippingRule | null => {
  if (!shipping?.freeShippingEnabled && !shipping?.freeShipping) return null;
  // Older DigiSmartShoppe versions send only one threshold for the store.
  if (shipping.freeShipping !== undefined) return shipping.freeShipping;
  return { threshold: Number(shipping.freeShippingThreshold) || 0, states: [] };
};

/** The order amount from which delivery to this state is free, or null. */
export const freeShippingThresholdFor = (rule: FreeShippingRule | null | undefined, state?: string | null): number | null => {
  if (!rule) return null;
  const key = stateKey(state ?? '');
  const match = key ? rule.states.find(item => stateKey(item.name) === key) : undefined;
  return match ? match.threshold : rule.threshold;
};

/** "over ₹999", or "over ₹499, depending on your state"; empty when nothing to promise. */
export const freeShippingSummary = (rule: FreeShippingRule | null | undefined, format: (value: number) => string): string => {
  if (!rule) return '';
  const all = [rule.threshold, ...rule.states.map(state => state.threshold)].filter((value): value is number => value !== null);
  if (!all.length) return '';
  const lowest = Math.min(...all);
  const varies = rule.states.some(state => state.threshold !== rule.threshold);
  if (!varies) return lowest > 0 ? `over ${format(lowest)}` : '';
  return lowest > 0 ? `over ${format(lowest)}, depending on your state` : 'in selected states';
};
