import { arcade, checkoutReady, connected, json, sizes, variants } from '../lib/catalog.mjs'
export async function item(request,env=process.env,send=fetch){
  if(request.method!=='GET')return json({error:'Use GET.'},405)
  const [available,board]=await Promise.all([
    connected(env)?variants(env,send).catch(()=>null):null,
    arcade('board/4',null,null,send).catch(()=>null)
  ])
  return json({ready:Boolean(checkoutReady(env)&&available?.size&&board?.challenge?.id==='encore-600-v1'),
    sizes:available?[...available.keys()]:sizes,closed:board?.challenge?.closed===true})
}
export default {fetch:r=>item(r)}
