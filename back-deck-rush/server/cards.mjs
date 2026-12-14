import { join } from 'node:path'
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas'
import { root } from './options.mjs'
import drawCard from '../src/card.js'
import rules from '../src/records.js'

const { shifts, money } = rules
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const fonts = { Bevan: 'bevan', Patua: 'patuaone' }
let art
export async function cardPNG(entry) {
  if (!art) {
    for (const [name,file] of Object.entries(fonts))
      GlobalFonts.registerFromPath(join(root, 'assets/fonts', file + '.woff2'), name)
    art = Promise.all(['deck','logo','host'].map(async name =>
      [name, await loadImage(join(root, 'assets/art', name + '.webp'))])).then(Object.fromEntries)
  }
  const canvas = drawCard(createCanvas(1200,630), await art, entry, shifts[entry.level - 1])
  return canvas.encode('png')
}

export function scorePage(entry, origin) {
  const title = escape(`${entry.name} scored ${money(entry.tips)} in ${shifts[entry.level-1]} at Goat Lips!`)
  const description = `#${entry.place} on the board with ${entry.served} guests served. Can you beat it in Back Deck Rush?`
  const link = origin + '/s/' + entry.id
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Goat Lips • Back Deck Rush">
  <meta property="og:url" content="${link}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${link}.png">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${title} ${description}">
  <link rel="icon" href="/assets/icon.svg">
  <style>
    @font-face{font-family:Patua;src:url(/assets/fonts/patuaone.woff2)}
    body{margin:0;background:#211512;color:#fff4d0;display:grid;place-items:center;min-height:100svh;font:clamp(18px,2.2vw,28px)/1.3 Patua,serif}
    main{width:min(94vw,1100px);padding-block:1em;text-align:center}
    img{width:100%;height:auto;border-radius:16px;box-shadow:0 8px 20px #0008}
    a{display:inline-block;padding:.55em 1.1em;background:#ffcc57;color:#391710;text-decoration:none;border-radius:.5em;border:2px solid #ffef98;box-shadow:0 .18em #ac551d}
    p{margin:.6em auto .84em}
  </style>
</head>
<body><main><img width="1200" height="630" src="${link}.png" alt="${title}">
<p>${description}</p><a href="/">Play Back Deck Rush</a></main></body></html>`
}
