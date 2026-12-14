import { checkoutReady, failure, input, json, origin } from '../lib/catalog.mjs'
import { stripeClient, startCheckout } from '../lib/payment.mjs'

export default {async fetch(request){
  if(!checkoutReady(process.env))return json({error:'Orders are not open yet.'},503)
  if(new URL(request.url).origin!==origin)return json({error:'Use the Goat Lips shop.'},403)
  try {
    return json(await startCheckout(await input(request),process.env,stripeClient(process.env)))
  }catch(error){return failure(error)}
}}
