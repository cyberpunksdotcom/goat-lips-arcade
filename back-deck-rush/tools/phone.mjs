// Copy only the playable web files into the Sites checkout. No local database,
// server configuration, archives or registration data ever go in this bundle.
import { preparePhone } from './phone-assets.mjs'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url))
const site = resolve(root, 'sites/goat-lips-back-deck-rush')
const manifest = JSON.parse(await readFile(resolve(site,'.openai/hosting.json'),'utf8'))
const output = resolve(site,manifest.static?.directory || 'public')
const html = await preparePhone(output)
if (manifest.static) {
  await writeFile(resolve(output,'index.html'),html)
} else {
  await writeFile(resolve(site,'game.html'),html)
  // Workers import the very same simulation and nickname rules as Node.
  const shared = resolve(site,'server')
  await mkdir(shared,{recursive:true})
  for(const name of ['shift','records']) {
    await copyFile(resolve(root,'src',name+'.js'),resolve(shared,name+'.cjs'))
  }
  const rules = (await readFile(resolve(root,'server/rules.mjs'),'utf8'))
    .replace('../src/records.js','./records.cjs').replace('../src/shift.js','./shift.cjs')
  await writeFile(resolve(shared,'rules.mjs'),rules)
}
console.log('Prepared the phone game in '+output)
