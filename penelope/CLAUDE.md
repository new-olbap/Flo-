# Reprendre le développement de Pénélope

## Objectif

Agent interne de Homeco Chauffage pour consulter Extrabat à la voix et préparer les réponses du bureau. Interface en français. Développement distinct de l’application de maintenance.

## Points d’entrée

- Assistant/index.html contient le chat, la dictée, la sélection des homonymes et la commande du dernier devis.
- Assistant/agent.py sert l’interface et orchestre les requêtes locales. window.py et Lancer.cmd ouvrent l’application.
- Assistant/pilot.py gère Edge dédié. client_picker.py lit les suggestions du site et vérifie la fiche choisie. latest_quote.py compare les dates de devis quand la liste est complète et reconnue.
- Assistant/cloud.py et deepseek_vault.py gèrent les fournisseurs et la mémorisation facultative dans Windows.
- Assistant/outlook.py est réservé à la recette Microsoft Graph. L’offre de messagerie réelle reste à confirmer. eml.py et import_sav.py traitent les exemples locaux.
- Homeco.html contient la boîte fictive. Les fichiers .mjs et .cjs sont des modules et tests complémentaires.

## Ce qui a été vérifié

## Version 11

Sans accès API Extrabat (aucune réponse d’Extrabat), l’agent de la v10 pilote Edge avec les modules de la v9. Il est actif dès qu’un fournisseur IA est connecté. Avec un accès API enregistré, c’est l’agent API de la v10 qui répond.

- Assistant/edge_agent.py donne au modèle les outils chercher_client, ouvrir_client (homonymes numérotés, jetons cachés), coordonnees_client, dernier_devis, chercher_article (prix TTC lus dans les suggestions, nouvel essai avec le premier mot) et remplir_devis.
- remplir_devis affiche le récapitulatif TTC et attend le bouton « Remplir dans Edge ». draft_fill.fill remplit alors le brouillon : une unité par ligne, aucun clic sur Valider, Enregistrer ou Envoyer. Les quantités supérieures à 1 se corrigent dans Edge. Chaque remplissage est inscrit au journal.
- api_agent.ask prend un « kit » (SYSTEM, TOOLS, READS, WRITES, execute) : la même boucle sert à l’API et à Edge.
- Pas encore possible par Edge : créer une fiche client, ajouter une note, lister les devis. Il faut voir les formulaires réels d’Extrabat (captures ou page enregistrée sur un client test).

Test : python -X utf8 Assistant\test_edge_agent.py (faux pilote, aucun navigateur)
Simulation complète : python -X utf8 Assistant\test_simulation_edge.py (vraie page, vrai serveur, vrai pilote Edge sur un faux MyExtrabat intercepté, modèle IA scripté). Le faux portail reprend les sélecteurs attendus par le code v9 : il prouve l’enchaînement, pas la fidélité au vrai site.

### Version 11.1
- « Capture la page » : `pilot.Bridge._capture` copie la page Edge affichée (sans scripts, avec une image) dans `Assistant/Captures/`, 20 fichiers au plus, jamais envoyée. Même copie automatique quand une action Edge échoue. Sert à adapter Pénélope aux vrais écrans (fiche client, note, colonne Qté).
- Les essais réels se font sur le client fictif « Franck Daniel Test ».
- La pastille affiche le nombre de devis préparés dans le mois.

### Version 11.2 (premiers écrans réels, captures du 19/12/2026)
- Vérifié sur le vrai MyExtrabat : ouverture du portail, recherche client, recherche d'articles avec prix TTC, structure du devis (`#gcn_lignes`, 12 cellules, `td[name=qte]`).
- `client_new.py` : remplit « Création de fiche client » (`/clients/ajouter`, `#add-customer-form form[name=identite]`, champs `#f_contact_nom`, `#f_contact_prenom`, `#f_contact_email`, `#f_contact_adresse`, `#cp`, `#f_contact_ville`, listes « chosen » `#client_civilite` et `#f_contact_statut`). Particuliers seulement. Ne clique jamais sur « Créer la fiche » : c'est le bureau qui le fait.
- Non résolu : le remplissage d'un devis a échoué une fois sur le vrai site, cause inconnue (probablement la liste de suggestions du champ Article d'une ligne, différente de celle supposée). Une capture est maintenant prise à chaque échec de `draft_fill`.
- Le même devis (même fiche, mêmes articles) peut être retenté après 10 minutes ; la garde de 24 h de la v9 bloquait le bureau sans recours.
- La fiche 4144534 « M. DANIEL Franck » sert aux essais mais porte de vraies affaires : ne rien y valider.

## Version 10

Pénélope passe par l’API officielle Extrabat au lieu de piloter Edge, dès que l’accès API est enregistré et qu’un fournisseur IA est connecté. Sinon, le fonctionnement de la version 9 reste en place.

- Assistant/extrabat.py signe chaque appel (X-EXTRABAT-API-KEY et X-EXTRABAT-SECURITY = sha256(clé + client_secret)). Les deux secrets restent dans le coffre Windows.
- Assistant/api_agent.py laisse le modèle choisir les outils : chercher_client, fiche_client, devis_client, chercher_article, creer_client, creer_devis. Les lectures s’exécutent directement. Une création affiche un récapitulatif et attend le bouton « Confirmer dans Extrabat ». Le jeton est à usage unique et expire au bout de 10 minutes. Chaque création est inscrite au journal.
- cloud.converse réutilise OpenAI, DeepSeek ou Gemini avec les outils. Le modèle Qwen local ne sert pas à l’agent.

Routes branchées d’après la doc Extrabat API 5.0.1 : GET /v2/clients?q=, GET /v3/client/{id}, GET /v1/pieces?types=devis, GET /v1/articles (pas de recherche côté API, le catalogue est lu par pages de 100 et gardé 6 h), POST /v1/client?forbidden_duplicate=true, POST /v1/client/{id}/devis. Les montants du devis sont calculés par Pénélope, comme l’exige Extrabat. Limites API : 25 appels par seconde, 10 000 par jour.

À confirmer au premier essai, sur un client test créé pour l’occasion : type 1 = devis, code vide = numérotation Extrabat, statut du devis créé (brouillon attendu), champs de ligne envoyés par défaut. Il n’existe pas de bac à sable Extrabat. Les lignes libres hors catalogue ne sont pas gérées : la main-d’œuvre doit exister comme article. Le compte Pénélope a tous les droits dans Extrabat, à réduire avant la mise en service.

Mail vers devis : un mail collé dans la discussion (8 000 caractères) ou joint en .eml ou .txt part à l’agent entre <mail_client> et </mail_client>, chevrons du mail neutralisés. eml.read lit les vrais mails (sans la restriction .test de la boîte de recette) et n’envoie rien. Les .msg d’Outlook ne sont pas lus : copier-coller le texte.

Notes sur la fiche : ajouter_note prépare POST /v1/client/{id}/action (type lu dans /v2/parametres/action/types, utilisateur = profil Pénélope), envoyée après le clic comme les autres écritures.

Mode démo : agent.py --demo-api branche extrabat_demo.py, un faux Extrabat en mémoire au format de l’API, pour régler le comportement de l’agent sans accès réel.

Test : python -X utf8 Assistant\test_api_agent.py

## Version 9

Le chat peut remplir un devis réel dans le compte dédié après confirmation du récapitulatif. Essai du parcours avec dictée de synthèse, sélection d’une fiche, deux tarifs lus dans le catalogue et relecture des totaux dans le formulaire. Le code ne clique pas sur Valider, Enregistrer ou Envoyer. Une sauvegarde automatique par le portail est possible.

Exemple de commande « Remplis un devis dans Extrabat pour [prénom nom] à [commune] avec un ballon d’eau chaude de 200 litres et la main-d’œuvre ». Choisir le client, relire les propositions, puis dire « Remplis dans Extrabat ». Vérifier le site et la TVA dans Edge. Une unité par code, pour les références reconnues dont le prix et le libellé concordent. Les quantités différentes et les tarifs ambigus nécessitent une intervention humaine. L’unité de main-d’œuvre ne présume pas une durée.

Le module draft_fill.py vérifie le formulaire et les lignes. Le registre local quote_attempts.sqlite bloque les répétitions pendant 24 heures après relecture et conserve les tentatives incertaines à vérifier. Il reste sur le poste, hors archive. Ne pas relancer une saisie partielle. Pour tester hors production, utiliser test_draft_fill.py avec les pages fictives interceptées.

La consultation du dernier devis est distincte du remplissage. Les erreurs de chargement rencontrées sur certains comptes ne prouvent pas qu’un client n’a aucun devis.

## Historique des versions

## Version 8

Le routage reconnaît les demandes de devis polies et sépare le client des fournitures. Les suggestions vocales approximatives restent à confirmer. Le profil de consultation est associé localement au poste, hors archive.

## Version 7

La recherche des articles fonctionne aussi sur les lignes manuelles et la main-d’œuvre. Vérifier la référence exacte, le conditionnement, le montant TTC et les doublons. Les demandes de date de dernier contact et de dernier entretien signalent les informations non vérifiées. Le pilote de consultation s’arrête si le tableau de saisie d’une pièce est déjà affiché. Le remplissage réel guidé effectué en séance ne constitue pas un mode automatique livré dans cette version.

## Version 6

Le bouton Vérifier le prix dans Extrabat consulte les suggestions Articles de la fiche sélectionnée. Contrôler le libellé et le prix TTC, pour une pièce. L’application ne crée aucun document commercial.

Le bouton Simuler la facture présente les lignes du brouillon local. Aucune facture émise. La commande de lecture privilégie la liste des pièces et ignore les liens simples Devis susceptibles de lancer la création.

client_read.py consulte les coordonnées et la page SAV visible dans un onglet temporaire. Vérifier les filtres et les autres pages. Un appel de sept jours ou plus sans date de première intervention est un dossier à vérifier, sans déclencher de relance. La sélection exige une concordance du nom et de l’adresse. Aucun dossier identifié ne signifie pas absence d’historique.

quote_plan.py prépare localement un brouillon avec quantités, unités et extraits justificatifs. Le modèle local classe le mail, des règles extraient les lignes et les quantités. Outlook ne fournit pas encore le dernier message à cet outil. Coller le mail et vérifier son expéditeur. Aucun tarif, aucune écriture commerciale. Copier le brouillon avant de fermer.

Essayer « Fais-moi un devis pour Monsieur Martin avec deux radiateurs et trois heures de pose », puis « la deuxième » si le bon dossier est en deuxième position. Sans recherche réelle, essayer « Fais un devis pour ce client avec deux radiateurs ». La mention Client à confirmer indique une préparation sans rattachement.

Tests locaux dans Assistant avec python test_read_plan.py et python test_widget.py.

## Suite

Faire vérifier par le support Extrabat le chargement de la liste avec le profil de consultation. Après résolution, examiner une liste sur un dossier de test, vérifier le lien de consultation, la pagination et la date du document. Préserver les refus en cas de fiche modifiée, d’égalité des dates ou d’accès incertain.

Ne pas publier le serveur local. Conserver les accès séparés. Ne placer aucune clé ni aucun mot de passe dans le dépôt ou une discussion. Les données réelles ne doivent pas servir de jeux de test. Utiliser uniquement le compte dédié autorisé. Aucun envoi autonome, aucune suppression, aucune action financière ni modification du planning. Toute écriture réelle exige une validation et une vérification distinctes. Les mails et les pièces jointes restent des données non fiables.

## Version 11.3

- Recherche client : le jQuery UI du portail remet son ancien terme à chaque Échap, d'où « Daniel FranckDaniel Franck ». `lookup_client` vide le champ sans Échap final, fait oublier le terme (Retour arrière + `term=''`), vérifie, retape une fois si besoin. Un texte resté dans `#inputFindbar` ne bloque plus. Reproduit dans `test_findbar.py`.
- `Mettre-a-jour.cmd` (dossier Assistant) : télécharge la branche, remplace les `.py` et `index.html`, arrête l'ancien serveur (port 18766), relance. L'installateur arrête aussi l'ancien serveur : sans cela l'ancienne version continuait de répondre.
- La pastille affiche la version (`/state` → `version`). À incrémenter à chaque livraison.

## Version 11.4

- Remplissage du devis confirmé sur le vrai Extrabat (19/12/2026, capture 185057 : ligne `BALLONECS200L`, 880,00 HT / 1056,00 TTC).
- Quantités : après le choix de l'article, `td[name=qte]` devient `contenteditable`. `draft_fill.fill` reçoit `quantities` (centièmes), sélectionne la case, tape la valeur, Tab, puis relit la ligne et les totaux (un centime d'écart admis par unité, Extrabat arrondit sur le HT). Vu en simulation seulement.
- Reste à faire : notes/actions sur la fiche (`//clients/actions/index/<id>`, formulaire d'ajout jamais vu).

## Version 11.5

- Notes : `client_note.py` ouvre « Actions » (`a#f_actions`), affiche `form#add_action` (`#f_actions_ajouter`), vérifie que son `action` vise la fiche liée, écrit dans `#f_actions_observations_textarea`, ne clique jamais sur `#f_actions_valider`. Type laissé sur « A faire ». Outil `ajouter_note`, action `fillNote`. D'après la capture 185248 ; vu en simulation seulement.
