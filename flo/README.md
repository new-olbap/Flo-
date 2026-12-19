# Homeco Maintenance (ex-FLO)

Étape 02 du plan : dashboard interactif avec données fictives (style **Coral Glass**).

```bash
cd flo
npm install
npm run dev   # http://localhost:3000
```

- Couleurs : tokens dans `src/app/globals.css` (`:root`) — changer `--accent`, `--accent-2`, `--bg` pour tester une autre direction.
- Données de démo du dashboard : `src/lib/demo.ts` (remplacées à l’étape 04).
- Menu / pages : `src/lib/nav.ts`. Les pages autres que le dashboard affichent pour l’instant leurs actions prévues.

Stack : Next.js 15 (App Router) · Tailwind CSS 4 · Motion · Lucide · Recharts.

## Comptes et entreprises (étape 03)

1. Supabase > **SQL Editor** : coller et exécuter `supabase/migrations/0001_comptes.sql`.
2. Puis exécuter `supabase/tests/isolation.sql` : doit afficher `OK : isolation vérifiée` (tout est annulé ensuite).
3. Supabase > **Authentication > URL Configuration** : Site URL `http://localhost:3000`, Redirect URLs `http://localhost:3000/**`.
4. Créer `flo/.env.local` :
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<projet>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<clé anon / publishable>
   ```

Rôles : `owner` (tout, dont l’abonnement), `admin` (entreprise + équipe sauf propriétaires), `member` (lecture de l’entreprise).
Les règles d’accès sont dans la base (RLS), pas seulement dans l’interface.

Test d’isolation sur le vrai projet (crée 2 comptes test-flo-…@mailinator.com, « Confirm email » doit être désactivé) :
```bash
node --env-file=.env.local scripts/check-isolation.mjs
```

Test d’isolation sur un PostgreSQL local (sans Supabase) :
```bash
psql -d <base_vide> -v ON_ERROR_STOP=1 -f supabase/tests/local_stub.sql \
  -f supabase/migrations/0001_comptes.sql -f supabase/tests/isolation.sql
```

## Synchronisation avec l’agenda du téléphone (migration 0009)

1. Supabase > **SQL Editor** : coller et exécuter `supabase/migrations/0009_calendrier.sql`.
2. Vérifier avec `supabase/tests/calendrier.sql` (tout est annulé ensuite) : doit afficher `OK : synchronisation d'agenda vérifiée`.
3. Dans FLO : **Paramètres > Mes rendez-vous dans l’agenda de mon téléphone** → « Ajouter à Google Agenda » ou « Ajouter à l’iPhone ».

Chaque personne a un lien secret `/cal/<jeton>.ics` (lecture seule, sans les rendez-vous annulés, 60 jours passés et 1 an à venir).
Google relit le lien toutes les quelques heures, Apple environ toutes les heures. Test du format : `node scripts/test-ics.mjs`.

## Page de présentation (site public)

- Un visiteur non connecté qui ouvre l’adresse principale (`/`) voit la page de présentation (`src/app/decouvrir`) ; un artisan connecté arrive sur son tableau de bord.
- Référencement : `robots.txt` et `sitemap.xml` sont générés (`src/app/robots.ts`, `src/app/sitemap.ts`), avec des données structurées « logiciel » dans la page.
- Quand Flo aura son nom de domaine, ajouter sur Vercel la variable `NEXT_PUBLIC_SITE_URL` (ex. `https://getflo.app`), puis redéployer.
- Style : noir et blanc sur fond papier, filets fins, étiquettes en Geist Mono, une seule couleur (le vert des coches). Logo noir (`src/components/FloLogo.tsx`, couleur du texte par défaut).
- Images : `public/decouvrir/` (vraies captures de Flo avec les données de démonstration).

## Inscription fermée : codes d'accès (migration 0010)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0010_codes_acces.sql`, puis le test `supabase/tests/codes_acces.sql` (« OK : codes d'accès vérifiés »).
2. Pour chaque client qui a payé : `select public.nouveau_code('Nom du client');` dans le SQL Editor. Le code (ex. `FLO-7K2M-Q9XD`) sert une seule fois, à la création de l'entreprise (page « Bienvenue »).
3. Suivi : `select * from public.codes_acces order by created_at desc;`
4. Les salariés invités depuis la page Équipe n'ont pas besoin de code.

Les tests SQL des autres étapes coupent l'obligation du code le temps du test (tout est annulé à la fin) : ils demandent donc la migration 0010.

## Adresse tapée par un client déjà connu (migration 0011)

Supabase > **SQL Editor** : exécuter `supabase/migrations/0011_adresse_reservation.sql`, puis le test `supabase/tests/demandes_email.sql` (« OK : demandes par e-mail vérifiées »).
Quand un client déjà dans FLO réserve avec une autre adresse, sa fiche ne change pas, mais l'adresse tapée apparaît en tête de la note du rendez-vous.

Réglage Supabase à faire une fois : **Project Settings > Data API > Max rows = 50000** (par défaut 1000, ce qui coupait l'export, la détection des doublons et les statistiques sur 12 mois).

## Demandes reçues automatiquement par e-mail (migration 0012)

Chaque entreprise a une adresse de réception courte, créée toute seule (« Plomberie Martin » → `martin@<domaine>`).
L'artisan garde son adresse : un filtre de sa messagerie envoie une copie des demandes de devis à cette adresse, et elles arrivent dans **Demandes**.
Chemin d'un e-mail : messagerie de l'artisan → Cloudflare (Email Routing) → Worker `cloudflare/email-worker.js` → `/api/inbound` → `inbound_email()` dans Supabase.

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0012_emails_entrants.sql`, puis le test `supabase/tests/emails_entrants.sql` (« OK : e-mails entrants vérifiés »).
   Lire le secret : `select inbound_secret from public.flo_reglages;` (à ne donner qu'à Cloudflare).
2. **Cloudflare** (gratuit) : ajouter le domaine, puis mettre chez le vendeur du domaine les 2 serveurs DNS donnés par Cloudflare.
   - Email > **Email Routing** : activer. Adresses personnalisées (`contact@`, `alexandre@`…) → votre Gmail.
   - Workers : créer un worker `flo-email`, coller `cloudflare/email-worker.js`, variables `FLO_URL` = `https://<domaine>/api/inbound` et `FLO_SECRET` (type Secret) = le secret.
   - Email Routing > **Adresse fourre-tout (catch-all)** : Envoyer au worker `flo-email`.
3. **Vercel** : variable `FLO_EMAIL_DOMAIN` = le domaine (ex. `getflo.eu`), puis Redeploy. La section « Recevoir les demandes par e-mail » apparaît alors dans Paramètres.
4. Test : depuis une Gmail, écrire à `<adresse de l'entreprise>@<domaine>` un mail contenant « devis » → il apparaît dans Demandes.

Noms réservés (jamais donnés à une entreprise) : voir `email_alias_reserved()` dans la migration. Le même e-mail reçu deux fois ne crée qu'une demande ; 200 e-mails par jour et par entreprise au maximum.

## Démo publique en lecture seule (migration 0013)

Le bouton « Voir la démo » du site ouvre `/demo`, qui connecte le visiteur au compte de démonstration (Plomberie Martin) sans lui montrer le mot de passe.
La session du visiteur est marquée « visite » : la base refuse alors tout ajout, modification ou suppression. Vos propres connexions au compte et `scripts/demo.mjs` gardent tous les droits.

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0013_demo_lecture_seule.sql`, puis le test `supabase/tests/demo.sql` (« OK : démo en lecture seule vérifiée »).
2. **Vercel** : variables `DEMO_EMAIL` et `DEMO_PASSWORD` (celles de `.env.local`), puis Redeploy.

shortcut: un visiteur très technique peut encore changer le mot de passe du compte de démo par l'API d'authentification de Supabase (hors de la base). Si `/demo` affiche « La démo n'est pas disponible », remettre le mot de passe dans Supabase > Authentication > Users.

## Rappel automatique visible par le bureau (migration 0027)

Coller `supabase/migrations/0027_rappels_visibles.sql` (puis le test `supabase/tests/rappels_visibles.sql`). Les pages « À relancer » et « Entretiens » indiquent alors, pour chaque échéance, « Rappel automatique envoyé au client le… », ou « Aucun rappel automatique : ni portable ni e-mail ». Sans la migration, la mention ne s'affiche pas.

## Pannes visibles (aucune migration)

- Une lecture de la base qui échoue affiche « Impossible de charger cette page » (`src/app/error.tsx`) au lieu d'une liste vide. Conséquence : une migration oubliée se voit tout de suite, sur la page concernée.
- Le rappel SMS de la veille est retenté deux heures plus tard (`vercel.json`). S'il n'est toujours pas parti, l'accueil affiche le lendemain « Clients à appeler : rappel SMS non parti ».
- Chaque envoi est noté aussitôt : un traitement coupé en route ne renvoie rien en double.

## Rendez-vous : SMS au client, rappel la veille, point du matin (migration 0014)

- **WhatsApp** : bouton « Répondre sur WhatsApp » à côté de l'e-mail et du SMS (Demandes, Relances), et sur la fiche d'un rendez-vous. Le message part du téléphone de l'artisan.
- **Réservation acceptée ou refusée** (Demandes ou Agenda) : le client reçoit un SMS, avec un lien pour choisir un autre créneau en cas de refus.
- **Rappel la veille** : tous les jours vers 17 h, SMS aux clients qui ont un rendez-vous confirmé le lendemain. Réglable par entreprise dans Paramètres.
- **Point du matin** : tous les jours vers 6 h, e-mail à chaque membre avec ses rendez-vous du jour et les demandes à traiter. Désactivable dans Paramètres > Mon profil.

SMS seulement vers les mobiles (06, 07, numéros étrangers), jamais vers les numéros de fiction de la démo. Sans les variables ci-dessous, rien ne part.

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0014_rappels.sql`, puis le test `supabase/tests/rappels_sms.sql`. Lire le secret : `select cron_secret from public.flo_reglages;`
2. **Brevo** (brevo.com) : créer le compte, enregistrer l'expéditeur SMS « FLO » pour la France, acheter des crédits SMS ; pour les e-mails, ajouter le domaine (getflo.eu) et ses enregistrements DNS dans Cloudflare. Créer une clé d'API.
3. **Vercel** : `BREVO_API_KEY` (la clé), `MAIL_FROM` (ex. `bonjour@getflo.eu`), `CRON_SECRET` (le secret lu à l'étape 1), facultatif `SMS_SENDER` (par défaut `FLO`), puis Redeploy. Les horaires sont dans `vercel.json` (16 h et 5 h en heure UTC).

## Avis Google, annulation par le client, entretien annuel, matin ou après-midi, tournée (migration 0015)

- **Le client annule ou déplace lui-même** : les SMS de confirmation et de rappel contiennent un lien court `/rdv/<jeton>`. Le client y annule (jusqu'à 2 h avant), ou annule puis choisit un autre créneau. L'artisan le voit dans l'agenda et dans son point du matin.
- **Avis Google** : le soir de l'intervention (tâche de 17 h), SMS au client avec le lien d'avis de l'entreprise (Paramètres), une seule fois par client.
- **Entretien annuel** : SMS 30 jours avant l'échéance (prestations avec « à refaire tous les … mois »), avec le lien de réservation, une fois par échéance.
- **Matin ou après-midi** : sur la page de réservation, le client choisit le moment, puis l'heure.
- **Itinéraire du jour** (vue Jour de l'agenda) : mes rendez-vous avec une adresse, dans l'ordre, ouverts dans Google Maps.

Supabase > **SQL Editor** : exécuter `supabase/migrations/0015_avis_annulation_entretien.sql`, puis le test `supabase/tests/avis_annulation.sql`. Les SMS partent avec la configuration Brevo de la migration 0014.

## Agenda existant connecté : Google, iPhone, Outlook (migration 0017)

Dans Paramètres > **Mon agenda existant**, chaque membre colle le lien iCal secret de son agenda (Google : « Adresse secrète au format iCal » ; iPhone : lien du calendrier public ; Outlook : lien ICS publié). Flo en lit seulement les heures occupées, au plus toutes les 10 minutes (à l'affichage de la page de réservation ou de l'agenda) :

- la page de réservation ne propose plus ces créneaux, et une réservation ne tombe jamais sur un membre déjà pris ;
- l'agenda de Flo montre ces moments en gris pointillé « Occupé · Prénom ».

Seuls les liens de Google Agenda, d'iCloud et d'Outlook sont acceptés. Les événements « disponible », annulés, ou venant de Flo lui-même sont ignorés.

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0017_agenda_externe.sql`, puis le test `supabase/tests/agenda_externe.sql`.
2. **Vercel** : la variable `CRON_SECRET` (voir migration 0014) doit être présente, sinon les agendas connectés ne sont jamais lus.

## L'IA lit la boîte mail : demandes, clients, entretiens (migration 0018)

Dans Paramètres > **L'IA lit ma boîte mail**, chaque membre connecte sa boîte (adresse + mot de passe d'application ; Gmail, Orange, SFR, Free, Outlook, OVH…). Flo la lit en lecture seule :

- **Rattrapage** (page `/parametres/boite-mail`, à lancer une fois) : les e-mails reçus et envoyés des 18 derniers mois (3 000 au plus), par étapes de 25 secondes. L'IA en sort les fiches clients (avec l'appareil), les demandes récentes encore sans réponse (→ Demandes), et les entretiens passés retrouvés dans les factures et attestations (→ « Entretiens à prévoir » dans À relancer, et le SMS 30 jours avant l'échéance).
- **Tri continu** : à l'ouverture de l'Accueil ou des Demandes (au plus toutes les 10 minutes), les nouveaux e-mails sont lus après l'affichage de la page. Plus besoin du transfert Gmail ni du domaine pour recevoir les demandes.

Flo ne garde pas les e-mails, seulement ce qui en sort. Le mot de passe est chiffré (AES-256-GCM) avec une clé qui n'est que dans Vercel. Seuls les serveurs de messagerie de la liste sont contactés.

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0018_ia_boite_mail.sql`, puis le test `supabase/tests/ia_boite_mail.sql`. Créer la clé de chiffrement : `select encode(extensions.gen_random_bytes(32), 'base64');`
2. **Vercel** : `MAIL_SECRET_KEY` (la clé de l'étape 1 : la changer rend les mots de passe enregistrés illisibles), `IA_API_KEY` (la clé du fournisseur d'IA), puis Redeploy. Facultatif : `IA_API_URL` (par défaut `https://api.deepseek.com` ; Mistral : `https://api.mistral.ai/v1`) et `IA_MODEL` (par défaut `deepseek-flash` ; Mistral : par ex. `mistral-small-latest`).

Sans ces deux variables, la section n'apparaît pas. Le fournisseur d'IA est affiché à l'artisan avant qu'il connecte sa boîte : les e-mails contiennent les données de ses clients (RGPD), préférer un fournisseur hébergé en Europe pour de vrais clients.

## Devis sans réponse, résultat du rattrapage nom par nom (migration 0019)

- **Devis sans réponse** : l'IA repère dans les e-mails envoyés les devis de l'artisan (objet, montant). Si le client n'a pas répondu depuis (aucun e-mail reçu de lui) et qu'aucun rendez-vous n'a été pris, le devis arrive dans **À relancer › Devis sans réponse** après 7 jours (jusqu'à 120 jours), avec le message de relance déjà écrit. Bouton « C'est réglé » pour le sortir de la liste. Un devis reçu d'un fournisseur n'est jamais compté.
- **Tri continu** : le dossier Envoyés est lu lui aussi (nouveaux devis), et chaque e-mail reçu d'un client règle ses devis en attente.
- **Fin du rattrapage** : la page `/parametres/boite-mail` liste ce qui a été trouvé, nom par nom (demandes à traiter, devis sans réponse, entretiens retrouvés, nouvelles fiches), chaque ligne menant à la fiche ou à la page où le traiter.

Supabase > **SQL Editor** : exécuter `supabase/migrations/0019_devis_sans_reponse.sql`, puis le test `supabase/tests/ia_devis.sql`. Rien à changer dans Vercel. Pour retrouver les devis d'une boîte déjà connectée : bouton « Refaire le rattrapage » en bas de `/parametres/boite-mail` (rien n'est créé en double).

## Tournée du jour (aucune migration)

Page `/tournee` : les rendez-vous du jour d'une personne (ou de toute l'équipe) dans l'ordre des horaires, avec l'itinéraire complet dans Google Maps (départ et retour à l'adresse de l'entreprise, 9 arrêts au plus), un lien Waze par arrêt, les kilomètres à vol d'oiseau et un ordre de passage plus court quand il fait gagner au moins 2 km.

- Les adresses sont placées sur la carte par le géocodage gratuit de l'IGN (`data.geopf.fr`), sans clé ; chaque réponse est gardée 30 jours en cache. Rien n'est ajouté en base.
- Vérifier les calculs : `node --experimental-strip-types src/lib/tournee.check.mjs` doit afficher `OK : tournée`.

## Bons d’intervention signés et devis (migration 0020)

1. Supabase > **SQL Editor** : coller et exécuter `supabase/migrations/0020_bons_devis.sql`.
2. Vérifier avec `supabase/tests/bons_devis.sql` (tout est annulé ensuite) : doit afficher `OK : bons et devis vérifiés`.
3. Paramètres > Entreprise : renseigner le **SIRET** (il s’affiche sur les bons et les devis).

- **Bon d’intervention** : sur la fiche d’un rendez-vous, décrire les travaux et faire signer le client au doigt. Le bon est horodaté par la base et ne se modifie plus ; « Imprimer ou enregistrer en PDF » ouvre la fenêtre d’impression du téléphone.
- **Devis** (menu Devis, ou « + Devis » sur une fiche client) : numérotés 1, 2, 3… par entreprise, jusqu’à 8 lignes, TVA 0 % (mention art. 293 B du CGI), 5,5, 10 ou 20 %. Signature « Bon pour accord » sur place, ou PDF à envoyer ; une fois accepté, « Planifier les travaux » ouvre un rendez-vous prérempli.
- Supprimer un client (RGPD) supprime aussi ses bons et ses devis ; l’export JSON du client les contient.
- Vérifier les calculs : `npx -y tsx src/lib/devis.check.mjs` doit afficher `OK : devis`.
- Dans la Tournée, le bouton « J’arrive » ouvre un SMS prérempli sur le téléphone, sans frais.

## Devis signés en ligne, factures, assurance (migration 0021)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0021_devis_en_ligne_factures.sql`, puis le test `supabase/tests/devis_en_ligne_factures.sql` : doit afficher `OK : devis en ligne et factures vérifiés`.
2. Paramètres > Entreprise : renseigner l’**assurance** (décennale ou RC pro : obligatoire sur les devis et factures du bâtiment).

- **Devis signé en ligne** : sur un devis en attente, « Envoyer au client » (lien à copier, e-mail, SMS, WhatsApp). Le client ouvre `/d/<jeton>` sans compte, lit le devis et signe « Bon pour accord » au doigt ; le devis passe en « Accepté · signé ». Un devis expiré, refusé ou de la démo ne se signe pas en ligne. E-mail et SMS passent par Brevo (voir migration 0014) ; sans Brevo, le lien et WhatsApp marchent quand même.
- **Factures** (menu Factures) : « Créer la facture » sur un devis accepté. Numéros 1, 2, 3… sans trou, vendeur et client recopiés à l’émission, puis plus rien ne change sauf la date de paiement ; pas de suppression (une erreur se corrige par un avoir, voir migration 0022). Mentions : échéance, pénalités de retard, indemnité de 40 € (clients pros), pas d’escompte, TVA ou art. 293 B. Supprimer un client garde ses factures (10 ans), avec son nom recopié.
- **Facturation électronique** : les micro-entreprises devront émettre leurs factures par une plateforme agréée à partir de septembre 2027 ; d’ici là, le PDF de Flo suffit. À brancher avant cette date.

## Avoirs, factures envoyées au client, alerte de signature (migration 0022)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0022_avoirs_factures_en_ligne.sql`, puis le test `supabase/tests/avoirs.sql` : doit afficher `OK : avoirs et alertes vérifiés`.

- **Avoir** : sur une facture, « Annuler cette facture par un avoir » (taper ANNULER). Flo crée l’avoir (numéro suivant, mêmes lignes, « Annulation de la facture n° X »), la facture passe « Annulée » et le devis peut être refacturé. Pas d’avoir partiel : annuler puis refaire la bonne facture.
- **Envoyer la facture** : lien à copier, e-mail, SMS ou WhatsApp. Le client ouvre `/f/<jeton>` sans compte et l’enregistre en PDF.
- **Alerte « devis signé »** : quand un client signe en ligne, le propriétaire et les administrateurs reçoivent un e-mail. Il faut `CRON_SECRET` (Vercel, même valeur que dans la base, voir migration 0014) et Brevo ; sinon, le devis signé se voit seulement dans Devis.

## Homeco Maintenance : équipements, rappels d’échéance, demandes, technicien, catalogue (migration 0023)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0023_homeco_maintenance.sql`, puis le test `supabase/tests/homeco.sql` : doit afficher `OK : Homeco Maintenance vérifié`.

- **Équipements** (fiche client > « Équipements et sites », page **Entretiens**) : site, modèle, n° de série, dernier entretien, fréquence en mois, prochaine échéance (calculée si vide, modifiable). Tri par échéance ou par secteur (code postal). Sur le bon d’intervention, « Entretien réalisé » met à jour la date et la prochaine échéance.
- **Rappel un mois avant** : le cron quotidien `/api/cron/rappels` envoie un SMS (mobile) et un e-mail au client, une seule fois par échéance, s’il n’a pas déjà un rendez-vous à venir sur cet équipement. Le texte dit qu’aucun rendez-vous n’est fixé et invite à appeler. Il faut « Messages automatiques » coché (Paramètres), `CRON_SECRET`, Brevo (`BREVO_API_KEY`, `MAIL_FROM`).
- **Demandes** : le lien public `/r/<slug>` est un formulaire Entretien / SAV (pas d’installation, pas de créneau choisi par le client) ; une demande prise au téléphone se saisit dans Demandes. Une demande n’est jamais un rendez-vous.
- **Planifier** : propose le technicien dont la journée accueille le mieux l’intervention (créneau libre, trajet depuis le rendez-vous précédent ou le domicile, détour, temps pour rejoindre le suivant). Le bureau choisit ; rien n’est réservé automatiquement. Renseigner l’adresse de départ de chaque technicien dans **Équipe**. Les trajets sont estimés à vol d’oiseau (×1,3, 45 km/h).
- **Catalogue** : importer un fichier Excel `.xlsx` ou CSV (référence, désignation, marque, prix d’achat, prix de vente ; 4 Mo max). L’import remplace tout le catalogue. Dans un devis, taper un mot propose les articles ; le prix n’est repris que s’il existe dans le fichier, rien n’est inventé.
- Vérifications locales : `npx -y tsx src/lib/catalogue.check.mjs` et `npx -y tsx src/lib/affectation.check.mjs`.

## Le bureau : « À faire », relances notées, devis → intervention → facture (migration 0024)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0024_bureau.sql`, puis le test `supabase/tests/bureau.sql` : doit afficher `OK : bureau vérifié`.

- **Tableau de bord « À faire »** : demandes à traiter, relances à faire, devis signés à planifier, interventions à facturer, rendez-vous à confirmer, chacun avec un lien direct.
- **À relancer** : factures échues non payées, devis sans réponse depuis 7 jours (Homeco et ceux retrouvés dans la boîte mail), échéances d’entretien, prospects. Le message est rédigé ; « Marquer comme relancé » note qui et quand, la ligne sort 7 jours puis revient sans réponse, avec l’historique.
- **Devis signé** : « Planifier l’intervention » ouvre Planifier ; le rendez-vous garde le devis. Une fois l’intervention passée, « Créer la facture » apparaît sur le rendez-vous et dans « À faire ».
- Vérifications locales : `npx -y tsx src/lib/relances.check.mjs` et `npx -y tsx src/lib/bureau.check.mjs`.

## Planning et rappels d’entretien (sans migration)

- **Planning** : la semaine de toute l’équipe (une ligne par technicien, absences comprises) ou « Mon planning » jour par jour, avec adresse et téléphone. Un technicien (rôle membre) arrive sur son planning.
- **Entretiens** : groupés par mois d’échéance (« En retard » en tête), sur 31 jours, 3 mois ou tout ; dernier passage et technicien, « Appeler », « Appelé » (noté comme une relance, qui et quand).
- **Bon d’intervention** : si le rendez-vous ne porte sur aucun équipement, on peut en créer un suivi en signant le bon (échéance calculée depuis la date du passage).
- **Fiche client** : équipements et historique des interventions (technicien, équipement, compte rendu du bon) en premier ; la modification est repliée.
- Les échéances « tous les n mois » gardent le jour du passage (`plusMonths`) ; vérification : `npx -y tsx src/lib/dates.check.mjs`.

## Recherche dans le passé, sans accents (migration 0026)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0026_recherche_sans_accents.sql` **avant** de fusionner, puis le test `supabase/tests/recherche.sql` : doit afficher `OK : recherche sans accents vérifiée`. Sans la migration, la recherche ne trouve plus rien.

- La barre de recherche trouve les clients (nom, téléphone avec ou sans espaces, e-mail, adresse), les équipements (nom, marque, n° de série, adresse) et les comptes rendus des bons (date, technicien, extrait).
- Accents et majuscules ignorés : « judaique » trouve « Judaïque ».

## Facture d’une intervention sans devis (migration 0025)

1. Supabase > **SQL Editor** : exécuter `supabase/migrations/0025_facture_sav.sql`, puis le test `supabase/tests/facture_sav.sql` : doit afficher `OK : facture SAV vérifiée`.

- Sur un rendez-vous passé sans devis : « Créer la facture » ouvre la saisie des lignes (catalogue proposé), avec le compte rendu du bon en rappel. Numéro de facture donné par la base, comme pour les devis.
- « Pas à facturer » (contrat, garantie) : l’intervention sort de « À faire ». Réversible.
- « À faire » › Interventions à facturer : les SAV avec bon signé ces 90 derniers jours, sans facture.
- Les pages légales décrivent maintenant Homeco Maintenance ; les champs `[À COMPLÉTER]` (raison sociale, SIRET, contacts) sont à remplir avec l’entreprise.

## Ménage de l’interface

- Menu à 8 entrées : Accueil, Demandes, À relancer, Entretiens, Planning (onglets Semaine · Agenda · Tournée), Clients, Devis et factures (onglets), Paramètres (Équipe, Catalogue, Prestations, Formulaire en ligne, Statistiques). Téléphone : Accueil, Planning, +, Entretiens, Plus.
- Un seul bouton « Relancer ▾ » par ligne (appel, e-mail, SMS, WhatsApp selon ce qui est possible, message prêt) et « Relancé ». Les entretiens se relancent depuis Entretiens.
- « Planifier » est le seul chemin pour créer une intervention (lien « créer directement » dans Planifier).
- Devis et factures : 2 lignes au départ (+ Ajouter une ligne) ; TVA proposée = celle de la dernière facture, sinon 20 %.
