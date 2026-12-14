# Back Deck Rush hosting

## What runs where

Vercel serves the artwork, sounds, controls and game pages. The five functions under [api](../api) share the house leaderboard with the [original public game](https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site). The [score interface](../arcade/service.mjs) accepts only the public score routes. It drops cookies, authorization headers and query strings, and returns only the fields needed for play.

The [online service](../online) verifies the run and stores encrypted registrations in D1. Keep that service available for both URLs. The original host provides the staff sign-in and private export. The Vercel deployment has no staff endpoint, contact decryption key or Facebook access token. A browser can offer practice on this device if the service is down. Browser storage belongs to each address, so room unlocks and personal settings start fresh on a new host.

## Deploy from GitHub

1. Import [cyberpunksdotcom/goat-lips-arcade](https://github.com/cyberpunksdotcom/goat-lips-arcade) into the restaurant’s Vercel team. Select `back-deck-rush` for both the production branch and the project root directory. This directory contains [package.json](../package.json) and [vercel.json](../vercel.json). The repository root contains Slide ’Em with its own build and hosting settings.
2. Let Vercel use the checked-in settings. Node 24 runs `npm ci --omit=dev` and `npm run build:vercel`. The static directory is `build/arcade/public`. The server-side page template lives outside that directory. The game needs no environment secrets on Vercel.
3. Open the deployment signed out. In portrait mode, tap **Start shift** and match the first order. Open the Top 10, then confirm **Share** uses the same public address. Check that the game opens on mobile data.
4. In the new project's domain settings, add only `arcade.goatlips.com`. At GoDaddy, add a CNAME with name `arcade` and the exact target shown for this project. Leave the main website, mail, nameservers and other subdomains unchanged. Add a verification TXT record only if the project requests it. See [Vercel's custom domain instructions](https://vercel.com/docs/domains/working-with-domains/add-a-domain) and [GoDaddy's CNAME guide](https://www.godaddy.com/help/add-a-cname-record-19236).
5. Once the certificate is ready, repeat the signed-out checks on the HTTPS address. Test the Facebook preview link without submitting a post. Keep the original QR code usable while printed materials are updated.

## Test safely

Use Node 24 and run `npm ci` followed by `npm run check`. The tests use local fixtures, disposable databases and simulated Facebook calls. `npm run build` generates the separate offline HTML file. Avoid using real addresses, phone numbers or test leaderboard entries against production.

## Score service releases

The game source, routes, migrations and tests are kept together here. The existing hosted service has a separate Sites checkout at `sites/goat-lips-back-deck-rush`. Its platform metadata, database bindings and secrets stay outside GitHub. Run `node tools/phone.mjs` with that checkout present to stage the game and shared rules for a service release. Publish that checkout through Sites. Check the public and private boards separately before retiring a previous version. Keep the original encryption key.

When changing scoring or replay logic, test the client with the matching service before release. Keep old signed rounds compatible until they expire. A visual-only change to the Vercel version can be deployed independently.
