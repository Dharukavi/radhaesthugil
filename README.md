# Radhe’s Thugil

A mobile-first MEAN storefront for muslin baby clothes and swaddles.

## Stack

- **MongoDB** is available for the local catalogue and order API; the live storefront catalogue and customer bag work without it.
- **Express** serves the `/api` endpoints and validates orders.
- **Angular 22** renders the responsive storefront and formats India-region prices.
- **Node.js 22.22.3+** runs Angular and the Express API.

## Project layout

```text
client/
  public/assets/       Store logo and supplied photos
  src/app/             Angular storefront, models, and API service
  src/styles.css       Shared mobile-first styles
  angular.json         Angular build and dev-server settings
server/
  src/config/          Store settings and MongoDB connection
  src/models/          Product and order schemas
  src/routes/          Express API endpoints
  src/index.ts         API and production static hosting
.env.example           Local store and database settings
docker-compose.yml     Local MongoDB service
```

## Run locally

1. Install Node.js 22.22.3 or newer and Docker Desktop.
2. Copy `.env.example` to `.env`. The configured store region and currency are India (`IN`, `en-IN`, `INR`).
3. Start MongoDB: `docker compose up -d mongo`.
4. Install dependencies: `npm install`.
5. Start the Angular storefront and Express API: `npm run dev`.
6. Visit `http://localhost:4500`. The API health endpoint is `http://localhost:3000/api/health`.

Create a production build with `npm run build`. To serve the production site and API from Express, set `NODE_ENV=production` and run `npm start` after the build.

## Region, currency, and catalogue

The live storefront reads the store region and currency from DigiSmartShoppe and formats product prices and bag totals with those settings. Environment values in `.env` are fallback settings when the public storefront API is unavailable.

The Angular site has `/` (banner slider, policy strip, shop-by-category, new arrivals, offers, why muslin, reviews), `/shop` (category, search, stock and sort filters, e.g. `/shop?category=baby-diaper`), `/product/:id` (gallery, size picker, quantity, add to bag, buy on WhatsApp), `/about`, `/contact` and `/policies`. Ordering follows DigiSmartShoppe’s storefront checkout: Add to cart opens a mini cart, and “Buy it now” goes straight to checkout. `/cart` runs three steps: Cart, Details (contact, delivery address, payment method from the store’s DigiSmartShoppe payment settings) and Confirmation. The Express server forwards the order to DigiSmartShoppe (`POST /api/storefront/:slug/orders`), which recomputes prices, stock and delivery and saves it in the seller’s Orders. The confirmation page offers “Send my order on WhatsApp” and a printable DigiSmartShoppe receipt. Product pages still offer “Order via WhatsApp” for a single item.

Checkout needs a DigiSmartShoppe API that includes the public storefront checkout. After an order, shoppers get a printable receipt on this site at `/receipt/<token>`, in Radhe’s Thugil’s invoice layout (GSTIN, HSN, CGST/SGST, review QR codes); its fixed details are in `client/src/app/content.ts` (`invoice`). DigiSmartShoppe limits checkout to 10 orders per IP every 15 minutes; because orders go through this site’s server, add this server to DigiSmartShoppe’s trusted proxies so each shopper’s own IP is used. If this site itself runs behind a hosting proxy (Render, Nginx, a load balancer), also set `TRUST_PROXY` on this server to the number of proxy hops (usually `1`) or to the proxies’ exact IPs/CIDRs, so it reads and forwards each shopper’s real IP. Leave it empty when the server is reached directly.

Site copy that DigiSmartShoppe doesn’t store (banner text, reviews, policy wording) lives in `client/src/app/content.ts`. The reviews and return policy there are placeholders to replace before launch. Styles are in `client/src/theme.css`. MongoDB is only needed for the separate local `/api/products` and `/api/orders` endpoints. The API listens on port 3000, while the mobile-first Angular website runs on port 4500.
## DigiSmartShoppe

The storefront reads the public catalogue for store slug `radhes-thugil` through the DigiSmartShoppe API and presents it inside this website. The Home page shows live featured products; the Shop page shows the full published catalog with category filters and search; product cards send inquiries to the configured WhatsApp contact. The About and Contact pages provide the maker story and custom-request flow. Customers browse Radhe’s Thugil pages; there is no redirect to DigiSmartShoppe’s store page.

The public storefront API supplies the store’s configured country, currency, contact details, categories, product images, availability, and prices. The supplied settings resolve to India and INR. Set `DIGISMARTSHOPPE_STORE_SLUG` and `DIGISMARTSHOPPE_API_BASE_URL` in `.env` to connect a different store or API environment.

DigiSmartShoppe currently returns one published item for this store. Add and publish the muslin products in DigiSmartShoppe to have them appear in the live collection here.

## Deploy on Render

`render.yaml` is a Render Blueprint for one Node web service that builds the Angular site and serves it, with the API, from Express.

1. Push this repository to GitHub (including `render.yaml`).
2. In Render, choose **New → Blueprint**, connect the GitHub repository and apply it. Render runs `npm ci --include=dev && npm run build`, then `npm start`, and checks `/api/health`.
3. Leave `MONGODB_URI` empty unless you use the local `/api/products` and `/api/orders` endpoints. The storefront and checkout do not need it.
4. When DigiSmartShoppe moves off staging, update `DIGISMARTSHOPPE_API_BASE_URL` in the service’s Environment and redeploy.
5. Optional: add your own domain under the service’s **Settings → Custom Domains**.

The free plan sleeps after 15 minutes without visits, so the first visit after that takes about a minute. Use a paid instance for a live shop.

