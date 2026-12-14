// Only the playable browser files are served statically. The generated shell
// belongs to the play function so each share link can carry its own preview.
import { rm, mkdir, writeFile, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preparePhone } from './phone-assets.mjs'

const output = fileURLToPath(new URL('../build/arcade/', import.meta.url))
const assets = resolve(output, 'public')
await rm(assets, { recursive:true, force:true })
await mkdir(assets, { recursive:true })
const shell = await preparePhone(assets)
await copyFile(new URL('../Goat-Lips-Arcade-QR.png', import.meta.url), resolve(assets, 'qr.png'))
await writeFile(resolve(output,'shell.mjs'), 'export default '+JSON.stringify(shell)+'\n')
console.log('Prepared the Vercel game in '+assets)
