// Render the game's own title screen for the link preview. No player data.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const browser = await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:'chrome'})
try {
  const page = await browser.newPage({viewport:{width:1200,height:630},offline:true,reducedMotion:'reduce'})
  await page.goto(new URL('../index.html',import.meta.url).href)
  await page.addStyleTag({content:`
    .settings,.lobby,.start-actions {display:none}
    #home .title-group {width:54%; left:30.4%;top:48.4%}
    #home #brand {margin-top:.3em}
    #home .subtitle {margin-top:-.37em;font-size:3.78cqw}
    #home .place {font-size:1.7cqw}
    #home .host {width:41.5%;left:57.6%;bottom:6.4%}
    #home .tip-jar {display:none}
    #home .home-bar {height:6.5%}
    #home .scenery.deck {background-size:cover}
  `})
  await page.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]))
  await page.screenshot({path:fileURLToPath(new URL('../assets/back-deck-rush.png',import.meta.url)),animations:'disabled'})
} finally { await browser.close() }
