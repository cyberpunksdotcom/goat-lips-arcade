'use strict'
const $ = selector => document.querySelector(selector)
const views = Array.from(document.querySelectorAll('[data-view]'))
const photo = $('#main-image')
const enlarged = $('#enlarged')
const sizes = $('#sizes')
const code = $('#code')
const buy = $('#buy')
let selected = '', applied = false, live = false, busy = false, contestClosed = false, orderId
const member = () => ({email:code.elements.email.value.trim(),code:code.elements.code.value.trim()})

function changeView(view) {
  for (const button of views) button.setAttribute('aria-pressed',String(button===view))
  const name = view.dataset.view
  photo.src = view.querySelector('img').src
  $('figcaption').textContent=name==='art'?'Print artwork':'Printify mockup'
  photo.alt = view.getAttribute('aria-label') + ' · Goat Lips Arcade 600 Club'
  $('#photo-frame').className = name
  $('#position').textContent = '0'+(views.indexOf(view)+1)+' / 05'
}
views.forEach(button=>button.addEventListener('click',()=>changeView(button)))
$('#zoom').addEventListener('click',()=>{
  const image = enlarged.querySelector('img')
  enlarged.className = $('#photo-frame').className
  enlarged.setAttribute('aria-label','Enlarged shirt image')
  image.src = photo.src
  image.alt = photo.alt
  enlarged.showModal()
})
$('#size-chart').addEventListener('click',()=>{
  enlarged.className='chart'
  enlarged.setAttribute('aria-label','Shirt size guide')
  enlarged.showModal()
})
enlarged.querySelector('button').addEventListener('click',()=>enlarged.close())
enlarged.addEventListener('click',event=>{if(event.target===enlarged)enlarged.close()})

function render() {
  $('#before').hidden = !applied
  $('#before').textContent = '$30'
  $('#price').textContent = applied ? '$24' : '$30'
  $('#member').textContent = applied ? '600 Club · 20% off applied' : '$24 with a 600 Club code'
  buy.disabled = busy
  buy.textContent = busy ? 'Opening secure checkout…' : !live ? (contestClosed || applied ? 'Play Back Deck Rush ↗' : 'Play for 20% off ↗')
    : !selected ? 'Choose a size' : 'Buy '+selected+' · '+(applied?'$24':'$30')
}
function options(list) {
  sizes.replaceChildren()
  for (const size of list) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = size
    b.setAttribute('aria-pressed','false')
    b.addEventListener('click',()=>{
      selected = size
      orderId = undefined
      for(const candidate of sizes.children)candidate.setAttribute('aria-pressed',String(candidate===b))
      $('#feedback').hidden = true
      render()
    })
    sizes.append(b)
  }
}
async function request(path, body) {
  const response = await fetch('/api/'+path, { cache:'no-store', redirect:'error',
    ...(body?{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}:{}) })
  const data = await response.json()
  if (!response.ok) throw Error(data.error||'Please try again shortly.')
  return data
}
code.addEventListener('input',()=>{
  applied=false
  orderId=undefined
  code.querySelector('output').textContent=''
  render()
})
code.addEventListener('submit',async event=>{
  event.preventDefault()
  const button=code.querySelector('button')
  const output=code.querySelector('output')
  const details=member()
  button.disabled=true
  output.textContent='Checking your score…'
  try{
    const reply=await request('discount',details)
    if (JSON.stringify(member())!==JSON.stringify(details)) return
    applied=reply.discount===20
    output.textContent=applied ? 'Your 600 Club price is $24.' : 'Check the code and the email you registered with.'
  } catch {output.textContent='We couldn’t reach the arcade. Try again in a moment.'}
  finally{button.disabled=false;render()}
})
buy.addEventListener('click',async()=>{
  if(!live){window.location.assign('https://arcade.goatlips.com/');return}
  const feedback=$('#feedback')
  if(!selected){
    feedback.hidden=false
    feedback.textContent='Choose your shirt size above.'
    sizes.querySelector('button')?.focus()
    return
  }
  if(!applied&&(member().code||member().email)){
    $('#redemption').open=true
    code.requestSubmit()
    return
  }
  busy=true
  render()
  try{
    orderId ||= crypto.randomUUID()
    const data=await request('checkout',{size:selected,orderId,...(applied?member():{})})
    const destination=new URL(data.url)
    if(destination.origin!=='https://checkout.stripe.com')throw Error('Checkout could not open.')
    window.location.assign(destination.href)
  }catch(err){
    feedback.textContent=err.message==='Size no longer available.' ? err.message : 'We couldn’t start checkout. No payment was taken. Please try again.'
    feedback.hidden=false
    busy=false
    render()
  }
})
window.addEventListener('pageshow',event=>{if(event.persisted){busy=false;render()}})
async function setup() {
  const params=new URLSearchParams(location.search)
  const gifted=new URLSearchParams(location.hash.slice(1)).get('club')
  if(gifted&&/^GL600-[0-9a-f]{18}$/i.test(gifted)){
    code.elements.code.value=gifted
    $('#redemption').open=true
  }
  if(params.has('checkout')){
    const result=$('#return')
    result.hidden=false
    result.textContent=params.get('checkout')==='cancelled'?'You left checkout. No payment was taken.':
      'Thanks for visiting Stripe. Check your email for your payment receipt.'
  }
  if(location.hash||location.search)history.replaceState({},'',location.pathname)
  let product
  try{product=await request('item')}catch{}
  const available=product?.sizes??['XS','S','M','L','XL','2XL','3XL','4XL','5XL']
  live=product?.ready===true&&available.length>0
  contestClosed=product?.closed===true
  options(available)
  $('#preview').hidden=live
  if (!available.length) $('fieldset').hidden=true
  $('#availability').textContent=live ? 'Printed to order. Any applicable tax is calculated at checkout.' :
    !available.length ? 'All sizes are currently unavailable. Please check back soon.' :
    'Orders are closed for now. Save your 600 Club code for launch.'
  if(live) $('#shipping').textContent='Each shirt is printed to order. Review shipping and any applicable tax in Stripe before paying.'
  if(contestClosed){
    $('.ticker').textContent='Goat Lips Arcade · The 600 Club contest has closed'
    $('#club-info summary').textContent='Using a 600 Club code'
    $('#club-rules').textContent='This contest has ended. Players with a qualifying 600 Club code can still take 20% off.'
  }
  render()
}
setup()
