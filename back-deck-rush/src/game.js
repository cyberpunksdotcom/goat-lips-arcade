/* Goat Lips • Back Deck Rush. Vanilla DOM presentation, no network or build required. */
(() => {
  'use strict'
  const byId = id => document.getElementById(id)
  const scene = byId('scene'), home = byId('home'), service = byId('service')
  const panel = byId('panel'), overlay = byId('overlay'), customers = byId('customers')
  const menu = byId('menu'), hint = byId('hint'), banner = byId('banner')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const sound = new GoatSound()
  // Row order in the illustrated 4 × 3 sheet. Names stay independent of
  // the five playable categories and the current keyboard positions.
  const artwork = [
    'Muffuletta', 'Club Sandwich', 'Cuban Sandwich', 'Italian Sub',
    'Cream Ale', 'Coffee Stout', 'Amber Ale', 'Domestic Beer',
    'Pretzel', 'Chips & Queso', 'House Burger', 'Pot Roast Plate',
  ]
  const dishName = i => shift.menu[i]
  const dishButton = item => menu.querySelector(`[data-item="${item}"]`)
  const keyFor = item => shift.tiles.indexOf(item) + 1
  const guests = GoatShift.guests
  const patienceHints = {
    happy: 'Plenty of time.',
    waiting: 'Getting impatient.',
    angry: 'About to walk out.',
  }
  const shifts = [
    { title: 'Open Mic', room: 'Covered deck', art: 'stage' },
    { title: 'Pub Jam', room: 'Pub room', art: 'pub' },
    { title: 'Headliner', room: 'Main stage', art: 'jam' },
    { title: 'Encore', room: 'Fire pit', art: 'night' },
  ].map((info, index) => {
    const { duration, thresholds, menuSize } = new GoatShift(index + 1)
    return { ...info, number: index + 1, duration, thresholds, menuSize }
  })
  const storageKey = 'goat-lips.back-deck-rush.v1'
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`
  // Use the same stage coordinates in the shift, its thumbnail, and the tour.
  const players = art => art === 'jam'
    ? '<span class="band" aria-hidden="true"><span class="guitarist"></span></span>' : ''
  const food = name => {
    const i = artwork.indexOf(name)
    return `<span class="food" data-food="${name}" aria-hidden="true" style="--col:${i % 4};--row:${Math.floor(i / 4)}"></span>`
  }
  const money = n => '$' + n.toLocaleString('en-US')
  const formatTime = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
  const display = (el, value) => { if (el.textContent !== value) el.textContent = value }
  const announce = text => display(byId('announce'), text)
  const countStars = (index, score) => shifts[index].duration
    ? shifts[index].thresholds.filter(target => score >= target).length : 0
  const symbols = (name, total, active) => Array.from({ length: total }, (_, i) =>
    `<span class="${i < active ? 'lit' : ''}">${icon(name)}</span>`).join('')
  const stars = n => `<span class="stars" role="img" aria-label="${n} of 3 stars">${symbols('star', 3, n)}</span>`
  const action = (id, title, shape = '', symbol = '') =>
    `<button type="button" class="key ${shape}" data-action="${id}">${symbol ? icon(symbol) : ''}${title}</button>`
  const profile = { best: [0, 0, 0, 0], picks: [], music: true, effects: true }
  const seats = []
  let shift = null, run = null, modal = '', ready = false, focusReturn = null
  let frame = 0, lastTime = 0, lastSecond = -1, lastStars = 0, bannerTimer = 0, hintTimer = 0
  let canStore = true
  const scoreboard = createGoatBoard({
    panel, dialog, close, action, icon, launch, showResults,
    chime: () => sound.fx('star', 3),
    cancelStart() {
      close()
      if (shift?.done) showResults()
      else if (shift) pause()
      else scoreboard.resetPlayer()
    },
  })

  // Only numeric records and audio switches are persisted. Browsers may disable file storage.
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (saved && Array.isArray(saved.best)) {
      profile.best = profile.best.map((_, index) => {
        const n = saved.best[index]
        return Number.isSafeInteger(n) && n >= 0 ? n : 0
      })
      if (Array.isArray(saved.picks)) {
        profile.picks = [...new Set(saved.picks.filter(i => Number.isInteger(i) && i >= 0 && i < 6))]
      }
      profile.music = saved.music !== false
      profile.effects = saved.effects !== false
    }
  } catch { /* A missing or invalid old score is a fresh game. */ }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(profile)) }
    catch { canStore = false }
  }
  function unlocked() {
    const index = profile.best.findIndex((n, i) => !countStars(i, n))
    return index < 0 ? 4 : index + 1
  }
  function applyAudio() {
    sound.setMusic(profile.music)
    sound.setSfx(profile.effects)
    const on = profile.music || profile.effects
    const btn = byId('sound-toggle')
    btn.innerHTML = icon(on ? 'sound' : 'mute')
    btn.ariaLabel = on ? 'Mute sound' : 'Turn on sound'
    btn.title = btn.ariaLabel + ' (M)'
    for (const name of ['music', 'effects']) {
      const button = panel.querySelector('[data-action="' + name + '"]')
      if (button) {
        button.setAttribute('aria-pressed', String(profile[name]))
        button.innerHTML = icon(profile[name] ? (name === 'music' ? 'double-note' : 'sound') : 'mute') +
          (name === 'music' ? 'Music ' : 'Effects ') + (profile[name] ? 'on' : 'off')
      }
    }
  }
  function audioSwitch(key) {
    if (key) profile[key] = !profile[key]
    else profile.effects = profile.music = !(profile.music || profile.effects)
    applyAudio()
    save()
    sound.fx('click')
  }
  function syncScreen() {
    const btn = byId('fullscreen')
    btn.hidden = !document.fullscreenEnabled
    btn.ariaLabel = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'
    btn.title = btn.ariaLabel + ' (F)'
    btn.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand')
  }
  async function fullScreen() {
    if (!document.fullscreenEnabled) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { byId('fullscreen').hidden = true }
  }

  function dialog(type, eyebrow, title, contents, closeLabel = 'Close') {
    if (!modal) focusReturn = document.activeElement
    modal = type
    panel.className = 'panel ' + type
    panel.innerHTML = `<button type="button" class="dismiss" data-action="back" aria-label="${closeLabel}">${icon('cross')}</button>
      <div class="eyebrow">${eyebrow}</div><h2 id="headline">${title}</h2>${contents}`
    overlay.hidden = false
    scene.inert = true
    panel.scrollTop = 0
    panel.focus({ preventScroll: true })
  }
  function close(restore = true) {
    overlay.hidden = true
    panel.className = 'panel'
    panel.replaceChildren()
    scene.inert = false
    modal = ''
    if (restore && focusReturn?.isConnected) focusReturn.focus({ preventScroll: true })
    focusReturn = null
  }
  function goHome(keepPlayer = false) {
    cancelAnimationFrame(frame)
    sound.stop()
    sound.setRush(false)
    clearFeedback()
    close(false)
    shift = run = null
    if (!keepPlayer) scoreboard.resetPlayer()
    ready = false
    service.hidden = true
    home.hidden = false
    byId('settings').hidden = false
    menu.replaceChildren()
    customers.replaceChildren()
    seats.length = 0
    byId('start').focus({ preventScroll: true })
  }
  function showHelp() {
    dialog('help', 'Goat Lips • Pensacola', 'How to play', `
      <ol class="lessons">
        <li><span class="example">${food('Muffuletta')}</span><p><strong>Match the order.</strong> Tap the pictures or press 1–5. Serve items in any order. The guest with the least time gets first dibs.</p></li>
        <li><span class="example">${food('Pretzel')}</span><p><strong>Watch the tiles.</strong> They shuffle after each completed order. A frown and a red timer mean the guest is about to leave.</p></li>
        <li><span class="example">${icon('time')}</span><p><strong>Beat the clock.</strong> A wrong pick costs $3 and takes 1.5 seconds off the most urgent order. Repeated mistakes cost more.</p></li>
        <li><span class="example">${icon('double-note')}</span><p><strong>Get the band going.</strong> Serve five guests in a row without a mistake for eight seconds of double tips.</p></li>
        <li><span class="example">${icon('star')}</span><p><strong>Earn a star.</strong> Hit the tip goal to open the next shift. In Encore, keep going until three guests leave.</p></li>
      </ol>
      <div class="actions">${action('start', 'Start shift', 'gold', 'play')}</div>`)
  }
  function showLog() {
    if (shift?.done) goHome(true)
    const entries = shifts.map(({ number, title, duration, room, art, thresholds }, i) => {
      const locked = number > unlocked(), best = profile.best[i]
      const meta = duration ? `${duration}s · ${money(thresholds[0])} goal` : 'Endless · 3 lives'
      const record = locked ? `${icon('lock')} Locked` : best > 0 ? 'Best ' + money(best) : 'Play ' + icon('play')
      return `<button type="button" class="entry" data-action="level-${number}" ${locked ? 'disabled' : ''}>
        <span class="postcard ${art}">${players(art)}</span>
        <span class="shift-name"><strong>${title}</strong><span>${room}</span><small>${meta}</small></span>
        <span class="record">${!locked && duration ? stars(countStars(i, best)) : ''}<span>${record}</span></span>
      </button>`
    }).join('')
    dialog('log', 'Copter Road • Pensacola', 'Choose a shift',
      `<div class="entries">${entries}</div><p class="footnote">${unlocked() < 4
        ? 'Earn one star to unlock the next shift.'
        : 'All shifts open. Aim for three stars on each timed shift.'}</p>
        ${canStore ? '' : '<p class="footnote">Scores last until you close this page.</p>'}`)
  }

  // The coordinates are percentages of a 16:9 painting. The pick keeps a generous tap target.
  const tourStops = [
    { scene: 'front', name: '2811 Copter Road', x: 49, y: 74, tilt: -24,
      copy: 'Look for the sax, the red guitar and the piano keys on the fence.', clue: 'Check the steps by the porch swing.' },
    { scene: 'pub', name: 'The pub room', x: 74, y: 82, tilt: 12,
      copy: 'Redneck Riviera brews go from the taps into mason jars.', clue: 'Look on the middle barstool.' },
    { scene: 'stage', name: 'The covered deck', x: 80, y: 52, tilt: 21,
      copy: 'Open mic stretches from the red congas to the old piano.', clue: 'Look just above the piano keys.' },
    { scene: 'deck', name: 'The yard', x: 34, y: 65, tilt: -18,
      copy: 'Grab a seat at a spool table under the oaks.', clue: 'Check the table under the cream umbrella.' },
    { scene: 'jam', name: 'The Blues Cats', x: 29.6, y: 75, tilt: -23,
      copy: 'Our goat takes his spot just to the right of the old stage post.', clue: 'Try the floor speaker beside the left post.' },
    { scene: 'night', name: 'Around the fire', x: 89, y: 63, tilt: 18,
      copy: 'One last song by the fire drum and the painted fence.', clue: 'Look for the spool under the red umbrella.' },
  ]
  let stop = 0, song = 0, listening = false
  function showTour(n = 0) {
    stop = (n + tourStops.length) % tourStops.length
    const view = tourStops[stop]
    const owned = profile.picks.includes(stop)
    const complete = profile.picks.length === tourStops.length
    const progress = tourStops.map((_, i) =>
      `<span class="${profile.picks.includes(i) ? 'found' : ''}">${icon('pick')}</span>`).join('')
    dialog('tour', 'Goat Lips · ' + (stop + 1) + ' of ' + tourStops.length, view.name, `
      <p class="tour-copy">${view.copy}</p>
      <div class="panorama ${view.scene}">
        ${players(view.scene)}
        ${owned ? '' : `<button type="button" class="lost-pick" data-action="collect"
          style="left:${view.x}%;top:${view.y}%;rotate:${view.tilt}deg" aria-label="Pick up the guitar pick">${icon('pick')}</button>`}
      </div>
      <div class="tour-nav">
        <button class="key square prev" type="button" aria-label="Previous scene" data-action="prev">${icon('play')}</button>
        <div class="collection" role="status">
          <span aria-label="${profile.picks.length} out of six guitar picks">${progress}</span>
          <p>${complete ? 'You found all six picks!' : owned ? 'Got it! Try another scene.' : 'Find the guitar pick.'}</p>
        </div>
        <button class="key square" type="button" aria-label="Next scene" data-action="next">${icon('play')}</button>
      </div>
      <div class="tour-footer">${complete ? action('jukebox', 'Play the jukebox', 'gold', 'double-note')
        : owned ? '<span>Collect all six to open the jukebox.</span>'
          : '<button type="button" data-action="clue" class="clue">Need a hint?</button><span>Six picks unlock the jukebox.</span>'}</div>`)
  }
  function collectPick() {
    if (profile.picks.includes(stop)) return
    profile.picks.push(stop)
    save()
    sound.fx(profile.picks.length === tourStops.length ? 'win' : 'star', profile.picks.length)
    showTour(stop)
    const next = profile.picks.length === tourStops.length ? 'jukebox' : 'next'
    panel.querySelector('[data-action="' + next + '"]').focus({ preventScroll: true })
  }
  function showJukebox() {
    dialog('jukebox', 'All six picks collected', 'House jukebox', `
      <div role="img" class="house-logo" aria-label="Goat Lips Chew and Brewhouse running goat logo"></div>
      <div class="track-list">${shifts.map(({ title, number }) =>
        action('track-' + number, title, 'track', 'play')).join('')}</div>
      <div class="bottom-pair">${action('return-tour', 'Back to the tour', 'plain', 'camera')}
        ${action('jam', 'Jam', 'plain', 'double-note')}</div>`)
    updateTracks()
  }
  function updateTracks() {
    panel.querySelectorAll('.track').forEach((button, i) => {
      const active = listening && song === i + 1
      button.classList.toggle('gold', active)
      button.setAttribute('aria-pressed', String(active))
      button.querySelector('use').setAttribute('href', active ? '#pause' : '#play')
    })
    const jam = panel.querySelector('[data-action=jam]')
    jam.disabled = !listening
    jam.setAttribute('aria-pressed', String(sound.rush))
    jam.innerHTML = icon('double-note') + (sound.rush ? 'Jam on' : 'Jam off')
  }
  function chooseTrack(n) {
    sound.unlock()
    if (song === n && listening) {
      sound.pause()
      listening = false
    } else {
      // Previewing a song is temporary. Restore the player's saved preference on exit.
      sound.setMusic(true)
      if (song === n) sound.resume()
      else {
        sound.stop()
        sound.play(n)
      }
      song = n
      listening = true
    }
    updateTracks()
  }
  function stopJukebox() {
    sound.stop()
    sound.setRush(false)
    sound.setMusic(profile.music)
    listening = false
    song = 0
  }


  function pause() {
    if (modal === 'jukebox' && listening) { sound.pause(); listening = false; updateTracks() }
    if (!shift || shift.done || modal) return
    cancelAnimationFrame(frame)
    sound.pause()
    const info = shifts[shift.level - 1]
    dialog('paused', info.title + ' · ' + info.room, 'On a break', `
      <div class="pause-tip">${shift.duration
        ? shift.thresholds.map(value => `<span>${icon('star')}${money(value)}</span>`).join('')
        : 'Three walkouts end the encore.'}</div>
      <div class="actions stacked">
        ${action('back', 'Resume', 'gold', 'play')}
        ${action('retry', 'Restart shift', '', 'restart')}
        ${action('home', 'Main menu', 'plain', 'home')}
      </div>
      <div class="audio-pair">${action('music', 'Music', 'plain')}${action('effects', 'Effects', 'plain')}</div>`, 'Resume')
    applyAudio()
  }
  function back() {
    if (scoreboard.back(modal)) return
    if (modal === 'jukebox') stopJukebox()
    if (modal === 'results') return goHome()
    if (modal === 'log') scoreboard.resetPlayer()
    if (modal !== 'paused') return close()
    close()
    sound.resume()
    if (!ready) beginClock()
  }
  function finish() {
    cancelAnimationFrame(frame)
    sound.stop()
    sound.setRush(false)
    const { tips, level } = shift
    run.record = tips > profile.best[level - 1]
    if (run.record) {
      profile.best[level - 1] = tips
      save()
    }
    sound.fx(shift.stars || !shift.duration ? 'win' : 'lose')
    scoreboard.completed(run)
    showResults()
  }
  function showResults() {
    const { stars: earned, tips, served, bestStreak, missed, level, duration, target } = shift
    const passed = earned > 0 || !duration
    const headline = !duration ? 'Last call!' : earned === 3 ? 'Standing ovation!' : passed ? 'Shift complete!' : 'Shift over'
    const subline = !duration ? 'Three walkouts · ' + formatTime(Math.floor(shift.elapsed)) + ' on the clock'
      : passed ? 'Up next · ' + shifts[level].title : money(target - tips) + ' more in tips for your first star'
    const next = passed && duration ? action('level-' + (level + 1), 'Next shift', 'gold', 'play') : ''
    dialog('results', shifts[level - 1].title + ' · ' + shifts[level - 1].room, headline, `
      <div class="result-top">${duration ? stars(earned) : icon('trophy')}</div>
      <div class="total">${money(tips)} <small>in tips</small></div>
      <p class="result-note">${run.record ? 'New best!' : 'Best ' + money(profile.best[level - 1])}</p>
      <div class="recap">
        <div><strong>${served}</strong>Served</div>
        <div><strong>${bestStreak}</strong>Best streak</div>
        <div><strong>${missed}</strong>Missed</div>
      </div>
      <section id="placement" aria-live="polite"></section>
      <p class="outro">${subline}</p>
      <div class="actions">${next}${action('retry', 'Replay', next ? '' : 'gold', 'restart')}</div>
      <div class="bottom-pair">${action('log', 'Shifts', 'plain', 'double-note')}${action('results-board', 'Top 10', 'plain', 'trophy')}${action('home', scoreboard.isMember() ? 'End session' : 'Main menu', 'plain', 'home')}</div>`, 'Main menu')
    scoreboard.renderPlacement()
  }

  function say(text, duration = 1300) {
    clearTimeout(bannerTimer)
    banner.hidden = false
    banner.textContent = text
    bannerTimer = setTimeout(() => { banner.hidden = true }, duration)
  }
  function clearFeedback() {
    clearTimeout(bannerTimer)
    clearTimeout(hintTimer)
    banner.hidden = hint.hidden = true
    byId('fx').replaceChildren()
    service.classList.remove('rush', 'cooldown', 'waiting')
  }

  // Particles and thrown dishes are transient. Removing them never changes the simulation.
  function fly(el, frames, duration, delay = 0) {
    const layer = byId('fx')
    layer.append(el)
    if (!el.animate || motion.matches) {
      el.style.opacity = '1'
      setTimeout(() => el.remove(), Math.min(duration, 520))
      return
    }
    const effect = el.animate(frames, { duration, delay, fill: 'both' })
    effect.onfinish = () => el.remove()
  }
  function center(el) {
    const rect = el.getBoundingClientRect()
    const layer = byId('fx').getBoundingClientRect()
    return { x: rect.left - layer.left + rect.width / 2, y: rect.top - layer.top + rect.height / 2 }
  }
  function toss(item, destination) {
    if (motion.matches || !destination) return
    // A finished order may already have rotated the menu. Throw the
    // picture the player actually picked, before re-dealing the counter.
    const source = dishButton(item).querySelector('.food')
    const from = center(source)
    const to = center(destination)
    const el = source.cloneNode()
    el.classList.add('tossed')
    el.style.left = from.x + 'px'
    el.style.top = from.y + 'px'
    // Sample a shallow parabola. Travel time stays short enough for a second tap.
    const frames = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11
      const x = (to.x - from.x) * t
      const y = (to.y - from.y) * t - 4 * t * (1 - t) * Math.min(125, innerHeight / 7)
      return { transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${(t - 0.5) * 29}deg)`,
        opacity: i === 11 ? 0 : 1 }
    })
    fly(el, frames, 240)
  }
  function popup(anchor, text, type, extra = '') {
    const { x, y } = center(anchor)
    const tag = document.createElement('div')
    tag.className = 'float-tag ' + type
    tag.style.left = x + 'px'
    tag.style.top = y + 'px'
    tag.innerHTML = text + (extra ? `<small>${extra}</small>` : '')
    fly(tag, [
      { transform: 'translate(-50%, 0)', opacity: 0 },
      { transform: 'translate(-50%, -50%)', opacity: 1, offset: .14 },
      { transform: 'translate(-50%, -90%)', opacity: 1, offset: .7 },
      { transform: 'translate(-50%, -130%)', opacity: 0 },
    ], type === 'wrong' ? 660 : 940, type === 'wrong' ? 0 : 110)
    if (type === 'wrong' || motion.matches) return
    for (let i = 0; i < 7; i++) {
      const particle = document.createElement('span')
      particle.className = 'particle'
      particle.innerHTML = icon(i % 2 ? 'spark' : 'note')
      particle.style.left = x + 'px'
      particle.style.top = y + 'px'
      const dx = (i % 2 ? 1 : -1) * (.035 + i * .009) * Math.min(innerWidth, innerHeight * 1.55)
      const height = innerHeight * (.085 + (i % 3) * .022)
      fly(particle, Array.from({ length: 11 }, (_, k) => {
        const t = k / 10
        return { transform: `translate(${dx * t}px, ${height * (3 * t * t - 3.3 * t)}px) rotate(${dx * t}deg)`,
          opacity: 1 - t ** 3 }
      }), 480 + i * 45, 70)
    }
  }
  function orderSummary() {
    return shift.slots.filter(Boolean).map(guest =>
      guests[guest.guest] + ' wants ' + guest.items.map(dishName).join(' and ')).join('. ')
  }

  // Numbers follow tile positions. Score replays use stable menu IDs.
  function renderMenu(shuffled = false) {
    const animate = shuffled && !motion.matches && !!menu.animate
    const previous = new Map()
    if (animate) {
      for (const button of menu.children) previous.set(+button.dataset.item, button.getBoundingClientRect())
    }
    const opener = ready ? shift.slots.find(Boolean).items[0] : -1
    shift.tiles.forEach((item, index) => {
      const button = menu.children[index]
      const name = dishName(item)
      if (button.dataset.name === name) return
      button.dataset.item = item
      button.dataset.name = name
      button.classList.toggle('suggest', item === opener)
      button.classList.remove('down')
      button.setAttribute('aria-label', `Serve ${name}, key ${index + 1}`)
      button.innerHTML = `<kbd>${index + 1}</kbd>${food(name)}<span class="dish-name">${name}</span>`
    })
    if (!animate) return
    for (const button of menu.children) {
      const origin = previous.get(+button.dataset.item)
      button.getAnimations().forEach(animation => {
        if (animation.id === 'deal') animation.cancel()
      })
      const here = button.getBoundingClientRect()
      button.animate([
        { translate: `${origin.x - here.x}px ${origin.y - here.y}px`, scale: .88 },
        { translate: '0 0', scale: 1 },
      ], { id: 'deal', duration: 165, easing: 'cubic-bezier(.2,.64,.3,1)' })
    }
  }
  // A departing portrait can finish walking behind the next guest. Move
  // just the picture out of play, never the order bubble or its timer.
  function walkOff(seat, event) {
    if (motion.matches || seat.id !== event.id) return
    const face = seat.portrait
    face.style.setProperty('--direction', seat.side || seat.facing)
    face.classList.add('walkoff', event.type === 'miss' ? 'stomp' : 'skip')
    if (!seat.side) face.classList.add('from-center')
    face.addEventListener('animationend', e => {
      if (e.animationName === 'walk-away') face.remove()
    })
    face.addEventListener('animationcancel', () => face.remove(), { once: true })
    seat.node.append(face)
  }
  function renderSeats() {
    for (let i = 0; i < 3; i++) {
      const order = shift.slots[i], seat = seats[i]
      if (seat.id !== order?.id) {
        seat.current?.remove()
        seat.id = order?.id
        seat.items = ''
        if (!order) continue
        const guest = document.createElement('div')
        guest.className = 'guest'
        // Face into the bar. The middle stool alternates each visit.
        // Only the gator's original portrait looks to the left.
        seat.facing = -seat.side || -seat.facing
        const facing = guests[order.guest] === 'Gator' ? -seat.facing : seat.facing
        guest.innerHTML = `<div class="bubble" role="img"><div class="order"></div>
          <div class="patience"><span></span></div></div>
          <div class="portrait" aria-hidden="true" data-sheet="${Math.floor(order.guest / 6)}"
            style="--col:${order.guest % 6};--facing:${facing}"></div>`
        seat.node.append(guest)
        seat.current = guest
        seat.portrait = guest.querySelector('.portrait')
        seat.bubble = guest.querySelector('.bubble')
        seat.order = guest.querySelector('.order')
        seat.gauge = guest.querySelector('.patience span')
      }
      const keys = order?.items.map(keyFor).join()
      if (order && seat.items !== keys) {
        seat.items = keys
        seat.order.innerHTML = order.items.map(item =>
          `<span class="request" data-need="${item}">${food(dishName(item))}<kbd>${keyFor(item)}</kbd></span>`).join('')
        seat.bubble.setAttribute('aria-label', guests[order.guest] + ' wants ' +
          order.items.map(dishName).join(', '))
      }
    }
  }
  function renderTime() {
    const seconds = shift.duration ? Math.ceil(shift.remaining) : Math.floor(shift.elapsed)
    if (lastSecond !== seconds) {
      display(byId('clock'), formatTime(seconds))
      byId('timer-panel').classList.toggle('urgent', !!shift.duration && seconds <= 8)
      if (shift.duration && seconds <= 6 && seconds > 0) sound.fx('tick', seconds)
      lastSecond = seconds
    }
    if (shift.rush > 0) {
      display(byId('rush-label'), '2× tips · ' + Math.ceil(shift.rush) + 's')
      byId('rush-time').style.setProperty('--bar', shift.rush / 8)
    }
    for (const [i, guest] of shift.slots.entries()) {
      if (!guest) continue
      const ratio = guest.patience / guest.maxPatience
      const seat = seats[i]
      seat.gauge.style.transform = 'scaleX(' + ratio.toFixed(3) + ')'
      const mood = ratio <= .28 ? 'angry' : ratio <= .6 ? 'waiting' : 'happy'
      if (seat.current.dataset.mood !== mood) {
        seat.current.dataset.mood = mood
        seat.bubble.setAttribute('aria-description', patienceHints[mood])
      }
    }
    service.classList.toggle('cooldown', shift.cooldown > 0)
  }
  function renderScore() {
    const isRush = shift.rush > 0
    display(byId('tips'), money(shift.tips))
    const goal = shift.thresholds[shift.stars]
    display(byId('goal'), !shift.duration ? 'Lives' : goal ? 'Goal ' + money(goal) : 'All stars')
    byId('stars').innerHTML = shift.duration ? stars(shift.stars) :
      `<span class="hearts" role="img" aria-label="${3 - shift.missed} lives left">${symbols('heart', 3, 3 - shift.missed)}</span>`
    byId('notes').hidden = isRush
    byId('rush-time').hidden = !isRush
    byId('notes').innerHTML = symbols('note', 5, shift.notes)
    byId('notes').ariaLabel = `${shift.notes} of 5 orders for double tips`
    service.classList.toggle('rush', isRush)
    if (!isRush) display(byId('rush-label'), 'Jam meter')
    const streak = byId('streak')
    streak.hidden = shift.streak < 3
    if (!streak.hidden) display(streak, shift.streak + ' in a row!')
    if (shift.stars > lastStars) {
      sound.fx('star', shift.stars)
      say(['', 'First star!', 'Two stars!', 'Three stars!'][shift.stars], 1250)
    }
    lastStars = shift.stars
  }

  function process(events) {
    let feedback = ''
    for (const event of events) {
      const seat = seats[event.slot]
      switch (event.type) {
        case 'pick':
          toss(event.item, seat.bubble)
          if (event.remaining) sound.fx('pick')
          break
        case 'serve':
          sound.fx('serve', event.streak)
          popup(seat.bubble, '+' + money(event.tip), 'tip', event.rush ? 'Double tips' : '')
          walkOff(seat, event)
          renderMenu(true)
          break
        case 'miss':
          sound.fx('miss')
          // A late frame can include both arrival and departure of an unseen guest.
          if (seat.id === event.id) popup(seat.bubble, shift.duration ? 'Missed!' : '−1 life', 'wrong')
          walkOff(seat, event)
          renderMenu()
          break
        case 'wrong':
          sound.fx('wrong')
          popup(dishButton(event.item), event.penalty ? '−' + money(event.penalty) : 'Oops!', 'wrong')
          feedback = 'Wrong pick. ' + money(event.penalty) + ' lost. '
          if (event.timePenalty && shift.slots[event.slot]) {
            popup(seat.bubble, '−' + event.timePenalty + 's', 'wrong')
            feedback += guests[shift.slots[event.slot].guest] + ' lost ' + event.timePenalty + ' seconds. '
          }
          break
        case 'rush':
          sound.setRush(true)
          sound.fx('rush')
          say('Band’s on! 2× tips', 1450)
          break
        case 'calm':
          sound.setRush(false)
          break
        case 'finish':
          renderSeats()
          renderTime()
          renderScore()
          finish()
          return
      }
    }
    if (events.length) {
      renderSeats()
      renderScore()
      announce(feedback + (orderSummary() || 'Counter clear. ' + money(shift.tips) + ' in tips.'))
    }
    renderTime()
  }
  function advance(now) {
    const dt = Math.max(0, (now - lastTime) / 1000)
    lastTime = Math.max(now, lastTime)
    process(run.advance(dt))
  }
  function step(now) {
    if (modal || !shift || shift.done || ready) return
    advance(now)
    if (!shift.done) frame = requestAnimationFrame(step)
  }
  function beginClock() {
    lastTime = performance.now()
    frame = requestAnimationFrame(step)
  }
  function prepare(level) {
    if (!shifts[level - 1] || level > unlocked()) return
    scoreboard.enter(level)
  }
  function launch(level, round) {
    cancelAnimationFrame(frame)
    close(false)
    clearFeedback()
    sound.stop()
    sound.setRush(false)
    shift = new GoatShift(level, round?.seed ?? Math.floor(Math.random() * 4294967296))
    run = new GoatRecords.RecordedShift(shift)
    run.ticket = round?.ticket
    run.thankYou = round?.thankYou === true
    ready = true
    lastStars = 0
    lastSecond = -1
    service.classList.add('waiting')
    service.hidden = false
    home.hidden = byId('settings').hidden = true
    const info = shifts[level - 1]
    const backdrop = service.querySelector('.scenery')
    backdrop.className = 'scenery ' + info.art
    backdrop.innerHTML = players(info.art)
    display(byId('level-title'), info.title)
    customers.replaceChildren()
    seats.length = 0
    const first = shift.slots.findIndex(Boolean)
    for (let slot = 0; slot < 3; slot++) {
      const seat = document.createElement('div')
      seat.className = 'seat'
      // Place the opening customer in the middle, regardless of the random seat ID.
      const place = (slot - first + 4) % 3
      seat.style.order = place
      customers.append(seat)
      seats.push({ node: seat, side: place - 1, facing: shift.seed & 1 ? -1 : 1 })
    }
    menu.style.setProperty('--count', shift.menuSize)
    menu.innerHTML = shift.tiles.map((_, i) =>
      `<button type="button" class="dish" aria-keyshortcuts="${i + 1}"></button>`).join('')
    renderMenu()
    hint.hidden = false
    hint.innerHTML = level === 1 ? 'Tap the matching dish to start' :
      level === 4 ? 'Three lives · Match a dish to start' : 'Match a dish to start'
    renderSeats()
    renderScore()
    renderTime()
    announce(info.title + '. ' + orderSummary() + '. ' + hint.textContent)
    sound.fx('start')
    menu.querySelector('.suggest').focus({ preventScroll: true })
  }
  function serve(item) {
    if (!shift || modal || shift.done || !dishButton(item)) return
    if (ready) {
      if (!shift.slots.some(order => order?.items.includes(item))) {
        hint.textContent = 'Look for the dish in the bubble'
        sound.fx('click')
        return
      }
      ready = false
      hint.hidden = true
      service.classList.remove('waiting')
      menu.querySelector('.suggest')?.classList.remove('suggest')
      sound.play(shift.level)
      beginClock()
    } else {
      // Resolve elapsed time before a tap so a frame boundary can't grant an extra order.
      advance(performance.now())
      if (shift.done || shift.cooldown > 0 || !shift.slots.some(Boolean)) return
    }
    const button = dishButton(item)
    button.classList.add('down')
    setTimeout(() => button.classList.remove('down'), 95)
    process(run.pick(item))
  }


  function handleAction(id) {
    if (id === 'music' || id === 'effects') return audioSwitch(id)
    if (id === 'collect') return collectPick()
    if (id.startsWith('track-')) return chooseTrack(Number(id.slice(6)))
    sound.fx('click')
    if (scoreboard.handle(id)) return
    if (id.startsWith('level-')) return prepare(Number(id.slice(6)))
    switch (id) {
      case 'tour': showTour(); break
      case 'clue': panel.querySelector('.collection p').textContent = tourStops[stop].clue; break
      case 'prev': showTour(stop - 1); break
      case 'next': showTour(stop + 1); break
      case 'jukebox': showJukebox(); break
      case 'jam': sound.setRush(!sound.rush); updateTracks(); break
      case 'return-tour': stopJukebox(); showTour(stop); break
      case 'home': goHome(); break
      case 'log': showLog(); break
      case 'back': back(); break
      case 'start': prepare(1); break
      case 'retry': prepare(shift.level); break
    }
  }
  const wakeSound = () => { if (profile.music || profile.effects) sound.unlock() }
  document.addEventListener('pointerdown', wakeSound, { capture: true, passive: true })
  byId('start').addEventListener('click', () => prepare(1))
  byId('tour').addEventListener('click', () => handleAction('tour'))
  byId('scores').addEventListener('click', () => { sound.fx('click'); scoreboard.displayBoard() })
  byId('log').addEventListener('click', () => handleAction('log'))
  byId('help').addEventListener('click', () => { sound.fx('click'); showHelp() })
  byId('pause-game').addEventListener('click', pause)
  byId('sound-toggle').addEventListener('click', () => { sound.unlock(); audioSwitch() })
  byId('fullscreen').addEventListener('click', fullScreen)
  menu.addEventListener('click', e => {
    const button = e.target.closest('[data-item]')
    if (button) serve(Number(button.dataset.item))
  })
  customers.addEventListener('click', e => {
    if (!e.target.closest('.guest') || modal) return
    hint.hidden = false
    hint.textContent = 'Tap the matching dish on the counter'
    clearTimeout(hintTimer)
    if (!ready) hintTimer = setTimeout(() => { hint.hidden = true }, 1350)
  })
  overlay.addEventListener('click', e => {
    const button = e.target.closest('[data-action]')
    if (button) handleAction(button.dataset.action)
    else if (e.target === overlay && modal !== 'results') back()
  })
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return
    const key = e.key.toLowerCase()
    if (e.target.matches?.('input, select, textarea') && key !== 'escape' && key !== 'tab') return
    if (e.repeat && (key === ' ' || key === 'enter' || /^[1-5mpf]$/.test(key))) {
      e.preventDefault()
      return
    }
    wakeSound()
    if (key === 'm') {
      if (modal === 'jukebox' && song) chooseTrack(song)
      else { sound.unlock(); audioSwitch() }
      return
    }
    if (key === 'f') { fullScreen(); return }
    if (modal) {
      if (modal === 'tour' && ['arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault()
        handleAction(key === 'arrowleft' ? 'prev' : 'next')
      } else if (key === 'escape' || (key === 'p' && modal === 'paused')) {
        e.preventDefault()
        back()
      } else if (key === 'tab') {
        const targets = Array.from(panel.querySelectorAll('button, input, select, a[href]'))
          .filter(target => !target.disabled && target.getClientRects().length)
        const first = targets[0], last = targets[targets.length - 1]
        if (e.shiftKey && [first, panel].includes(document.activeElement)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      } else if (key === 'enter' && document.activeElement === panel) {
        e.preventDefault()
        panel.querySelector('.gold, .entry:enabled')?.click()
      }
      return
    }
    if (shift) {
      if (key === 'escape' || key === 'p') { e.preventDefault(); pause() }
      else if (/^[1-5]$/.test(key)) { e.preventDefault(); serve(shift.tiles[Number(key) - 1]) }
    } else if (key === 'enter' && !e.target.closest('button')) {
      e.preventDefault()
      prepare(1)
    }
  })
  document.addEventListener('fullscreenchange', syncScreen)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', pause)
  window.addEventListener('pagehide', pause)
  applyAudio()
  syncScreen()

  // Warm light points follow the painted strand across the oak.
  const lamps = [[17.5, 27.4], [22.5, 29.5], [26.1, 30.5], [32.9, 30.5], [40.9, 28.9],
    [46.6, 27.1], [51.6, 24.1], [58.7, 19.2], [63.5, 15.6], [68.7, 11.4]]
  byId('twinkles').innerHTML = lamps.map(([x, y], i) =>
    `<i style="left:${x}%;top:${y}%;animation-delay:${-.71 * i}s"></i>`).join('')
})()
