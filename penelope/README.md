# Pénélope pour Homeco Chauffage

Cette sauvegarde contient le code modifiable de Pénélope. L’agenda de Maintenance est un autre projet. Garde ton installation d’origine pour ses modèles locaux. Pour une reprise par Claude, joins le ZIP ou le fichier texte séparé et commence par CLAUDE.md.

## Retrouver l’application sur le PC actuel

Utilise le raccourci Pénélope existant ou ouvre http://127.0.0.1:18766/ lorsque le serveur fonctionne. Pour voir la maquette de la sauvegarde, ouvre Assistant/index.html dans ton navigateur. La voix et le pilotage dépendent du serveur Python.

## Relancer une copie de travail

1. Décompresse tout le ZIP. Conserve Homeco.html à côté du dossier Assistant. L’environnement d’origine utilise Windows 64 bits, Python 3.12.10 et Microsoft Edge.
2. Ouvre PowerShell dans le dossier contenant ce README. Les versions des dépendances principales sont celles de la machine d’origine. La disponibilité des paquets et des outils de compilation de llama-cpp-python dépend du poste.

~~~powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
~~~

3. Pour retrouver les modèles, remplace le chemin ci-dessous par celui du dossier Assistant de l’installation originale. Le script contrôle les empreintes des fichiers et ne récupère aucune base de données.

~~~powershell
.\.venv\Scripts\python.exe recuperer_modeles.py "C:\chemin\installation-originale\Assistant"
~~~

Les modèles sont Qwen2.5 1.5B Instruct GGUF, Whisper base au format CTranslate2 et Vosk small français 0.22. Les dossiers attendus et les empreintes sont dans modeles.json. Si tu changes de modèles, adapte les chemins et les tests.

4. Ferme l’ancien serveur avant de lancer une autre copie sur le même port. Pour un essai isolé sans restaurer la clé Windows, utilise la commande suivante et ouvre http://127.0.0.1:18766/ dans un profil de navigateur de test.

~~~powershell
.\.venv\Scripts\python.exe -X utf8 Assistant\agent.py --test
~~~

Le mode --test évite la restauration de la clé au démarrage. Il ne désactive pas tous les accès. Utilise des données fictives et laisse les connecteurs désactivés. Pour le lancement habituel, retire --test. Le serveur local n’est pas destiné à être exposé au réseau. Une copie lancée sur le même compte Windows peut retrouver les identifiants locaux existants. N’exécute qu’une copie de confiance.

## Accès API Extrabat (version 10)

1. Demande un accès partenaire (third party) à api@extrabat.com. Extrabat fournit un client_id et un client_secret.
2. Un administrateur crée l’utilisateur Pénélope dans Extrabat, puis ajoute une clé dans Paramètres → Magasin → Utilisateurs → Clés d’authentification, avec ce client_id.
3. Enregistre les deux secrets sur le poste, sans les taper ailleurs :

~~~powershell
.\.venv\Scripts\python.exe -X utf8 Assistant\extrabat.py --enregistrer
~~~

Pour retirer l’accès : `Assistant\extrabat.py --oublier`.

## Mode démo de l’agent (sans accès Extrabat)

Faux Extrabat en mémoire, au format de la vraie API : quatre clients fictifs (dont deux Vidal), huit articles de chauffagiste et deux devis. Rien n’est envoyé à Extrabat, les créations disparaissent à l’arrêt.

~~~powershell
.\.venv\Scripts\python.exe -X utf8 Assistant\agent.py --demo-api
~~~

Connecte DeepSeek, OpenAI ou Gemini dans Paramètres, puis essaie par exemple « Fais un devis pour Vidal avec un ballon et deux heures de main-d’œuvre ». Pénélope doit demander quel Vidal et quel ballon, puis afficher le récapitulatif avec le bouton « Confirmer (démo, rien envoyé) ».

## Vérifications

~~~powershell
.\.venv\Scripts\python.exe -X utf8 Assistant\test_latest_quote.py
.\.venv\Scripts\python.exe -X utf8 Assistant\test_widget.py
.\.venv\Scripts\python.exe -X utf8 Assistant\test_outlook.py
node tests.cjs
.\.venv\Scripts\python.exe -X utf8 Assistant\test_api_agent.py
~~~

Les tests Node concernent les modules de démonstration. La restauration intégrale sur un PC neuf reste à vérifier. L’archive exclut les bibliothèques installées, les modèles, les sessions Edge, les conversations, les identifiants, les bases locales et les scripts de diagnostic sur les dossiers réels. Elle contient les coordonnées publiques de l’entreprise et les exemples fictifs du prototype.
