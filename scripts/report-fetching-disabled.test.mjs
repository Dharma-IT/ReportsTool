import assert from 'node:assert/strict'
import {loadConfigFromFile} from 'vite'
let externalRequests=0
globalThis.fetch=async()=>{externalRequests++;throw Error('Disabled report must not call upstream services')}
const {config}=await loadConfigFromFile({command:'serve',mode:'development'})
const handlers=new Map()
config.plugins.flat(Infinity).find(p=>p?.name==='aircall-agent-report-api').configureServer({middlewares:{use:(path,handler)=>{const list=handlers.get(path)||[];list.push(handler);handlers.set(path,list)}}})
for(const route of ['/api/weekly-report','/api/agent-report'])for(const method of ['GET','POST']){
 let body;const response={statusCode:0,setHeader(){},end(text){body=JSON.parse(text)}}
 await handlers.get(route)[0]({url:'/?refresh=aircall&mode=live',method},response)
 assert.equal(response.statusCode,410)
 assert.match(body.message,/fetching is disabled/)
}
assert.equal(externalRequests,0)
console.log('Weekly and Customer Care routes reject legacy fetch/refresh/upload requests before any upstream work')
