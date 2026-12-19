import {mailbox} from './graph.mjs'
import assert from 'node:assert/strict'
let active=false, calls=[], reservations=new Set()
const ledger={reserve:async(b,id)=>{if(reservations.has(id))return false;reservations.add(id);return true},confirm:async()=>{}}
const row={id:'a=',conversationId:'fil'}
const config={address:'bureau@example.test',enabled:()=>active,transport:async(url,opt)=>{
 calls.push([url,opt])
 assert.ok(url.startsWith('https://graph.microsoft.com/v1.0/users/bureau%40example.test/'))
 return {ok:true,json:async()=>url.includes('inbox')?{value:[row]}:opt.method==='GET'?{...row,body:{contentType:'text'}}:{id:'b',conversationId:'fil',isDraft:true}}
}}
const box=mailbox(config)
await assert.rejects(box.recent())
active=true
await box.recent()
await assert.rejects(box.read('../other'))
await box.read(row.id)
assert.equal(await box.replyDraft(row.id,'Bonjour',ledger),'b')
await assert.rejects(box.replyDraft(row.id,'Bonjour',ledger))
const other=mailbox(config)
await other.recent()
await assert.rejects(other.replyDraft(row.id,'Bonjour',ledger))
assert.deepEqual(calls.map(x=>x[1].method),['GET','GET','POST','GET'])
assert.ok(calls[2][0].endsWith('/a%3D/createReply'))
active=false
await assert.rejects(box.read(row.id))
console.log('OK Graph simulé • boîte unique, coupure, lecture, brouillon et doublon')
