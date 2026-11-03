# Chat CPG Studio

Le moteur est un agent **PydanticAI**. Il gère les modèles, les messages, le streaming et les appels d’outils. Les outils sont différés vers le service CPG pour conserver les confirmations, les contrôles d’accès et l’historique durable.

## Configuration

1. Installer `requirements.txt`, puis les dépendances frontend et compiler l’application.
2. Ouvrir **Chat → Models** avec un compte administrateur.
3. Ajouter une connexion : OpenAI Responses, OpenAI compatible (Chat Completions), ou Anthropic. Renseigner l’URL, la clé et les identifiants exacts des modèles. Un endpoint OpenAI compatible local peut fonctionner sans clé.
4. Choisir le modèle par défaut et les utilisateurs autorisés, ou partager la connexion avec les utilisateurs du Chat.
5. Dans la gestion des utilisateurs, accorder **Chat** aux membres concernés. Cet accès autorise aussi l’utilisation de la connexion Zoho partagée. Les conversations et fichiers restent privés à leur propriétaire.

Les clés sont chiffrées côté serveur. Sauvegarder ensemble la base et `data/chat-encryption.key` ; perdre ce fichier rend les clés enregistrées inutilisables. Les secrets ne sont jamais renvoyés au navigateur ni au modèle.

L’ancien `OPENAI_API_KEY` reste utilisable comme connexion par défaut. `CHAT_DEFAULT_MODEL` et `CHAT_MODELS` (liste séparée par des virgules) personnalisent cette connexion. La limite mensuelle existante compte chaque requête de modèle, y compris les reprises après outils.

## Zoho et MCP

Configurer `ZOHO_MCP_URL` côté serveur. Selon le serveur, ajouter `ZOHO_MCP_TOKEN` ou `ZOHO_MCP_OAUTH_FILE`, un fichier privé contenant les informations OAuth et les jetons d’une connexion déjà autorisée. Les jetons expirés sont renouvelés ; une nouvelle autorisation interactive doit être effectuée par l’administrateur hors du Chat.

Pour plusieurs serveurs, utiliser `CHAT_MCP_SERVERS`, un tableau JSON de connexions avec `id`, `label`, `url` HTTPS et, au besoin, `token_env`, `oauth_file` ou `transport: "sse"`. Ne pas mettre de secrets dans des variables `VITE_`.

Les outils explicitement déclarés en lecture seule s’exécutent directement. Toute autre opération attend une confirmation des arguments exacts. Une action interrompue est signalée comme incertaine : vérifier Zoho avant de la relancer. Le Chat ne doit pas servir de remplacement aux droits du compte Zoho connecté.

## Fichiers et rendus

Six fichiers maximum par message, 10 Mo par fichier et 20 Mo par message. Les images et PDF sont transmis aux modèles qui les acceptent ; les endpoints compatibles reçoivent un extrait textuel des PDF. Les textes UTF-8 et documents Office fournissent un extrait de 60 000 caractères. Les autres formats peuvent être conservés et téléchargés, sans prétendre que le modèle les lit.

Les réponses Markdown peuvent contenir des blocs `chart` (barres, lignes, secteurs) et `html`. L’HTML s’affiche dans une iframe isolée, avec scripts locaux autorisés, accès réseau et accès à l’application bloqués. Les téléchargements HTML ouverts hors de l’application ne bénéficient pas de cette isolation.

## Cache et limites

Le catalogue MCP est conservé dix minutes. Les lectures peuvent être réutilisées quinze secondes pour le même utilisateur, la même connexion et les mêmes arguments ; l’option de données fraîches les contourne. Une écriture invalide ce cache. Les réponses du modèle ne sont pas mises en cache par l’application. Les options de cache de préfixe sont transmises aux fournisseurs ; leur disponibilité et leur facturation dépendent de ceux-ci.

L’historique utilise des références aux fichiers plutôt que de recopier leurs octets dans chaque message. Le contexte est limité à 500 000 caractères et douze tours de modèle par envoi ; il n’y a pas de résumé automatique. Les conversations longues peuvent donc nécessiter une nouvelle conversation. Les fichiers Office sont des extraits, sans recalcul des formules ni reproduction de la mise en page.

La connexion Zoho a été vérifiée par découverte du catalogue et lecture réelle. Aucune écriture Zoho réelle n’est utilisée pour les tests. Les protocoles de modèles sont testés avec des flux HTTP simulés ; une vérification de génération réelle nécessite une connexion de modèle configurée.


### Ajouter plusieurs MCP

Exemple de configuration serveur (remplacer les URL, sans exposer les secrets dans le frontend) :

```dotenv
CHAT_MCP_SERVERS=[{"id":"zoho","label":"Zoho CRM","url":"https://crm.example.com/mcp","token_env":"ZOHO_MCP_TOKEN"},{"id":"analytics","label":"Analytics","url":"https://analytics.example.com/mcp","token_env":"ANALYTICS_MCP_TOKEN"}]
```

D?finir les deux jetons c?t? serveur puis red?marrer le backend. Dans **Connections**, rafra?chir le catalogue. Pour OAuth, utiliser `oauth_file` avec la connexion d?j? autoris?e plut?t que `token_env`. L'ajout des connexions reste une configuration d'administrateur sur le serveur.

**Confirmation required** concerne l'action : le mod?le demande l'outil, le Chat affiche les arguments exacts et l'utilisateur approuve ou refuse. Seuls les outils d?clar?s explicitement en lecture seule passent directement. **Reconnect required** concerne l'authentification : l'administrateur doit renouveler l'autorisation MCP/OAuth ; approuver une action ne r?sout pas ce probl?me.
