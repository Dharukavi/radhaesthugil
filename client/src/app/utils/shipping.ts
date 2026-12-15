// Copied from DigiSmartShoppe (apps/web/src/app/core/utils/per-kg-shipping.ts and weight-shipping.ts)
// so this site shows the same delivery charge that DigiSmartShoppe saves on the order.

import { PackageDimensions, StateShippingRate, StateShippingRule, WeightShippingTier } from '../models';


export type ShippingSpeed = 'standard' | 'express';

export const stateKey = (value: string | null | undefined): string =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
export const postalKey = (value: string | null | undefined): string =>
  String(value ?? '').replace(/[\s-]/g, '').toUpperCase();

export interface WeightLine {
  weightKg?: number | null;
  dimensionsCm?: PackageDimensions | null;
  quantity: number;
}

/** Actual and volumetric order weight; lines without dimensions count their actual weight. */
export function orderWeight(lines: WeightLine[], volumetricDivisor = 0): { weightKg: number; volumetricKg: number; error?: string } {
  let weightKg = 0;
  let volumetricKg = 0;
  for (const line of lines) {
    const weight = Number(line.weightKg);
    if (!Number.isFinite(weight) || weight <= 0)
      return { weightKg: 0, volumetricKg: 0, error: 'As weight-based shipping is configured, product weight is mandatory.' };
    const size = line.dimensionsCm;
    const volumetric = volumetricDivisor && size?.lengthCm && size?.widthCm && size?.heightCm
      ? (size.lengthCm * size.widthCm * size.heightCm) / volumetricDivisor
      : weight;
    weightKg += weight * line.quantity;
    volumetricKg += volumetric * line.quantity;
  }
  return { weightKg, volumetricKg: volumetricDivisor ? volumetricKg : 0 };
}

export function ruleForState(rate: StateShippingRate, state: string): StateShippingRule | null {
  const key = stateKey(state);
  return (key && rate.states.find((item) => stateKey(item.name) === key)) || rate.otherStates || null;
}

export function availableSpeeds(rate: StateShippingRate | null | undefined, state: string): ShippingSpeed[] {
  const rule = rate && ruleForState(rate, state);
  return rate?.expressEnabled && rule && rule.expressRatePerKg !== null && rule.expressRatePerKg !== undefined
    ? ['standard', 'express']
    : ['standard'];
}

export interface PerKgShippingInput {
  rate: StateShippingRate | null | undefined;
  state: string;
  postalCode?: string;
  weightKg: number;
  volumetricKg?: number;
  speed?: ShippingSpeed;
  subtotal?: number;
  paymentMethod?: string;
  freeShipping?: boolean;
}

export type PerKgShippingResult =
  | { fee: number; billableKg: number; speed: ShippingSpeed; error?: undefined }
  | { error: string; fee?: undefined; speed?: undefined };

export function calculatePerKgShipping({
  rate,
  state,
  postalCode = '',
  weightKg,
  volumetricKg = 0,
  speed = 'standard',
  subtotal = 0,
  paymentMethod = '',
  freeShipping = false,
}: PerKgShippingInput): PerKgShippingResult {
  if (!rate) return { error: 'Shipping by weight is not configured for this destination.' };
  if (!Number.isFinite(weightKg) || weightKg <= 0)
    return { error: 'As weight-based shipping is configured, product weight is mandatory.' };
  const key = stateKey(state);
  const rule = ruleForState(rate, state);
  if (!rule) return { error: key ? 'This store does not deliver to the selected state.' : 'Select a state to calculate shipping.' };
  const code = postalKey(postalCode);
  const postalRule = code
    ? (rate.postalRules ?? []).filter((item) => code.startsWith(item.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0]
    : undefined;
  if (postalRule?.noDelivery) return { error: 'This store does not deliver to this postal code.' };
  const express = speed === 'express';
  if (express && !availableSpeeds(rate, state).includes('express'))
    return { error: 'Express delivery is not available for the selected state.' };
  const step = Number(rate.roundUpKg) || 0;
  const chargeableKg = Math.max(weightKg, Number(volumetricKg) || 0);
  const billableKg = step > 0 ? Math.ceil(chargeableKg / step - 1e-9) * step : chargeableKg;
  const ratePerKg = express ? Number(rule.expressRatePerKg) : rule.ratePerKg;
  let fee = freeShipping && !express
    ? 0
    : Math.max(Number(rule.minimumCharge) || 0, (Number(rule.baseFee) || 0) + ratePerKg * billableKg);
  fee += Number(postalRule?.surcharge) || 0;
  if (paymentMethod === 'COD') fee += (Number(rate.codFee) || 0) + (subtotal * (Number(rate.codPercent) || 0)) / 100;
  return { fee: Math.round((fee + Number.EPSILON) * 100) / 100, billableKg: Math.round(billableKg * 1000) / 1000, speed };
}

export function calculateWeightShippingFee(
  totalWeightKg: number,
  tiers: WeightShippingTier[] | undefined,
): number | null {
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0 || !tiers?.length) return null;
  const tier = tiers.find((item) => item.upToKg === null || totalWeightKg <= item.upToKg);
  return tier && Number.isFinite(tier.fee) && tier.fee >= 0 ? tier.fee : null;
}
