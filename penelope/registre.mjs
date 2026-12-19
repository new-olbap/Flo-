// Node 24. Un fichier par entreprise et par environnement.
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function openLedger(path){
 const db=new DatabaseSync(path)
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS drafts(box TEXT,msg TEXT,ref TEXT,PRIMARY KEY(box,msg));
 CREATE TABLE IF NOT EXISTS sav(thread TEXT PRIMARY KEY,msg TEXT UNIQUE, actor TEXT, payload TEXT, stamp TEXT, state TEXT,ref TEXT);
 CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP, thread TEXT, actor TEXT, event TEXT);`)
 const run=(q,...args)=>db.prepare(q).run(...args)
 const event=(thread,actor,verb)=>run('INSERT INTO journal(thread,actor,event) VALUES(?,?,?)',thread,actor,verb)
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}
 }
 const get=thread=>db.prepare('SELECT * FROM sav WHERE thread=?').get(thread)
 function preview({thread,msg,client,site,note}){
  const payload={thread,msg,client,site,note}
  if(Object.values(payload).some(x=>typeof x!=='string'||!x.trim()))throw Error('Champs incomplets')
  return {...payload,stamp:hash(payload)}
 }
 async function verify(thread,api){
  const job=get(thread)
  if(!job)throw Error('Validation absente')
  if(job.state==='verified')return job
  const p=JSON.parse(job.payload)
  try{
   if(api.canRead()!==true)throw Error()
   const rows=await api.findInFile(p.client,p.site,job.stamp)
   if(rows.length!==1||rows[0].stamp!==job.stamp||!['client','site','note'].every(k=>rows[0][k]===p[k]))throw Error()
   atomic(()=>{
    if(run("UPDATE sav SET state='verified',ref=? WHERE thread=? AND state='pending'",rows[0].ref||null,thread).changes)
     event(thread,'Agent IA Homeco','Vérifié')
   })
  }catch{event(thread,'Agent IA Homeco','Non confirmé • contrôle manuel')}
  return get(thread)
 }
 return {
  close:()=>db.close(),preview,get,verify,
  reserve:(box,msg)=>run('INSERT OR IGNORE INTO drafts(box,msg) VALUES(?,?)',box,msg).changes===1,
  confirm:(box,msg,ref)=>{if(!run('UPDATE drafts SET ref=? WHERE box=? AND msg=? AND ref IS NULL',ref,box,msg).changes)throw Error('Réservation absente')},
  async approve(serverProposal,acceptedStamp,actor,api){
   const p=preview(serverProposal)
   if(p.stamp!==acceptedStamp||typeof actor!=='string'||!actor.trim())throw Error('Validation obsolète ou identité absente')
   if(api.canRead()!==true||api.canCreate()!==true)throw Error('Saisie manuelle requise')
   atomic(()=>{
    run("INSERT INTO sav VALUES(?,?,?,?,?,'pending',NULL)",p.thread,p.msg,actor,JSON.stringify(p),p.stamp)
    event(p.thread,actor,'Création autorisée')
   })
   try{
    if(api.canCreate()!==true)throw Error()
    await api.createSav(Object.freeze({...p}))
   }catch{event(p.thread,'Agent IA Homeco','Résultat incertain • aucune répétition')}
   return verify(p.thread,api)
  }
 }
}
