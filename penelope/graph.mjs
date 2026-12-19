// Adaptateur côté serveur uniquement. Aucun transport ni compte fourni par défaut.
const base='https://graph.microsoft.com/v1.0/users/'
const fields='id,conversationId,subject,from,receivedDateTime,hasAttachments'
function segment(value){
 if(typeof value!=='string'||!value||/[\\/\s?#%]/.test(value)||/^\.+$/.test(value))throw Error('Identifiant invalide')
 return encodeURIComponent(value)
}
export function mailbox({address,enabled,transport}){
 if(!/^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(address))throw Error('Boîte désignée requise')
 const root=base+segment(address)
 const known=new Map(),attempted=new Set()
 async function graph(path,data){
  if(enabled()!==true)throw Error('Accès messagerie coupé')
  const result=await transport(root+path,{
   method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{Prefer:'IdType="ImmutableId", outlook.body-content-type="text"','Content-Type':'application/json'},
   body:data?JSON.stringify(data):undefined
  })
  if(!result.ok)throw Error('Graph HTTP '+result.status)
  return result.json()
 }
 return Object.freeze({
  async recent(){
   const page=await graph('/mailFolders/inbox/messages?$top=25&$orderby=receivedDateTime%20desc&$select='+fields)
   known.clear()
   for(const row of page.value)if(row.conversationId)known.set(row.id,row.conversationId)
   return page.value
  },
  async read(id){
   if(!known.has(id))throw Error('Message hors sélection')
   const m=await graph('/messages/'+segment(id)+'?$select='+fields+',body,replyTo')
   if(m.id!==id||known.get(id)!==m.conversationId||m.body?.contentType?.toLowerCase()!=='text')throw Error('Lecture incohérente')
   return m
  },
  async replyDraft(id,text,ledger){
   if(!known.has(id)||!text.trim()||attempted.has(id))throw Error('Brouillon non autorisé ou déjà tenté')
   const thread=known.get(id)
   if(enabled()!==true)throw Error('Accès messagerie coupé')
   attempted.add(id)
   // Réservation durable atomique obligatoire, y compris si la réponse réseau se perd.
   if(await ledger.reserve(address,id)!==true)throw Error('Vérifier les brouillons existants')
   const d=await graph('/messages/'+segment(id)+'/createReply',{message:{body:{contentType:'Text',content:text}}})
   if(!d.id||!d.isDraft||d.conversationId!==thread)throw Error('Brouillon non confirmé, contrôler manuellement')
   await ledger.confirm(address,id,d.id)
   return d.id
  }
 })
}
