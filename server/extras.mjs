import {buildHistory} from './history.mjs'
import {buildImpact,buildLines} from './impact.mjs'
import {buildBadges} from './badges.mjs'

const endpoints = new Map([
  ['/api/history',buildHistory],['/api/impact',buildImpact],
  ['/api/lines',buildLines],['/api/badges',buildBadges]
])
export const extraPaths = [...endpoints.keys()]

export async function readExtra(path,session,options,res,builders=endpoints) {
  const cancel=new AbortController()
  const signal=AbortSignal.any([cancel.signal,AbortSignal.timeout(path==='/api/badges'?18000:65000)])
  res.once('close',()=>cancel.abort())
  session.extras??=new Map()
  if(session.extras.has(path)) throw Object.assign(new Error('busy'),{status:409})
  session.extras.set(path,cancel)
  try {
    const result=await builders.get(path)({...options,token:session.token,signal})
    signal.throwIfAborted()
    return result
  } finally {
    session.extras.delete(path)
  }
}
