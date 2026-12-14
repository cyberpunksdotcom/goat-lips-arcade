/* Scoreboards and optional player registration. Opening the HTML file never
   sends requests or asks for personal information. The game server opts in. */
;(function (root) {
  'use strict'
  const { money, shifts, visits, rank, limit, registration, checkAlias } = GoatRecords
  const config = document.getElementById('house-settings')
  const house = config && JSON.parse(config.textContent)
  const storageKey = 'goat-lips.top-ten.v1'
  const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
  const boardTitle = level => shifts[level - 1] + ' · Top 10'
  const example = { goal: 600, level: 1, prize: '' }
  let deviceRows = []
  let canSave = true

  function localTop(level) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      if (Array.isArray(saved) && canSave) deviceRows = saved.filter(row =>
        row && GoatRecords.validLevel(row.level) && Number.isSafeInteger(row.tips) && row.tips > 0 &&
        typeof row.name === 'string' && checkAlias(row.name).name === row.name &&
        Number.isSafeInteger(row.served) && Number.isSafeInteger(row.streak) &&
        Number.isInteger(row.place) && row.place > 0 && row.place <= limit && typeof row.id === 'string')
    } catch { canSave = false }
    return deviceRows.filter(row => row.level === level).sort((a,b) => b.tips - a.tips).slice(0,limit)
  }
  function localSubmit(name, shift) {
    const { level, tips, served, bestStreak: streak } = shift
    const rows = localTop(level)
    const place = rank(rows, tips)
    if (!place) return { rows, entry: null }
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
    const { goal, level, prize, winner } = challenge || example
    const target = money(goal) + ' on ' + shifts[level-1]
    if (winner) return `${esc(winner.name)} reached ${target} first. Beat the record for a shout-out!`
    return prize ? `Save the first ${money(goal)}+ ${shifts[level-1]} score to win ${esc(prize)}!`
      : `Practice challenge · ${target}`
  }
  function scoreText(entry) {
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

    function resetPlayer() {
      session = null
      guest = false
      final = null
      pendingStart++
    }
    function enter(level) {
      if (!house) return launch(level)
      if (session && session.expires < Date.now()) resetPlayer()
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
    function register(level, completed = false) {
      signup = { level, completed }
      dialog('join', 'Goat Lips • Pensacola', 'Join the game', `
        <p class="challenge">${icon('trophy')}<span>${challengeLine(challenge)}</span></p>
        <form id="player-form" autocomplete="on">
          <label>Name<input name="name" autocomplete="name" placeholder="Your name" maxlength="90" required></label>
          <label>Email<input name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required></label>
          <label>Phone<input name="phone" type="tel" autocomplete="tel" placeholder="Include area code" maxlength="26" required></label>
          <label>How well do you know Goat Lips?
            <select name="visit" required><option value="">Choose one</option>
              ${visits.map((str,i) => `<option value="${i}">${esc(str)}</option>`).join('')}
            </select>
          </label>
          <label class="permission"><input type="checkbox" name="agree" required><span>I agree that Goat Lips can keep my details for the game, visitor feedback and prize contact. My chosen nickname and score may appear on the board and Goat Lips Facebook Page.</span></label>
          <p class="problem" role="alert" hidden></p>
          <div class="actions"><button type="submit" class="key gold">${completed ? 'Continue to my score' : 'Join & play'}</button></div>
        </form>
        <button class="clue join-skip" type="button" data-action="guest">${completed ? 'Back to results' : 'Play as a guest'}</button>`)
      if (challenge.prize && !challenge.winner) {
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
      data.visit = data.visit === '' ? -1 : Number(data.visit)
      data.agree = data.agree === 'on'
      const { error } = registration(data)
      if (error) return problem(form, error)
      if (house.verifiedJoin && signup.completed) {
        const { ticket, moves, ticks } = final.run
        Object.assign(data, { ticket, moves, ticks })
      }
      const save = form.querySelector('button')
      if (save.disabled) return
      save.disabled = true
      try {
        const reply = await api('player', data)
        if (!form.isConnected) return
        session = { player: reply.player, expires: Date.now() + 30 * 60000 }
        guest = false
        form.reset()
        if (signup.completed) showResults()
        else begin(signup.level)
      } catch (err) { problem(form, err.message); save.disabled = false }
    }

    async function readBoard(level, shared) {
      if (!shared) return localTop(level)
      const data = await api('board/' + level)
      challenge = data.challenge
      return data.rows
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
        <div class="board-base"></div>
        <div class="bottom-pair">
          ${switchable ? action('switch-board',shared ? 'This device' : 'House scores','plain','trophy')
            : action('refresh-board','Refresh','plain','restart')}
          ${action('back', fromResults ? 'Results' : 'Main menu','plain',fromResults ? 'trophy' : 'home')}
        </div>`)
      const container = find('.ranks')
      updateBoard(container, level, shared)
    }
    async function updateBoard(container, level, shared) {
      if (!container.isConnected) return
      try {
        const rows = await readBoard(level, shared)
        if (!container.isConnected) return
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
        find('.board-base').innerHTML = `<p class="challenge">${message}</p>`
        if (oldId) {
          const index = rows.findIndex(row => row.id === oldId)
          const button = container.querySelectorAll('button')[index] || find('.board-tabs [aria-pressed=true]')
          button.focus({ preventScroll:true })
        }
        if (!canSave && !shared) panel.querySelector('.eyebrow').textContent = 'This session only'
      } catch (err) {
        if (container.isConnected) {
          container.message = null
          if (container.rows) find('.board-base').textContent = 'Showing the last scores. Reconnecting…'
          else container.textContent = err.message
        }
      } finally {
        if (shared && container.isConnected) {
          refreshTimer = setTimeout(() => updateBoard(container, level, shared), 15000)
        }
      }
    }

    function completed(run) {
      final = { run, rows:null, entry:null, loading:false, error:'', name:'', saving:false }
    }
    async function checkPosition() {
      const result = final
      if (!result || result.loading) return
      result.loading = true
      try {
        result.rows = await readBoard(result.run.shift.level, !!result.run.ticket)
        result.error = ''
      } catch (err) { result.error = err.message }
      result.loading = false
      if (result === final) renderPlacement()
    }
    function renderPlacement() {
      const block = find('#placement')
      if (!block || !final) return
      const { run, rows, entry, error, name } = final
      const { level, tips } = run.shift
      const shared = !!run.ticket
      if (tips <= 0) { block.hidden = true; return }
      if (entry) {
        const result = entry.distinction === 'prize' ? 'You won ' + esc(challenge.prize) + '!'
          : entry.distinction === 'record' ? 'New record!' : 'You made the Top 10!'
        block.innerHTML = `<div class="saved-place"><strong>${result}</strong>
          <p>#${entry.place} · ${esc(entry.name)} · ${shared ? shifts[level-1] : canSave ? 'On this device' : 'This session'}</p></div>
          ${action('share-score','Share on Facebook','facebook','facebook')}`
        return
      }
      if (error) {
        block.innerHTML = `<p class="problem">${esc(error)}</p><button class="clue" type="button" data-action="check-score">Try again</button>`
        return
      }
      if (!rows) {
        block.textContent = 'Checking the Top 10…'
        checkPosition()
        return
      }
      const place = rank(rows, tips)
      if (!place) {
        block.innerHTML = `<p class="cutoff">${money(rows[limit - 1].tips + 1)} would make the ${shifts[level-1]} Top 10.</p>`
        return
      }
      const badge = `<strong>${icon('trophy')} #${place} · ${shared ? boardTitle(level) : 'Top 10 on this device'}</strong>`
      if (shared && (!session || session.expires < Date.now())) {
        block.innerHTML = badge + action('join-score','Enter your score','plain')
        return
      }
      block.innerHTML = badge + `
        <form id="nickname">
          <div class="name-entry">
            <input name="nickname" autocomplete="off" aria-label="Public nickname" maxlength="16"
              placeholder="Public nickname" value="${esc(name)}" autocorrect="off" required>
            <button type="submit" class="key">Save</button>
          </div>
          <p class="problem" role="alert" hidden></p>
        </form>`
    }
    async function submitName(form) {
      const result = final
      if (!result || result.entry || result.saving) return
      const { name, error } = checkAlias(form.elements.nickname.value)
      if (error) return problem(form, error)
      result.name = name
      result.saving = true
      form.querySelector('button').disabled = true
      const { ticket, moves, ticks, shift } = result.run
      try {
        const reply = ticket ? await api('score', { ticket, moves, ticks, player:session?.player, name })
          : localSubmit(name, shift)
        if (result !== final) return
        if (reply.challenge) challenge = reply.challenge
        result.entry = reply.entry
        result.rows = reply.rows
        if (reply.entry && form.isConnected) chime()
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
      else if (id === 'refresh-board') displayBoard(currentLevel, fromResults, deviceBoard)
      else if (id === 'results-board') displayBoard(final.run.shift.level, true)
      else if (id === 'share-score') shareCard(final.entry)
      else if (id === 'copy-game' || id === 'send-game') invite(id === 'send-game')
      else if (id === 'copy-score') copyCaption()
      else if (id === 'native-share') nativeShare()
      else if (id === 'join-score') register(final.run.shift.level, true)
      else if (id === 'check-score') checkPosition()
      else if (id === 'guest') {
        if (signup.completed) showResults()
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
    panel.addEventListener('input', event => {
      if (final && event.target.name === 'nickname') final.name = event.target.value
    })
    return { enter, completed, renderPlacement, back, handle, displayBoard, resetPlayer,
      shared: !!house, isMember: () => !!session }
  }
})(globalThis)
