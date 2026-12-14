// A single transactional score receipt. No visitor-entered name, nickname,
// phone, visit answer or address goes into the subject, link or message.
import rules from './records.cjs'

export const receiptNotice = 'public-600-contact-v1+score-thanks-v1'
export const canSend = env => !!env.RESEND_API_KEY?.trim()

export function thankYouMessage(email, score, banner) {
  const shift = rules.shifts[score.level - 1]
  const amount = rules.money(score.tips)
  const people = score.served + (score.served === 1 ? ' guest' : ' guests')
  const personal = score.distinction === 'private'
  const summary = `You served ${people} on ${shift} and earned ${amount} in tips. ` +
    (personal ? 'Your score is saved privately.' : `That put you at #${score.place} when you saved your score.`)
  const link = 'https://arcade.goatlips.com/' + (personal ? '' : '?score=' + encodeURIComponent(score.id))
  const subject = 'Thanks for playing Back Deck Rush!'
  const note = 'This one-time email confirms your first saved score at Goat Lips Arcade.'
  const club = /^GL600-[0-9A-F]{18}$/.test(score.clubCode) && score.level===4 && score.tips>=600
  const reward = club ? (score.distinction==='prize' ? 'You were first to $600 on Encore! You won a free Goat Lips Arcade T-shirt. ' : '') +
    'Welcome to the 600 Club! Take 20% off the limited-edition 600 Club shirt with your registration email and this private code.' : ''
  const stats = [[score.served, 'Guests served'], [score.streak, 'Best streak'],
    personal ? ['Private', 'Score saved'] : ['#' + score.place, 'Rank earned']]
  const inline = banner?.startsWith('data:image/jpeg;base64,')
  const art = inline ? 'cid:goat-lips-deck' : 'https://arcade.goatlips.com/assets/back-deck-rush.png'
  return {
    from: 'Goat Lips Arcade <thanks@mail.goatlips.com>',
    to: [email],
    subject,
    ...(inline ? { attachments: [{ filename:'back-deck.jpg', content_type:'image/jpeg',
      content_id:'goat-lips-deck', content:banner.split(',')[1] }] } : {}),
    text: `${subject}\n\n${summary} Your best streak was ${score.streak}.${club ? '\n\n'+reward+'\n'+score.clubCode+'\nhttps://shop.goatlips.com/' : ''}\n\nPlay again\n${link}\n\nSee you on the back deck!\nThe Goat Lips crew\nPensacola, Florida\n\n${note}`,
    html: `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${subject}</title></head>
<body style="margin:0;padding:0;background-color:#f6edda">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Your ${shift} score at Goat Lips was ${amount} in tips for ${people}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6edda">
<tr><td align="center" style="padding:18px 10px;font-family:Arial,Helvetica,sans-serif">
<!--[if mso]><table role="presentation" width="540" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#203532"
  style="max-width:540px;text-align:center;border:3px solid #512810;border-radius:15px;border-collapse:separate;overflow:hidden">
  <tr><td bgcolor="#412419" style="border-radius:10px 10px 0 0">
    <img width="534" src="${art}" alt="Goat Lips · Back Deck Rush · Pensacola, Florida"
      style="display:block;width:100%;max-width:534px;height:auto;border:0;color:#fff1ca;font:bold 18px Georgia,serif;border-radius:10px 10px 0 0">
  </td></tr>
  <tr><td align="center" bgcolor="#203532" style="padding:23px 16px 25px;border-top:2px solid #dda75e;color:#fff1cf">
    <h1 style="font:bold 30px/1.18 Georgia,serif;margin:0 0 19px;color:#fff1cf">Thanks for playing!</h1>
    <p style="margin:0;color:#ffe6aa;font:bold 13px/1.5 Arial,sans-serif;text-transform:uppercase;letter-spacing:1.6px">${shift} &nbsp;·&nbsp; Final tips</p>
    <p style="font:bold 58px/1.1 Georgia,serif;margin:2px 0 20px;color:#ffce56">${amount}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #9d8659;border-bottom:1px solid #9d8659">
      <tr>${stats.map(([value, label])=>`<td width="33%" align="center" valign="top" style="padding:12px 2px 14px;color:#fff2cc;font:14px/1.25 Arial,sans-serif">
       <strong style="display:block;color:#ffda83;font:bold 25px/1.3 Georgia,serif">${value}</strong>${label}</td>`).join('')}</tr>
    </table>
    ${club ? `<p style="font:bold 16px/1.4 Arial,sans-serif;color:#fff1cf;margin:20px 0 8px">${reward}</p>
      <strong style="color:#ffda83;font:700 16px monospace">${score.clubCode}</strong>
      <p><a style="color:#ffda83" href="https://shop.goatlips.com/">See the 600 Club tee</a></p>` : ''}
    <p style="font:18px/1.4 Georgia,serif;color:#fff1cf;margin:21px 0 18px">See you on the back deck!</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
      <td align="center" bgcolor="#ffcf58" style="border-radius:10px;border-bottom:4px solid #b06524">
      <a href="${link}" style="color:#361b10;display:inline-block;font:bold 18px/1.25 Georgia,serif;padding:13px 40px;text-decoration:none">Play again</a></td>
    </tr></table>
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="font:bold 15px/1.4 Georgia,serif;color:#522c1c;margin:16px 0 4px">Goat Lips Chew &amp; Brewhouse</p>
<p style="max-width:460px;color:#6b513c;font:13px/1.45 Arial,sans-serif;margin:0 auto 5px">Pensacola, Florida<br>${note}</p>
</td></tr></table></body></html>`
  }
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

// Keep the same idempotency key and message if a response is lost. Never
// put a provider response, API key or recipient address in the worker logs.
export function sendReceipt(key, email, score, delivery = {}) {
  return deliver(key, 'goat-thanks/' + score.id, thankYouMessage(email, score, delivery.banner), delivery)
}

export function sendSignupAlert(key, email, id, delivery = {}) {
  const link = 'https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site/desk'
  const message = {
    from: 'Goat Lips Arcade <thanks@mail.goatlips.com>', to: [email],
    subject: 'New Goat Lips Arcade registration',
    text: 'A player registered in Back Deck Rush. Their details are saved in the private game desk.\n\nOpen the desk\n' + link,
    html: `<div style="padding:24px;background:#f9eed4"><div style="max-width:500px;padding:26px;margin:auto;background:#203532;color:#fff2cf;border-radius:12px;font:16px/1.55 Arial,sans-serif">
      <strong style="color:#ffce60;letter-spacing:1px">GOAT LIPS ARCADE</strong>
      <h1 style="font:700 26px Georgia,serif">New player registration</h1>
      <p>A Back Deck Rush player registered. Their details are saved in the private game desk.</p>
      <a style="display:inline-block;padding:12px 20px;border-radius:8px;background:#ffcf58;color:#361b10;font-weight:bold" href="${link}">Open the private desk</a>
      <p style="font-size:13px">Sign in with the desk owner’s account to view entries.</p></div></div>`
  }
  return deliver(key, 'goat-signup/' + id, message, delivery)
}

async function deliver(key, idempotencyKey, message, { send = fetch, wait = pause } = {}) {
  const body = JSON.stringify(message)
  for (let attempt = 0; attempt < 2; attempt++) {
    let delay = 1000
    try {
      const response = await send('https://api.resend.com/emails', {
        // This Worker's compatibility date supports manual redirects. A 3xx
        // is an error below and never receives a second request with the key.
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(4500),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey, 'User-Agent': 'GoatLipsArcade/1.0' },
        body
      })
      if (response.ok) return (await response.json()).id ? 'accepted' : 'failed'
      if (response.status !== 429 && response.status < 500) return 'failed'
      const after = Number(response.headers.get('Retry-After'))
      if (after > 8) return 'failed'
      if (after > 0) delay = after * 1000
    } catch { /* Retry one dropped connection within the Worker lifetime. */ }
    if (!attempt) await wait(delay)
  }
  return 'failed'
}
