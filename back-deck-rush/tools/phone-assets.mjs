// Both public hosts serve the same portrait layout, artwork and playable files.
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { mkdir, readFile, writeFile, copyFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
const root = fileURLToPath(new URL('../', import.meta.url))

export async function preparePhone(output) {
  const path = name => resolve(output, name)
  const ensure = dir => mkdir(path(dir), {recursive:true})
  for (const dir of ['src', 'assets/art','assets/fonts']) {
    await ensure(dir)
    const files = await readdir(resolve(root,dir))
    for(const name of files) if (/^[\w-]+\.(?:woff2|txt|webp|js|css)$/.test(name)) {
      await copyFile(resolve(root,dir,name),path(dir+'/'+name))
    }
  }
  await copyFile(resolve(root,'assets/icon.svg'),path('assets/icon.svg'))
  await copyFile(resolve(root,'assets/back-deck-rush.png'),path('assets/back-deck-rush.png'))
  const svg = await readFile(resolve(root,'assets/icon.svg'),'utf8')
  const icon = await loadImage(Buffer.from(svg.replace('<svg ', '<svg width="1024" height="1024" ')))
  for(const size of [180,192,512]){
    const canvas = createCanvas(size,size), c = canvas.getContext('2d')
    c.fillStyle = '#451e16'
    c.fillRect(0,0,size,size)
    const w = Math.round(size*.87)
    c.drawImage(icon,(size-w)/2,(size-w)/2,w,w)
    await writeFile(path('assets/goat-'+size+'.png'),await canvas.encode('png'))
  }
  const app = {
    name: 'Goat Lips • Back Deck Rush', short_name: 'Goat Lips', lang: 'en',
    start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
    theme_color: '#1b1415', background_color: '#27140f',
    icons: [192,512].map(n=>({src:'/assets/goat-'+n+'.png',sizes:n+'x'+n,type:'image/png'})),
  }
  await writeFile(path('manifest.webmanifest'), JSON.stringify(app,null,2)+'\n')
  // A saved home-screen shortcut should always pick up new behavior without
  // invalidating the larger background paintings on every launch.
  let home = await readFile(resolve(root,'index.html'),'utf8')
  for (const [,file] of home.matchAll(/(?:src|href)="(src\/[\w-]+\.(?:js|css))"/g)) {
    const rev = createHash('sha256').update(await readFile(path(file))).digest('hex').slice(0,12)
    home = home.replace('"'+file+'"','"'+file+'?v='+rev+'"')
  }
  const extra = [
    '<link rel="preload" href="/assets/art/pub-menu.webp" as="image">',
    ...['house', 'bay', 'pines', 'jam'].map(group =>
      `<link rel="preload" href="/assets/art/guests-${group}.webp" as="image" fetchpriority="low">`),
    '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/assets/goat-180.png">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Goat Lips">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<link rel="preload" href="/assets/art/pocket.webp" as="image" media="(max-aspect-ratio: 1/1)">',
    '<link rel="preload" href="/assets/art/deck.webp" as="image" media="(aspect-ratio > 1/1)">',
  ]
  return home.replace('</head>','  '+extra.join('\n  ')+'\n</head>')
}
