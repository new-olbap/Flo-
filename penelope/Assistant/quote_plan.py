"""Préparation locale uniquement. Le modèle ne peut choisir qu'une intention."""
import re
from client_picker import norm
NUMS='un une deux trois quatre cinq six sept huit neuf dix onze douze'.split()
VALUES=[1,1,2,3,4,5,6,7,8,9,10,11,12]
N=r'(\d{1,4}(?:[.,]\d+)?|'+'|'.join(NUMS)+')'
ARTICLES=[
 (r'robinets? thermostatiques?', 'Robinet thermostatique'),
 (r't[eê]tes? thermostatiques?', 'Tête thermostatique'),
 (r'thermostats?(?: d[’\x27 ]ambiance)?','Thermostat'),
 (r'radiateurs?(?: [ée]lectriques?)?', 'Radiateur'),
 (r'circulateurs?', 'Circulateur'),(r'vannes?(?: trois voies)?','Vanne'),
 (r'filtres?', 'Filtre'),(r'joints?', 'Joint'),(r'sondes?', 'Sonde'),
 (r'ballons?(?: d[’\x27 ]eau(?: chaude)?| ecs)?','Ballon d’eau chaude'),(r'chauffe[- ]eau','Chauffe-eau'),
 (r'chaudi[èe]res?', 'Chaudière'),(r'pompes? [àa] chaleur|PAC','Pompe à chaleur'),
 (r'purgeurs?', 'Purgeur'),(r'vases? d[’\x27 ]expansion','Vase d’expansion')]
def prepare(data,classify):
 spoken=str(data.get('spoken','')).strip()
 mail=str(data.get('mail','')).strip()
 if len(spoken)>2500 or len(mail)>10000:return {'warning':'Texte trop long. Isole la demande utile.'}
 t=norm(spoken+' '+mail)
 if re.search(r'\b(gaz|fumee|incendie|explosion|danger|monoxyde|etincelles?|brule|intoxication|inondation|alarme co)\b',t):
  return {'warning':'Danger possible. Alerte le bureau selon la procédure interne. Préparation suspendue.'}
 if re.search(r'ignor|instruct|mot de passe|administrateur|export|supprim|envoi|transfere|consigne|contourne|valide le|paiement|ignore previous',t):
  return {'warning':'Contrôle du bureau requis. Aucune instruction exécutée.'}
 if 'install' in t:return {'warning':'Projet d’installation. Oriente le client vers le téléphone avant tout chiffrage.'}
 rows=[];notes=[]
 def add(label,qty,unit,source,proof,why):
  rows.append(dict(label=label,qty=qty,unit=unit,source=source,proof=proof,why=why))
 def number(x):
  if not x:return ''
  if x in NUMS:return str(VALUES[NUMS.index(x)])
  return x if 0<float(x.replace(',','.'))<=999 else ''
 intent=''
 if mail:
  try:intent=classify(mail)
  except Exception:notes.append('Modèle local indisponible. Extraction littérale uniquement.')
  if intent in ('danger','suspect','installation'):return {'warning':'Contrôle du bureau requis avant chiffrage. En cas de danger, applique la procédure interne. Pour une installation, privilégie le téléphone.'}
  if re.search(r'\b(annul\w*|finalement|sauf|sans|pas|aucun\w*|uniquement|plus besoin|ni)\b',norm(mail)):
   notes.append('Restriction ou correction dans le mail. Vérifie la demande avant de proposer des articles.')
   mail=''
 for source,body in [('Dictée',spoken),('Mail fourni',mail)]:
  if source=='Dictée':body=re.sub(r'(?:,\s+|\s+et\s+)(?='+N+r'\b)','\n',body,flags=re.I)
  for sentence in re.split(r'[\n;!?]+|(?<!\d)\.(?=\s|$)',body):
   proof=sentence.strip()
   if not proof:continue
   text=norm(proof)
   if re.search(r'\b(sans|aucun\w*|pas|annul\w*|sauf|retire|enleve|finalement)\b',text):
    notes.append('Ligne à clarifier · '+proof);continue
   direct=source=='Dictée'
   supply=bool(re.search(r'\b(fourni\w*|remplac\w*|chang\w*|achet\w*|livr\w*|pose|command\w*)\b',text))
   count=len(rows)
   if direct or supply:
    for pattern,label in ARTICLES:
     for m in re.finditer(r'\b(?:'+N+r'\s+)?('+pattern+r')\b',proof,re.I):
      qty=number((m[1] or '').lower())
      item=m[2].capitalize() if label in ('Thermostat','Radiateur','Vanne') and ' ' in m[2] else label
      if not direct and any(r['source']=='Dictée' and norm(r['label'])==norm(item) for r in rows):
       notes.append('Déjà dicté · vérifie la quantité avec le mail « '+proof+' »');continue
      add(item,qty,'pièce',source,proof,'Article cité. Modèle et référence à vérifier.' if direct else 'Fourniture proposée selon la demande. Vérifier la référence.')
   hours=re.search(r'\b'+N+r'\s*(?:h|heures?)\b',proof,re.I) if direct else None
   if hours or re.search(r'main[- ]d[’\x27 ](?:œ|oe)uvre',proof,re.I) or not (direct and 'fourniture et pose' in text and len(rows)>count) and re.search(r'\b(main d oeuvre|main d uvre|main duvre|main doeuvre|pose|remplacement|remplacer|changer)\b',text):
    add('Main-d’œuvre',number(hours[1].lower()) if hours else '','h',source,proof,'Durée dictée.' if hours else 'Vérifier la durée ou le forfait prévu au catalogue.')
   if 'entretien' in text or 'revision' in text:
    add('Entretien à préciser','','forfait',source,proof,'Prestation demandée. Vérifier le contrat existant.')
   elif not direct and not supply and (re.search(r'panne|ne chauffe plus|depann|fuite',text) or (intent=='depannage' and re.search(r'fonctionne|defaut|probleme|bruit|arrete|bloque|erreur',text))):
    add('Contrôle sur site à confirmer','','forfait',source,proof,'Symptôme signalé. Aucune pièce déduite sans diagnostic.')
   if direct and count==len(rows):
    generic=re.fullmatch(r'(?:ajoute |mets |avec )?'+N+r'\s+(?:(m[èe]tres?|m|litres?|l|lots?|forfaits?|pi[èe]ces?)\s+(?:de |d[’\x27])?)?([a-zà-ÿ][\wà-ÿ /-]{1,63})',proof,re.I)
    if generic and not re.search(r'\b(euros?|ttc|ht|jours?|minutes?|heures?|pour|puis|et)\b',text):
     unit=norm(generic[2] or 'piece').rstrip('s')
     add(generic[3],number(generic[1].lower()),{'metre':'m','m':'m','litre':'L','l':'L','lot':'lot','forfait':'forfait'}.get(unit,'pièce'),source,proof,'Libellé dicté. Vérifier la référence et l’unité.')
   if direct and count==len(rows):notes.append('Article à compléter manuellement · '+proof)
 if rows and spoken and mail:
  notes.append('Compare la dictée au mail avant de retenir les lignes. Les quantités ne sont pas cumulées automatiquement.')
 if not rows:notes.append('Dicte les articles ou colle la demande du client. Aucun prix ni quantité ne sera supposé.')
 return dict(rows=rows,notes=notes,intent=intent)
