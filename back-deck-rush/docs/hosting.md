# Back Deck Rush hosting

The public address is [arcade.goatlips.com](https://arcade.goatlips.com/). Use the [printable QR code](https://arcade.goatlips.com/qr.png) on signs or menus. The [original QR code](../Play-on-phone.png) still opens the original game and the same Top 10.

## What runs where

Vercel serves the artwork, sounds, controls and game pages. The five functions under [api](../api) share the house leaderboard with the [original public game](https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site). The [score interface](../arcade/service.mjs) accepts only the public score routes. It drops cookies, authorization headers and query strings, and returns only the fields needed for play.

The [online service](../online) verifies the run and stores encrypted registrations in D1. Keep that service available for both URLs. The [arcade desk shortcut](https://arcade.goatlips.com/desk) redirects to the original host for sign-in, registration cards and export. The Vercel deployment has no private registration endpoint, contact decryption key or Facebook access token. A browser can offer practice on this device if the service is down. Browser storage belongs to each address, so room unlocks and personal settings start fresh on a new host.

## Deploy from GitHub

1. Push game updates to the [back-deck-rush folder](https://github.com/cyberpunksdotcom/goat-lips-arcade/tree/back-deck-rush/back-deck-rush) on the `back-deck-rush` branch. The [Vercel project](https://vercel.com/meridian-studioworks/goat-lips-arcade) uses that branch and folder for production. This directory contains [package.json](../package.json) and [vercel.json](../vercel.json). The repository root contains Slide ’Em with its own build and hosting settings.
2. Let Vercel use the checked-in settings. Node 24 runs `npm ci --omit=dev` and `npm run build:vercel`. The static directory is `build/arcade/public`. The server-side page template lives outside that directory. The game needs no environment secrets on Vercel.
3. Open the deployment signed out. In portrait mode, tap **Start shift** and match the first order. Open the Top 10, then confirm **Share** uses the same public address. Check that the game opens on mobile data.
4. For a DNS change, check the `arcade` CNAME at GoDaddy against the target in the project's domain settings. Leave the main website, mail, nameservers and other subdomains unchanged. See [Vercel's custom domain instructions](https://vercel.com/docs/domains/working-with-domains/add-a-domain) and [GoDaddy's CNAME guide](https://www.godaddy.com/help/add-a-cname-record-19236).
5. Repeat the signed-out checks on the HTTPS address. Test the Facebook preview link without submitting a post. Scan the new QR code before printing.

## Test safely

Use Node 24 and run `npm ci` followed by `npm run check`. The tests use local fixtures, disposable databases and simulated Facebook calls. `npm run build` generates the separate offline HTML file. Avoid using real addresses, phone numbers or test leaderboard entries against production.

## Score service releases

The game source, routes, migrations and tests are kept together here. The existing hosted service has a separate Sites checkout at `sites/goat-lips-back-deck-rush`. Its platform metadata, database bindings and secrets stay outside GitHub. Run `node tools/phone.mjs` with that checkout present to stage the game and shared rules for a service release. Publish that checkout through Sites. Check the public and private boards separately before retiring a previous version. Keep the original encryption key.

When changing scoring or replay logic, test the client with the matching service before release. Keep old signed rounds compatible until they expire. A visual-only change to the Vercel version can be deployed independently.
