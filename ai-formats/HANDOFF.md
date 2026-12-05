# Goat Lips AI posters: handoff (Dec 4, 2026)

For the next Claude session working with Brad on Goat Lips social images. The earlier session could not see the
OpenAI key (it was created before the key was added), so the work moves to a session that has it.

## Start here

1. `python3 gen_openai.py models` confirms the key works and lists the image models. The key is in the
   `OPENAI_API_KEY` environment variable. Never print it, echo it, write it to a file or commit it.
2. Read the current OpenAI Images API reference before the first paid call. `gen_openai.py` was written without a
   key to test against: the request shape (the `/images/edits` endpoint with the mascot as `image[]`, `size`,
   `quality`, `b64_json` in the reply) and the model name need checking against the live docs.
3. `python3 gen_openai.py show NYE` prints a prompt at no cost. `python3 gen_openai.py make NYE` makes one image.
4. Finish each image with the real logo (`tools/place_logo.py`), check it, export 1080 x 1350, and show Brad a
   contact sheet. Nothing gets scheduled or posted without his word.

## What Brad has decided

- **Use the OpenAI key, not ElevenLabs.** The first 24 samples went through his ElevenLabs workspace (19,008
  credits) because no key was visible; he does not want that route used again.
- **Everything in Metricool is a draft** (19 Facebook posts, Dec 4 to 14 dates kept as placeholders). Twice a day
  was too busy. The plan now: design a month of posts at a lighter pace, then revisit the schedule.
- **Logo:** real artwork only, never redrawn by the model and never typed in a font. There are two files:
  `brand/logo_wide.png` (horizontal wordmark, no lockup) and `brand/logo_stacked.png` (square lockup with
  "Chew & Brewhouse, Pensacola, FL"). He asked for the horizontal one "when appropriate": wide, short spaces such
  as the bottom of a poster. `picks/ai-a-night-poster-karaoke-wide-logo.jpg` shows it.
- **Dates:** no Hanukkah post, no Christmas Parade post. **New Year's Eve (Thu Dec 31):** no open mic that night;
  karaoke all night till midnight, free breakfast, champagne toast. Holiday hours for Christmas Eve and Christmas
  Day are still unknown: claim nothing.
- Still on his list from the dates research, not yet ruled on: Mardi Gras season (kick-off Sat Jan 2, Grand
  Parade Sat Feb 6, 2027), World Play Your Ukulele Day (Tue Feb 2), Super Bowl Sunday on Valentine's Day (Feb 14).
- He works in short, direct messages and wants judgement calls made and explained, not a list of questions.

## Rules that apply to every piece

- Only facts that are on the approved cards or that Brad stated. The weekly programs, exactly:
  Mon Open Mic Night 6-9 PM (do not mention a solo set) / Tue Karaoke Night 7 PM, hosted by KJ Troy /
  Wed Blues Night 7 PM, hosted by Rocky Denney & The Brotherhood / Thu Open Mic 7 PM, "the biggest open mic night
  in Pensacola" / Fri Mike Boccia & Friends 7 PM and High Stax Poker Night 7 PM / Sat Ukulele Club 11 AM and
  Rockin' Live Bands 7:30 PM / Sun Afternoon Delight 11 AM-1 PM and Open Mic 3-9 PM. There is no jazz jam anymore.
- No prices, no specials, no hours unless he gives them. The beer badge wording ("Jalapeno Cream Ale" with
  "Brewed on premises") combines two separate menu lines and is waiting on his OK.
- Food, the room and people stay real photography. No generated people, no other brands' characters.
- Brand look and voice: `docs/BRAND.md` on the `main` branch of this repo (lookbook: weathered wood, cream
  parchment with torn edges, black chalkboard, brushed headline with a red stroke over a gold stroke, chalk notes,
  amber pendant lamp, string lights; Goat Red #D11B1B, Beer Gold #F4B223, Amber #C67A11, Cream #F5EDD9,
  Charcoal #2E2E2E; type Arvo). Captions: one or two sentences, the address line, then "#goatlips" with the goat
  and lips emoji and 4 or 5 tags.

## The six formats (samples in `picks/`)

| | Format | Use | Notes from the check |
|---|---|---|---|
| A | Night poster, chalkboard | weekly programs | all text right on 4 of 4 |
| B | Holiday greeting, parchment | holidays, special dates | all text right on 4 of 4 |
| C | Mascot scene, no words | a picture for any caption | wall sign in the pick is the model's redraw of the logo |
| D | Gig poster, screenprint look | bands | all text right on 4 of 4 |
| E | Beer badge | one per house beer | wording waits on Brad; only one beer name is confirmed |
| F | Weekly board | line-ups, notices | the model draws only the empty board; text is typeset |

What the first round taught:
- Short quoted text (a headline plus one to three short lines) came out right on all 24 images.
- The mascot stays on model when `brand/goat.png` goes in as the reference image.
- The model cannot be trusted with the logo: 3 of 24 were wrong. So prompts now tell it to leave a clean band and
  the real artwork is added afterward. No erasing needed that way.
- Anything long or factual (a week's line-up, hours) is typeset on a blank frame, not lettered by the model.

## Files

- `formats.json`: the two prompt templates and ten posters ready to make: `NYE`, `N1` to `N8` (one per weekly
  program not yet covered), `NY` (New Year greeting). Karaoke (A), Saturday bands (D) and Christmas (B) exist.
- `gen_openai.py`: generation. One image per poster unless a check fails; tell Brad how many were made.
- `tools/place_logo.py`: puts either logo on an image; `--final` writes the 1080 x 1350 JPEG.
- `tools/board.py`: typesets the weekly board on `bases/board_blank.png` with the real logo and mascot. Edit
  `WEEK` for another week or pass a different list to `build()`.
- `tools/finish.py`: removes a logo the model drew anyway and fills the background (use only when needed).
- `tools/sheet.py`, `qc.py`, `deliver.py`, `fetch.py`: contact sheets and checks from the first round; they
  expect raw images named like `A1.png` in `dl/` and may need small edits.
- `bases/`: the picks with the drawn logo removed and no logo added, so either logo can go on.
- `notes/`: the first-round prompts with their checks, and the December calendar with every caption.
- The 19 photo cards that are in Metricool as drafts are in `../2026-12/` on this branch.

## Check before showing anything

Spelling of every word against the facts above; the mascot (gray goat, ringed horns, red collar, gold bell);
instruments (guitar six strings, ukulele four); the logo band empty before the logo goes on; no stray words;
nothing invented. Then a contact sheet for Brad.

## Loose ends

- A month plan at a lighter cadence than two posts a day, mixing the photo cards and these posters.
- Yesterday's exports and session notes were waiting to be copied to the project folder on Brad's Mac
  (`Downloads/Goat Lips Sizzle Reel/`); check `catalog/SESSION_NOTES.md` there for the full history.
- Instagram and TikTok are not linked in Metricool yet, only Facebook.

## Update, Dec 5, 2026

- Brad OK'd the ElevenLabs connector for images ("you can use elevenlabs if that has to be the case"). It runs OpenAI's image model and works in any chat. The OpenAI key is still not stored on the cloud environment; the one-time fix is a network secret for api.openai.com (see `gen_openai.py`).
- Band posters: the art leaves a blank that belongs to the design, and the real logo and date are printed into it. `python3 tools/finish_sign.py IN.png OUT.jpg --date "SAT DEC 5"` does it for posters with a blank sign. `tools/print_logo.py` has the building blocks; `tools/animate_sprite.py` puts an animated character into a finished poster.
- What Brad wants from a poster: an idea with substance over a stock scene, real colour, and a logo that looks printed with the rest.
- Prompts for the TropX rounds: `notes/tropx_prompts_2026-12-05.md`. Session notes: `notes/2026-12-05_tropx_band_poster.md`.
