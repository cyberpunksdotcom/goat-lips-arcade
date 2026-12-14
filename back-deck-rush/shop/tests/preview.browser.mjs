import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { sizes, retail, shipping, memberPrice } from '../lib/catalog.mjs'

const host = 'https://shop.example.test'
const guest = {email:'player@example.test',code:'GL600-0123456789ABCDEF01'}
const engine = process.env.PLAYWRIGHT_ENGINE || 'chromium'
let browser
before(async () => {
  const platform = { chromium, firefox, webkit }[engine]
  const installed = existsSync(platform.executablePath())
  browser = await platform.launch(engine==='chromium' && !installed ? {channel:'chrome'} : {})
})
after(async () => {await browser?.close()})

async function open(t, {product={}, invited=false}={}) {
  const page = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, reducedMotion:'reduce'})
  const errors = []
  page.setDefaultTimeout(6000)
  page.on('pageerror', error => errors.push(error.message))
  t.after(async()=>{
    await page.close()
    assert.deepEqual(errors, [])
  })
  // Every request stays inside the test. A checkout request fails the test.
  await page.route('**/*', async route=>{
    const request = route.request()
    const {origin, pathname} = new URL(request.url())
    if(origin===host) {
      if(pathname==='/api/item')return route.fulfill({json:{ready:false,sizes,closed:false,...product}})
      if(pathname==='/api/discount' && request.method()==='POST'){
        const {email,code} = request.postDataJSON()
        return route.fulfill({json:{discount:email===guest.email && code===guest.code ? 20 : 0}})
      }
      if(request.method()==='GET' && !pathname.startsWith('/api/')){
        const path = fileURLToPath(new URL('../public'+(pathname==='/'?'/index.html':pathname),import.meta.url))
        return route.fulfill({path})
      }
    }
    errors.push('Unexpected request '+pathname)
    return route.abort()
  })
  await page.goto(host + (invited ? '/#club='+guest.code : '/'))
  await page.waitForFunction(()=>!document.querySelector('#buy').disabled)
  await page.evaluate(()=>Promise.all([document.fonts.ready, ...Array.from(document.images).filter(i=>i.hasAttribute('src')).map(i=>i.decode())]))
  return page
}

test('complete header, gallery and size guide fit narrow phones and desktops',async t=>{
  const page=await open(t)
  for(const width of [320,375,390,430,740,768,1024,1440]){
    await page.setViewportSize({width,height:844})
    const layout=await page.evaluate(()=>{
      const logo=document.querySelector('.brand img')
      const title=logo.getBoundingClientRect()
      const header=logo.closest('header').getBoundingClientRect()
      const shop=document.querySelector('.brand span').getBoundingClientRect()
      const nav=document.querySelector('nav').getBoundingClientRect()
      return {
        ratio:title.width/title.height, native:logo.naturalWidth/logo.naturalHeight,
        fits:title.left>=header.left-1 && title.top>=header.top && title.bottom<=header.bottom &&
          title.right<=shop.left && shop.right<=nav.left && document.documentElement.scrollWidth<=innerWidth
      }
    })
    assert.equal(layout.native,3)
    assert.ok(Math.abs(layout.ratio-layout.native)<0.01, 'Logo aspect ratio at '+width)
    assert.ok(layout.fits,'Logo bounds at '+width)
  }
  await page.setViewportSize({width:390,height:844})
  for(const view of ['detail','fit','back','art','front']){
    await page.tap('[data-view="'+view+'"]')
    await page.tap('#zoom')
    assert.ok(await page.isVisible('dialog img'))
    await page.tap('dialog button')
  }
  await page.tap('#size-chart')
  assert.equal(await page.locator('dialog tbody tr').count(),9)
  await page.tap('dialog button')
  assert.equal(await page.locator('#sizes button').count(),9)
  assert.match(await page.innerText('#availability'),/closed/)
  const copy=await page.textContent('#shipping')
  assert.match(copy,/closed/)
  const prices=await page.textContent('.more details:last-child')
  for(const amount of [shipping,retail+shipping,memberPrice+shipping]){
    assert.ok(prices.includes('$'+(amount/100).toFixed(2)))
  }
})

test('a private code leaves the address bar and changes price only for the registered email',async t=>{
  const page=await open(t,{invited:true})
  assert.equal(page.url(),host+'/')
  assert.equal(await page.inputValue('[name="code"]'),guest.code)
  assert.equal(await page.innerText('#price'),'$30')
  await page.fill('[name="email"]','miss@example.test')
  await page.tap('.apply')
  await page.getByText('Check the code and the email you registered with.').waitFor()
  assert.equal(await page.innerText('#price'),'$30')
  await page.fill('[name="email"]',guest.email)
  await page.tap('.apply')
  await page.getByText('Your 600 Club price is $24.').waitFor()
  assert.equal(await page.innerText('#price'),'$24')
  await page.getByRole('button',{name:'2XL',exact:true}).tap()
  assert.match(await page.innerText('#buy'),/Play Back Deck Rush/)
  assert.equal(await page.innerText('#price'),'$24')
  await page.fill('[name="code"]','')
  assert.equal(await page.innerText('#price'),'$30')
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
})

test('the contest can end while saved codes remain valid and fit details stay intact',async t=>{
  const page=await open(t,{product:{closed:true}})
  await page.getByRole('button',{name:'L',exact:true}).tap()
  assert.match(await page.innerText('#buy'),/Play Back Deck Rush/)
  assert.match(await page.textContent('#club-rules'),/has ended/)
  assert.match(await page.textContent('.more details:first-child'),/cotton jersey/)
  assert.ok(await page.isVisible('#redemption summary'))
  assert.doesNotMatch(await page.innerText('.ticker'),/Score \$600/)
})

test('an empty catalog cannot offer a size or open checkout',async t=>{
  const page=await open(t,{product:{sizes:[],ready:true}})
  assert.ok(!await page.isVisible('fieldset'))
  assert.match(await page.innerText('#availability'),/unavailable/)
  assert.match(await page.innerText('#buy'),/Play/)
})
