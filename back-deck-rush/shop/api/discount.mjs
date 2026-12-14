import { club, discount, failure, input, json } from '../lib/catalog.mjs'
export async function verify(request,send=fetch){
  try{return json({discount:await club(await input(request),send)?discount:0})}
  catch(error){return failure(error)}
}
export default {fetch:r=>verify(r)}
