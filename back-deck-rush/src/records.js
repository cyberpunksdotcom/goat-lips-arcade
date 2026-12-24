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

  // Every house name fits the same field as a player's own nickname.
  const houseNames = Object.freeze([
    // Rock & roll
    'Fleetwood Snack', 'Bread Zeppelin', 'Buns N’ Roses', 'Sgt Pepper Jack', 'Tom Petty Melt',
    'Bun Jovi', 'Gravy Van Halen', 'Cheddar Vedder', 'Rolling Scones', 'Deli Parton',
    'Brew Fighters', 'Rye of the Tiger', 'Gouda Vibrations', 'Alice in Grains', 'Stairway to Ham',
    'Pearl Jamwich', 'Phil Coleslaw', 'Goatley Crue', 'The Grateful Fed', 'ZZ Tots',
    'David Bowtie', 'Smashing Yams', 'Tears for Beers', 'Counting Crumbs', 'Bat Out of Deli',
    'The Whoopie Pie', 'Lynyrd Skillet', 'Talking Breads', 'Deep Pickle', 'Beach Buns',
    'Black Sabbaaath', 'Rage Against Rye', 'Comfortably Bun', 'Muenster Mash', 'Bruce Springroll',
    'Pat Benatart', 'Sweet Home Deli', 'Fortunate Bun', 'Almond Brothers', 'Pretzel Logic',
    // Movie night
    'The Big Chewski', 'Goatbusters', 'The Dude Abides', 'Marty McFries', 'Princess Brine',
    'Vote for Queso', 'Jurassic Pork', 'Use the Fork', 'Ferris Brewler', 'Back to the Brew',
    'As You Dish', 'Darth Tater', 'Lord of the Dips', 'Grill Bill', 'Caddy Snack',
    'Pulp Kitchen', 'The Bunfather', 'Scone Alone', 'Pretty in Pickle', 'Need Bigger Goat',
    'Raiders of Rye', 'ET Phone Scone', 'Ground Beef Day', 'The Brewman Show', 'Holy Grail Ale',
    'Knights Who Sip', 'Glazed n Amused', 'Indiana Scones', 'Spinal Taproom', 'Pie Hard',
    'Space Buns', 'Sixteen Pickles', 'The Mealtrix', 'Wayne’s Swirl', 'Brew Brothers',
    // Goat Lips regulars
    'Sir Dips a Lot', 'Mason Jar Star', 'Polite Pelican', 'Muffuletta Muse', 'Tip Jar Tenor',
    'Open Mic Muffin', 'Hooves of Gold', 'Queso Crooner', 'Napkin Ninja', 'Bayou Banjo',
    'I Call My Mom', 'Holds the Door', 'Sweet Tea Solo', 'Please N Cheese', 'Baa Baa Barista',
    'Mayor of Snacks', 'Pcola Pickle', 'Nana’s Roadie', 'Table for Ewe', 'Encore Elf',
    'Says Thank You', 'Cream Ale Choir', 'Coaster Captain', 'Goat Hugger', 'Pot Roast Poet',
  ])

  const compact = value => value.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1')
  // Collapse repeated letters, accents, separators and common digit spellings.
  // Match the phrase together so names like "Pirate Booty" are still fine.
  const unsuitable = /bot[yi]eat(?:er|a|r)|fuc?k|phuc?k|shit|bitch|cunt|pusy|dickhead|ashole|nig[ae]|fagot|whore|^badas$/
  const lookalikes = { 0:'o', 1:'i', 3:'e', 4:'a', 5:'s', 7:'t', 8:'b', '$':'s', '!':'i' }

  // A null name asks the house to pick one. Malformed entries and contact
  // information still need to be fixed before submitting a score.
  function checkAlias(input) {
    const name = text(input)
    const error = 'Pick a nickname with 1–16 letters, spaces or numbers. Leave out contact details.'
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ’'_.$!-]{0,15}$/u.test(name) || !/\p{L}/u.test(name)) return { error }
    const letters = name.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    const decoded = letters.replace(/[0134578$!]/g, ch => lookalikes[ch])
    // A digit suffix or punctuation used as camouflage is safe to discard.
    // Only actual player-chosen names need to pass the final display checks.
    if (unsuitable.test(compact(letters)) || unsuitable.test(compact(decoded))) return { name:null }
    if (/[.$!]/.test(name) || name.replace(/\D/g, '').length > 4) return { error }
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
  const api = { shifts, visits, shirtSizes, club, fps, limit, money, validLevel, rank, checkAlias, houseNames,
    registrationNotice, emailPreference, registration, RecordedShift }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.GoatRecords = api
})(globalThis)
