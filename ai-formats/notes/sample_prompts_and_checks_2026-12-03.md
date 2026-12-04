# AI format tests: prompts and results (Dec 3, 2026)

Model: OpenAI GPT Image 2.5 (`gpt-image-2.5-sunburst`) run through the ElevenLabs workspace, flow "Goat Lips - AI design tests (Dec 2026)" (flow id `SclqAYwZvGN0uwgiIBay`).
Settings: 1088 x 1360 (4:5), quality high, 4 variations per format. 24 images, 19,008 ElevenLabs credits (792 each).
Reference images wired into every prompt: the logo (`src/assets/logo-stacked.webp`) and the mascot (`src/assets/goat-waiter.webp`) from the public goat-lips-arcade repo.
Prompt recipe: the PURPOSE / SUBJECT / STYLE / TYPE / PALETTE / AVOID order from the jazz-visual-design skill, with the lookbook look from docs/BRAND.md.

Finishing scripts: tools/ai_formats/ (fetch.py, sheet.py, qc.py, finish.py, board.py, deliver.py).

## A. Night poster (chalkboard): Karaoke Night

Check: Text right on all four. Logo wrong on A1 (reads GOATS). Pick: A2, real logo swapped in.

Generation ids: A1 `15UTEKKVY6Tobdaab8Nq`, A2 `BE0zXdfLLxJxKaM0dSC0`, A3 `sojrjgCAJnuuAITN0uz9`, A4 `DglICMgPbR9OFnWi0w6w`

```
PURPOSE: Facebook feed post, 4:5 portrait, announcing the weekly karaoke night at Goat Lips Chew & Brewhouse, a neighborhood brewpub in Pensacola, Florida.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: The mascot goat singing his heart out into a vintage chrome microphone on a stand, eyes shut, one arm flung wide. He is the same character as the mascot reference: gray fur, long ringed brown horns, red collar with a gold bell, thick-outline cartoon style, full color.

BRAND STYLE: Rustic and a little scrappy, like a real pub chalkboard. A black chalkboard fills the frame inside a rough, dark weathered-wood border. White chalk doodles of music notes, stars and a beer mug sit around the edges. A string of warm lights hangs across the top.

TYPE: A torn strip of cream parchment across the upper third carries the headline "KARAOKE NIGHT" in hand-brushed charcoal capitals, with a red brush stroke over a gold brush stroke underneath. Below it, in white chalk hand lettering: "TUESDAYS 7 PM". Near the goat, a small white chalk note: "with KJ Troy" (spelled K-J, then T-r-o-y). All text verbatim, each line once, no extra characters, no other words.

LOGO: The attached logo, reproduced exactly as supplied (same letterforms, lips and colors), small and centered at the bottom.

PALETTE: Goat red #D11B1B, beer gold #F4B223, cream #F5EDD9, charcoal #2E2E2E, chalk white.

AVOID: real people, extra text, slogans, a glossy nightclub look, a concert stage, neon signs.
```

## B. Holiday greeting (parchment): Christmas

Check: Text and logo right on all four. Pick: B2, real logo swapped in.

Generation ids: B1 `6Ll2fRVZslbXhOeWzuok`, B2 `H8CXOEgmFONsZ56TOchi`, B3 `0BtL0B5KD6rMkKurgynC`, B4 `MCiicwjzMqJmiBvtINnk`

```
PURPOSE: Facebook feed post, 4:5 portrait: a Christmas greeting from Goat Lips Chew & Brewhouse, a neighborhood brewpub in Pensacola, Florida.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: The mascot goat in a red Santa hat, striding in with a frothy beer mug in one hand and a round tray held overhead carrying a wrapped present with a gold bow. He is the same character as the mascot reference: gray fur, long ringed brown horns poking out past the hat, red collar with a gold bell, thick-outline cartoon style, full color.

BRAND STYLE: Rustic and a little scrappy. A sheet of cream parchment with torn edges lies on dark weathered wood planks. An amber pendant lamp glows in the top right corner. A string of warm lights and a few sprigs of evergreen run along the top edge.

TYPE: Across the upper half of the parchment, the headline "MERRY CHRISTMAS" in large hand-brushed charcoal capitals, with a red brush stroke over a gold brush stroke beneath it. Under that, smaller, in casual hand lettering: "from the Goat". All text verbatim, each line once, no extra characters, no other words.

LOGO: The attached logo, reproduced exactly as supplied (same letterforms, lips and colors), small in the lower left of the parchment.

PALETTE: Goat red #D11B1B, beer gold #F4B223, amber #C67A11, cream #F5EDD9, charcoal #2E2E2E, a touch of pine green.

AVOID: real people, extra text, slogans, snow scenes, glossy 3D rendering.
```

## C. Mascot scene, no words: Ukulele Club

Check: No stray text. Ukuleles have four strings and pegs. The wall sign is the model’s redraw of the logo: close, not exact. Pick: C3, left as drawn.

Generation ids: C1 `5RXGsgLxjHJ8W10aiOQg`, C2 `ycUrTBN15WYjIQ8iECbn`, C3 `eIlvG3alZyYZxcchQdy7`, C4 `flxhiLqkd9fR9uMrac61`

```
PURPOSE: Facebook feed post, 4:5 portrait: a full-bleed illustration to go with a caption about the Saturday-morning ukulele club at Goat Lips Chew & Brewhouse, a neighborhood brewpub in Pensacola, Florida.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: The mascot goat perched on a wooden bar stool, happily strumming a small soprano ukulele (four strings, four tuning pegs), one hoof tapping. He is the same character as the mascot reference: gray fur, long ringed brown horns, red collar with a gold bell, thick-outline cartoon style. His round serving tray leans against the stool.

SCENE: A cozy corner of the pub in soft morning light: a dark weathered wood plank wall, a string of warm lights, one amber pendant lamp, two empty wooden chairs with ukuleles resting on them, and a music stand. On the wall behind him hangs a wooden sign painted with the attached logo, reproduced exactly as supplied (same letterforms, lips and colors).

STYLE: Warm hand-inked cartoon illustration with flat color and light paper texture, matching the mascot drawing. Rustic and a little scrappy. Two or three small music notes drift up from the ukulele.

PALETTE: Goat red #D11B1B, beer gold #F4B223, amber #C67A11, cream #F5EDD9, charcoal #2E2E2E, warm wood browns.

TYPE: No text anywhere except the logo sign.

COMPOSITION: The goat is large and slightly left of center. Keep the bottom fifth simple, just floorboards, so a caption strip can be added later.

AVOID: people, crowds, a concert stage, extra signs or lettering, photorealism, glossy 3D rendering.
```

## D. Gig poster (screenprint): Saturday live bands

Check: Text right on all four. Pick: D1, real logo swapped in.

Generation ids: D1 `5BfFY3kT8UUVXn1m8U0D`, D2 `vrrW96nm9U1FKXZiEJgo`, D3 `w20YSHqMsHChvAhuuhgI`, D4 `HtBLuBbNzjmwSz9loTW9`

```
PURPOSE: Facebook feed post, 4:5 portrait: a gig-poster graphic for Saturday live bands at Goat Lips Chew & Brewhouse, a neighborhood brewpub in Pensacola, Florida.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: The mascot goat in dark sunglasses, mid-leap, ripping a chord on a six-string electric guitar, the gold bell swinging from his red collar. He is the same character as the mascot reference (gray goat, long ringed brown horns, red collar, gold bell), redrawn bold and simplified for print.

STYLE: A hand-pulled screenprint rock poster: flat inks on cream paper, coarse halftone shading, slight misregistration, rough paper grain. A sunburst of red and gold rays spreads behind the goat. Scrappy and loud, with a small-venue feel.

PALETTE: Three inks only for the artwork: goat red #D11B1B, beer gold #F4B223 and charcoal #2E2E2E, on cream paper #F5EDD9. The logo keeps its own colors.

TYPE: At the top, "LIVE BANDS" in huge hand-cut block capitals, charcoal with a red offset shadow. In a gold band beneath the goat, "SATURDAYS 7:30 PM" in charcoal capitals. All text verbatim, each line once, no extra characters, no other words.

LOGO: The attached logo, reproduced exactly as supplied (same letterforms, lips and colors), small and centered at the very bottom on the cream paper.

AVOID: real people, band names, extra text, a concert stage or stadium lights, neon, glossy rendering.
```

## E. Beer badge: Jalapeño Cream Ale

Check: Text right on all four, tilde included. Logo wrong on E2 and E4. Pick: E1, real logo swapped in.

Generation ids: E1 `yQa6OyHm4FDGACKa13mT`, E2 `WyOneDXhKQGvTvxuAz4v`, E3 `CYhqCKN7qVEafUJtYvY4`, E4 `v4geYTIQQb2PZwtUD6Q1`

```
PURPOSE: Facebook feed post, 4:5 portrait: a beer-label style badge for a house beer at Goat Lips Chew & Brewhouse, a brewpub in Pensacola, Florida that brews on the premises.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: A large round vintage beer-label emblem. In its center, the mascot goat from the reference (gray fur, long ringed brown horns, red collar with a gold bell, thick-outline cartoon style) raises a frothy pint of pale golden ale. Two green jalapeño peppers cross behind him, and barley ears curve around the rim.

TYPE: On a red ribbon banner across the lower part of the emblem: "JALAPEÑO CREAM ALE" in cream slab-serif capitals, with the tilde on the Ñ. Around the top inside rim, in small charcoal capitals: "BREWED ON PREMISES". All text verbatim, each line once, no extra characters, no other words.

BRAND STYLE: The emblem is printed on cream parchment with torn edges, lying on dark weathered wood planks, with the glow of an amber pendant lamp from the top corner. Rustic and a little scrappy, like a hand-printed label.

LOGO: The attached logo, reproduced exactly as supplied (same letterforms, lips and colors), small and centered below the emblem.

PALETTE: Goat red #D11B1B, beer gold #F4B223, amber #C67A11, cream #F5EDD9, charcoal #2E2E2E, jalapeño green accents.

AVOID: real people, ABV numbers, prices, extra text or slogans, glossy 3D rendering, a photorealistic beer glass.
```

## F. Weekly board frame (text typeset afterward)

Check: Header right on all four. Pick: F2. Drawn logo and goat removed, real logo and mascot art placed, line-up typeset in Arvo from the approved line-up card.

Generation ids: F1 `5liSHDPRbyGzyVGgZVAT`, F2 `bqTEmlJwuw3aN4HqZf9M`, F3 `Cgcjt8p9sZ4ZGNbCdstB`, F4 `nf8FWpLH44nXVXMzBwLW`

```
PURPOSE: Facebook feed post background, 4:5 portrait: an empty pub chalkboard that a weekly schedule will be typeset onto afterward, for Goat Lips Chew & Brewhouse, a neighborhood brewpub in Pensacola, Florida.

REFERENCES: Two images are attached: the Goat Lips logo artwork, and the brand mascot, a gray cartoon goat waiter.

SUBJECT: A tall black chalkboard in a rough, dark weathered-wood frame, hanging on a wood plank wall and filling almost the whole image. The middle of the board is clean, empty black slate with only faint chalk dust and eraser smudges: no writing at all.

TYPE: A torn strip of cream parchment pinned across the top of the board carries "THIS WEEK" in hand-brushed charcoal capitals, with a red brush stroke over a gold brush stroke underneath. Verbatim, once, no extra characters. No other words anywhere.

MASCOT: In the bottom right corner, the mascot goat from the reference (gray fur, long ringed brown horns, red collar with a gold bell, thick-outline cartoon style, full color) leans in from the edge, holding up a frothy beer mug. He is about one fifth of the image height.

LOGO: The attached logo, reproduced exactly as supplied (same letterforms, lips and colors), small in the bottom left corner of the board.

DETAILS: A string of warm lights runs along the top of the frame. Tiny white chalk doodles (a music note, a heart, a fork and knife) sit only in the corners.

PALETTE: Goat red #D11B1B, beer gold #F4B223, cream #F5EDD9, charcoal #2E2E2E, chalk white.

AVOID: any writing in the empty middle area, real people, slogans, glossy rendering.
```
