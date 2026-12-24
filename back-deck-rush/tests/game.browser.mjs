import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit, firefox } from 'playwright'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gameServer } from '../server/http.mjs'
import { play } from '../arcade/home.mjs'

const source = new URL('../index.html', import.meta.url).href
const bundle = new URL('../Goat Lips - Back Deck Rush.html', import.meta.url).href
const engine = process.env.PLAYWRIGHT_ENGINE || 'chromium'
const key = 'goat-lips.back-deck-rush.v1'
let browser
before(async () => {
  const platform = { chromium, webkit, firefox }[engine]
  const bundled = existsSync(platform.executablePath())
  browser = await platform.launch(engine === 'chromium' && !bundled ? { channel: 'chrome' } : {})
})
after(async () => { await browser?.close() })

// The simulated clock only replaces the animation scheduler in these tests. All orders,
// rules, travel through menus, level unlocks and results are produced by the shipped game.
function installClock() {
  let stamp = 0, frameID = 0
  const queue = new Map()
  Math.random = () => 0.8742
  Object.defineProperty(performance, 'now', { value: () => stamp })
  window.requestAnimationFrame = fn => { queue.set(++frameID, fn); return frameID }
  window.cancelAnimationFrame = id => { queue.delete(id) }
  window.elapse = ms => {
    stamp += ms
    const callbacks = Array.from(queue.values())
    queue.clear()
    callbacks.forEach(callback => callback(stamp))
  }
}

async function open(t, { file = source, virtual = false, touch = false, viewport, init } = {}) {
  const errors = []
  const page = await browser.newPage({
    offline: file.startsWith('file:'), reducedMotion: 'reduce', hasTouch: touch, viewport: viewport || { width: 1280, height: 720 },
  })
  page.setDefaultTimeout(6000)
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  page.on('pageerror', err => errors.push(err.message))
  page.on('requestfailed', req => errors.push(req.url().slice(0, 180)))
  page.on('request', req => {
    if ((req.url().startsWith('http') && new URL(req.url()).origin !== new URL(file).origin) ||
        (file === bundle && !req.isNavigationRequest() && req.url().startsWith('file:'))) {
      errors.push('Unexpected resource ' + req.url())
    }
  })
  if (virtual) await page.addInitScript(installClock)
  if (init) await page.addInitScript(init)
  await page.goto(file)
  await page.evaluate(() => Promise.all([document.fonts.ready, ...Array.from(document.images, img => img.decode())]))
  return page
}
const tap = (page, selector) => page.evaluate(selector => document.querySelector(selector).click(), selector)
const advance = (page, ms) => page.evaluate(ms => window.elapse(ms), ms)

test('single HTML starts offline with no side files and serves the first order by touch', async t => {
  const page = await open(t, { file: bundle, touch: true, viewport: { width: 375, height: 812 } })
  assert.equal(await page.locator('#brand img').getAttribute('alt'), 'Goat Lips')
  assert.ok(await page.evaluate(() => document.fonts.check('400 24px Bevan')))
  await page.tap('#help')
  assert.equal(await page.locator('#headline').textContent(), 'How to play')
  await page.tap('[data-action=start]')
  assert.equal(await page.locator('#clock').textContent(), '0:45')
  await page.tap('.dish:not(.suggest)')
  assert.ok(await page.locator('#service.waiting').count())
  await page.tap('.dish.suggest')
  assert.match(await page.locator('#tips').textContent(), /^\$[1-9]/)
  await page.tap('#pause-game')
  await page.tap('[data-action=music]')
  assert.equal(await page.locator('[data-action=music]').getAttribute('aria-pressed'), 'false')
  await page.tap('[data-action=back]')
  await page.keyboard.press('p')
  await page.tap('[data-action=home]')
  assert.ok(await page.isVisible('#start'))
})

test('the 24 portraits match their orders and load from all four sheets offline', async t => {
  const page = await open(t, { file: bundle, virtual: true, touch: true, viewport: { width: 390, height: 844 } })
  await tap(page, '#start')
  const result = await page.evaluate(async () => {
    const portraits = new Map(), art = new Set()
    let middle = 0
    for (let i = 0; i < 215 && portraits.size < 24; i++) {
      const active = document.querySelector('.guest')
      if (active) {
        const face = active.querySelector('.portrait')
        const id = +face.dataset.sheet * 6 + Number(face.style.getPropertyValue('--col'))
        const css = getComputedStyle(face)
        const name = active.querySelector('.bubble').getAttribute('aria-label').split(' wants ')[0]
        if (name !== GoatShift.guests[id]) throw Error('Order does not match portrait ' + id)
        const side = Number(active.parentNode.style.order) - 1
        const facing = (css.scale.startsWith('-') ? -1 : 1) * (name === 'Gator' ? -1 : 1)
        if (side && side === facing) throw Error('Guest turned away from the bar')
        if (!side && !portraits.has(id)) {
          if (facing === middle) throw Error('Middle seat did not alternate')
          middle = facing
        }
        if (getComputedStyle(active.querySelector('.bubble')).scale !== 'none') throw Error('Mirrored text')
        portraits.set(id, name)
        if (!art.has(face.dataset.sheet)) {
          const img = new Image()
          img.src = css.backgroundImage.match(/^url\(["']?([^"')]+)["']?\)$/)[1]
          await img.decode()
          if (img.width * 5 !== img.height * 6 || !img.src.startsWith('data:image/webp')) throw Error('Bad guest sheet')
          art.add(face.dataset.sheet)
        }
        document.querySelector('.dish[data-item="' + active.querySelector('.request').dataset.need + '"]').click()
      }
      window.elapse(200)
    }
    return [portraits.size, art.size, document.querySelectorAll('.walkoff').length]
  })
  assert.deepEqual(result, [24, 4, 0], 'reduced motion skips exits without losing the new cast')
})

test('patience changes individual faces and a departing guest leaves the seat playable', async t => {
  const page = await open(t, { virtual: true, touch: true, viewport: { width: 390, height: 844 } })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // Freeze only CSS exits so we can inspect either side of the painted turn.
  await page.addStyleTag({content: '.walkoff { animation-play-state: paused !important; }'})
  await tap(page, '#start')
  await tap(page, '.suggest')
  const exitFrame = (kind, time) => page.locator('.walkoff.' + kind).first().evaluate((el, ms) => {
    el.getAnimations().forEach(anim => { anim.currentTime = ms })
    const style = getComputedStyle(el)
    return [style.backgroundPositionY, style.pointerEvents, el.getAttribute('aria-hidden')]
  }, time)
  assert.deepEqual(await exitFrame('skip', 250), ['75%', 'none', 'true'])
  await advance(page, 1250)
  const order = page.locator('.guest').first()
  const label = await order.locator('.bubble').getAttribute('aria-label')
  const original = page.locator('.guest').filter({has: page.locator('[aria-label="' + label + '"]')})
  const face = () => original.evaluate(el => [el.dataset.mood, getComputedStyle(el.querySelector('.portrait')).backgroundPositionY])
  assert.deepEqual(await face(), ['happy', '0%'])
  await advance(page, 6000)
  assert.deepEqual(await face(), ['waiting', '25%'])
  await advance(page, 4000)
  assert.deepEqual(await face(), ['angry', '50%'])
  assert.equal(await page.locator('.guest[data-mood=happy]').count(), 1)
  assert.equal(await page.locator('.guest[data-mood=waiting]').count(), 1)
  await tap(page, '#tip-panel')
  assert.deepEqual(await face(), ['angry', '50%'])
  await advance(page, 4000)
  assert.equal(await original.count(), 0)
  assert.deepEqual(await exitFrame('stomp', 50), ['50%', 'none', 'true'])
  assert.deepEqual(await exitFrame('stomp', 320), ['100%', 'none', 'true'])
  assert.equal(await page.locator('.seat:has(.stomp) .guest[data-mood=happy]').count(), 1)
  const urgent = page.locator('.guest[data-mood=angry] .request').first()
  await tap(page, '.dish[data-item="' + await urgent.getAttribute('data-need') + '"]')
  assert.equal(await page.locator('.guest[data-mood=angry]').count(), 0)
  assert.equal(await page.locator('.walkoff.skip:not(.from-center)').evaluate(el => getComputedStyle(el).backgroundPositionY), '0%')
  await page.evaluate(() => document.querySelectorAll('.walkoff').forEach(el => el.getAnimations().forEach(a => a.finish())))
  await page.locator('.walkoff').first().waitFor({state:'detached'})
})

test('the tip jar is display only and only a completed order moves all the tiles', async t => {
  const page = await open(t,{virtual:true,touch:true,viewport:{width:390,height:844}})
  await page.tap('#help')
  assert.doesNotMatch(await page.innerText('#panel'), /tip jar|press S\b|shuffle for free/i)
  await page.tap('.dismiss')
  await page.tap('#start')
  assert.equal(await page.locator('#tip-panel:is(button,[tabindex],[title],[aria-keyshortcuts]), #tip-panel .jar .icon').count(), 0)
  const layout=async()=>page.evaluate(()=>{
    const buttons=[...document.querySelectorAll('.dish')]
    for (const request of document.querySelectorAll('.guest:not(.leaving) .request')) {
      const number=request.querySelector('kbd').textContent
      const button=buttons[Number(number)-1]
      if (button.dataset.item!==request.dataset.need || button.getAttribute('aria-keyshortcuts')!==number ||
        button.dataset.name!==request.querySelector('.food').dataset.food ||
        button.querySelector('.food').dataset.food!==button.dataset.name) throw Error('Order and tiles disagree')
    }
    return buttons.map(b=>b.dataset.item)
  })
  const verifyPassive = async () => {
    const before = await layout()
    await page.tap('#tip-panel .jar')
    assert.deepEqual(await layout(), before)
    await page.keyboard.press('s')
    assert.deepEqual(await layout(), before)
    return before
  }
  const before = await verifyPassive()
  assert.equal(await page.innerText('#tips'), '$0')
  await page.tap('.suggest')
  const after = await layout()
  assert.equal(after.length, 3)
  assert.ok(before.every((item,i) => item !== after[i]))
  assert.equal(await page.innerText('#tips'), '$7')
  await advance(page, 1800)
  assert.deepEqual(await verifyPassive(), after)
})

test('keyboard, help, blur pause, wrong picks, recovery, restart, and timeout', async t => {
  const page = await open(t, { virtual: true })
  await page.keyboard.press('m')
  assert.equal(await page.locator('#sound-toggle').getAttribute('aria-label'), 'Turn on sound')
  await page.keyboard.press('Enter')
  await advance(page, 20000)
  assert.equal(await page.locator('#clock').textContent(), '0:45')
  const first = await page.locator('.request kbd').first().textContent()
  await page.keyboard.press(first)
  assert.equal(await page.locator('#tips').textContent(), '$7')
  await advance(page, 1400)
  assert.equal(await page.locator('#clock').textContent(), '0:44')
  const other = await page.locator('.guest:not(.leaving) .request kbd').first().textContent()
  await page.keyboard.press(String(+other % 3 + 1))
  assert.equal(await page.locator('#tips').textContent(), '$4')
  assert.equal(await page.locator('.wrong').allTextContents().then(tags => tags.includes('−1.5s')), true)
  await page.keyboard.press(other)
  assert.equal(await page.locator('#tips').textContent(), '$4')
  await advance(page, 500)
  await page.keyboard.press(other)
  assert.equal(await page.locator('#tips').textContent(), '$10')
  await page.evaluate(() => dispatchEvent(new Event('blur')))
  assert.ok(await page.isVisible('.panel.paused'))
  await advance(page, 50100)
  assert.equal(await page.locator('#clock').textContent(), '0:44')
  await page.keyboard.press('Escape')
  await advance(page, 2300)
  assert.equal(await page.locator('#clock').textContent(), '0:41')
  await page.keyboard.press('p')
  await tap(page, '[data-action=retry]')
  assert.ok(await page.isVisible('#hint'))
  assert.equal(await page.locator('#tips').textContent(), '$0')
  await tap(page, '.suggest')
  await advance(page, 46000)
  assert.ok(await page.isVisible('.panel.results'))
  assert.equal(await page.locator('#clock').textContent(), '0:00')
  assert.equal(await page.locator('.results .stars .lit').count(), 0)
  assert.equal(await page.locator('[data-action=level-2]').count(), 0)
  await tap(page, '[data-action=log]')
  assert.equal(await page.locator('.entry:disabled').count(), 3)
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#start'))
})

test('campaign unlocks every room, doubles tips, handles Encore walkouts, and persists records', async t => {
  const page = await open(t, { file: bundle, virtual: true })
  await tap(page, '#log')
  assert.equal(await page.locator('.entry:enabled').count(), 1)
  for (let level = 1; level <= 4; level++) {
    await tap(page, '[data-action=level-' + level + ']')
    assert.equal(await page.locator('.dish').count(), [3, 4, 5, 5][level - 1])
    const result = await page.evaluate(level => {
      const $ = selector => document.querySelector(selector)
      let rush = false, multi = false, doubled = false
      for (let frame = 0; frame < 500 && !$('.results'); frame++) {
        const item = $('.guest:not(.leaving) [data-need]')
        if (item && (level < 4 || frame < 55)) {
          multi ||= !!$('.order .request:nth-child(2)')
          $('.dish[data-item="' + item.dataset.need + '"]').click()
        }
        rush ||= !!$('#service.rush')
        doubled ||= !!Array.from(document.querySelectorAll('.float-tag small')).find(n => n.textContent === 'Double tips')
        window.elapse(210)
      }
      return {
        rush, multi, doubled, stars: document.querySelectorAll('.results .stars .lit').length,
        done: !!$('.results'), misses: +$('.recap div:last-child strong')?.textContent,
        title: $('#headline')?.textContent,
      }
    }, level)
    assert.equal(result.done, true)
    assert.ok(result.rush && result.doubled && result.multi, 'Shift ' + level + ' ' + JSON.stringify(result))
    assert.equal(result.stars, level === 4 ? 0 : 3)
    assert.equal(result.misses, level === 4 ? 3 : 0)
  }
  await tap(page, '[data-action=home]')
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
  assert.ok(saved.best.every(n => Number.isInteger(n) && n > 0))
  await page.reload()
  await tap(page, '#log')
  assert.equal(await page.locator('.entry:enabled').count(), 4)
  assert.equal(await page.locator('.entry .stars .lit').count(), 9)
  await tap(page, '[data-action=level-2]')
  assert.equal(await page.locator('#level-title').textContent(), 'Pub Jam')
})

test('game still works with denied storage and no Web Audio', async t => {
  const page = await open(t, { virtual: true, init: () => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw Error('disabled') } })
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined })
  } })
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  await tap(page, '#start')
  await tap(page, '.suggest')
  await advance(page, 45600)
  await tap(page, '[data-action=log]')
  assert.match(await page.locator('.log').textContent(), /until you close this page/)
  await tap(page, '[data-action=level-1]')
  assert.ok(await page.isVisible('#hint'))
})

test('all six tour picks are tappable, remembered, and unlock a working jukebox', async t => {
  const page = await open(t, { file: bundle, touch: true, viewport: { width: 390, height: 844 } })
  await page.tap('#tour')
  await page.tap('[data-action=clue]')
  assert.match(await page.locator('.collection p').textContent(), /porch/)
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.locator('#headline').textContent(), 'Around the fire')
  await page.keyboard.press('ArrowRight')
  for (let i = 0; i < 6; i++) {
    await page.tap('.lost-pick')
    assert.equal(await page.locator('.collection .found').count(), i + 1)
    assert.equal(await page.locator('.lost-pick').count(), 0)
    if (i < 5) await page.tap('[data-action=next]')
  }
  await page.tap('[data-action=jukebox]')
  assert.equal(await page.locator('.track-list button').count(), 4)
  for (let n = 1; n <= 4; n++) {
    await page.tap('[data-action=track-' + n + ']')
    assert.equal(await page.locator('.track[aria-pressed=true]').textContent(), ['Open Mic', 'Pub Jam', 'Headliner', 'Encore'][n - 1])
  }
  await page.tap('[data-action=jam]')
  assert.equal(await page.locator('[data-action=jam]').getAttribute('aria-pressed'), 'true')
  await page.evaluate(() => dispatchEvent(new Event('blur')))
  assert.equal(await page.locator('.track[aria-pressed=true]').count(), 0)
  await page.tap('[data-action=return-tour]')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.tap('#tour')
  assert.equal(await page.locator('.collection .found').count(), 6)
  await page.tap('[data-action=jukebox]')
  await page.tap('[data-action=track-1]')
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#start'))
})

test('phone, tablet, laptop and wide screens keep controls apart and on screen', async t => {
  const page = await open(t, { init: () => {
    localStorage.setItem('goat-lips.back-deck-rush.v1', JSON.stringify({
      best: [580, 970, 1400, 1900], music: false, effects: false,
    }))
  } })
  async function check(selectors) {
    const issues = await page.evaluate(selector => {
      const issues = []
      const boxes = Array.from(document.querySelectorAll(selector))
        .filter(el => el.offsetHeight > 0)
        .map(el => ({ name: el.id || el.className, ...el.getBoundingClientRect().toJSON() }))
      for (const [index, a] of boxes.entries()) {
        if (a.left < -1 || a.right > innerWidth + 1 || a.top < -1 || a.bottom > innerHeight + 1)
          issues.push(a.name + ' outside viewport')
        for (const b of boxes.slice(index + 1)) {
          if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
            issues.push(a.name + ' intersects ' + b.name)
        }
      }
      return issues
    }, selectors)
    assert.deepEqual(issues, [], JSON.stringify([page.viewportSize(), issues]))
  }
  const sizes = [[320,568], [390,844], [412,915], [568,320], [844,390], [728,437],
    [768,1024], [1024,768], [1280,720], [1440,900], [1920,800]]
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await check('#tour, #log, #scores, #sound-toggle, #fullscreen, #start, #help, .place')
  }
  await page.click('#log')
  await page.click('[data-action=level-3]')
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await check('.dish, .bubble, #hint, #tip-panel, #timer-panel, #music-panel, #pause-game')
  }
})


test('device scores get distinct, persistent house picks for both old and new nicknames', async t => {
  const page = await open(t,{file:bundle,virtual:true,touch:true,viewport:{width:390,height:844}})
  const scores = () => page.evaluate(()=>JSON.parse(localStorage.getItem('goat-lips.top-ten.v1')))
  await page.evaluate(()=>{
    const old = ['Booty Eater','BootyEater','Sweet Pea'].map((name,i)=>({
      name,level:1,tips:150-i,served:15,streak:8,place:i+1,id:'old'+i,
    }))
    localStorage.setItem('goat-lips.top-ten.v1',JSON.stringify(old))
  })
  await page.tap('#start')
  await page.tap('.suggest')
  await advance(page,45000)
  await page.fill('#nickname input','Booty Eater5000')
  await page.tap('#nickname button')
  const entries = await scores()
  assert.equal(entries.length,4)
  assert.equal(entries[2].name,'Sweet Pea')
  assert.deepEqual(entries.slice(0,3).map(r=>r.tips),[150,149,148])
  assert.equal(new Set(entries.map(r=>r.name)).size,4)
  const pool = await page.evaluate(()=>GoatRecords.houseNames)
  for(const i of [0,1,3]) assert.ok(pool.includes(entries[i].name))
  assert.ok((await page.innerText('.saved-place')).includes(entries[3].name))
  await page.reload()
  await page.tap('#scores')
  await page.waitForSelector('.score-row')
  assert.deepEqual(await page.locator('.score-row .alias').allTextContents(),entries.map(r=>r.name))
  assert.deepEqual(await scores(),entries)
})

test('portable scoreboard stays on this device, permits nicknames and saves the poster offline', async t => {
  const page = await open(t, { file:bundle, virtual:true, touch:true, viewport:{width:390,height:844} })
  await page.tap('#start')
  await page.tap('.suggest')
  await advance(page,45000)
  await page.fill('#nickname input','<tag>')
  await page.tap('#nickname button')
  assert.match(await page.locator('#nickname .problem').textContent(), /Pick a nickname/)
  await page.fill('#nickname input','Mic Fan')
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('.saved-place p').textContent(),'#1 · Mic Fan · On this device')
  await page.tap('[data-action=share-score]')
  await page.waitForSelector('a.download:visible')
  assert.equal(await page.locator('.share-card .facebook').getAttribute('href'),'https://www.facebook.com/')
  const readPoster = async () => {
    await page.waitForSelector('.poster-frame img:visible')
    return page.evaluate(async () => {
      const image = document.querySelector('.poster-frame img')
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 300
      canvas.height = 35
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, -900, -50)
      return [image.naturalWidth, image.naturalHeight, (await (await fetch(image.src)).blob()).size, canvas.toDataURL()]
    })
  }
  const picture = await readPoster()
  assert.deepEqual(picture.slice(0,2),[1200,630])
  assert.ok(picture[2] > 300000,'Card should include full artwork')
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('.panel.results'))
  await page.reload()
  await page.setViewportSize({ width:932,height:430 })
  await page.tap('#scores')
  assert.equal(await page.locator('.score-row .alias').textContent(),'Mic Fan')
  await page.tap('.score-row')
  assert.ok(await page.isVisible('.poster-frame'))
  assert.equal((await readPoster())[3] === picture[3],true,'The wide painting on the scorecard is independent of phone orientation')
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('.panel.board'))
  await page.tap('[data-action=board-2]')
  assert.equal(await page.locator('.score-row').count(),0)
})

test('two clients use one board, private sign-up, public score, winner and Facebook link', async t => {
  const directory = mkdtempSync(join(tmpdir(),'goat-lips-web-'))
  let now = 1700000000000
  const server = gameServer({ directory, origin:'https://example.test', now:() => now,
    challenge:{ id:'test-night', level:1, goal:7, prize:'a test prize' }, facebook:{enabled:false} })
  const { port } = await server.listen(0,'127.0.0.1')
  t.after(async () => { await server.close(); rmSync(directory,{recursive:true,force:true}) })
  const file = 'http://127.0.0.1:' + port + '/'
  const page = await open(t,{ file, virtual:true, touch:true, viewport:{ width:375,height:812 } })
  await page.tap('#start')
  assert.match(await page.locator('.join .challenge').textContent(),/Save the first \$7\+ Open Mic score/)
  assert.deepEqual(await page.locator('[name=visit] option').allTextContents(),[
    'Choose one','What the heck is Goat Lips?', 'Heard of you, but never been.','I’ve been before.','Love this place!','I’m a regular.',
  ])
  await page.fill('[name=name]','Private Player')
  await page.fill('[name=email]','mike@example.test')
  const phone = page.locator('[name=phone]')
  assert.equal(await phone.getAttribute('placeholder'), '(850) 555-0123')
  await phone.pressSequentially('850')
  assert.equal(await phone.inputValue(), '(850)')
  await phone.press('Backspace')
  assert.equal(await phone.inputValue(), '(85')
  await phone.pressSequentially('05550199')
  assert.equal(await phone.inputValue(), '(850) 555-0199')
  await phone.fill('+44 20 7946 0182')
  assert.equal(await phone.inputValue(), '+44 20 7946 0182')
  await phone.fill('+18505550199')
  assert.equal(await phone.inputValue(), '+1 (850) 555-0199')
  await phone.fill('850 555 0199')
  assert.equal(await phone.inputValue(), '(850) 555-0199')
  await page.selectOption('[name=visit]', '0')
  const updates = page.getByRole('checkbox', {name:'I’m cool with Goat Lips emailing me occasionally.'})
  assert.equal(await page.locator('#player-form input[type=checkbox]').count(),1)
  assert.ok(await updates.isChecked())
  assert.equal(await updates.getAttribute('required'),null)
  await updates.uncheck()
  await page.tap('#player-form button')
  await page.tap('.dish.suggest')
  assert.equal([...server.house.contacts()][0].emailUpdates,false)
  now += 45000
  await advance(page,45000)
  await page.waitForSelector('#nickname input')
  await page.focus('#nickname input')
  await page.keyboard.type('Famous Mic')
  assert.equal(await page.inputValue('#nickname input'),'Famous Mic','keyboard shortcuts do not hijack input')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.saved-place')
  assert.match(await page.locator('.saved-place').textContent(), /You won a test prize!/)
  await page.tap('[data-action=share-score]')
  await page.waitForSelector('.poster-frame img:visible')
  const link = new URL(await page.locator('a.facebook').getAttribute('href'))
  assert.equal(link.origin,'https://www.facebook.com')
  assert.match(link.searchParams.get('u'),/^https:\/\/example\.test\/s\/[\w-]{24}$/)
  const contents = await page.evaluate(() => document.body.innerText + JSON.stringify({ ...localStorage }))
  assert.doesNotMatch(contents,/Private Player|mike@example|555 0199/)
  const other = await open(t,{ file, virtual:true })
  await other.click('#scores')
  await other.waitForSelector('.score-row')
  assert.match(await other.locator('.score-row').textContent(), /Famous Mic/)
  assert.doesNotMatch(await other.locator('#panel').innerText(),/Private Player|mike@example|555 0199/)
  assert.equal(server.house.pending().length,1)
  assert.equal(server.house.pending()[0].state,'queued')
  await page.keyboard.press('Escape')
  await page.tap('[data-action=log]')
  await page.keyboard.press('Escape')
  await page.tap('#start')
  assert.ok(await page.isVisible('#player-form'),'returning to the main menu ends the previous player session')
  assert.equal(await page.inputValue('[name=name]'),'')
  await other.keyboard.press('Escape')
  await other.click('#start')
  await other.click('[data-action=guest]')
  await other.click('.suggest')
  now += 45000
  await advance(other,45000)
  await other.click('[data-action=join-score]')
  assert.equal(await other.inputValue('[name=name]'),'')
  await other.click('[data-action=guest]')
  assert.ok(await other.isVisible('.panel.results'))
  await other.keyboard.press('Escape')
  assert.ok(await other.isVisible('#start'))
})

// Render the real hosted settings into the portable build. The browser is
// offline and all score requests stay in this disposable fixture.
async function arcade(t) {
  const dir = mkdtempSync(join(tmpdir(), 'goat-arcade-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const html = await play(new Request('https://arcade.test/'), readFileSync(new URL(bundle), 'utf8'))
  const path = join(dir, 'index.html')
  writeFileSync(path, await html.text())
  return open(t, { file:pathToFileURL(path).href, virtual:true, touch:true, viewport:{width:390,height:844}, init:()=>{
    const fake = window.fake = { reads:0, failures:[], posts:[], full:true, dropScore:false }
    window.fetch = async (path, options) => {
      const challenge = window.GoatRecords.club
      const rows = fake.full ? Array.from({length:10}, (_,i)=>({
        id:'leader'+i, level:1, served:39, tips:950-i, name:'Leader '+i,
      })) : []
      if (path.startsWith('/api/board/')) {
        fake.reads++
        const failure = fake.failures.shift()
        if (failure === 'hold') await new Promise(resolve=>{ fake.release = resolve })
        if (failure === 'network') throw new TypeError('Connection reset')
        if (failure === 'invalid') return new Response('Unreadable')
        if (failure) return Response.json({ error:'Service unavailable' },{ status:failure })
        return Response.json({ rows:path==='/api/board/1' ? rows : [], challenge })
      }
      const data = JSON.parse(options.body)
      fake.posts.push({path,data})
      if (path === '/api/run') return Response.json({ seed:3733, ticket:'shift'+data.level, thankYou:true })
      if (path === '/api/player') return Response.json({ player:'fake-player' })
      if (path !== '/api/score') throw new TypeError('Unexpected request')
      if (fake.dropScore) { fake.dropScore = false; throw new TypeError('Lost reply') }
      const name = data.name === null && data.housePick ? GoatRecords.houseNames[Number(data.ticket.slice(-1))-1] : data.name
      const entry = { id:'own', name, level:1, tips:630, served:34,
        place:fake.full ? 11 : 1, distinction:fake.full ? 'private' : '' }
      return Response.json({ entry, rows:fake.full ? rows : [entry], challenge })
    }
  }})
}
async function serveShift(page) {
  await page.waitForSelector('.dish.suggest')
  await page.evaluate(()=>{
    for(let frame=0;frame<360 && !document.querySelector('.results');frame++){
      const item = document.querySelector('.guest:not(.leaving) [data-need]')
      if(item) document.querySelector('.dish[data-item="'+item.dataset.need+'"]').click()
      window.elapse(240)
    }
  })
  assert.ok(await page.isVisible('.results'))
  assert.equal(await page.locator('#player-form').count(),0)
}
async function fillRegistration(page,nickname='Bay Fan') {
  await page.fill('[name=nickname]',nickname)
  await page.fill('[name=name]', 'Private Guest')
  await page.fill('[name=email]', 'example@example.test')
  await page.fill('[name=phone]', '8505550154')
  await page.selectOption('[name=visit]', '3')
  await page.uncheck('[name=emailUpdates]')
  await page.tap('#player-form button')
}

test('house picks survive a lost save reply and rotate between shifts until the player chooses a clean name', async t=>{
  const page = await arcade(t)
  await page.evaluate(()=>{ fake.full=false; fake.dropScore=true })
  await page.tap('#start')
  await serveShift(page)
  await page.tap('[data-action=join-score]')
  await fillRegistration(page,'Booty Eater5000')
  await page.waitForSelector('#nickname .problem')
  assert.equal(await page.inputValue('#nickname input'),'')
  assert.equal(await page.getAttribute('#nickname input','placeholder'),'House pick')
  await page.tap('#nickname button')
  await page.waitForSelector('.saved-place')
  assert.match(await page.innerText('.saved-place'),/Fleetwood Snack/)
  await page.tap('[data-action=level-2]')
  await serveShift(page)
  assert.equal(await page.inputValue('#nickname input'),'')
  await page.tap('#nickname button')
  await page.waitForSelector('.saved-place')
  assert.match(await page.innerText('.saved-place'),/Bread Zeppelin/)
  await page.tap('[data-action=level-3]')
  await serveShift(page)
  await page.fill('#nickname input','Bay Fan')
  await page.tap('#nickname button')
  await page.waitForSelector('.saved-place')
  assert.match(await page.innerText('.saved-place'),/Bay Fan/)
  const posts=await page.evaluate(()=>fake.posts)
  assert.equal(posts.filter(p=>p.path==='/api/player').length,1)
  assert.doesNotMatch(JSON.stringify(posts),/booty/i)
  assert.deepEqual(posts.filter(p=>p.path==='/api/score').map(p=>[p.data.name,!!p.data.housePick]),
    [[null,true],[null,true],[null,true],['Bay Fan',false]])
})

test('the Top 10 recovers from dropped reads, keeps known scores and retries on reconnect', async t=>{
  const page = await arcade(t)
  await page.evaluate(()=>{ fake.failures=['network'] })
  await page.tap('#scores')
  await page.waitForSelector('.score-row')
  assert.equal(await page.evaluate(()=>fake.reads),2)
  assert.equal(await page.locator('.score-row').count(),10)
  await page.evaluate(()=>{ fake.failures=[503,'invalid'] })
  await page.tap('[data-action=refresh-board]')
  const retry = page.getByRole('button',{name:'Try again'})
  await retry.waitFor()
  assert.equal(await page.locator('.score-row').count(),10)
  assert.match(await page.innerText('.board-status'),/Showing scores from/)
  await page.evaluate(()=>{ fake.full=false; dispatchEvent(new Event('online')) })
  await page.waitForSelector('.empty-board')
  assert.equal(await page.isVisible('.board-status'),false)
  await page.evaluate(()=>{ fake.failures=[503,503] })
  await page.tap('[data-action=board-2]')
  await retry.waitFor()
  assert.equal(await page.locator('.score-row,.empty-board').count(),0)
  assert.doesNotMatch(await page.innerText('#panel'),/offline/i)
  await retry.tap()
  await page.waitForSelector('.empty-board')
  assert.equal(await page.evaluate(()=>fake.reads),8)
  assert.deepEqual(await page.evaluate(()=>fake.posts),[])
})

test('Next shift prompts on a full Open Mic board, saves once, then remembers the player', async t=>{
  const page = await arcade(t)
  await page.tap('#start')
  await serveShift(page)
  assert.ok(await page.isVisible('.cutoff'))
  const score = await page.innerText('.total')
  await page.tap('[data-action=level-2]')
  assert.ok((await page.innerText('.join .eyebrow')).includes(score.split(' ')[0]))
  assert.match(await page.textContent('#headline'),/Before the next shift,\s*register your score!/)
  const consent = page.getByRole('checkbox',{name:'I’m cool with Goat Lips emailing me occasionally.'})
  assert.equal(await consent.isChecked(),true)
  assert.equal(await consent.getAttribute('required'),null)
  assert.equal(await page.locator('#entry-note,[aria-describedby=entry-note]').count(),0)
  assert.doesNotMatch(await page.innerText('#player-form'),/email your first score|from time to time/)
  assert.equal(await page.getByLabel('Email for your score receipt').count(),1)
  assert.equal(await page.textContent('#player-form button'),'Register my score')
  assert.equal(await page.innerText('.join-skip'),'Skip & play Pub Jam')
  await fillRegistration(page)
  await page.waitForSelector('.dish.suggest')
  assert.equal(await page.textContent('#level-title'),'Pub Jam')
  const posts = await page.evaluate(()=>fake.posts)
  assert.deepEqual(posts.map(x=>x.path),['/api/run','/api/player','/api/score','/api/run'])
  const form=posts[1].data, submission=posts[2].data
  assert.equal(form.emailUpdates,false)
  assert.equal(form.scoreEmailShown,true)
  assert.equal(form.visit,3)
  assert.equal(submission.name,'Bay Fan')
  assert.equal(submission.player,'fake-player')
  assert.equal(submission.ticket,form.ticket)
  assert.deepEqual(submission.moves,form.moves)
  assert.doesNotMatch(JSON.stringify(submission),/Private Guest|example@|0154/)
  await serveShift(page)
  assert.equal(await page.inputValue('#nickname input'),'Bay Fan')
  assert.doesNotMatch(await page.evaluate(()=>document.body.innerText+JSON.stringify(localStorage)),/Private Guest|example@|0154/)
  await page.tap('[data-action=level-3]')
  await page.waitForSelector('.dish.suggest')
  assert.equal(await page.textContent('#level-title'),'Headliner')
  assert.equal(await page.evaluate(()=>fake.posts.filter(p=>p.path==='/api/player').length),1)
})

test('players can close the prompt or go straight to Pub Jam with no registration', async t=>{
  const page = await arcade(t)
  await page.tap('#start')
  await serveShift(page)
  await page.tap('[data-action=level-2]')
  await page.tap('.dismiss')
  assert.ok(await page.isVisible('.results'))
  await page.tap('[data-action=level-2]')
  await page.tap('.join-skip')
  await page.waitForSelector('.dish.suggest')
  assert.equal(await page.textContent('#level-title'),'Pub Jam')
  assert.deepEqual(await page.evaluate(()=>fake.posts.map(x=>x.path)),['/api/run','/api/run'])
})

test('Next shift registration can finish while the standings are still loading', async t=>{
  const page = await arcade(t)
  await page.evaluate(()=>{ fake.failures=['hold'] })
  await page.tap('#start')
  await serveShift(page)
  assert.match(await page.innerText('#placement'),/Checking the Top 10/)
  await page.tap('[data-action=level-2]')
  await fillRegistration(page)
  await page.waitForSelector('.dish.suggest')
  await page.evaluate(()=>fake.release())
  assert.equal(await page.textContent('#level-title'),'Pub Jam')
  assert.equal(await page.locator('#player-form').count(),0)
  assert.deepEqual(await page.evaluate(()=>fake.posts.map(x=>x.path)),['/api/run','/api/player','/api/score','/api/run'])
})

test('a lost score reply allows a nickname retry without repeating contact registration', async t=>{
  const page = await arcade(t)
  await page.evaluate(()=>{ fake.dropScore=true })
  await page.tap('#start')
  await serveShift(page)
  await page.tap('[data-action=level-2]')
  await fillRegistration(page)
  await page.waitForSelector('#nickname .problem')
  assert.match(await page.innerText('#nickname .problem'),/details are already saved/)
  assert.equal(await page.inputValue('#nickname input'),'Bay Fan')
  assert.deepEqual(await page.evaluate(()=>fake.posts.map(x=>x.path)),['/api/run','/api/player','/api/score'])
  await page.tap('#nickname button')
  await page.waitForSelector('.dish.suggest')
  assert.equal(await page.textContent('#level-title'),'Pub Jam')
  assert.deepEqual(await page.evaluate(()=>fake.posts.map(x=>x.path)),
    ['/api/run','/api/player','/api/score','/api/score','/api/run'])
})

test('registering directly on results still shows the saved score and bypasses a second invitation', async t=>{
  const page = await arcade(t)
  await page.evaluate(()=>{ fake.full=false })
  await page.tap('#start')
  await serveShift(page)
  assert.equal(await page.textContent('[data-action=join-score]'),'Register my score')
  await page.tap('[data-action=join-score]')
  assert.equal(await page.textContent('#player-form button'),'Register my score')
  await fillRegistration(page)
  await page.waitForSelector('[data-action=share-score]')
  await page.tap('[data-action=level-2]')
  await page.waitForSelector('.dish.suggest')
  assert.equal(await page.textContent('#level-title'),'Pub Jam')
  assert.deepEqual(await page.evaluate(()=>fake.posts.map(x=>x.path)),['/api/run','/api/player','/api/score','/api/run'])
})
