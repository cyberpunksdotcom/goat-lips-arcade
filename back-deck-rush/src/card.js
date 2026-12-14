// One layout for the Facebook link preview and the player's downloadable PNG.
// Only public scoreboard fields are drawn.
;(function(root) {
  'use strict'
  function draw(canvas, art, entry, title) {
    canvas.width = 1200
    canvas.height = 630
    const c = canvas.getContext('2d')
    const amber = '#ffcd58', cream = '#fff2cb'
    function rect(x,y,w,h,r,fill) {
      c.fillStyle = fill
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fill()
    }
    function label(str, y, size, face = 'Patua', fill = cream, max = 542) {
      c.fillStyle = fill
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = size + 'px ' + face + ', sans-serif'
      if (c.measureText(str).width > max) {
        size = Math.floor(size * max / c.measureText(str).width)
        c.font = size + 'px ' + face + ', sans-serif'
      }
      c.fillText(str, 354, y)
    }
    function star(x, y, r) {
      c.fillStyle = amber
      c.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = Math.PI * (.2 * i - .5), length = i % 2 ? r * .47 : r
        c.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length)
      }
      c.fill()
    }
    const price = '$' + entry.tips.toLocaleString('en-US')
    const info = '#' + entry.place + '   /   ' + title.toUpperCase()
    rect(0,0,1200,630,0,'#36180c')
    if (art.deck) {
      c.drawImage(art.deck,0,-44,1200,675)
      const shade = c.createLinearGradient(0,0,0,630)
      shade.addColorStop(0, '#1b0a0620')
      shade.addColorStop(.42, '#14060528')
      shade.addColorStop(1, '#14070899')
      rect(0,0,1200,630,0,shade)
    }
    c.save()
    if (!art.host) c.translate(246,0)
    c.shadowColor = '#120404b0'
    c.shadowBlur = 22
    c.shadowOffsetY = 9
    rect(36,23,636,584,29,'#211110')
    c.shadowBlur = c.shadowOffsetY = 0
    rect(40,27,628,576,26,'#f9c56c')
    rect(43,30,622,570,24,'#7c351d')
    rect(54,41,600,548,16,'#e39c4b')
    const board = c.createLinearGradient(30,45,660,585)
    board.addColorStop(0,'#354941')
    board.addColorStop(.7,'#1a2b29')
    board.addColorStop(1,'#121c1d')
    rect(57,44,594,542,14,board)
    if (art.logo) {
      c.save()
      c.shadowOffsetY = 5
      c.shadowColor = '#17080499'
      c.drawImage(art.logo,151,40,406,135)
      c.restore()
    } else label('GOAT LIPS', 114, 60, 'Bevan', amber)
    label('BACK DECK RUSH',188,27,'Bevan')
    c.fillStyle = '#ffd38477'
    c.fillRect(123,222,462,2)
    star(161,264,15)
    star(547,264,15)
    label(info,266,34,'Patua',amber,332)
    label(entry.name,335,57,'Bevan')
    label(price + ' in tips',418,62,'Bevan',amber)
    label(entry.served + ' served   •   ' + entry.streak + ' best streak',482,31)
    c.fillStyle = '#ffd38477'
    c.fillRect(123,518,462,2)
    label('PENSACOLA, FLORIDA',552,23,'Patua',amber)
    c.restore()
    if (art.host) {
      c.shadowColor = '#1b0606eb'
      c.shadowOffsetY = 9
      c.shadowBlur = 12
      c.drawImage(art.host,694,171,457,457)
    }
    return canvas
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = draw
  else root.drawGoatCard = draw
})(globalThis)
