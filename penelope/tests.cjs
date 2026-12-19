const fs=require('node:fs'),assert=require('node:assert/strict')
const code=fs.readFileSync(__dirname+'/Homeco.html','utf8').split('<script>')[1].split('const $=')[0]
eval(code+`
const s=start(),a='Bureau',noop=()=>{},m=mails[0]
assert.equal(prepare(s,m).auto[0],'HC-104')
assert.equal(analyze(m).days,'jeudi')
draft(s,m,'Texte',a)
approve(s,m,0,a,noop)
assert.equal(s.jobs[1].status,'verified')
assert.equal(s.drafts[1].body,'Texte')
assert.equal(s.log[1].actor,a)
assert.throws(()=>approve(s,m,0,a,noop))
for(const i of [1,2]){
 assert.equal(prepare(s,mails[i]).matches.length,2)
 assert.equal(prepare(s,mails[i]).auto,null)
 assert.throws(()=>approve(s,mails[i],0,a,noop))
}
for(const i of [3,4,5,6,7,9,10])assert.throws(()=>approve(s,mails[i],0,a,noop))
assert.equal(prepare(s,mails[3]).job.reference,'SAV-040')
assert.ok(prepare(s,mails[4]).denied)
for(const i of [5,6])assert.throws(()=>draft(s,mails[i],'x',a))
assert.match(prepare(s,mails[7]).reply,/téléphone/)
approve(s,mails[8],0,a,noop)
assert.equal(s.jobs[9].status,'pending')
assert.throws(()=>approve(s,mails[8],0,a,noop))
s.records[2].site='Autre'
verify(s,mails[8])
assert.equal(s.jobs[9].status,'pending')
s.records[2].site=site
verify(s,mails[8])
assert.equal(s.jobs[9].status,'verified')
assert.equal(s.records.length,3)
assert.equal(prepare(s,mails[12]).matches[0][0],'HC-208')
assert.equal(prepare(s,mails[13]).matches[0][0],'HC-290')
assert.equal(new Set(mails.map(x=>analyze(x).category)).size,6)
s.crm=false
draft(s,m,'ok',a)
s.mail=false
assert.throws(()=>draft(s,m,'x',a))
console.log('OK - 15 messages, 6 catégories, contrôles et relecture')
`)
