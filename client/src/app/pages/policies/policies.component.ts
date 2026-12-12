import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { policies } from '../../content';
import { StoreService } from '../../services/store.service';

@Component({
  selector: 'rt-policies',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-banner"><div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a><span>/</span><span>Shipping & returns</span></nav><h1>Shipping & returns</h1></div></section>
    <section class="section">
      <div class="wrap narrow">
        @for (p of policies; track p.id) {
          <article class="policy" [id]="p.id">
            <h2>{{ p.title }}</h2>
            @if (p.id === 'shipping' && store.highlights().length) { <p><strong>{{ store.highlights()[0] }}</strong></p> }
            @for (line of p.body; track $index) { <p>{{ line }}</p> }
          </article>
        }
      </div>
    </section>
  `,
})
export class PoliciesComponent {
  readonly store = inject(StoreService);
  readonly policies = policies;
}
