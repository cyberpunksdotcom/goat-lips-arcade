/* Scoreboards and optional player registration. Opening the HTML file never
   sends requests or asks for personal information. The game server opts in. */
;(function (root) {
  'use strict'
  const { money, shifts, visits, shirtSizes, rank, limit, registration, checkAlias } = GoatRecords
  const config = document.getElementById('house-settings')
  const house = config && JSON.parse(config.textContent)
  const storageKey = 'goat-lips.top-ten.v1'
  const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
  const boardTitle = level => shifts[level - 1] + ' · Top 10'
  const example = { goal: 600, level: 1, prize: '' }
  const clubActive = c => c?.id === GoatRecords.club.id && !c.closed
  function clubOffer(c, level, tips) {
    if (!clubActive(c)) return ''
    if (level !== c.level) return 'Play Encore to join the 600 Club. Earn $600 for 20% off the limited-edition shirt.'
    if (tips >= c.goal) return 'You hit $600 on Encore! Register for 20% off the limited-edition 600 Club shirt.'
    return 'Join the 600 Club! Earn $600 on Encore for 20% off the limited-edition shirt.'
  }
  function clubRules(c) {
    const first = c.winner ? esc(c.winner.name) + ' won the first-to-$600 tee.' : 'First to $600 wins a free T-shirt.'
    const time = c.closesAt ? ' Closes ' + new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',
      month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(c.closesAt) + '.' : ''
    return `<b>Join the 600 Club</b><small>Goat Lips Arcade · Encore only</small>
      ${first} Earn $600+ for 20% off the limited-edition 600 Club tee.
      Top score at close wins a high-score tee and bragging rights!${time}`
  }
  let deviceRows = []
  let canSave = true

  // Preserve other country codes and keep the caret next to the same digit
  // when formatting a pasted number or an edit in the middle of the field.
  function formatPhone(input) {
    const raw = input.value
    if (!/^\+?[\d ().-]*$/.test(raw)) return
    const digits = raw.replace(/\D/g, '')
    const country = raw.startsWith('+1') || (digits.length === 11 && digits.startsWith('1'))
    if ((raw.startsWith('+') && !country) || digits.length > (country ? 11 : 10)) return
    const local = digits.slice(country ? 1 : 0)
    let formatted = country ? '+1' : ''
    if (local) formatted += (country ? ' (' : '(') + local.slice(0, 3)
    if (local.length >= 3) formatted += ')'
    if (local.length > 3) formatted += ' ' + local.slice(3, 6)
    if (local.length > 6) formatted += '-' + local.slice(6)
    if (raw === formatted) return
    const cursor = raw.slice(0, input.selectionStart).replace(/\D/g, '').length
    input.value = formatted
    if (cursor < digits.length) {
      let i = 0, count = 0
      while (count < cursor && i < formatted.length) if (/\d/.test(formatted[i++])) count++
      input.setSelectionRange(i, i)
    }
  }

  function localHouseName() {
    const used = new Set(deviceRows.map(row => row.name.toLowerCase()))
    const fresh = GoatRecords.houseNames.filter(name => !used.has(name.toLowerCase()))
    const pool = fresh.length ? fresh : GoatRecords.houseNames
    return pool[Math.floor(Math.random() * pool.length)]
  }
  function localTop(level) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      if (Array.isArray(saved) && canSave) {
        deviceRows = saved.filter(row =>
          row && GoatRecords.validLevel(row.level) && Number.isSafeInteger(row.tips) && row.tips > 0 &&
          typeof row.name === 'string' && !checkAlias(row.name).error &&
          Number.isSafeInteger(row.served) && Number.isSafeInteger(row.streak) &&
          Number.isInteger(row.place) && row.place > 0 && row.place <= limit && typeof row.id === 'string')
        // Upgrade older device scores once, without deleting their points.
        let changed = false
        for (const row of deviceRows) {
          const { name } = checkAlias(row.name)
          if (name === row.name) continue
          row.name = name ?? localHouseName()
          changed = true
        }
        if (changed) localStorage.setItem(storageKey, JSON.stringify(deviceRows))
      }
    } catch { canSave = false }
    return deviceRows.filter(row => row.level === level).sort((a,b) => b.tips - a.tips).slice(0,limit)
  }
  function localSubmit(name, shift) {
    const { level, tips, served, bestStreak: streak } = shift
    const rows = localTop(level)
    const place = rank(rows, tips)
    if (!place) return { rows, entry: null }
    if (name === null) name = localHouseName()
    const entry = { level, tips, served, streak, place, name, id: Date.now().toString(36) + Math.random().toString(36).slice(2) }
    rows.splice(place - 1, 0, entry)
    rows.length = Math.min(limit, rows.length)
    deviceRows = deviceRows.filter(row => row.level !== level).concat(rows)
    try { localStorage.setItem(storageKey, JSON.stringify(deviceRows)) } catch { canSave = false }
    return { entry, rows }
  }

  async function api(path, body) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 7000)
    try {
      const response = await fetch('/api/' + path, {
        signal: controller.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        ...(body ? { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) } : {}),
      })
      const data = await response.json()
      if (!response.ok) throw Object.assign(new Error(data.error || 'Try again shortly.'), { status:response.status })
      return data
    } catch (err) {
      if (err.status) throw err
      throw new Error('The house board is offline. Please try again.')
    } finally { clearTimeout(timer) }
  }

  function challengeLine(challenge) {
    if (clubActive(challenge)) return clubRules(challenge)
    if (challenge?.id === GoatRecords.club.id && challenge.closed) {
      return challenge.champion ? `600 Club closed. ${esc(challenge.champion.name)} won the high-score shirt with ${money(challenge.champion.tips)} on Encore!` : 'The 600 Club contest has closed.'
    }
    const { goal, level, prize, winner } = challenge || example
    const target = money(goal) + ' on ' + shifts[level-1]
    if (winner) return `${esc(winner.name)} reached ${target} first. Beat the record for a shout-out!`
    return prize ? `Save the first ${money(goal)}+ ${shifts[level-1]} score to win ${esc(prize)}!`
      : `Practice challenge · ${target}`
  }
  function scoreText(entry) {
    if (entry.place > limit) return `${entry.name} earned ${money(entry.tips)} on Encore and joined the 600 Club at Goat Lips Arcade! Can you beat it?`
    return `${entry.name} made the ${shifts[entry.level-1]} Top 10 in Goat Lips Back Deck Rush with ${money(entry.tips)} in tips! Can you beat it?`
  }

  // The portable edition embeds each image once. Reuse the loaded game artwork.
  async function offlinePicture(entry) {
    const canvas = document.createElement('canvas')
    const deck = new Image()
    // Read the wide yard painting directly from .deck, even when the home
    // screen uses a different composition for a portrait phone.
    deck.className = 'deck'
    deck.hidden = true
    document.body.append(deck)
    deck.src = getComputedStyle(deck).backgroundImage.slice(5, -2)
    deck.remove()
    const host = document.querySelector('.host img'), logo = document.querySelector('#brand img')
    const title = shifts[entry.level - 1]
    const asBlob = canvas => new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Image unavailable.')), 'image/png'))
    try {
      await Promise.all([deck.decode(), host.decode(), logo.decode(), document.fonts.ready])
      return await asBlob(drawGoatCard(canvas, { deck, logo, host }, entry, title))
    } catch {
      // Some browsers restrict exporting images loaded from adjacent file:// paths.
      return asBlob(drawGoatCard(document.createElement('canvas'), {}, entry, title))
    }
  }

  root.createGoatBoard = function createGoatBoard({ panel, dialog, close, action, icon, launch, showResults, cancelStart, chime }) {
    let session = null, guest = false, final = null, pendingStart = 0, signup = null
    let currentLevel = 1, fromResults = false, refreshTimer = 0, deviceBoard = false
    let playerCard = null, pictureUrl = '', pictureFile = null, previousBoard = 0
    let scoreLink = ''
    let challenge = house?.challenge || example
    const find = selector => panel.querySelector(selector)
    // Keep only public standings in memory. A stale snapshot can be displayed
    // while reconnecting, but never determines whether a score can be saved.
    const lastBoards = new Map()

    function resetPlayer() {
      session = null
      guest = false
      final = null
      signup = null
      pendingStart++
    }
    function enter(level) {
      if (!house) return launch(level)
      if (session && session.expires < Date.now()) session = null
      // Only intercept the Open Mic results button, never a room chosen
      // from Shifts, a replay, a practice game, or a later transition.
      if (level === 2 && house.verifiedJoin && panel.classList.contains('results') &&
          final?.run.ticket && final.run.shift.level === 1 && final.run.shift.stars > 0 &&
          !session && !guest && !final.entry) return register(1, true, level)
      if (!session && !guest && !house.quickStart) return register(level)
      begin(level)
    }
    async function begin(level) {
      const version = ++pendingStart
      dialog('connecting', shifts[level - 1], 'Setting the stage', '<p class="footnote" role="status">Checking the house board…</p>')
      try {
        const next = await api('run', { level })
        if (version !== pendingStart || !panel.classList.contains('connecting')) return
        if (session) session.expires = Date.now() + 30 * 60000
        launch(level, next)
      } catch {
        if (version !== pendingStart || !panel.classList.contains('connecting')) return
        dialog('connecting', 'Connection lost', 'House board offline', `<p class="footnote">Practice scores stay on this device.</p>
          <div class="actions">${action('reconnect-' + level,'Try again','gold')}${action('solo-' + level,'Practice')}</div>`)
      }
    }
    // After a house pick, leaving the field blank draws a new name for the
    // next score. The player can still enter a regular nickname at any time.
    function nicknameField(name, placeholder = 'Public nickname') {
      const automatic = name === null
      return `<input name="nickname" autocomplete="off" maxlength="16" autocorrect="off"
        aria-label="${automatic ? 'Public nickname (leave blank for a house pick)' : 'Public nickname'}"
        placeholder="${automatic ? 'House pick' : placeholder}" value="${esc(name ?? '')}" ${automatic ? '' : 'required'}>`
    }
    function readNickname(form) {
      const field = form.elements.nickname
      return !field.required && !field.value.trim() ? { name:null } : checkAlias(field.value)
    }
    function register(level, completed = false, next = 0) {
      const scoreEmailShown = completed && final?.run.thankYou === true
      signup = { level, completed, scoreEmailShown, next }
      const offer = house.shirtOffer && clubActive(challenge)
      const combined = completed && house.verifiedJoin
      const heading = completed ? shifts[level-1] + ' · ' + money(final.run.shift.tips) + ' in tips' : 'Goat Lips • Pensacola'
      const title = next ? '<span class="next-invite">Before the next shift,</span> register your score!' :
        completed ? 'Register your score' : 'Join the game'
      const submit = combined ? 'Register my score' : completed ? 'Continue to my score' : 'Join & play'
      const skip = next ? 'Skip & play Pub Jam' : completed ? 'Back to results' : 'Play as a guest'
      dialog('join', heading, title, `
        <p class="challenge${offer ? ' tee-offer' : ''}">${icon(offer ? 'tee' : 'trophy')}<span>${challengeLine(challenge)}</span></p>
        <form id="player-form" autocomplete="on">
          ${combined ? `<label>Public nickname${nicknameField(final.name, 'Nickname')}</label>` : ''}
          <label>${combined ? 'Name (private)' : 'Name'}<input name="name" autocomplete="name" placeholder="Your name" maxlength="90" required></label>
          <label>${scoreEmailShown ? 'Email for your score receipt' : 'Email'}<input name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required></label>
          <label>Phone<input name="phone" type="tel" autocomplete="tel" placeholder="(850) 555-0123" maxlength="26" required></label>
          <label>How well do you know Goat Lips?
            <select name="visit" required><option value="">Choose one</option>
              ${visits.map((str,i) => `<option value="${i}">${esc(str)}</option>`).join('')}
            </select>
          </label>
          ${offer ? `<label>What size shirt do you wear?
            <select name="shirtSize"><option value="">Choose a size (optional)</option>
              ${shirtSizes.map(size => `<option>${esc(size)}</option>`).join('')}
            </select>
          </label>` : ''}
          <label class="permission"><input type="checkbox" name="emailUpdates" checked><span>I’m cool with Goat Lips emailing me occasionally.</span></label>
          <p class="problem" role="alert" hidden></p>
          <div class="actions"><button type="submit" class="key gold">${submit}</button></div>
        </form>
        <button class="clue join-skip" type="button" data-action="guest">${skip}</button>`, completed ? 'Back to results' : 'Close')
      if (challenge.prize && !completed && !challenge.winner) {
        const notice = find('.challenge span')
        readBoard(challenge.level, true).then(() => {
          if (notice.isConnected) notice.innerHTML = challengeLine(challenge)
        }).catch(() => {
          if (notice.isConnected) notice.textContent = 'Waiting for the current challenge.'
        })
      }
    }
    function problem(form, error) {
      const alert = form.querySelector('.problem')
      alert.hidden = false
      alert.textContent = error
    }
    async function join(form) {
      const data = Object.fromEntries(new FormData(form))
      const combined = signup.completed && house.verifiedJoin
      if (combined) {
        const { name, error } = readNickname(form)
        if (error) return problem(form, error)
        final.name = name
        delete data.nickname
      }
      data.visit = data.visit === '' ? -1 : Number(data.visit)
      data.notice = GoatRecords.registrationNotice
      data.emailUpdates = form.elements.emailUpdates.checked
      data.scoreEmailShown = signup.scoreEmailShown
      const { error } = registration(data)
      if (error) return problem(form, error)
      if (combined) {
        const { ticket, moves, ticks } = final.run
        Object.assign(data, { ticket, moves, ticks })
      }
      const save = form.querySelector('button')
      if (save.disabled) return
      save.disabled = true
      find('.join-skip').disabled = true
      find('.dismiss').disabled = true
      form.querySelector('.problem').hidden = true
      const buttonText = save.textContent
      save.textContent = 'Registering…'
      try {
        const reply = await api('player', data)
        if (!form.isConnected) return
        session = { player: reply.player, expires: Date.now() + 30 * 60000 }
        guest = false
        form.reset()
        if (!signup.completed) return begin(signup.level)
        if (!combined) return showResults()
        // Saving from Next shift works even if the public standings have
        // not arrived. A lost score reply only needs a nickname retry.
        final.registered = true
        final.nextOnSave = signup.next
        save.textContent = 'Saving score…'
        await saveScore(final)
        if (!form.isConnected) return
        if (final.entry) chime()
        if (signup.next && final.entry) return begin(signup.next)
        showResults()
        find('[data-action=share-score]')?.focus({ preventScroll:true })
      } catch (err) {
        if (!form.isConnected) return
        if (combined && final.registered) {
          if (err.status === 401) session = null
          showResults()
          const nickname = find('#nickname')
          if (nickname) problem(nickname, err.message + ' Your contact details are already saved.')
          return
        }
        problem(form, err.message)
        save.disabled = false
        find('.join-skip').disabled = false
        find('.dismiss').disabled = false
        save.textContent = buttonText
      }
    }

    async function readBoard(level, shared, container) {
      if (!shared) return localTop(level)
      const previous = lastBoards.get(level)
      // Retry a dropped read once. Never replay a registration or a score.
      for (let attempt = 0; ; attempt++) {
        try {
          const data = await api('board/' + level)
          if (!Array.isArray(data.rows) || !data.challenge) throw new Error('Incomplete leaderboard')
          if (container && !container.isConnected) return
          // A score saved or a newer read completed while this request was in flight.
          if (lastBoards.get(level) !== previous) return lastBoards.get(level).rows
          challenge = data.challenge
          lastBoards.set(level, { rows:data.rows, at:Date.now() })
          return data.rows
        } catch (err) {
          if (attempt || (err.status && err.status < 500 && err.status !== 408)) {
            throw new Error('Couldn’t check the Top 10. Please try again.')
          }
          if (container?.isConnected) boardStatus('Reconnecting…')
          await new Promise(resolve => setTimeout(resolve, 450))
          if (container && !container.isConnected) return
        }
      }
    }

    function displayBoard(level = 1, results = false, device = false) {
      clearTimeout(refreshTimer)
      fromResults = results
      currentLevel = level
      deviceBoard = device || (fromResults && !final?.run.ticket)
      const shared = !!house && !deviceBoard
      const switchable = house?.deviceScores && !results && (device || shifts.some((_,i) => localTop(i + 1).length))
      const scope = shared ? 'House leaderboard' : (canSave ? 'On this device' : 'This session only')
      dialog('board', scope, 'Top 10', `
        <div class="board-tabs" role="group" aria-label="Choose shift">${shifts.map((title,i) =>
          `<button type="button" data-action="board-${i+1}" aria-pressed="${level===i+1}">${title}</button>`).join('')}</div>
        <div class="ranks" aria-live="polite"><p class="footnote">Checking scores…</p></div>
        <p class="board-status" role="status" hidden></p>
        <div class="board-base"></div>
        <div class="bottom-pair">
          ${switchable ? action('switch-board',shared ? 'This device' : 'House scores','plain','trophy')
            : action('refresh-board','<span>Refresh</span>','plain','restart')}
          ${action('back', fromResults ? 'Results' : 'Main menu','plain',fromResults ? 'trophy' : 'home')}
        </div>`)
      const container = find('.ranks')
      const saved = shared && lastBoards.get(level)
      if (saved) {
        drawRows(container, level, shared, saved.rows)
        boardStatus('Updating scores…')
      }
      updateBoard(container, level, shared)
    }
    function boardStatus(message, retry = false) {
      const line = find('.board-status')
      line.hidden = !message
      line.textContent = message
      const refresh = find('[data-action=refresh-board] span')
      if (refresh) refresh.textContent = retry ? 'Try again' : 'Refresh'
      else if (retry) line.insertAdjacentHTML('beforeend',
        ' <button class="clue" type="button" data-action="retry-board">Try again</button>')
    }
    function retryBoard() {
      const container = find('.ranks')
      if (!container || deviceBoard || !house || container.updating) return
      clearTimeout(refreshTimer)
      boardStatus('Reconnecting…')
      updateBoard(container, currentLevel, true)
    }
    window.addEventListener('online', retryBoard)
    async function updateBoard(container, level, shared) {
      if (!container.isConnected || container.updating) return
      container.updating = true
      try {
        const rows = await readBoard(level, shared, container)
        if (!container.isConnected) return
        boardStatus('')
        drawRows(container, level, shared, rows)
      } catch {
        if (!container.isConnected) return
        const saved = lastBoards.get(level)
        if (!container.rows) container.replaceChildren()
        const when = saved && new Date(saved.at).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' })
        boardStatus(when ? 'Showing scores from ' + when + '. Reconnecting…'
          : 'Couldn’t load these scores. We’ll retry automatically.', true)
      } finally {
        container.updating = false
        if (shared && container.isConnected) {
          refreshTimer = setTimeout(() => updateBoard(container, level, shared), 15000)
        }
      }
    }
    function drawRows(container, level, shared, rows) {
      const active = shared ? challenge : example
      const message = challengeLine(active)
      // Leave the current list intact if nothing changed. This keeps a
      // focused button and the viewer's scroll position stable on refresh.
      if (message === container.message && JSON.stringify(rows) === JSON.stringify(container.rows)) return
      const oldIndex = Array.from(container.querySelectorAll('button')).indexOf(document.activeElement)
      const oldId = container.rows?.[oldIndex]?.id
      container.innerHTML = rows.length ? `<ol class="score-list">${rows.map((entry,i) => `
        <li><button type="button" class="score-row ${final?.entry?.id === entry.id ? 'mine' : ''}"
          data-action="open-card-${i}" aria-label="${esc(entry.name)}, number ${i+1}, ${money(entry.tips)}. View scorecard">
          <span class="rank-number">${i === 0 ? icon('trophy') : i+1}</span><span class="alias">${esc(entry.name)}</span>
          <span class="served">${entry.served} served</span><strong>${money(entry.tips)}</strong>
        </button></li>`).join('')}</ol>`
        : `<div class="empty-board">${icon('trophy')}<strong>First spot’s open!</strong><p>Finish ${shifts[level-1]} and save your score.</p></div>`
      container.rows = rows
      container.message = message
      find('.board-base').innerHTML = `<p class="challenge"><span>${message}
        ${clubActive(active) ? '<a class="club-shop" href="https://shop.goatlips.com/" target="_blank" rel="noopener noreferrer">See the 600 Club tee ↗</a>' : ''}</span></p>`
      if (oldId) {
        const index = rows.findIndex(row => row.id === oldId)
        const button = container.querySelectorAll('button')[index] || find('.board-tabs [aria-pressed=true]')
        button.focus({ preventScroll:true })
      }
      if (!canSave && !shared) panel.querySelector('.eyebrow').textContent = 'This session only'
    }

    function completed(run) {
      final = { run, rows:null, entry:null, loading:false, error:'', name:session?.alias === undefined ? '' : session.alias,
        saving:false, registered:false, nextOnSave:0, clubCode:'' }
    }
    async function checkPosition() {
      const result = final
      if (!result || result.loading) return
      result.loading = true
      try {
        const rows = await readBoard(result.run.shift.level, !!result.run.ticket)
        if (result.entry || result.registered) return
        result.rows = rows
        result.error = ''
      } catch (err) {
        if (!result.registered) result.error = err.message
      } finally { result.loading = false }
      if (result === final && !result.registered) renderPlacement()
    }
    function renderPlacement() {
      const block = find('#placement')
      if (!block || !final) return
      const { run, rows, entry, error, name } = final
      const { level, tips } = run.shift
      const shared = !!run.ticket
      if (tips <= 0) { block.hidden = true; return }
      if (entry) {
        if (entry.distinction === 'private') {
          block.innerHTML = '<div class="saved-place"><strong>Score saved privately</strong><p>Ready for Pub Jam!</p></div>'
          return
        }
        const result = entry.distinction === 'prize' ? 'You won ' + esc(challenge.prize) + '!'
          : final.clubCode ? 'Welcome to the 600 Club!' : entry.distinction === 'record' ? 'New record!' : 'You made the Top 10!'
        block.innerHTML = `<div class="saved-place"><strong>${result}</strong>
          <p>#${entry.place} · ${esc(entry.name)} · ${shared ? shifts[level-1] : canSave ? 'On this device' : 'This session'}</p></div>
          ${final.clubCode ? `<div class="club-pass"><p>20% off the limited-edition 600 Club shirt. Keep this code and use your registration email.</p>
            <button type="button" class="clue" data-action="copy-club">${esc(final.clubCode)}</button>
            <small role="status">Tap to copy your private code</small>
            <a class="club-shop" href="https://shop.goatlips.com/#club=${encodeURIComponent(final.clubCode)}" target="_blank" rel="noopener noreferrer">See the 600 Club tee ↗</a></div>` : ''}
          ${action('share-score','Share on Facebook','facebook','facebook')}`
        return
      }
      if (error && !final.registered) {
        block.innerHTML = `<p class="problem">${esc(error)}</p><button class="clue" type="button" data-action="check-score">Try again</button>`
        return
      }
      if (!rows && !final.registered) {
        block.textContent = 'Checking the Top 10…'
        checkPosition()
        return
      }
      const place = rows && rank(rows, tips)
      const qualifies = shared && clubActive(challenge) && level === challenge.level && tips >= challenge.goal
      if (!place && !qualifies && !final.registered) {
        block.innerHTML = `<p class="cutoff">${money(rows[limit - 1].tips + 1)} would make the ${shifts[level-1]} Top 10.</p>`
        return
      }
      const badge = place ? `<strong>${icon('trophy')} #${place} · ${shared ? boardTitle(level) : 'Top 10 on this device'}</strong>`
        : qualifies ? `<strong>${icon('tee')} 600 Club · Encore</strong>` : '<strong>Save your score</strong>'
      if (shared && (!session || session.expires < Date.now())) {
        const offer = house.shirtOffer && clubOffer(challenge, level, tips)
        block.innerHTML = badge + (offer ? `<p class="prize-callout">${offer}</p>` : '') +
          action('join-score',qualifies ? 'Join the 600 Club' : 'Register my score',offer ? 'gold' : 'plain')
        return
      }
      block.innerHTML = badge + (qualifies ? `<p class="prize-callout">${clubOffer(challenge,level,tips)}</p>` : '') + `
        <form id="nickname">
          <div class="name-entry">
            ${nicknameField(name)}
            <button type="submit" class="key">${qualifies ? 'Join' : 'Save'}</button>
          </div>
          <p class="problem" role="alert" hidden></p>
        </form>`
    }
    async function saveScore(result) {
      const { ticket, moves, ticks, shift } = result.run
      const name = result.name
      const reply = ticket ? await api('score', { ticket, moves, ticks, player:session?.player, name,
        ...(name === null ? { housePick:true } : {}) })
        : localSubmit(name, shift)
      if (result !== final) return
      if (reply.challenge) challenge = reply.challenge
      result.clubCode = reply.clubCode || ''
      result.entry = reply.entry
      result.rows = reply.rows
      result.error = ''
      result.registered = false
      if (reply.entry) {
        result.name = reply.entry.name
        if (session) session.alias = name === reply.entry.name ? name : null
      }
      if (ticket) lastBoards.set(shift.level, { rows:reply.rows, at:Date.now() })
    }
    async function submitName(form) {
      const result = final
      if (!result || result.entry || result.saving) return
      const { name, error } = readNickname(form)
      if (error) return problem(form, error)
      result.name = name
      result.saving = true
      form.querySelector('button').disabled = true
      try {
        await saveScore(result)
        if (result !== final) return
        if (result.entry && form.isConnected) {
          chime()
          if (result.nextOnSave) return begin(result.nextOnSave)
        }
        renderPlacement()
        find('[data-action=share-score]')?.focus({ preventScroll:true })
      } catch (err) {
        if (err.status === 401) { session = null; renderPlacement() }
        else problem(form, err.message)
      } finally {
        result.saving = false
        form.querySelector('button').disabled = false
      }
    }

    function clearPicture() {
      if (pictureUrl) URL.revokeObjectURL(pictureUrl)
      pictureUrl = ''
      pictureFile = playerCard = null
      scoreLink = ''
    }
    const gameUrl = house?.shareGame && house.origin ? house.origin + '/' : ''
    const shareGame = document.getElementById('share-game')
    if (gameUrl && shareGame) {
      shareGame.hidden = false
      shareGame.addEventListener('click', () => {
        const fb = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(gameUrl)
        dialog('invite', 'Goat Lips · Pensacola', 'Share the game', `
          <img class="invite-art" src="/assets/back-deck-rush.png" width="1200" height="630" alt="Goat Lips Back Deck Rush">
          <p class="share-help" role="status">Send the link to a friend. Anyone can play without signing in.</p>
          <div class="actions">
            ${action('copy-game','Copy link','gold','send-link')}
            <a class="key facebook" href="${esc(fb)}" target="_blank" rel="noopener noreferrer">${icon('facebook')}Facebook</a>
          </div>
          <div class="bottom-pair">${navigator.share ? action('send-game','More apps','plain','send-link') : ''}
            ${action('back','Main menu','plain','home')}</div>`)
      })
    }
    async function invite(native) {
      const message = find('.share-help')
      if (!gameUrl || !message) return
      if (native && navigator.share) {
        try {
          await navigator.share({ title:'Goat Lips • Back Deck Rush', text:'Can you beat my tips at Goat Lips?', url:gameUrl })
          return
        } catch (err) { if (err.name === 'AbortError') return }
      }
      try {
        await navigator.clipboard.writeText(gameUrl)
        message.textContent = 'Game link copied. Send it to a friend!'
      } catch {
        message.innerHTML = '<input readonly aria-label="Game link" value="' + esc(gameUrl) + '">'
        const field = message.querySelector('input')
        field.focus()
        field.select()
      }
    }
    async function shareCard(entry, previous = 0) {
      if (!entry) return
      previousBoard = previous
      clearPicture()
      playerCard = entry
      const shared = !!house && (previous ? !deviceBoard : !!final?.run.ticket)
      const link = shared && house.origin ? house.origin + (house.shareQuery ? '/?score=' : '/s/') + entry.id : ''
      scoreLink = link
      const fb = link ? 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link)
        : 'https://www.facebook.com/'
      dialog('share-card', 'Goat Lips · ' + shifts[entry.level - 1], previous ? 'Scorecard' : 'Your scorecard', `
        <div class="poster-frame"><img alt="${esc(scoreText(entry))}" hidden><span>Preparing picture…</span></div>
        <p class="share-help" role="status">${link ? 'Choose your audience and finish your post on Facebook.'
          : 'Save your picture and add it to a Facebook post.'}</p>
        <div class="actions">
          <a class="key facebook" href="${esc(fb)}" target="_blank" rel="noopener noreferrer">${icon('facebook')}${link ? 'Share on Facebook' : 'Open Facebook'}</a>
          <a class="key gold download" hidden download="Goat-Lips-Score.png">Save picture</a>
        </div>
        <div class="bottom-pair">
          ${action('copy-score','Copy caption','plain','book')}
          <button type="button" class="key plain" data-action="native-share" hidden>Share picture</button>
          ${action('back',previous ? 'Top 10' : 'Results','plain','trophy')}
        </div>`)
      const frame = find('.poster-frame')
      try {
        const blob = shared && !house.clientCards ? await fetch('/s/' + entry.id + '.png').then(r => {
          if (!r.ok) throw Error('Could not prepare that picture.')
          return r.blob()
        }) : await offlinePicture(entry)
        if (!frame.isConnected) return
        pictureUrl = URL.createObjectURL(blob)
        frame.querySelector('span').remove()
        const img = frame.querySelector('img')
        img.src = pictureUrl
        img.hidden = false
        const download = find('.download')
        download.href = pictureUrl
        download.hidden = false
        if (navigator.canShare && navigator.share && typeof File === 'function') {
          pictureFile = new File([blob], 'Goat-Lips-Score.png', { type:'image/png' })
          find('[data-action=native-share]').hidden = !navigator.canShare({ files:[pictureFile] })
        }
      } catch { if (frame.isConnected) frame.textContent = scoreText(entry) }
    }
    async function copyCaption() {
      const message = find('.share-help')
      const caption = scoreText(playerCard) + (scoreLink ? '\n' + scoreLink : '')
      try {
        await navigator.clipboard.writeText(caption)
        message.textContent = 'Caption copied. Paste it into your Facebook post.'
      } catch {
        message.textContent = caption
        const range = document.createRange()
        range.selectNodeContents(message)
        const selection = getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
    async function copyClub() {
      const line = find('.club-pass small')
      if (!line || !final?.clubCode) return
      try {
        await navigator.clipboard.writeText(final.clubCode)
        line.textContent = 'Code copied!'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(find('[data-action=copy-club]'))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        line.textContent = 'Copy this code or save a screenshot'
      }
    }
    async function nativeShare() {
      const message = find('.share-help')
      try { await navigator.share({ files:[pictureFile], title:'Goat Lips · Back Deck Rush' }) }
      catch (err) {
        if (err.name !== 'AbortError') message.textContent = 'Save the picture and attach it to your post.'
      }
    }
    function back(modal) {
      if (modal === 'share-card') {
        clearPicture()
        if (previousBoard) displayBoard(previousBoard, fromResults, deviceBoard)
        else showResults()
      } else if (modal === 'board') {
        if (fromResults) showResults()
        else close()
      } else if (modal === 'join' || modal === 'connecting') {
        if (modal === 'join' && find('#player-form button')?.disabled) return true
        pendingStart++
        cancelStart()
      } else return false
      return true
    }
    function handle(id) {
      if (id.startsWith('board-')) displayBoard(Number(id.slice(6)), fromResults, deviceBoard)
      else if (id.startsWith('reconnect-')) begin(Number(id.slice(10)))
      else if (id.startsWith('solo-')) launch(Number(id.slice(5)))
      else if (id.startsWith('open-card-')) shareCard(find('.ranks').rows[Number(id.slice(10))], currentLevel)
      else if (id === 'switch-board') displayBoard(currentLevel, false, !deviceBoard)
      else if (id === 'retry-board' || (id === 'refresh-board' && house && !deviceBoard)) retryBoard()
      else if (id === 'refresh-board') displayBoard(currentLevel, fromResults, deviceBoard)
      else if (id === 'results-board') displayBoard(final.run.shift.level, true)
      else if (id === 'share-score') shareCard(final.entry)
      else if (id === 'copy-game' || id === 'send-game') invite(id === 'send-game')
      else if (id === 'copy-score') copyCaption()
      else if (id === 'copy-club') copyClub()
      else if (id === 'native-share') nativeShare()
      else if (id === 'join-score') register(final.run.shift.level, true)
      else if (id === 'check-score') checkPosition()
      else if (id === 'guest') {
        if (signup.next) { guest = true; begin(signup.next) }
        else if (signup.completed) showResults()
        else { guest = true; begin(signup.level) }
      }
      else return false
      return true
    }
    panel.addEventListener('submit', event => {
      event.preventDefault()
      if (event.target.id === 'player-form') join(event.target)
      else if (event.target.id === 'nickname') submitName(event.target)
    })
    panel.addEventListener('beforeinput', event => {
      const field = event.target
      if (field.name !== 'phone' || field.selectionStart !== field.selectionEnd || !event.cancelable) return
      // WebKit computes the default deletion range before beforeinput.
      // Replace a separator and its adjacent digit together, then reformat.
      const at = field.selectionStart
      let from = at, to = at
      if (event.inputType === 'deleteContentBackward') {
        const start = field.value.slice(0, at).replace(/[() -]+$/, '').length
        if (start !== at) from = Math.max(0, start - 1)
      } else if (event.inputType === 'deleteContentForward') {
        const end = field.value.length - field.value.slice(at).replace(/^[() -]+/, '').length
        if (end !== at) to = Math.min(field.value.length, end + 1)
      }
      if (from !== to) {
        event.preventDefault()
        field.setRangeText('',from,to,'start')
        formatPhone(field)
      }
    })
    panel.addEventListener('input', event => {
      if (event.target.name === 'phone' && !event.isComposing) formatPhone(event.target)
      if (final && event.target.name === 'nickname') final.name = event.target.value
    })
    return { enter, completed, renderPlacement, back, handle, displayBoard, resetPlayer,
      shared: !!house, isMember: () => !!session }
  }
})(globalThis)
