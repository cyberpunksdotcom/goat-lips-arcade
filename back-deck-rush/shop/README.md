# Goat Lips Shop

[shop.goatlips.com](https://shop.goatlips.com/) runs as the separate [goat-lips-shop project](https://vercel.com/meridian-studioworks/goat-lips-shop) on Vercel. Its source lives in the `shop` directory of the `back-deck-rush` game. Deploy this directory directly to release a store update. The arcade build excludes it.

## 600 Club tee

The storefront shows the black Bella+Canvas 3001, printed on the front. The gallery uses Printify mockups and an artwork detail. Sizes run from XS through 5XL. The server checks the connected product, black color, sizes, stock and retail price before creating a checkout.

| One shirt | Tee | Standard US shipping | Before tax |
| --- | ---: | ---: | ---: |
| Regular | $30.00 | $4.95 | $34.95 |
| 600 Club | $24.00 | $4.95 | $28.95 |

A registered Encore score of at least $600 during the contest earns the member price. The shop verifies the private code and registration email with the [score service](../online/server/house.mjs). A code from the game travels in the URL fragment and is removed from the address bar after loading. Only the server sets the amount, quantity and shipping rate. The two free prize shirts are handled by restaurant staff through the [private desk](https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site/desk).

## Preview and checkout

The public page works with checkout closed. The preview lets a visitor see photos, check sizes and verify a code. The server refuses purchases until sales are explicitly opened. Keep credentials in the production environment of the shop project.

| Setting | Purpose |
| --- | --- |
| `PRINTIFY_API_TOKEN`, `PRINTIFY_SHOP_ID`, `PRINTIFY_PRODUCT_ID` | Read the Goat Lips listing and route paid orders to that product |
| `GOAT_SHOP_KEY` | Private key shared with the score service to reserve and reconcile order references |
| `STRIPE_SECRET_KEY` | Server-side Stripe key for the merchant account |
| `STRIPE_WEBHOOK_SECRET` | Verify signed Stripe events for this endpoint |
| `GOAT_SALES` | Leave unset or set to `closed` for preview. Only `open` enables new live checkouts with all connections present. |

Before opening sales, review a physical sample, confirm fulfillment costs and Printify approval settings, and verify the merchant account, payment receipts, tax settings and customer service details. The checkout uses Stripe Tax, one item and a US shipping address. Subscribe `https://shop.goatlips.com/api/payment` to `checkout.session.completed` and `checkout.session.async_payment_succeeded` using the [Stripe webhook setup](https://docs.stripe.com/webhooks). Keep the signing secret paired with that endpoint. Redeploy after changing production settings.

A return visit from Stripe never submits a print job. [Payment handling](lib/payment.mjs) verifies the event, retrieves the paid session, checks the price, shipping and item, then submits one order to the [Printify API](https://developers.printify.com/). Production approval follows the shop’s Printify settings. Test events cannot submit orders. Turning off new sales leaves the webhook able to process previously paid checkouts.

### Orders needing review

The score service stores an opaque order reference and a handoff state. For an uncertain submission, the private desk lists the reference. Compare the Stripe payment with the Printify order before taking action. A retry can find an already-created order by its external ID. It will leave an unresolved order for review instead of submitting it twice.

## Test and release

With Node.js 24, run `npm ci` in the game directory for Playwright, then run these commands from the shop directory.

```sh
npm ci
npm test
npm run test:browser
```

All payment, stock, discount and fulfillment tests use fixtures. The browser suite loads the storefront directly from files through Playwright request interception. Set `PLAYWRIGHT_ENGINE=webkit` or `PLAYWRIGHT_ENGINE=firefox` to exercise another engine.

For a release, [link the shop directory](https://vercel.com/docs/cli/link) to the existing `goat-lips-shop` project in `meridian-studioworks`. Confirm the project before [deploying to production](https://vercel.com/docs/cli/deploy). The root here contains `vercel.json`, `api`, `lib` and `public`. Verify the public address over HTTPS, the complete restaurant logo, product images and size guide. During preview, `/api/item` should return `ready: false` and `/api/checkout` should return HTTP 503. Do not submit a real order as a health check.
