import { env } from 'cloudflare:workers'
import { getChatGPTUser, chatGPTSignInPath } from '../chatgpt-auth'
import { board, localClosing, privateExport, season as publicBoard, setClosing } from '../../server/house.mjs'
import { GameError } from '../../server/rules.mjs'

export const dynamic='force-dynamic'
const headers={
  'Cache-Control':'private, no-store',
  'X-Robots-Tag':'noindex, nofollow',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
}
async function allowed() {
  const owner=env.GOAT_DESK_EMAIL?.trim().toLowerCase()
  const user=await getChatGPTUser()
  return !!(owner && user?.userId && user.email.toLowerCase()===owner)
}
const blocked=()=>new Response('Unavailable.',{status:403,headers})
const selected=(req:Request)=>new URL(req.url).searchParams.get('season')==='practice' ? 'practice' : publicBoard
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export async function GET(req:Request) {
  if (!(await allowed())) return new Response(`<!doctype html><html lang="en"><head>
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Goat Lips · Staff</title></head>
    <body style="font:18px/1.6 system-ui;text-align:center;padding:4rem 1rem;background:#192623;color:#fff2d1">
    <h1>Staff only</h1><p><a target="_top" style="color:#ffd060" href="${chatGPTSignInPath('/desk')}">Owner sign-in</a></p>
    <a style="color:#fff2d1" href="/">Play Back Deck Rush</a></body></html>`,{status:403,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
  const season=selected(req),old=season==='practice'
  const {challenge:contest}=await board(env,4)
  const deadline=localClosing(contest.closesAt)
  const memberCount=await env.DB!.prepare('SELECT count(DISTINCT player) AS n FROM scores WHERE club=? AND club_code IS NOT NULL')
    .bind(contest.id).first<{n:number}>()
  const row=await env.DB!.prepare('SELECT COUNT(*) AS n FROM players WHERE season=?').bind(season).first<{n:number}>()
  const alerts=await env.DB!.prepare(`SELECT SUM(state='accepted') AS accepted,SUM(state='failed') AS failed
    FROM signup_alerts`).first<{accepted:number,failed:number}>()
  const reviews=await env.DB!.prepare(`SELECT reference FROM shop_handoffs WHERE state='review'
    OR (state='submitting' AND created<?) ORDER BY created DESC LIMIT 20`)
    .bind(Date.now()-600000).all<{reference:string}>()
  const mail=await env.DB!.prepare(`SELECT SUM(t.state='accepted') AS accepted,SUM(t.state='failed') AS failed
    FROM thank_yous t JOIN scores s ON s.public_id=t.score WHERE s.season=?`)
    .bind(season).first<{accepted:number,failed:number}>()
  return new Response(`<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Goat Lips · Private desk</title><style>
    body{background:#192623;color:#fff2d1;font:18px/1.5 system-ui;margin:0}
    main{max-width:32rem;margin:8vh auto;padding:1.5rem}
    h1{font:bold 2.2rem/1.1 Georgia,serif;color:#ffd060}
    button,a{font:700 1rem/1.2 system-ui;border-radius:9px;color:#ffc954;display:inline-block;padding:1rem 0}
    button{background:#ffd067;color:#2f160a;cursor:pointer;border:0;padding:1rem;margin:1em 0}
    input{accent-color:#ffd067;width:1.25rem;height:1.25rem;vertical-align:middle}p{margin-bottom:1.6rem}
    h2{color:#ffda84;margin-bottom:.5rem} input[type=datetime-local]{width:auto;max-width:96%;padding:.65rem;border:0;border-radius:6px;font-size:1rem}
    fieldset{border:1px solid #948462;border-radius:12px;padding:1rem}label{display:block;margin:.6rem 0}button{cursor:pointer}
    </style></head><body><main>Goat Lips · Staff only<h1>Private game desk</h1>
    <p>${old?'Private playtest':'Public game'} registrations · ${Number(row?.n||0)}</p>
    ${old?'':`<p>Score confirmations · ${env.RESEND_API_KEY?'Once per address after the first saved score':'Off'}<br>
      ${Number(mail?.accepted||0)} accepted by Resend · ${Number(mail?.failed||0)} failed</p>`}
    ${old?'':`<p>Registration alerts · ${env.RESEND_API_KEY&&env.GOAT_ALERT_EMAIL?escape(env.GOAT_ALERT_EMAIL):'Off'}<br>
      ${Number(alerts?.accepted||0)} accepted by Resend · ${Number(alerts?.failed||0)} failed</p>`}
    ${old||!reviews.results.length?'':`<h2>Check paid shop orders</h2><p>Compare these references in Stripe and Printify before resubmitting any order.</p>
      <ul>${reviews.results.map(r=>'<li style="overflow-wrap:anywhere">'+escape(r.reference)+'</li>').join('')}</ul>`}
    ${old?'':`<h2>600 Club · Encore only</h2>
      <p>${Number(memberCount?.n||0)} qualifying registrations for 20% off the limited-edition shirt.</p>
      <p>Free shirt · ${contest.winner ? escape(contest.winner.name)+' earned $'+Number(contest.winner.tips) : 'First to register $600 or more'}</p>
      <p>High-score shirt · ${contest.closed ? (contest.champion ? escape(contest.champion.name)+' earned $'+Number(contest.champion.tips) : 'No entries')
        : 'Highest registered Encore score at closing. Earlier entries win ties.'}</p>
      <p>${contest.closed?'Closed':deadline?'Closes':'Open · no closing date set'}${deadline?' · '+deadline.replace('T',' ')+' Pensacola time':''}</p>
      ${contest.closed?'':`<form method="post" action="/desk?closing=1"><fieldset><legend>Set contest closing time</legend>
        <label>Pensacola date and time <input type="datetime-local" name="cutoff" value="${deadline}" step="60"></label>
        <p>Leave blank to keep the contest open. You can change this until closing. The final winner is then locked.</p>
        <label><input type="checkbox" name="confirm" value="yes" required> I confirm this closing setting.</label>
        <button type="submit">Save closing time</button></fieldset></form>`}`}
    <form method="post" action="/desk${old?'?season=practice':''}">
      <p>This download contains names, emails, phones, visit answers, T-shirt sizes, scores, awards and private discount codes. Keep it on a staff device.</p>
      ${old?'':'<p>“Occasional emails” records the checkbox at registration. It starts checked. Earlier forms show “Not asked.” Score confirmations are separate.</p>'}
      <label><input name="confirm" value="yes" type="checkbox" required> I’m using a private device.</label><br>
      <button type="submit">Download registrations</button>
    </form><a href="/desk${old?'':'?season=practice'}">${old?'View public game registrations':'View private playtest registrations'}</a>
    <br><a href="/">Back to the game</a></main></body></html>`,
    {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
}
export async function POST(req:Request) {
  if (!(await allowed()) || req.headers.get('origin')!==new URL(req.url).origin ||
    req.headers.get('sec-fetch-site')==='cross-site' || Number(req.headers.get('content-length'))>100 ||
    !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return blocked()
  const input = new URLSearchParams(await req.text())
  if (input.get('confirm')!=='yes') return blocked()
  if (new URL(req.url).searchParams.get('closing')==='1') {
    if (!input.has('cutoff')) return blocked()
    try { await setClosing(env,input.get('cutoff')) }
    catch(err) {
      return new Response(err instanceof GameError ? err.message : 'Could not save the closing time.',
        {status:400,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}})
    }
    return new Response(null,{status:303,headers:{...headers,Location:'/desk'}})
  }
  return new Response(await privateExport(env,selected(req)),{headers:{...headers,
    'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="goat-lips-private-contacts.csv"'}})
}
