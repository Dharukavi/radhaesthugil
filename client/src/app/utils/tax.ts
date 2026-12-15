// Copied from DigiSmartShoppe (apps/web/src/app/core/utils/tax.ts, Settings > Tax)
// so this site's cart shows the same GST/VAT and total that DigiSmartShoppe saves on the order.

// India: GST, split into CGST + SGST (half the rate each) when the delivery
// state is the seller's registered state, otherwise IGST. Other countries:
// a single-rate VAT. Orders to another country are exports with no tax.

export type TaxRegime = 'gst' | 'vat';
export type SupplyType = 'intra-state' | 'inter-state' | 'domestic' | 'export';

/** Current GST slabs (GST 2.0, from 22 September 2025). */
export const GST_RATES = [0, 0.25, 3, 5, 18, 40];
/** Suggested standard VAT rates; sellers can enter any rate. */
export const STANDARD_VAT_RATES: Record<string, number> = { AE: 5, SA: 15, BH: 10, OM: 5, GB: 20 };

export const regimeFor = (countryCode: string | undefined): TaxRegime => (countryCode === 'IN' ? 'gst' : 'vat');
export const registrationLabel = (countryCode: string | undefined): string =>
  countryCode === 'IN' ? 'GSTIN' : countryCode === 'AE' ? 'TRN' : 'VAT number';

/** GSTIN state codes (the first two digits of a GSTIN). */
export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '25': 'Dadra and Nagar Haveli and Daman and Diu', '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra', '28': 'Andhra Pradesh', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep',
  '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};
export const gstinState = (gstin: string): string => GST_STATE_CODES[String(gstin).slice(0, 2)] || '';

export interface TaxLine {
  rate: number;
  taxableValue: number;
  amount: number;
  cgst: number;
  sgst: number;
  igst: number;
}
export interface ItemTax extends TaxLine {
  treatment?: string;
  hsnCode?: string;
}
/** Tax saved on an order (absent when the store doesn't charge tax). */
export interface OrderTax {
  regime: TaxRegime;
  label: string;
  pricesIncludeTax: boolean;
  registrationNumber: string;
  registrationLabel: string;
  sellerState: string;
  placeOfSupply: string;
  supplyType: SupplyType;
  shipping: TaxLine;
  summary: TaxLine[];
  components: { code: string; amount: number }[];
  totalTax: number;
}
/** What the storefront tells shoppers about tax. */
export interface PublicTaxSettings {
  enabled: boolean;
  regime: TaxRegime;
  label: string;
  pricesIncludeTax?: boolean;
  taxShipping?: boolean;
  registeredState?: string;
  stateRegions?: string[] | null;
}

const money = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
const stateKey = (value: string | null | undefined): string =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

function taxOn(amount: number, rate: number, inclusive: boolean, split: boolean): TaxLine {
  if (!rate || !amount) return { rate, taxableValue: money(amount), amount: 0, cgst: 0, sgst: 0, igst: 0 };
  let total = money(inclusive ? (amount * rate) / (100 + rate) : (amount * rate) / 100);
  let cgst = 0;
  let sgst = 0;
  if (split) {
    cgst = sgst = money(inclusive ? total / 2 : (amount * rate) / 200);
    total = money(cgst + sgst);
  }
  return { rate, taxableValue: money(inclusive ? amount - total : amount), amount: total, cgst, sgst, igst: 0 };
}

export interface TaxEstimate {
  supplyType: SupplyType | null;
  /** CGST + SGST, IGST, or VAT; empty until the delivery state is known for GST. */
  components: { code: string; amount: number }[];
  totalTax: number;
  /** Tax added to the total (prices that exclude tax). */
  addedTax: number;
  shippingTax: number;
}

/**
 * Tax for a cart or a draft order. lines: line amount (price x quantity) and
 * the product's tax rate. state: the delivery state (GST only). For GST the
 * total is known before the state is; the CGST/SGST or IGST split is not.
 */
export function estimateTax(
  tax: PublicTaxSettings | null | undefined,
  lines: { amount: number; rate: number }[],
  shippingFee: number,
  state: string,
): TaxEstimate | null {
  if (!tax?.enabled) return null;
  const inclusive = Boolean(tax.pricesIncludeTax);
  let supplyType: SupplyType | null = 'domestic';
  if (tax.regime === 'gst') {
    const place = (tax.stateRegions || []).find((name) => stateKey(name) === stateKey(state)) || '';
    supplyType = place ? (place === tax.registeredState ? 'intra-state' : 'inter-state') : null;
  }
  // Until the state is known, estimate GST as IGST (the same total).
  const split = supplyType === 'intra-state';
  const items = lines.map((line) => taxOn(Number(line.amount) || 0, Number(line.rate) || 0, inclusive, split));
  const shippingRate = tax.taxShipping ? Math.max(0, ...items.map((item) => item.rate)) : 0;
  const shipping = taxOn(Number(shippingFee) || 0, shippingRate, inclusive, split);
  const all = [...items, shipping];
  const sum = (field: keyof TaxLine) => money(all.reduce((total, line) => total + line[field], 0));
  const totalTax = sum('amount');
  const components =
    tax.regime === 'vat'
      ? [{ code: tax.label || 'VAT', amount: totalTax }]
      : supplyType === 'intra-state'
        ? [{ code: 'CGST', amount: sum('cgst') }, { code: 'SGST', amount: sum('sgst') }]
        : supplyType === 'inter-state'
          ? [{ code: 'IGST', amount: totalTax }]
          : [];
  return { supplyType, components, totalTax, addedTax: inclusive ? 0 : totalTax, shippingTax: shipping.amount };
}

/** Product tax rate under the store's tax settings (mirrors productTax in the API). */
export function productTaxRate(
  attributes: { gstRate?: number | null; vatTreatment?: string; vatRate?: number | null } | undefined,
  regime: TaxRegime,
  defaultRate: number | null | undefined,
): number {
  if (regime === 'gst') return attributes?.gstRate ?? defaultRate ?? 0;
  const treatment = attributes?.vatTreatment || 'standard';
  if (treatment === 'zero' || treatment === 'exempt') return 0;
  if (treatment === 'custom' && typeof attributes?.vatRate === 'number') return attributes.vatRate;
  return defaultRate ?? 0;
}

/** "CGST 9% + SGST 9%" style label for one rate. */
export function rateLabel(tax: Pick<OrderTax, 'regime' | 'supplyType' | 'label'>, rate: number): string {
  if (tax.regime === 'gst' && tax.supplyType === 'intra-state') return `CGST ${rate / 2}% + SGST ${rate / 2}%`;
  if (tax.regime === 'gst' && tax.supplyType === 'inter-state') return `IGST ${rate}%`;
  return `${tax.label || 'VAT'} ${rate}%`;
}
