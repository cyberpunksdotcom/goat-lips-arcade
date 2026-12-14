import { env } from 'cloudflare:workers'
import { getChatGPTUser, chatGPTSignInPath } from '../chatgpt-auth'
import { challenge, privateExport } from '../../server/house.mjs'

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
const selected=(req:Request)=>new URL(req.url).searchParams.get('season')==='practice' ? 'practice' : challenge.id
export async function GET(req:Request) {
  if (!(await allowed())) return new Response(`<!doctype html><html lang="en"><head>
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Goat Lips · Staff</title></head>
    <body style="font:18px/1.6 system-ui;text-align:center;padding:4rem 1rem;background:#192623;color:#fff2d1">
    <h1>Staff only</h1><p><a target="_top" style="color:#ffd060" href="${chatGPTSignInPath('/desk')}">Owner sign-in</a></p>
    <a style="color:#fff2d1" href="/">Play Back Deck Rush</a></body></html>`,{status:403,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
  const season=selected(req),old=season==='practice'
  const row=await env.DB!.prepare('SELECT COUNT(*) AS n FROM players WHERE season=?').bind(season).first<{n:number}>()
  return new Response(`<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Goat Lips · Private desk</title><style>
    body{background:#192623;color:#fff2d1;font:18px/1.5 system-ui;margin:0}
    main{max-width:32rem;margin:8vh auto;padding:1.5rem}
    h1{font:bold 2.2rem/1.1 Georgia,serif;color:#ffd060}
    button,a{font:700 1rem/1.2 system-ui;border-radius:9px;color:#ffc954;display:inline-block;padding:1rem 0}
    button{background:#ffd067;color:#2f160a;cursor:pointer;border:0;padding:1rem;margin:1em 0}
    input{accent-color:#ffd067;width:1.25rem;height:1.25rem;vertical-align:middle}p{margin-bottom:1.6rem}
    </style></head><body><main>Goat Lips · Staff only<h1>Private game desk</h1>
    <p>${old?'Private playtest':'Public game'} registrations · ${Number(row?.n||0)}</p>
    <form method="post" action="/desk${old?'?season=practice':''}">
      <p>This download contains private names, emails, phone numbers, visit answers and best scores. Save it on a staff device and keep it private.</p>
      <label><input name="confirm" value="yes" type="checkbox" required> I’m using a private device.</label><br>
      <button type="submit">Download registrations</button>
    </form><a href="/desk${old?'':'?season=practice'}">${old?'View public game registrations':'View private playtest registrations'}</a>
    <br><a href="/">Back to the game</a></main></body></html>`,
    {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
}
export async function POST(req:Request) {
  if (!(await allowed()) || req.headers.get('origin')!==new URL(req.url).origin ||
    req.headers.get('sec-fetch-site')==='cross-site' || Number(req.headers.get('content-length'))>100 ||
    !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
    await req.text()!=='confirm=yes') return blocked()
  return new Response(await privateExport(env,selected(req)),{headers:{...headers,
    'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="goat-lips-private-contacts.csv"'}})
}
