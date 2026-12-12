const region = process.env.STORE_REGION ?? 'IN';
const country = process.env.STORE_COUNTRY ?? 'India';
const locale = process.env.STORE_LOCALE ?? 'en-IN';
const currency = process.env.STORE_CURRENCY ?? 'INR';
const storeSlug = process.env.DIGISMARTSHOPPE_STORE_SLUG ?? 'radhes-thugil';

if (!/^[A-Z]{2}$/.test(region)) throw new Error('STORE_REGION must be a two-letter region code, such as IN.');
if (!/^[A-Z]{3}$/.test(currency)) throw new Error('STORE_CURRENCY must be a three-letter ISO currency code, such as INR.');
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(storeSlug)) throw new Error('DIGISMARTSHOPPE_STORE_SLUG must be a lowercase URL slug.');
if (!country.trim() || !Intl.NumberFormat.supportedLocalesOf([locale]).length) {
  throw new Error('STORE_COUNTRY and STORE_LOCALE must be valid.');
}

export const storeConfig = Object.freeze({ region, country, locale, currency, storeSlug });
