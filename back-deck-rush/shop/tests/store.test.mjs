import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import Stripe from 'stripe'
import { item } from '../api/item.mjs'
import { verify } from '../api/discount.mjs'
import { payment } from '../api/payment.mjs'
import { startCheckout, handlePaid } from '../lib/payment.mjs'
import { checkoutReady, shipping, origin, sizes } from '../lib/catalog.mjs'

const pid='b'.repeat(24)
const env={STRIPE_SECRET_KEY:['sk','live','simulation'].join('_'),STRIPE_WEBHOOK_SECRET:['whsec','simulation'].join('_'),PRINTIFY_API_TOKEN:'simulated-token',
  PRINTIFY_PRODUCT_ID:pid,PRINTIFY_SHOP_ID:'19000',GOAT_SHOP_KEY:'x'.repeat(54),GOAT_SALES:'open'}
const email='test@example.test',code='GL600-0123456789ABCDEF01'
const request=(path,data)=>new Request(origin+'/api/'+path,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(data)})

function setup(){
  const state={calls:[],created:null,session:null,handedOff:null,orders:[],skipResponse:false}
  const client={
    webhooks:new Stripe('sk_test_mock').webhooks,
    checkout:{sessions:{
      create:async (options,opts)=>{
        state.created={options,opts}
        return {url:'https://checkout.stripe.com/c/pay/checkout_simulation'}
      },
      retrieve:async id=>{assert.equal(id,'cs_mock');return state.session}
    }}
  }
  const send=async (input,options)=>{
    const u=new URL(input)
    const body=options.body?JSON.parse(options.body):{}
    state.calls.push([u.pathname,options.method])
    if(u.hostname==='api.printify.com'){
      assert.equal(options.headers.Authorization,'Bearer simulated-token')
      if(u.pathname.endsWith('/products/'+pid+'.json')){
        return Response.json({id:pid,shop_id:19000,blueprint_id:12,print_provider_id:99,
          variants:sizes.map((size,i)=>({title:'Black / '+size,id:200+i,is_enabled:true,is_available:size!=='5XL',price:3000,cost:1400}))})
      }
      assert.equal(u.pathname,'/v1/shops/19000/orders.json')
      if(options.method==='GET')return Response.json({data:state.orders})
      state.orders.push(body)
      if(state.skipResponse)throw Error('lost response')
      return Response.json({id:'simulated-order'})
    }
    assert.equal(u.hostname,'goat-lips-back-deck-rush.chivalrouspike.chatgpt.site')
    assert.ok(!JSON.stringify(options).includes(env.PRINTIFY_API_TOKEN))
    if(u.pathname==='/api/board/4')return Response.json({challenge:{closed:false,id:'encore-600-v1'}})
    if(u.pathname==='/api/club')return Response.json({discount:body.code===code&&body.email===email?20:0})
    assert.equal(u.pathname,'/api/shop')
    assert.equal(options.headers.Authorization,'Bearer '+env.GOAT_SHOP_KEY)
    if(body.action==='claim'&&state.handedOff===null){state.handedOff='submitting';return Response.json({state:'claimed'})}
    if(body.action!=='claim')state.handedOff=body.action
    return Response.json({state:state.handedOff})
  }
  async function paid(qualifies=true){
    await startCheckout({size:'L',orderId:randomUUID(),...(qualifies?{code,email}:{})},env,client,send)
    const o=state.created.options,unit=o.line_items[0].price_data.unit_amount
    state.session={id:'cs_mock',mode:'payment',metadata:o.metadata,client_reference_id:o.client_reference_id,status:'complete',
      livemode:true,amount_subtotal:unit,amount_total:unit+shipping,shipping_cost:{amount_subtotal:shipping},total_details:{amount_discount:0},
      automatic_tax:{status:'complete'},payment_status:'paid',currency:'usd',
      line_items:{data:[{quantity:1,price:{unit_amount:unit}}]},customer_details:{email,phone:'8505550100'},
      collected_information:{shipping_details:{name:'Shop Customer',address:{country:'US',state:'FL',postal_code:'32514',city:'Pensacola',line1:'123 Test Street'}}}}
    return {livemode:true,type:'checkout.session.completed',data:{object:state.session}}
  }
  return {state,send,client,paid}
}

test('the shop header serves the complete restaurant logo at its natural aspect ratio',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url))
  const page=read('../public/index.html').toString()
  assert.match(page,/src="\/media\/goat-lips.webp" width="2172" height="724"/)
  assert.ok(read('../public/media/goat-lips.webp').equals(read('../../assets/art/logo.webp')))
})

test('shop stays in preview unless payments, provider and order protection are configured',async()=>{
  const {send}=setup()
  assert.equal(checkoutReady(env),true)
  for(const key of Object.keys(env))assert.equal(checkoutReady({...env,[key]:''}),false)
  assert.equal(checkoutReady({...env,STRIPE_SECRET_KEY:'sk_test_mock'}),false)
  const page=new Request(origin+'/api/item')
  const preview=await (await item(page,{},send)).json()
  assert.equal(preview.ready,false)
  const data=await (await item(page,env,send)).json()
  assert.equal(data.ready,true)
  assert.equal(data.sizes.includes('5XL'),false)
  assert.doesNotMatch(JSON.stringify(data),/sk_live|PRINTIFY|test@example|GOAT_SHOP/)
  await assert.rejects(startCheckout({}, {}, {},send),/not open/)
})

test('a code is checked with the registration address and never returned to the browser',async()=>{
  const {send}=setup()
  const good=await verify(request('discount',{email,code}),send)
  assert.deepEqual(await good.json(),{discount:20})
  assert.match(good.headers.get('cache-control'),/no-store/)
  assert.deepEqual(await (await verify(request('discount',{email:'other@example.test',code}),send)).json(),{discount:0})
  const foreign=request('discount',{email,code})
  foreign.headers.set('origin','https://invalid.example')
  assert.equal((await verify(foreign,send)).status,403)
})

test('shop sets every amount server-side, fixes quantity and refuses invalid sizes and club claims',async()=>{
  const {state,client,send}=setup()
  const form={size:'L',orderId:randomUUID(),quantity:20,price:1,shipping:0,discount:100,variant:47}
  await startCheckout(form,env,client,send)
  const original=state.created
  assert.equal(original.options.line_items[0].price_data.unit_amount,3000)
  assert.equal(original.options.line_items[0].quantity,1)
  assert.equal(original.options.metadata.variant,'203')
  assert.deepEqual(original.options.shipping_address_collection.allowed_countries,['US'])
  assert.equal(original.options.shipping_options[0].shipping_rate_data.fixed_amount.amount,495)
  assert.equal(original.options.automatic_tax.enabled,true)
  await startCheckout(form,env,client,send)
  assert.equal(original.opts.idempotencyKey,state.created.opts.idempotencyKey)
  await startCheckout({...form,code,email},env,client,send)
  assert.notEqual(original.opts.idempotencyKey,state.created.opts.idempotencyKey)
  assert.equal(state.created.options.line_items[0].price_data.unit_amount,2400)
  assert.equal(state.created.options.shipping_options[0].shipping_rate_data.fixed_amount.amount,495)
  assert.equal(state.created.options.customer_email,email)
  assert.ok(!JSON.stringify(state.created.options.metadata).includes(code))
  assert.ok(!JSON.stringify(state.created.options.metadata).includes(email))
  await assert.rejects(startCheckout({...form,size:'5XL'},env,client,send),/available/)
  await assert.rejects(startCheckout({...form,size:'No'},env,client,send),/Choose a size/)
  await assert.rejects(startCheckout({...form,code,email:'bad@example.test'},env,client,send),/registration email/)
  assert.equal(state.orders.length,0)
})

test('signed Stripe session is rechecked and only one verified order enters Printify',async()=>{
  const {state,client,send,paid}=setup(),event=await paid()
  const payload=JSON.stringify(event)
  const signature=client.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET})
  const invoke=sig=>payment(new Request(origin+'/api/payment',{method:'POST',body:payload,headers:{'stripe-signature':sig}}),env,client,send)
  assert.equal((await invoke('untrusted')).status,400)
  assert.equal(state.orders.length,0)
  assert.equal((await invoke(signature)).status,200)
  assert.equal((await invoke(signature)).status,200)
  assert.equal(state.orders.length,1)
  assert.deepEqual(state.orders[0].line_items[0],{external_id:state.session.client_reference_id+'-1',product_id:pid,variant_id:203,quantity:1})
  assert.equal(state.orders[0].address_to.country,'US')
  assert.equal(state.handedOff,'queued')
  assert.ok(!JSON.stringify(state.orders[0]).includes(code))
})

test('no fulfillment from unpaid, other-store, test-mode, altered price, email or shipping data',async()=>{
  for(const field of ['unpaid','store','test','price','email','country','quantity']){
    const {state,client,send,paid}=setup(),event=await paid()
    if(field==='unpaid')event.data.object.payment_status='unpaid'
    if(field==='store')event.data.object.metadata.store='another-store'
    if(field==='test')event.livemode=false
    if(field==='email')state.session.customer_details.email='wrong@example.test'
    if(field==='country')state.session.collected_information.shipping_details.address.country='CA'
    if(field==='quantity')state.session.line_items.data[0].quantity=8
    if(field==='price')state.session.amount_subtotal=100
    const status=await handlePaid(event,env,client,send).catch(()=>state.handedOff)
    assert.ok(['ignored','review'].includes(status))
    assert.equal(state.orders.length,0)
  }
})

test('an uncertain order is reconciled by external ID, never printed twice',async()=>{
  const {state,client,send,paid}=setup(),event=await paid(false)
  state.skipResponse=true
  await assert.rejects(handlePaid(event,env,client,send),/desk/)
  assert.equal(state.handedOff,'review')
  assert.equal(await handlePaid(event,env,client,send),'reconciled')
  assert.equal(state.orders.length,1)
  assert.equal(state.handedOff,'queued')
})
