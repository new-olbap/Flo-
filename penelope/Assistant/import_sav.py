import csv,io,datetime,unicodedata
def normalize(s):
 return ''.join(x for x in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(x))
def read(text):
 data=csv.DictReader(io.StringIO(text.lstrip('\ufeff')),delimiter=';')
 fields=['reference','client','statut','dernier_contact','suivi']
 if data.fieldnames!=fields:raise ValueError('Utiliser les en-têtes du fichier exemple.')
 rows={}
 for row in data:
  if len(rows)>=2000 or None in row or not all((row.get(k) or '').strip() for k in fields):raise ValueError('Ligne incomplète ou fichier trop volumineux.')
  ref=row['reference'].strip().upper()
  if ref in rows:raise ValueError('Référence en double.')
  state=normalize(row['statut'].strip())
  if state not in ('attente client','attente bureau','cloture'):raise ValueError('Statut inconnu. Vérifiez le modèle.')
  for k in fields[-2:]:row[k]=datetime.date.fromisoformat(row[k].strip())
  if state!='cloture' and row['suivi']<=datetime.date.today():rows[ref]=row
  else:rows[ref]=None
 return [r for r in sorted(filter(None,rows.values()),key=lambda r:r['suivi'])]
def report(text):
 try:rows=read(text)
 except (ValueError,csv.Error):return 'CSV invalide. Vérifiez les colonnes, dates, références uniques et statuts selon le modèle.'
 return f'{len(rows)} suivi(s) à examiner · lecture locale uniquement\n\n'+'\n\n'.join(f"{r['reference']} · {r['client']} · {r['statut']}\nDernier contact le {r['dernier_contact']:%d/%m/%Y} · suivi prévu le {r['suivi']:%d/%m/%Y}" for r in rows)
