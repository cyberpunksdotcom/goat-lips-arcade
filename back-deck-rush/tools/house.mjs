// Run on the machine that holds the game data. No private web routes.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { openHouse } from '../server/house.mjs'
import { options } from '../server/options.mjs'
import rules from '../src/records.js'

const config = options()
const house = openHouse(config)
const [command = 'summary', arg, confirm] = process.argv.slice(2)
const cell = value => {
  let s = value == null ? '' : String(value)
  if (/^\s*[=+@-]/.test(s)) s = "'" + s
  return '"' + s.replaceAll('"','""') + '"'
}

function exportFile(winner) {
  if (!arg || !/\.csv$/i.test(arg)) throw Error('Choose a new, private .csv file for the export.')
  const file = resolve(arg)
  const rows = [['Name','Email','Phone','Visit answer','Joined UTC','Best tips','Winning score ID','Registration notice','T-shirt size','Occasional emails']]
  for (const person of house.contacts({ winner })) {
    const { name,email,phone,visit,joined,best,winner:id,notice } = person
    rows.push([name,email,phone,visit,joined,best,id,notice,person.shirtSize,rules.emailPreference(person)])
  }
  if (rows.length === 1) { console.log('No matching entries.'); return }
  const data = '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
  writeFileSync(file, data, { flag:'wx', mode:0o600 })
  console.log((rows.length-1) + ' private contact record(s) written to ' + file)
}
try {
  switch (command) {
    case 'summary': {
      const { challenge } = house.board(config.challenge.level)
      const visits = rules.visits.map(label => ({ label, players:0 }))
      for (const person of house.contacts()) visits[rules.visits.indexOf(person.visit)].players++
      console.log('Challenge ' + challenge.id + ' · ' + rules.shifts[challenge.level-1] + ' · ' + rules.money(challenge.goal))
      console.log(challenge.prize || 'Practice only')
      if (challenge.winner) console.log('Winner ' + challenge.winner.name + ' · ' + rules.money(challenge.winner.tips))
      console.table(visits)
      for (let level=1;level<=4;level++) {
        const top = house.board(level).rows
        if (top.length) {
          console.log(rules.shifts[level-1])
          console.table(top.map(({name,tips,served,streak,id}) => ({ name,tips,served,streak,id })))
        }
      }
      break
    }
    case 'export': exportFile(false); break
    case 'winner': exportFile(true); break
    case 'posts': console.table(house.pending()); break
    case 'retry':
    case 'skip': {
      const target = house.pending().find(r => r.score === arg)
      if (!target || !['sending','review','queued'].includes(target.state))
        throw Error('Choose a pending score ID from the posts command.')
      if (confirm !== '--checked-page') throw Error('Check the Page first, then include --checked-page.')
      const state = command === 'retry' ? 'queued' : 'skipped'
      if (!house.markPost(arg,state,'Checked by operator')) throw Error('Announcement already processed.')
      console.log('Announcement ' + state)
      break
    }
    case 'forget-before': {
      if (!/^\d{4}-\d\d-\d\d$/.test(arg) || !Number.isFinite(Date.parse(arg)) ||
          new Date(arg).toISOString().slice(0,10) !== arg || confirm !== '--delete-contacts')
        throw Error('Use a YYYY-MM-DD cutoff followed by --delete-contacts.')
      console.log(house.forgetBefore(Date.parse(arg)) + ' registration(s) removed. Public scores remain.')
      break
    }
    default: throw Error('Choose summary, export, winner, posts, retry, skip or forget-before.')
  }
} finally { house.close() }
