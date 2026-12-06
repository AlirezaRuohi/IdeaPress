# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · **Français** · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[Installer WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Code source 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Notes de version](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Administrez WordPress depuis **ChatGPT et Codex**. Le serveur MCP d’IdeaPress exécute les outils WordPress et renvoie le résultat dans la conversation. La connexion fonctionne sans interface de discussion distincte ni clé API du modèle.

## Composants

- **WordPress Bridge 1.0.0** gère les fichiers des thèmes, les aperçus, la publication, la restauration et l’import de médias.
- **Serveur MCP 1.0.0** utilise Streamable HTTP et OAuth/PKCE et protège les identifiants de connexion.
- **Paquet ChatGPT/Codex** généré à partir de l’URL publique du serveur, avec manifeste, connexion OAuth, icône et instructions.
- **Tableau de bord** pour ajouter des sites, autoriser des clients et vérifier les changements. Il offre une navigation au clavier et une aide en persan avec recherche sur `/#help`, accessible aussi depuis l’écran de connexion.

Un propriétaire peut connecter plusieurs sites et clients OAuth qui partagent le même quota. Le transfert natif fonctionne avec le Worker 1.0.0 et Bridge 0.8.0 ou ultérieur. [Transfert de fichiers et images mises en avant (persan)](../NATIVE-MEDIA.fa.md)

## Déploiement sur Cloudflare

Cette version comprend le Worker, le stockage D1 persistant, OAuth, les migrations et la configuration Wrangler. [Mise en place avec l’offre gratuite (persan)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Pour une mise à niveau, recopiez `cloudflare/wrangler.jsonc` et `cloudflare/.secrets.json` aux mêmes emplacements. Conservez le nom du Worker, l’identifiant D1 et `ENCRYPTION_KEY`. Exécutez `npm run cf:upgrade` si la configuration ne comporte pas les liaisons Browser ou Queue. Lancez ensuite `npm ci`, `npm run cf:build` et `npm run cf:deploy`. Dans Windows CMD, utilisez `npm.cmd`. Consultez `/health` pour voir la version déployée.

## Serveur Node

Utilisez Node.js 24.18 ou ultérieur et npm. Python 3 sert à reconstruire le ZIP WordPress. L’archive publiée s’installe directement.

```sh
npm ci
npm run setup
npm start
```

Ouvrez `http://localhost:3100` et utilisez `ADMIN_PASSWORD` du fichier `.env`. Gardez ce fichier privé. Pour les clients web, exposez le serveur en HTTPS et renseignez son origine publique dans `PUBLIC_URL`. Les utilisateurs se connectent depuis leur client.

Installez `dist/ideapress-bridge-1.0.0.zip` dans WordPress. Dans **Mes sites**, saisissez l’URL HTTPS publique et le niveau d’accès, puis ouvrez le lien et autorisez la connexion dans WordPress. Vous pouvez aussi partir de **Outils → IdeaPress**. Le mot de passe d’application est une option avancée. Gardez votre mot de passe WordPress principal confidentiel. Les installations simples avec HTTPS public sont prises en charge.

## Connexion à ChatGPT et Codex

Après la mise en ligne du serveur en HTTPS, téléchargez le paquet depuis la page de connexion ou générez-le avec une vérification en ligne.

```sh
npm run package:chatgpt
```

L’archive `dist/ideapress-chatgpt-codex-1.0.0.zip` contient `plugin.json`, `mcp.json` et un guide commun. Elle utilise l’URL publique et ne contient aucun identifiant secret. Installez-la dans le compte du client après avoir déployé le service. [OAuth et configuration du client et de la CLI (persan)](../CHATGPT-CODEX.fa.md)

## Outils et approbations

Le catalogue contient 112 outils pour gérer les sites, contenus, médias, commentaires, taxonomies, révisions, réglages, thèmes, fichiers, aperçus, publications et restaurations. Il couvre aussi les opérations Elementor et mises à jour groupées prises en charge.

Le mode strict est activé au départ. Le propriétaire peut activer le mode équilibré par site et connexion pour préautoriser les actions à faible risque. Les opérations sensibles s’approuvent dans le tableau de bord ou par une carte compatible. Une autorisation peut couvrir jusqu’à 20 modifications du même élément en 30 minutes. L’activation de code et le changement d’état de publication nécessitent une autorisation distincte. Les propositions expirent après 30 minutes. Une écriture exige le hachage du fichier lu. Les échecs ne sont pas relancés automatiquement.

Avant de publier un thème, vérifiez l’aperçu et disposez d’une sauvegarde récente des fichiers et de la base. PHP CLI vérifie le PHP écrit dans les thèmes. Les extraits natifs utilisent l’analyseur PHP. La connexion MCP fonctionne sans `OPENAI_API_KEY`.

## Tests et hébergement

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Pour tester le navigateur, lancez `npx playwright install chromium` puis `npm run test:browser`. Les comparaisons visuelles nécessitent un site de préproduction et une référence vérifiée. Pour SQLite, utilisez un disque persistant et sauvegardez ensemble `.env` et les données. Prévoyez une instance Node. Sur Cloudflare, conservez D1 et la clé privée de chiffrement dans Worker Secrets. Les deux modes correspondent à un seul propriétaire.

[Déploiement](../DEPLOYMENT.md) · [Outils](../TOOLS.md) · [Architecture et sécurité](../ARCHITECTURE.md) · [Validation](../VALIDATION.md) · [Tableau de bord (persan)](../WORKSPACE-0.10.fa.md) · [Préproduction (persan)](../STAGING.fa.md) · [Historique](../../CHANGELOG.md)

IdeaPress est développé indépendamment sous licence GPL-2.0-or-later. [Comparatif WPVibe (persan)](../WPVIBE-REVIEW.fa.md) · [Notes 0.9.0 (persan)](../REVIEW-0.9.fa.md) · [Correctif 0.9.1 (persan)](../HOTFIX-0.9.1.fa.md)
