# Running the house leaderboard

## Play on a phone

[Open the public game](https://arcade.goatlips.com/) or [scan the QR code](../Goat-Lips-Arcade-QR.png). Anyone with the link can tap **Start shift** to play in portrait mode without an account. To invite a friend, tap **Share** and choose **Copy link**, **Facebook** or **More apps** where available. The [game artwork](../assets/back-deck-rush.png) is ready to attach to a post.

When a guest clears Open Mic and taps **Next shift**, they can register and continue to Pub Jam or skip the form. The server verifies the result. A score below the Top 10 is saved privately with the registration, stays off the board and has no public link. The game remembers the player and nickname through the next shifts in the same session.

On a qualifying result, **Register my score** lets players provide their name, email, phone, one of the five visit answers, an optional shirt size and a public nickname. The public **Top 10** is separate from the private playtest. Players can share a public score as a challenge link. Only the nickname and game results are public. If you have results from the initial device-only version, **This device** shows those separately.

Open the [online desk](https://arcade.goatlips.com/desk) in Safari or Chrome. It takes you to the [private score service](https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site/desk). Sign in with the owner’s ChatGPT account. Use **Sign out and switch accounts** if another account is signed in. The game launcher on the Mac manages a separate local database.

The desk lists the newest 25 registrations first, in Pensacola time. Each card shows the private name and groups all nicknames and scores under their original registration. Expand **Contact details & email preferences** for the submitted phone, email, visit answer, size, occasional email choice and delivery states. Open **Older entries** to continue. A private CSV download is available after confirmation. Sign out when done.

The online board and registrations live in a separate D1 database. The online game uses encrypted registrations and private settings. Keep the original `GOAT_KEY` and restrict `GOAT_DESK_EMAIL` to the owner.

### 600 Club on Encore

The running board keeps earlier results. Only new verified Encore scores accepted during the contest count toward prizes. The first verified $600+ submission wins a free tee. Each qualifying submission gets a private 20% code for the limited-edition shirt, even if the score falls outside the ten public spots. The shop checks the code and registration email together. The game never puts the code in a social post or a public scorecard. Players should save it before leaving the results screen.

The contest starts with no deadline. Set a future date and time in the private desk using Pensacola local time. Clear it before closing to keep the contest open. At the deadline the highest registered contest score wins the high-score shirt. Earlier entries break ties. Scores saved after closing can still make the leaderboard. The desk export identifies both shirt awards and includes the private club code for each player's best qualifying score. Use it to contact winners. There is no automatic prize order or automatic Facebook Page post.

### Form delivery

The desk counts submissions saved to D1. Resend uses the verified mail.goatlips.com sender. The address in GOAT_ALERT_EMAIL receives one staff alert for each new registration. The alert links to the desk without exposing contact details. When delivery is enabled, the score form labels the email field for the score receipt. The game sends one receipt per address after the first verified score is saved. It includes the score, guests served, best streak and any code issued on that score. Private scores show a private confirmation in place of the rank. A receipt accepted by Resend may still bounce. Confirm actual delivery in Resend. The two delivery records are independent, and a mail error leaves the saved registration and score intact. Earlier entries keep their original receipt choices.

The optional checkbox reads “I’m cool with Goat Lips emailing me occasionally.” It starts checked. Clearing it leaves score registration, the score receipt and prizes available. The private export records the box as **Yes** or **No** for that registration. **Not asked** identifies earlier forms. A checked box can be the default. The game never adds an address to a mailing service or sends campaigns.

The shop uses GOAT_SHOP_KEY for order handoffs. Only order references and delivery states live in the handoff table. Check any references flagged on the desk against Stripe and Printify before placing another order.

The settings and commands below apply to the separate Node edition on the Mac.

## Test on this Mac

Open [Play Goat Lips.command](../Play%20Goat%20Lips.command), then [open the game](http://127.0.0.1:4317/) in another browser window to see the same Top 10. This address is local to the Mac. Closing the server stops new entries. Saved standings and registrations survive restarts.

Run `npm run build` to make an offline copy called `Goat Lips - Back Deck Rush.html`. It keeps a separate board on each device, asks only for a public nickname and can produce a picture for the player to attach to a Facebook post. It has no connection to the prize database.

## How an entry works

1. A player can join before playing or continue as a guest and join at the results screen. Joining records their name, email, phone number, visit answer and acknowledgement of the game notice. Use **End session** before handing the game to someone else. Sessions also expire after 30 minutes between starts or on reload.
2. Each shift has its own all-time Top 10 in the current contest. Positive scores qualify while there are open spots. A full board requires beating the tenth score. Earlier submissions win ties. A player can earn multiple places.
3. Qualified players choose a separate public nickname. If the filter flags it, the game saves a [house nickname](house-names.md) with that score. The next shift offers another house pick or the player can type a new name. The server checks nicknames again before a Page post. The English-language filter can miss slang or flag an innocent nickname.
4. The server replays the dishes and timing from a signed starting ticket and computes the score itself. It checks the elapsed time, the finished shift and the current cut-off. The same round can be saved only once. Replay checks help reject fabricated totals. They cannot establish who was operating the device or rule out assisted play.
5. The player can save their card or choose **Share on Facebook**. The rank on the card is the rank earned when the entry was accepted. A later player can move it down the live list. Personal sharing is optional and has no effect on the competition.

## Choose a prize

The defaults are a practice board and a $600 target on the first 45-second shift. A practice score can never win a prize or trigger a Page post. No prize description, winner, public domain, credentials or live post is preloaded.

Copy [.env.example](../.env.example) to a private `.env` file or use private server environment variables. Restart the server after making changes. Keep the prize and goal fixed for a contest. Give each new competition a fresh ID. Confirm prize availability, dates, eligibility, redemption and any published promotion rules with the restaurant before advertising them.

| Setting | Purpose |
| --- | --- |
| `GOAT_CONTEST` | New name for a new competition, such as `opening-night-1`. An empty value defaults to `practice` without a prize or `opening` with one. |
| `GOAT_SHIFT` | 1 for Open Mic, 2 for Pub Jam, 3 for Headliner or 4 for Encore |
| `GOAT_TARGET` | Minimum whole dollars in a single completed shift. Default 600. |
| `GOAT_PRIZE` | Prize description as it should appear after “wins” in the announcement. Leave empty for practice. |

**The first eligible score saved and verified at or above the target wins.** When two people finish close together, the first accepted database transaction takes the prize. The server creates one winner record and one announcement in the same transaction. Later outright improvements on an existing first-place score in any shift earn record recognition. A tie, a personal best below the leading score or an ordinary Top 10 finish does not trigger an automatic announcement.

Use **Goat Lips Desk → Export winner contact** to reach the winner privately. Verify the claimant and entry before handing over the prize. The software records the win and has no payment or prize fulfillment integration.

## Online play and Facebook

Run one Node 24+ service using `npm ci --omit=dev` and `npm start`, with persistent storage for the data directory. For a public installation use an HTTPS host at the domain root. Proxy requests for the entire site, including `/api/`, `/s/`, `/assets/` and `/src/`, to the game service. Keep the database private and avoid publishing the project folder itself. The app serves an allowlist of public assets. An ephemeral static host cannot keep the shared database.

| Setting | Purpose |
| --- | --- |
| `HOST` and `PORT` | Default `127.0.0.1` and `4317`. For a container use the interface and port expected by the host. |
| `GOAT_PUBLIC_URL` | Public HTTPS origin, without a path. This enables share links to individual scorecards and the playable game. |
| `GOAT_DATA` | Persistent private directory. The default is `.data` in the project. |
| `GOAT_KEY` | Optional secret for a new database. Supply 32 random bytes encoded as base64 via a secret manager, or let the local install generate `private.key` once. |
| `FACEBOOK_PAGE_ID` and `FACEBOOK_PAGE_ACCESS_TOKEN` | The restaurant Page ID and a Page access token with posting rights. Keep both on the server. |
| `FACEBOOK_VERSION` | Graph API version. The included default is `v27.0`. |
| `GOAT_FACEBOOK` | Only `on` enables outgoing Page posts. Requires an active prize, public address, Page ID and token. |

A player’s link opens a public score page with a 1200 × 630 PNG, public nickname, score and a play button. The app uses Facebook’s share link and [Open Graph preview fields](https://developers.facebook.com/docs/sharing/webmasters/). Use the [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) to check a public score link after deployment.

Automatic posts use the [Meta Pages API](https://developers.facebook.com/docs/pages-api/posts/) with a Page access token. The person connecting the restaurant account needs the appropriate Page tasks and [posting permissions](https://developers.facebook.com/docs/pages-api/getting-started/). Keep tokens out of the client, project history, screenshots and chat. A Page connection is independent of a player’s own Facebook share.

**Before switching on Page posting**, check `npm run house -- posts`. A live contest with a named prize can queue announcements while posting is off. Enabling the publisher will process that contest’s queue in order. Use a new contest ID to leave a test queue behind. The server retries confirmed rate limits. If a request might have gone through or a check fails, the queue stops for review. Compare the item with the Page before retrying.

| Operator command | Result |
| --- | --- |
| `npm run house -- summary` | Counts by visit answer, latest standings and current winner |
| `npm run house -- posts` | Score IDs, delivery attempts, pending items and confirmed Facebook IDs |
| `npm run house -- retry SCORE_ID --checked-page` | Requeue only after verifying that the Page has no matching post |
| `npm run house -- skip SCORE_ID --checked-page` | Close a pending item that was already posted or should be withheld |
| `npm run house -- winner /private/path/winner-contacts.csv` | Export only the current prize winner’s details |
| `npm run house -- export /private/path/player-contacts.csv` | Export all registrations, visit answers and best scores for the current contest |
| `npm run house -- forget-before YYYY-MM-DD --delete-contacts` | Permanently remove registrations for the current contest before midnight UTC on the cutoff date. Public results remain. |

## Handling player details

The registration notice covers game details, public scores and prize contact. The email preference is stored with the encrypted contact. A telephone number is for registration and prize contact only. Answers are self-reported. The desk counts registrations for the selected contest. A player who registers twice counts twice. Practice sign-ups stay out of a fresh prize contest.

The server encrypts the contact fields and visit answer with AES-256-GCM. The default key file is owner-readable only. Protect the entire computer account and keep a separate secure backup of the key. Losing it makes old records unreadable. For a database backup, stop the service before copying the data directory or use SQLite’s online backup facility.

Private exports contain readable personal data. The Mac launcher creates them only on request, in a private folder under Downloads. Protect those files, remove them when no longer needed and decide how long to keep registrations. A deletion from SQLite does not erase earlier exports or backups. See the [FTC’s guidance on handling customer data](https://www.ftc.gov/business-guidance/resources/protecting-personal-information-guide-business).

For public use, only route encrypted traffic to the app, keep access logs free of request bodies, restrict operator access, and test with a separate contest before using a real prize or live Page token.
