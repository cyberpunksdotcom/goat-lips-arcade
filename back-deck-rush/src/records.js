// Shared by the browser, offline copy and score verifier. A replay contains
// menu choices and simulation ticks, never keyboard events or contact details.
(function (root) {
  'use strict'
  const shifts = ['Open Mic', 'Pub Jam', 'Headliner', 'Encore']
  const visits = [
    'What the heck is Goat Lips?',
    'Heard of you, but never been.',
    "I’ve been before.",
    'Love this place!',
    "I’m a regular.",
  ]
  const shirtSizes = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'Another size']
  const registrationNotice = 'score-entry-v2'
  const emailPreference = contact => contact.emailUpdates === true ? 'Yes' : contact.emailUpdates === false ? 'No' : 'Not asked'
  // The same offer is used by both hosted shells and the score verifier.
  const club = Object.freeze({ id:'encore-600-v1', level:4, goal:600, discount:20,
    prize:'a free Goat Lips Arcade T-shirt', closesAt:null })
  const fps = 60
  const limit = 10
  const money = n => '$' + n.toLocaleString('en-US')
  const text = value => typeof value === 'string' ? value.trim().normalize('NFKC').replace(/\s+/gu, ' ') : ''
  const validLevel = level => Number.isInteger(level) && level >= 1 && level <= shifts.length

  function rank(rows, tips) {
    if (!Number.isSafeInteger(tips) || tips < 1) return 0
    // The earlier entry keeps the higher spot on a tie, including at the cutoff.
    const position = 1 + rows.filter(row => row.tips >= tips).length
    return position <= limit ? position : 0
  }

  // Basic feedback even when the game is opened directly from disk. The
  // shared board also runs a more comprehensive filter before accepting a name.
  function checkAlias(input) {
    const name = text(input)
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ’'_-]{0,15}$/u.test(name) || !/\p{L}/u.test(name) ||
        name.replace(/\D/g, '').length > 4) {
      return { error: 'Pick a nickname with 1–16 letters, spaces or numbers. Leave out contact details.' }
    }
    const flat = name.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
      .replace(/[0134578]/g, digit => ({ 0:'o', 1:'i', 3:'e', 4:'a', 5:'s', 7:'t', 8:'b' })[digit])
      .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1')
    if (/(fuc?k|phuc?k|shit|sh1t|bitch|cunt|pussy|pusy|dickhead|as+hole|nig[ae]|niger|fagot|whore)/.test(flat)) {
      return { error: 'Keep it friendly. Choose a different nickname.' }
    }
    return { name }
  }
  function registration(data) {
    const name = text(data?.name)
    const email = text(data?.email)
    const phone = text(data?.phone)
    if (!name || name.length > 90 || !/\p{L}/u.test(name) || /[<>\p{C}]/u.test(name))
      return { error: 'Please enter your name.' }
    if (email.length > 254 || !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/u.test(email))
      return { error: 'Enter a valid email address.' }
    if (!/^\+?[\d ().-]{7,26}$/.test(phone) || !/^\d{10,15}$/.test(phone.replace(/\D/g, '')))
      return { error: 'Enter a phone number with area code.' }
    if (!Number.isInteger(data.visit) || !visits[data.visit])
      return { error: 'Choose how well you know Goat Lips.' }
    // Older players and people who want to pick a size later can leave it blank.
    const shirtSize = data.shirtSize ?? ''
    if (shirtSize !== '' && !shirtSizes.includes(shirtSize))
      return { error: 'Choose a shirt size from the list or leave it blank.' }
    const contact = { name, email, phone, visit: data.visit, shirtSize }
    if (data.notice === registrationNotice && typeof data.emailUpdates === 'boolean') {
      contact.emailUpdates = data.emailUpdates
    } else if (data.notice !== undefined || data.agree !== true) {
      return { error: 'Please reopen the registration form and try again.' }
    }
    // An older form with a separate receipt checkbox never asked about updates.
    return { contact }
  }

  // Always simulate at 60 Hz. The server runs these very same steps from a
  // server-issued seed, regardless of screen refresh rate, pauses or network lag.
  class RecordedShift {
    constructor(shift) {
      this.shift = shift
      this.moves = []
      this.ticks = 0
      this.partial = 0
    }
    advance(seconds) {
      this.partial += seconds * fps
      const count = Math.floor(this.partial + 1e-7)
      this.partial -= count
      return this.step(count)
    }
    step(count) {
      const events = []
      for (let i = 0; i < count && !this.shift.done; i++) {
        const batch = this.shift.tick(1 / fps)
        if (batch.length) events.push(...batch)
        this.ticks++
      }
      return events
    }
    pick(item) {
      this.moves.push([this.ticks, item])
      return this.shift.pick(item)
    }
  }
  const api = { shifts, visits, shirtSizes, club, fps, limit, money, validLevel, rank, checkAlias,
    registrationNotice, emailPreference, registration, RecordedShift }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.GoatRecords = api
})(globalThis)
