import {openLedger} from './registre.mjs'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=mkdtempSync(join(tmpdir(),'chauffage-test-')),path=join(dir,'test.db')
let db=openLedger(path),other=openLedger(path),rows=[],visible=false
const api={canRead:()=>true,canCreate:()=>true,createSav:async p=>{rows.push(p);throw Error('timeout')},findInFile:async()=>visible?rows:[]}
const p=db.preview({thread:'test',msg:'1',client:'HC-104',site:'Tours',note:'PAC en panne'})
await assert.rejects(db.approve({...p,note:'modifié'},p.stamp,'Camille',api))
await assert.rejects(db.approve(p,p.stamp,'Camille',{...api,canCreate:()=>false}))
assert.ok(db.reserve('boite','1'))
assert.ok(!other.reserve('boite','1'))
db.confirm('boite','1','b')
const attempts=await Promise.allSettled([db,other].map(d=>d.approve(p,p.stamp,'Camille',api)))
assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
assert.equal(rows.length,1)
assert.equal(db.get('test').state,'pending')
db.close();other.close()
db=openLedger(path)
await assert.rejects(db.approve(p,p.stamp,'Camille',api))
visible=true
rows[0]={...p,site:'ailleurs'}
assert.equal((await db.verify('test',api)).state,'pending')
rows[0]={...p,ref:'SAV-123'}
assert.equal((await db.verify('test',api)).ref,'SAV-123')
assert.equal(rows.length,1)
assert.equal(db.get('test').actor,'Camille')
db.close()
rmSync(dir,{recursive:true})
console.log('OK SQLite • validations concurrentes, panne, redémarrage, relecture')
