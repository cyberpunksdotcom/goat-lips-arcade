import Stripe from 'stripe'
import { createHmac } from 'node:crypto'
import { arcade, club, checkoutReady, memberPrice, origin, printify, productName, retail,
  shipping, ShopError, sizes, variants } from './catalog.mjs'

export const stripeClient=env=>new Stripe(env.STRIPE_SECRET_KEY,{timeout:10000,maxNetworkRetries:1})
const proof=(env,value)=>createHmac('sha256',env.GOAT_SHOP_KEY).update('goat-tee-v1:'+value).digest('hex')
const buyer=(env,email)=>proof(env,'buyer:'+email.trim().toLowerCase())
const brand='goat-lips-600-tee'

export async function startCheckout(input,env,client,send=fetch){
  if (!checkoutReady(env))throw new ShopError('Orders are not open yet.',503)
  if (!sizes.includes(input.size)||typeof input.orderId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(input.orderId))
    throw new ShopError('Choose a size and try again.')
  const member=Boolean(input.code||input.email)
  if(member&&!await club(input,send))throw new ShopError('Check your 600 Club code and registration email.',403)
  const email=member?input.email.trim().toLowerCase():''
  const unit=member?memberPrice:retail
  const variant=(await variants(env,send)).get(input.size)
  if (!variant)throw new ShopError('Size no longer available.',409)
  const order='GL-'+proof(env,JSON.stringify([input.orderId,variant,unit,email])).slice(0,32)
  const metadata={store:brand,reference:order,product:env.PRINTIFY_PRODUCT_ID,
    variant:String(variant),size:input.size,price:String(unit),member:member?buyer(env,email):'none'}
  const options={
    mode:'payment',payment_method_types:['card'],client_reference_id:order,
    shipping_address_collection:{allowed_countries:['US']},phone_number_collection:{enabled:true},
    ...(member?{customer_email:email}:{}),metadata,
    payment_intent_data:{metadata:{reference:order,store:brand},description:productName+' · '+input.size},
    automatic_tax:{enabled:true},
    line_items:[{quantity:1,price_data:{
      currency:'usd',unit_amount:unit,tax_behavior:'exclusive',
      product_data:{name:productName,description:'Black · '+input.size+(member?' · 600 Club 20% off':''),tax_code:'txcd_30011000',
        images:[origin+'/media/tee.jpg']}
    }}],
    shipping_options:[{shipping_rate_data:{type:'fixed_amount',fixed_amount:{amount:shipping,currency:'usd'},
      tax_behavior:'exclusive',display_name:'Standard US shipping'}}],
    success_url:origin+'/?checkout=returned',
    cancel_url:origin+'/?checkout=cancelled'
  }
  const checkout=await client.checkout.sessions.create(options,{idempotencyKey:order})
  if(!checkout.url || new URL(checkout.url).origin!=='https://checkout.stripe.com') throw new ShopError('Could not start checkout.',503)
  return {url:checkout.url}
}

export function orderDetails(session,env){
  const meta=session.metadata||{}
  const details=session.customer_details||{}
  const location=session.collected_information?.shipping_details??session.shipping_details
  const address=location?.address
  const lines=session.line_items?.data
  const isClub=meta.member!=='none'
  const paid=isClub?memberPrice:retail
  const variant=Number(meta.variant)
  if(session.mode!=='payment'||session.status!=='complete'||session.payment_status!=='paid'||!session.livemode||
    meta.store!==brand||!/^GL-[a-f0-9]{32}$/.test(meta.reference)||session.client_reference_id!==meta.reference||
    meta.product!==env.PRINTIFY_PRODUCT_ID||!Number.isSafeInteger(variant)||variant<=0||!sizes.includes(meta.size)||
    session.currency!=='usd'||session.amount_subtotal!==paid||String(paid)!==meta.price||
    session.shipping_cost?.amount_subtotal!==shipping||session.amount_total<paid+shipping||
    session.total_details?.amount_discount!==0||session.automatic_tax?.status!=='complete'||
    !lines||lines.length!==1||lines[0].quantity!==1||lines[0].price?.unit_amount!==paid||
    !details.email||!details.phone||!location?.name?.trim()||address?.country!=='US'||
    !address.city||!address.postal_code||!address.line1||!address.state||
    (isClub && buyer(env,details.email)!==meta.member))throw new ShopError('Order requires review.',409)
  const [first,...rest]=location.name.trim().split(/\s+/)
  return {
    external_id:meta.reference,
    line_items:[{product_id:meta.product,variant_id:variant,quantity:1,external_id:meta.reference+'-1'}],
    shipping_method:1,send_shipping_notification:true,
    address_to:{first_name:first,last_name:rest.join(' ')||first,email:details.email,phone:details.phone,
      address1:address.line1,address2:address.line2||'',city:address.city,region:address.state,
      zip:address.postal_code,country:address.country}
  }
}

export async function handlePaid(event,env,client,send=fetch){
  if (!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return 'ignored'
  const eventSession=event.data.object
  if(!event.livemode||!eventSession.livemode||eventSession.metadata?.store!==brand||
    eventSession.payment_status!=='paid')return 'ignored'
  const reference=eventSession.metadata.reference
  if(!/^GL-[a-f0-9]{32}$/.test(reference))throw new ShopError('Invalid reference.')
  const handoff=async action=>(await arcade('shop',{action,reference},env.GOAT_SHOP_KEY,send)).state
  // Never trust the browser return URL. Only the signed webhook and a fresh
  // lookup of the paid Checkout Session can start an order.
  const session=await client.checkout.sessions.retrieve(eventSession.id,{expand:['line_items']})
  if(session.metadata?.reference!==reference)throw new ShopError('Invalid reference.')
  const state=await handoff('claim')
  if(state==='queued')return 'duplicate'
  if(state!=='claimed'){
    // A previous delivery may have lost its response after creating an order.
    // Reconcile that external ID without risking a second paid print.
    const orders=await printify(env,'orders.json?external_id='+encodeURIComponent(reference),null,send)
    if(orders.data?.some(o=>o.metadata?.shop_order_id===reference||o.external_id===reference)){
      await handoff('queued')
      return 'reconciled'
    }
    throw new ShopError('Order pending confirmation.',503)
  }
  try {
    const order=orderDetails(session,env)
    const result=await printify(env,'orders.json',order,send)
    if(!result?.id)throw new ShopError('Confirm the order in Printify.',503)
    await handoff('queued')
    return 'queued'
  } catch {
    await handoff('review').catch(()=>{})
    throw new ShopError('Check the private order desk.',503)
  }
}
