<img src="assets/icon.svg" width="72" height="72" alt="The Goat Lips mascot">

# Goat Lips • Back Deck Rush

Work the counter at Goat Lips in Pensacola. Match the orders, earn tips and get the band playing. The goat from the restaurant’s original logo trades his tray for a guitar on the Headliner shift.

## Play

**On your phone**, [play the public game](https://arcade.goatlips.com/) in Safari or Chrome, or [scan the QR code](Goat-Lips-Arcade-QR.png). Anyone can play without signing in. Hold the phone upright and tap **Start shift**. To keep a shortcut, use your browser’s **Add to Home Screen** option. The hosted game works with the Mac switched off.

Tap **Share** on the title screen to copy the link, share to Facebook or choose another app on supported phones. You can also use the [game artwork](assets/back-deck-rush.png) with a post.

After clearing Open Mic online, tap **Next shift** to register your score or skip straight to Pub Jam. A registered Open Mic score below the Top 10 stays private. You can also save a qualifying result directly with **Register my score**. The public Top 10 is shared across devices and starts fresh after the private playtest. Shift unlocks, personal bests and sound preferences stay in your browser. If you saved a score in the initial phone release, look under **Top 10 → This device** for it. Staff can use the [private online desk](https://arcade.goatlips.com/desk) to review registrations and scores after signing in with the owner account.

**On this Mac**, double-click [Play Goat Lips.command](Play%20Goat%20Lips.command). It opens the game in your default browser. Keep its Terminal window open while playing. If the server is already running, [open the game here](http://127.0.0.1:4317/). The shared edition includes registration, score verification and the Top 10 database.

**For a portable copy**, run `npm run build` and open `Goat Lips - Back Deck Rush.html` in a current browser. All the music, fonts and pictures travel with it. Its Top 10 stays in that browser. Player contact collection, the live promotion and automatic Facebook posts are available in the server edition.

| Shift | Room | Time | One star | Two stars | Three stars |
| --- | --- | --- | --- | --- | --- |
| Open Mic | Covered deck | 45 seconds | $120 | $250 | $400 |
| Pub Jam | Pub room | 60 seconds | $150 | $340 | $520 |
| Headliner | Main stage | 60 seconds | $160 | $360 | $600 |
| Encore | Fire pit | Three walkouts | — | — | — |

Tap a dish or press **1–5** to match a picture. The clock starts with your first correct choice. Finish any order in any sequence. If two guests want the same thing, the guest with less patience gets it first. Speed and streaks earn bigger tips. A miss starts at $3 and takes 1.5 seconds off the most urgent guest’s patience. Repeated misses cost more.

The menu uses at most five tiles. They shuffle automatically after each completed order. The numbered keys follow their new positions. Rotating sandwiches, drinks and plates stay in place as menu choices until all guests who requested them are served or leave.

Meet 24 regulars across all four shifts. A raised eyebrow and an amber timer mean the guest is getting impatient. When the timer turns red, they’re about to walk out. Finish the order in time to send them off smiling. Reduced motion keeps the expressions and skips the walk-off animations.

Serve five guests in a row without a wrong dish or a walkout for **eight seconds of double tips**. Finish a timed shift with at least one star to unlock the next one. Use **Shifts** to replay a favorite. Scores, unlocks and settings stay on this browser when local storage is available.

| Control | Action |
| --- | --- |
| Tap, click or 1–5 | Serve a menu item |
| Enter | Start a shift or activate the focused control |
| P or Escape | Pause or resume |
| M | Toggle sound |
| F | Toggle fullscreen where supported |
| Left and right arrows | Move between Tour scenes |

**Tour** is a separate, untimed guitar-pick hunt. Find all six picks to unlock four original tracks in the house jukebox. Switch on Jam to hear each song’s double-tip arrangement.

## At the restaurant

[Goat Lips Desk.command](Goat%20Lips%20Desk.command) shows the standings and a count for each of the five visit answers. The menu offers a private contact export, a separate winner export and Page delivery status. Keep the Mac account with those files restricted to staff.

The shared edition offers guest play. Players who opt into the house competition provide their name, email, phone and visit answer. A T-shirt size is optional. Only a chosen public nickname and game results appear on the board, on scorecards or in posts. The board refreshes every 15 seconds. A player can choose to share a scorecard even when automatic posting is off.

The **600 Club** runs on Encore only. Register the first $600 or higher score for a free shirt. Every registered Encore score of at least $600 earns 20% off the [limited-edition tee](https://shop.goatlips.com/), including scores outside the Top 10. The highest registered Encore score at closing wins the high-score shirt. The owner can set the closing time in the private desk. Automatic Facebook Page posts are off. Read the [operator guide](docs/operating.md) for the promotion, data handling and Facebook setup.

## Deployment

The [Vercel configuration](vercel.json) builds the game in this folder. The functions in [api](api) serve the home page and connect to the existing online Top 10. Both public addresses use the same scoreboard. The [deployment guide](docs/hosting.md) covers DNS, testing and the separate score service.

The [Goat Lips Shop](https://shop.goatlips.com/) has its own Vercel project. See the [shop guide](shop/README.md) for the 600 Club shirt, discount verification, checkout settings and order review. Deploying the game leaves the shop and its payment settings alone.

## Development

Run `node tools/game-card.mjs` after changing the title artwork to regenerate the sharing image. The [online folder](online) holds the source for the score service. The Mac server and portable file work independently.

Use Node.js 24. From the project folder, run `npm ci` followed by `npm start`. The default address is `http://127.0.0.1:4317/`. The development source [index.html](index.html) also works directly from disk without the server. Rebuild the portable file after changing the game.

| Command | Purpose |
| --- | --- |
| `npm run build` | Bundle all game assets and fonts into one offline HTML file |
| `npm run build:vercel` | Build the portrait app and page template for Vercel |
| `npm test` | Verify the game engine, music, database, private entries, prize selection, scorecards and simulated Page delivery |
| `npm run test:browser` | Exercise the source, portable version and shared server with Playwright |
| `npm run check` | Run the unit tests, build the portable copy and run the browser tests |

Browser tests use installed Chrome if Playwright’s Chromium is absent. Use `npx playwright install chromium webkit firefox` if needed. Set `PLAYWRIGHT_ENGINE=webkit` or `PLAYWRIGHT_ENGINE=firefox` for the other engines. The tests use disposable databases and mocked Facebook requests.

## Credits

The restaurant supplied the mascot, logo, photographs and poster references. Gemini developed the deterministic shift engine and pacing tests. Claude composed the original procedural blues and funk tracks and game sounds. Codex directed the artwork, built the interface, tour and score service, brought the parts together and tested the result. See the local font licenses for [Bevan](assets/fonts/bevan-LICENSE.txt), [Nunito](assets/fonts/nunito-LICENSE.txt) and [Patua One](assets/fonts/patuaone-LICENSE.txt).
