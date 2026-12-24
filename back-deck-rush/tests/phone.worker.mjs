// For the loopback-only Wrangler preview of the hosted edition. This test
// writes synthetic results to the disposable preview database and nowhere else.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const url='http://127.0.0.1:4327/'
const deviceKey='goat-lips.top-ten.v1'
const privateName='Test Customer'
const email='goat.qa@example.test'
const typed='Booty Eater5000'
const noPrivate = /Test Customer|goat\.qa@example\.test|850 555 0142|\(850\) 555-0142|I’ve been before|4XL|GL600-/

test('portrait game saves exactly once, keeps private data off the board and restores older device scores',async t=>{
  const browser = await (process.env.PLAYWRIGHT_ENGINE==='webkit' ? webkit.launch() : chromium.launch({channel:'chrome'}))
  t.after(()=>browser.close())
  const errors=[]
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{ if(r.url().startsWith('http')&&!r.url().startsWith(url))errors.push('Off site request') })
  await page.goto(url)
  const settings=await page.evaluate(()=>JSON.parse(document.getElementById('house-settings').textContent))
  assert.equal(settings.quickStart,true)
  assert.equal(settings.challenge.level,4)
  assert.equal(settings.challenge.discount,20)
  assert.equal(settings.challenge.id,'encore-600-v1')
  assert.equal(settings.shareGame,true)
  await page.tap('#share-game')
  const shareLink=new URL(await page.getAttribute('.invite .facebook','href'))
  assert.equal(shareLink.searchParams.get('u'),url)
  await page.tap('[data-action=copy-game]')
  const fallback=page.locator('.invite input[readonly]')
  if (await fallback.count()) assert.equal(await fallback.inputValue(),url)
  else await page.getByText('Game link copied.',{exact:false}).waitFor()
  await page.tap('.invite .dismiss')
  await page.evaluate(key=>localStorage.setItem(key,JSON.stringify([{id:'original',name:'Old Goat',tips:101,served:9,level:1,streak:5,place:1}])),deviceKey)
  await page.tap('#start')
  await page.tap('.dish.suggest')
  const start=Date.now()
  while(Date.now()-start<51000 && !await page.isVisible('.panel.results')) {
    const next=await page.evaluate(()=>document.querySelector('.guest:not(.leaving) .request')?.dataset.need)
    if (next) await page.tap('.dish[data-item="'+next+'"]')
    await page.waitForTimeout(next?330:100)
  }
  await page.tap('[data-action=join-score]')
  assert.match(await page.innerText('.join .challenge'),/Join the 600 Club/i)
  assert.match(await page.innerText('.join .challenge'),/20% off/)
  assert.equal(await page.locator('[name=visit] option').count(),6)
  await page.fill('[name=name]',privateName)
  await page.fill('[name=email]',email)
  await page.fill('[name=phone]','850 555 0142')
  assert.equal(await page.inputValue('[name=phone]'),'(850) 555-0142')
  await page.selectOption('[name=visit]','2')
  await page.selectOption('[name=shirtSize]','4XL')
  const preference=page.getByRole('checkbox',{name:'I’m cool with Goat Lips emailing me occasionally.'})
  assert.equal(await page.locator('#player-form [type=checkbox]').count(),1)
  assert.equal(await preference.isChecked(),true)
  assert.equal(await preference.getAttribute('required'),null)
  assert.equal(await page.locator('#entry-note').count(),0)
  if (process.env.GOAT_MAIL_MOCK==='1') assert.equal(await page.getByLabel('Email for your score receipt').count(),1)
  await preference.uncheck()
  await page.fill('[name=nickname]','<tag>')
  await page.tap('#player-form button')
  assert.match(await page.innerText('#player-form .problem'),/Pick a nickname/)
  assert.equal(await preference.isChecked(),false)
  await page.fill('[name=nickname]',typed)
  let saved
  // Simulate loss of the first successful reply after the database has committed.
  await page.route('**/api/score',async route=>{
    const response=await route.fetch()
    const body=await response.json()
    if(!response.ok()) errors.push(body.error)
    if(!saved) {
      saved=body
      await route.abort('connectionreset')
    } else await route.fulfill({response})
  })
  await page.tap('#player-form button')
  await page.waitForSelector('#nickname .problem:visible')
  assert.equal(errors.length,0,JSON.stringify(errors))
  await page.tap('#nickname button')
  await page.waitForSelector('.saved-place')
  assert.ok(saved.entry.tips>0)
  const alias=saved.entry.name
  assert.ok((await page.evaluate(()=>GoatRecords.houseNames)).includes(alias))
  assert.ok((await page.innerText('.saved-place')).includes(alias))
  assert.doesNotMatch(JSON.stringify(saved),/booty/i)
  await page.tap('[data-action=share-score]')
  await page.waitForSelector('.poster-frame img:visible')
  const cardLink=new URL(await page.getAttribute('.share-card .facebook','href'))
  assert.equal(cardLink.searchParams.get('u'),url+'?score='+saved.entry.id)
  const landing=await page.request.get(cardLink.searchParams.get('u'))
  const tagged=await landing.text()
  assert.ok(tagged.includes(alias+' earned'))
  assert.doesNotMatch(tagged,/booty/i)
  assert.match(tagged,/property="og:image"/)
  assert.doesNotMatch(tagged,noPrivate)
  const html = await page.evaluate(async()=>{
    const im=document.querySelector('.poster-frame img')
    await im.decode()
    return {width:im.naturalWidth,height:im.naturalHeight,storage:JSON.stringify({...localStorage})}
  })
  assert.deepEqual([html.width,html.height],[1200,630])
  assert.doesNotMatch(html.storage,noPrivate)
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:360,height:720}})
  const other=await context.newPage()
  await other.goto(url)
  await other.tap('#scores')
  await other.waitForSelector('.score-row')
  const data=await (await context.request.get(url+'api/board/1')).json()
  assert.equal(data.rows.filter(row=>row.id===saved.entry.id).length,1)
  assert.doesNotMatch(JSON.stringify(data),noPrivate)
  assert.match(await other.innerText('.ranks'),new RegExp(alias))
  assert.equal((await context.request.get(url+'desk')).status(),403)
  await page.reload()
  await page.tap('#scores')
  await page.tap('[data-action=switch-board]')
  assert.equal(await page.innerText('.score-row .alias'),'Old Goat')
  await page.tap('.score-row')
  await page.waitForSelector('.poster-frame img:visible')
  await page.tap('[data-action=back]')
  await page.tap('[data-action=switch-board]')
  await page.waitForSelector('.score-row')
  assert.match(await page.innerText('.ranks'),new RegExp(alias))
  assert.deepEqual(errors,[])
})
