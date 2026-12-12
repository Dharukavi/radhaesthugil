import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { whyMuslin } from '../../content';

@Component({
  selector: 'rt-about',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-banner"><div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a><span>/</span><span>Our story</span></nav><h1>Our story</h1></div></section>
    <section class="section">
      <div class="wrap why-grid">
        <div class="why-art"><img src="assets/muslin-clothing.jpeg" alt="Soft muslin baby clothes" loading="lazy" width="560" height="700" /></div>
        <div class="why-copy">
          <p class="eyebrow">A note from the maker</p>
          <h2>Little days. <em>Lots of love.</em></h2>
          <p>Radhe’s Thugil is a little shop for babies and the people who love them. We celebrate the everyday with soft muslin clothes, wraps and thoughtful essentials.</p>
          <p>Muslin is airy, soft and easy to reach for, from a fresh morning outfit to a cosy wrap at nap time. We choose simple pieces that feel gentle and fit into real family days.</p>
          <a class="btn btn-dark" routerLink="/shop">Meet the collection</a>
        </div>
      </div>
    </section>
    <section class="section section-tint">
      <div class="wrap why-grid reverse">
        <div class="why-art"><img src="assets/muslin-guide.jpeg" alt="A guide to why we love muslin" loading="lazy" width="560" height="700" /></div>
        <div class="why-copy">
          <p class="eyebrow">Why we love muslin</p>
          <h2>Soft texture. Light weave. <em>Everyday comfort.</em></h2>
          <ul class="why-list">@for (w of why; track w.title) { <li><strong>{{ w.title }}</strong><span>{{ w.text }}</span></li> }</ul>
        </div>
      </div>
    </section>
  `,
})
export class AboutComponent { readonly why = whyMuslin; }
