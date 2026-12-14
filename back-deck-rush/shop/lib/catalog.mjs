export const productName='Goat Lips Arcade – 600 Club Tee'
export const sizes=Object.freeze(['XS','S','M','L','XL','2XL','3XL','4XL','5XL'])
export const retail=3000
export const discount=20
export const memberPrice=Math.round(retail*(100-discount)/100)
export const shipping=495
export const origin='https://shop.goatlips.com'
const service='https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site'
export const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
export class ShopError extends Error {
  constructor(message,status=400){super(message);this.status=status}
}
export async function input(request){
  const originHeader=request.headers.get('origin')
  if(request.method!=='POST' || request.headers.get('sec-fetch-site')==='cross-site' ||
     (originHeader && originHeader!==new URL(request.url).origin))throw new ShopError('Use the shop page.',403)
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new ShopError('Expected a JSON request.',415)
  if(Number(request.headers.get('content-length'))>1200)throw new ShopError('Request too large.',413)
  const text=await request.text()
  if(text.length>1200)throw new ShopError('Request too large.',413)
  try{
    const result=JSON.parse(text)
    if(!result || typeof result!=='object'||Array.isArray(result))throw new Error()
    return result
  }catch{throw new ShopError('Please try again.')}
}
export const failure=err=>err instanceof ShopError ? json({error:err.message},err.status):json({error:'The shop is temporarily unavailable.'},503)
async function responseJSON(response){
  if(!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new ShopError('Please try again shortly.',503)
  return response.json()
}
export async function arcade(path,data,key,send=fetch) {
  const headers={Accept:'application/json'}
  if(data)headers['Content-Type']='application/json'
  if(key)headers.Authorization='Bearer '+key
  return responseJSON(await send(service+'/api/'+path,{headers,method:data?'POST':'GET',redirect:'error',
    cache:'no-store',signal:AbortSignal.timeout(6000),...(data?{body:JSON.stringify(data)}:{})}))
}
export async function club(input,send=fetch){
  const code=typeof input.code==='string'?input.code.trim().toUpperCase():''
  const email=typeof input.email==='string'?input.email.trim().toLowerCase():''
  if(!/^GL600-[0-9A-F]{18}$/.test(code)||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return false
  return (await arcade('club',{code,email},null,send)).discount===discount
}
export function connected(env) {
  return Boolean(env.PRINTIFY_API_TOKEN && /^\d+$/.test(env.PRINTIFY_SHOP_ID) && /^[a-f0-9]{24}$/.test(env.PRINTIFY_PRODUCT_ID))
}
export function checkoutReady(env){
  return connected(env) && env.GOAT_SALES==='open' && /^sk_live_/.test(env.STRIPE_SECRET_KEY) &&
    /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET) && env.GOAT_SHOP_KEY?.length>=32
}
export async function printify(env,suffix,data,send=fetch){
  if(!connected(env))throw new ShopError('The shirt is still in preview.',503)
  const base='https://api.printify.com/v1/shops/'+env.PRINTIFY_SHOP_ID+'/'
  return responseJSON(await send(base+suffix,{method:data?'POST':'GET',redirect:'error',cache:'no-store',
    signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.PRINTIFY_API_TOKEN,'User-Agent':'Goat Lips Shop/1.0','Content-Type':'application/json'},
    ...(data?{body:JSON.stringify(data)}:{})}))
}
export async function variants(env,send=fetch){
  const product=await printify(env,'products/'+env.PRINTIFY_PRODUCT_ID+'.json',null,send)
  if(product.id!==env.PRINTIFY_PRODUCT_ID||String(product.shop_id)!==env.PRINTIFY_SHOP_ID||
    product.blueprint_id!==12||product.print_provider_id!==99)throw new ShopError('Please check back shortly.',503)
  const available=new Map()
  for(const size of sizes){
    const found=product.variants.find(v=>v.title==='Black / '+size && v.is_enabled && v.is_available &&
      v.price===retail && v.cost>0 && v.cost<memberPrice)
    if(found)available.set(size,found.id)
  }
  return available
}
