// Create a portable, offline copy. The source version also works straight from disk.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, 'Goat Lips - Back Deck Rush.html')
const mime = {
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
}
const dataURI = (path) => {
  const type = mime[extname(path)]
  if (!type) throw new Error('Unknown asset ' + path)
  return 'data:' + type + ';base64,' + readFileSync(path).toString('base64')
}

function inlineStyle(_, name) {
  const file = resolve(root, name)
  const css = readFileSync(file, 'utf8').replace(/url\(["']?([^"')]+)["']?\)/g, (url, src) => {
    if (/^(data:|#)/.test(src)) return url
    return 'url("' + dataURI(resolve(dirname(file), src)) + '")'
  })
  return '<style>\n' + css + '\n</style>'
}

let scripts = ''
let html = readFileSync(join(root, 'index.html'), 'utf8')
  .replace(/<script defer src="([^"]+)"><\/script>/g, (_, path) => {
    // A sample script tag in a source comment must not terminate this element.
    const code = readFileSync(resolve(root, path), 'utf8').replace(/<\/script/gi, '<\\/script')
    scripts += '\n<script>\n' + code + '\n</script>'
    return ''
  })
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, inlineStyle)
  .replace(/(src|href)="(assets\/[^"]+)"/g, (_, key, src) => key + '="' + dataURI(resolve(root, src)) + '"')
if (/\b(src|href)="(?!data:|#)/.test(html)) throw new Error('Non-embedded link found')
const licenses =
  ['bevan', 'nunito', 'patuaone'].map(name => readFileSync(join(root, 'assets/fonts', name + '-LICENSE.txt'), 'utf8'))
html = html.replace('</body>', () =>
  scripts + '\n<script type="text/plain" id="font-licenses">\n' + licenses.join('\n\n') + '\n</script>\n</body>')
writeFileSync(out, html)
console.log('Built ' + out + ' (' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB)')
