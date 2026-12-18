import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { invoice } from '../../content';
import { Receipt } from '../../models';
import { StoreService, titleCase } from '../../services/store.service';
import { normalisePhone } from '../../services/whatsapp.service';

interface InvoiceRow {
  no: number;
  item: string;
  hsn: string;
  /** MRP per unit (before GST when prices include it). */
  rate: number;
  quantity: number;
  /** rate × quantity. */
  amount: number;
  /** MRP saving on the line (before GST when prices include it). */
  discount: number;
  gstRate: number;
}

/**
 * Printable receipt for a placed order, in Radhe's Thugil's own invoice layout.
 * The order comes from DigiSmartShoppe's private receipt link (/receipt/:token).
 */
@Component({
  selector: 'rt-receipt',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './receipt.component.html',
})
export class ReceiptComponent {
  /** Route parameter (withComponentInputBinding). */
  readonly token = input('');
  readonly store = inject(StoreService);
  private readonly meta = inject(Meta);

  readonly receipt = signal<Receipt | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly googleQr = signal('');
  readonly customerQr = signal('');
  readonly invoice = invoice;
  readonly logo = 'assets/radhe-thugil-logo.jpeg';

  readonly order = computed(() => this.receipt()?.order ?? null);
  readonly email = computed(() => this.receipt()?.store.email || invoice.billFrom.email);
  readonly mobile = computed(() => this.receipt()?.store.phone || this.receipt()?.store.whatsappNumber || invoice.billFrom.mobile);
  readonly whatsappNumber = computed(() => this.receipt()?.store.whatsappNumber || invoice.billFrom.mobile);
  readonly instagramUrl = `https://www.instagram.com/${invoice.instagramHandle.replace(/^@/, '')}/`;

  /** WhatsApp chat link for a phone number on the receipt. */
  whatsappLink(number: string): string {
    const phone = normalisePhone(number, this.receipt()?.store.country || 'India');
    return phone ? `https://wa.me/${phone}` : '';
  }
  readonly date = computed(() => (this.order() ? this.formatDate(this.order()!.createdAt) : ''));
  readonly invoiceNumber = computed(() => (this.order() ? invoice.invoiceNumber(this.order()!.orderNumber) : ''));
  readonly billToLines = computed(() => {
    const a = this.order()?.shippingAddress;
    if (!a) return [];
    const place = [a.city, a.state].filter(Boolean).join(', ');
    return [a.address, [place, a.postalCode].filter(Boolean).join(' - '), a.country].filter(Boolean).map(line => line.toUpperCase());
  });
  readonly status = computed(() => (this.order() ? `${titleCase(this.order()!.status.replace(/[_-]/g, ' '))}.` : ''));
  readonly payment = computed(() => {
    const o = this.order();
    if (!o) return '';
    const method = o.paymentMethod === 'COD' ? 'Cash on delivery' : o.paymentMethod === 'MANUAL' ? 'Bank transfer' : o.paymentMethod;
    const status = (o.paymentStatus ?? '').toLowerCase();
    if (status === 'paid') return 'Paid.';
    return `${method}${status ? ` (${titleCase(status.replace(/[_-]/g, ' '))})` : ''}.`;
  });

  /**
   * Item rows from DigiSmartShoppe: HSN code and GST rate from the product's details,
   * and the discount from its MRP (compare-at price) against the price paid.
   */
  readonly rows = computed<InvoiceRow[]>(() =>
    (this.order()?.items ?? []).map((item, index) => {
      const product = this.store.products().find(p => p.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      const chosen = item.productOptions ?? [];
      const variant = product?.variants?.find(v => v.options.every(o => chosen.some(c => c.name === o.name && c.value === o.value)));
      const compareAt = (variant ? variant.compareAtPrice : product?.compareAtPrice) ?? 0;
      const mrp = compareAt > item.price ? compareAt : item.price;
      const extras = [item.size ? `Size ${item.size}` : '', ...chosen.map(o => o.value)].filter(Boolean);
      const name = `${item.name}${extras.length ? ` (${extras.join(', ')})` : ''}`;
      // Tax saved on the order by DigiSmartShoppe (Settings > Tax) wins over the estimate.
      if (item.tax) {
        const share = item.subtotal ? item.tax.taxableValue / item.subtotal : 1;
        const amount = round(mrp * item.quantity * share);
        return {
          no: index + 1,
          item: name,
          hsn: item.tax.hsnCode || product?.attributes?.hsnCode || invoice.defaultHsn,
          rate: round(mrp * share),
          quantity: item.quantity,
          amount,
          discount: round(amount - item.tax.taxableValue),
          gstRate: item.tax.rate,
        };
      }
      const gstRate = product?.attributes?.gstRate ?? invoice.defaultGstRate;
      const factor = invoice.pricesIncludeGst ? 1 + gstRate / 100 : 1;
      const amount = round((mrp * item.quantity) / factor);
      return {
        no: index + 1,
        item: name,
        hsn: product?.attributes?.hsnCode || invoice.defaultHsn,
        rate: round(mrp / factor),
        quantity: item.quantity,
        amount,
        discount: round(amount - item.subtotal / factor),
        gstRate,
      };
    }),
  );
  /** Empty rows so the table keeps the receipt's shape (at least four lines). */
  readonly blankRows = computed(() => Array.from({ length: Math.max(0, 4 - this.rows().length) }));
  /** Items at MRP. */
  readonly subTotal = computed(() => round(this.rows().reduce((s, r) => s + r.amount, 0)));
  /** MRP savings. */
  readonly discount = computed(() => round(this.rows().reduce((s, r) => s + r.discount, 0)));
  /** Taxable value: what was charged for the items, before GST. */
  readonly taxable = computed(() => round(this.subTotal() - this.discount()));
  /** GST on the items; with GST-inclusive prices it is the part of the price that is tax. */
  readonly gst = computed(() => {
    const o = this.order();
    if (!o) return 0;
    if (o.tax) return o.tax.totalTax;
    if (invoice.pricesIncludeGst) return round(o.subtotal - this.taxable());
    return round(this.rows().reduce((s, r) => s + ((r.amount - r.discount) * r.gstRate) / 100, 0));
  });
  readonly cgst = computed(() => round(this.gst() / 2));
  readonly sgst = computed(() => round(this.gst() - this.cgst()));
  readonly total = computed(() => {
    const o = this.order();
    if (!o) return 0;
    return o.tax || invoice.pricesIncludeGst ? o.total : round(this.taxable() + this.gst() + o.shippingFee);
  });
  /** GST or VAT saved on the order in DigiSmartShoppe (makes this a tax invoice). */
  readonly orderTax = computed(() => this.order()?.tax ?? null);
  readonly registrationLabel = computed(() => this.orderTax()?.registrationLabel || 'GSTIN');
  readonly registrationNumber = computed(() => this.orderTax()?.registrationNumber || invoice.billFrom.gstin);
  /** Delivery as charged (before tax when the store taxes shipping and prices include tax). */
  readonly shippingShown = computed(() => {
    const tax = this.orderTax();
    return tax && tax.shipping?.amount ? tax.shipping.taxableValue : this.order()?.shippingFee ?? 0;
  });
  /** Tax rows: CGST + SGST, IGST or VAT from the order; the store's estimate when the order has none. */
  readonly taxRows = computed<{ label: string; amount: number }[]>(() => {
    const tax = this.orderTax();
    if (!tax) return [{ label: `CGST ${this.halfRate()}`, amount: this.cgst() }, { label: `SGST ${this.halfRate()}`, amount: this.sgst() }];
    const rates = [...new Set(tax.summary.filter(r => r.amount).map(r => r.rate))];
    const single = rates.length === 1 ? rates[0] : null;
    const pct = (rate: number | null) => (rate === null ? '' : ` ${rate}%`);
    if (tax.supplyType === 'export') return [{ label: `${tax.label} (export)`, amount: 0 }];
    if (!tax.components.length) return [{ label: tax.label, amount: tax.totalTax }];
    return tax.components.map(c => ({
      label: `${c.code}${c.code === 'CGST' || c.code === 'SGST' ? pct(single === null ? null : single / 2) : pct(single)}`,
      amount: c.amount,
    }));
  });
  /** Half the GST rate shown beside CGST and SGST, when every item has the same rate. */
  readonly halfRate = computed(() => {
    const rates = new Set(this.rows().map(r => r.gstRate));
    return rates.size === 1 ? `${[...rates][0] / 2}%` : '';
  });

  constructor() {
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.store.load();
    effect(() => {
      const token = this.token();
      this.loading.set(true);
      this.error.set('');
      this.store.receipt(token).subscribe({
        next: res => {
          this.receipt.set(res.receipt);
          this.loading.set(false);
          void this.makeQrCodes(res.receipt);
        },
        error: err => {
          this.loading.set(false);
          this.error.set(err?.status === 404 ? 'This receipt link is not valid.' : 'We couldn’t load this receipt. Please try again in a moment.');
        },
      });
    });
  }

  money(amount: number): string {
    return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  print(): void { window.print(); }

  /** DD/MM/YYYY in the store's time zone. */
  private formatDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const timeZone = this.receipt()?.store.timezone || 'Asia/Kolkata';
    try {
      return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }).format(date);
    } catch {
      return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
    }
  }

  private async makeQrCodes(receipt: Receipt): Promise<void> {
    const options = { margin: 1, width: 240, color: { dark: '#3f2350', light: '#ffffff' } };
    const phone = normalisePhone(receipt.store.whatsappNumber || invoice.billFrom.mobile, receipt.store.country || 'India');
    const message = `Hello ${receipt.store.storeName || 'Radhe’s Thugil'}! Here is my review for order ${receipt.order.orderNumber}: `;
    const customer = invoice.customerReviewUrl || (phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : '');
    try {
      this.googleQr.set(invoice.googleReviewUrl ? await QRCode.toDataURL(invoice.googleReviewUrl, options) : '');
      this.customerQr.set(customer ? await QRCode.toDataURL(customer, options) : '');
    } catch { /* the receipt still works without the QR codes */ }
  }
}

function round(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
