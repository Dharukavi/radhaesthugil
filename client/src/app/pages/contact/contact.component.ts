import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreService } from '../../services/store.service';
import { WhatsappService } from '../../services/whatsapp.service';

@Component({
  selector: 'rt-contact',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-banner"><div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a><span>/</span><span>Contact</span></nav><h1>Contact us</h1></div></section>
    <section class="section">
      <div class="wrap contact-grid">
        <div>
          <p class="eyebrow">We’re happy to help</p>
          <h2 class="section-title left">Questions, sizes or a custom piece?</h2>
          <p>Message us about any product, your order, or an idea for something made just for your little one. We usually reply within a day.</p>
          @if (whatsapp.available()) {
            <div class="contact-actions">
              <a class="btn btn-wa" [href]="whatsapp.generalLink()" target="_blank" rel="noopener">Chat on WhatsApp</a>
              <a class="btn btn-outline" [href]="whatsapp.customLink()" target="_blank" rel="noopener">Ask for a custom piece</a>
            </div>
          } @else if (store.data()) {
            <p class="notice">WhatsApp is currently unavailable. Please email us instead.</p>
          }
        </div>
        <ul class="contact-cards">
          @if (store.email()) { <li><span>Email</span><a [href]="'mailto:' + store.email()">{{ store.email() }}</a></li> }
          @if (store.phone()) { <li><span>Phone</span><a [href]="'tel:' + store.phone()">{{ store.phone() }}</a></li> }
          @if (store.instagram()) { <li><span>Instagram</span><a [href]="store.instagram()" target="_blank" rel="noopener">Follow us</a></li> }
          @if (store.city()) { <li><span>Based in</span><p>{{ store.city() }}, India</p></li> }
          @if (store.loading() && !store.data()) { <li><span>Loading contact details…</span></li> }
        </ul>
      </div>
    </section>
  `,
})
export class ContactComponent {
  readonly store = inject(StoreService);
  readonly whatsapp = inject(WhatsappService);
}
