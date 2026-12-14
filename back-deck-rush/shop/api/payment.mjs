import { connected, json } from '../lib/catalog.mjs'
import { handlePaid, stripeClient } from '../lib/payment.mjs'

export async function payment(request,env=process.env,client,send=fetch) {
  if(request.method!=='POST')return json({error:'Unexpected request.'},405)
  if(!connected(env)||!env.STRIPE_WEBHOOK_SECRET||!env.STRIPE_SECRET_KEY||!env.GOAT_SHOP_KEY)
    return json({error:'Payments unavailable.'},503)
  if(Number(request.headers.get('content-length'))>512000)return json({error:'Request too large.'},413)
  let event
  try {
    client ||= stripeClient(env)
    const bytes=Buffer.from(await request.arrayBuffer())
    if(bytes.length>512000)throw new Error()
    event=client.webhooks.constructEvent(bytes,request.headers.get('stripe-signature')||'',env.STRIPE_WEBHOOK_SECRET)
  } catch {return json({error:'Invalid signature.'},400)}
  try {
    await handlePaid(event,env,client,send)
    return json({received:true})
  }catch{return json({error:'Order requires confirmation.'},503)}
}
export default {fetch:request=>payment(request)}
