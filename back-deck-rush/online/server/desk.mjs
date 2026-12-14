// Server-rendered registration cards. No tracking scripts or external assets.
const escape = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
const local = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',
  year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
const delivery = state => state==='accepted'?'Accepted by Resend':state==='failed'?'Failed':
  state==='sending'?'Sending':'No email recorded'

export const listStyles=`
.registrations{display:grid;gap:14px;margin:0 0 2rem}
.registrations article{background:#fff5e0;color:#2f2013;border-radius:14px;border:1px solid #f2bc56;overflow:hidden}
.registrations header,.registrations ul,.registrations details{padding:14px 18px;margin:0}
.registrations header{display:flex;align-items:baseline;justify-content:space-between;gap:4px 12px;flex-wrap:wrap}
.registrations h3{margin:0;font:700 1.35rem/1.22 Georgia,serif;overflow-wrap:anywhere}
.registrations time{color:#6a513c;font-size:.84rem;font-weight:650}
.registrations ul{list-style:none;border-top:1px solid #dbc9a7;padding-block:7px}
.registrations li{display:flex;align-items:baseline;gap:6px 16px;flex-wrap:wrap;padding:7px 0;font-size:1rem}
.registrations li b{flex:1;min-width:8rem;overflow-wrap:anywhere}
.registrations li span{color:#654931}
.registrations li strong{color:#1e5044;min-width:4.5rem;text-align:right;font-size:1.14rem}
.registrations details{border-top:1px solid #dbc9a7;background:#f6ebd2;font-size:.96rem;padding-block:0}
.registrations summary{color:#21483d;cursor:pointer;padding:12px 0;font-weight:750}
.registrations dl{display:grid;grid-template-columns:minmax(7rem,auto) 1fr;gap:6px 16px;margin:0 0 16px}
.registrations dt{color:#6b5036}.registrations dd{overflow-wrap:anywhere;margin:0;font-weight:650}
.registrations nav{display:flex;justify-content:space-between;gap:12px}
@media(max-width:520px){
  .registrations header,.registrations ul,.registrations details{padding-inline:13px}
  .registrations dl{grid-template-columns:1fr;gap:1px}.registrations dd{margin-bottom:8px}
  .registrations li{gap:3px 8px}.registrations li b{min-width:5rem}.registrations li span{font-size:.87rem}
}`

export function registrationCards({registrations,page,more},old=false){
  const href=n=>'/desk?'+(old?'season=practice&amp;':'')+'page='+n
  const cards=registrations.map(person=>{
    const scores=person.scores.map(s=>`<li><b>${escape(s.alias)}</b><span>${escape(s.shift)}</span><strong>$${Number(s.tips).toLocaleString('en-US')}</strong></li>`).join('')
    const fields=[['Email',person.email],['Phone',person.phone],['Visit answer',person.visit],['Shirt size',person.shirtSize||'Not supplied'],
      ['Occasional emails',person.updates],['Score receipt',delivery(person.receipt)],['Staff alert',delivery(person.alert)]]
    return `<article>
      <header><h3>${escape(person.name)}</h3><time datetime="${new Date(person.registered).toISOString()}">${escape(local.format(person.registered))}</time></header>
      <ul>${scores||'<li>Registered without a saved score.</li>'}</ul>
      <details><summary>Contact details &amp; email preferences</summary>
        <dl>${fields.map(([key,value])=>'<dt>'+key+'</dt><dd>'+escape(value)+'</dd>').join('')}</dl>
      </details>
    </article>`
  }).join('')
  return `<section class="registrations" aria-label="Registrations">
    ${cards||'<p>No registrations on this page.</p>'}
    ${more||page>1?`<nav>${page>1?' <a href="'+href(page-1)+'">← Newer entries</a>':''}
      ${more?'<a href="'+href(page+1)+'">Older entries →</a>':''}</nav>`:''}
  </section>`
}
