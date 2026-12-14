# Entourage Pro — Backend

[![Entourage Pro - Back CI](https://github.com/ReseauEntourage/entourage-job-back/actions/workflows/ci.yml/badge.svg)](https://github.com/ReseauEntourage/entourage-job-back/actions/workflows/ci.yml)

API REST et worker asynchrone d'**Entourage Pro**, le premier réseau professionnel solidaire : la plateforme met en relation des **candidats** en recherche d'emploi et en manque de réseau, des **coachs** bénévoles, des **prescripteurs** (structures d'accompagnement) et des **entreprises** partenaires.

Stack : **NestJS 11** · **TypeScript 6** · **PostgreSQL 17 + pgvector** · **Sequelize** · **Redis + BullMQ** · **Node 24**

| | |
|---|---|
| **Frontend** | [`entourage-job-front`](https://github.com/ReseauEntourage/entourage-job-front) (Next.js) — à mettre à jour en parallèle dès qu'un contrat d'API change |
| **Doc API** | Swagger sur `/api` (si `ENABLE_SWAGGER=true`) |
| **Doc technique** | [OVERVIEW.md](OVERVIEW.md) · [TECH_ARCH.md](TECH_ARCH.md) · [LIBRARIES.md](LIBRARIES.md) · [docs/](docs/) |
| **Guide Claude Code** | [CLAUDE.md](CLAUDE.md) |

---

## Démarrage rapide

**Pré-requis :** **Docker** (avec Compose) et **Node.js** `24.15.0` (voir [.nvmrc](.nvmrc)) — plus **pnpm** `11.15.0` si tu travailles hors conteneur.

```bash
cp .env.dist .env          # variables de l'API et du worker
cp .env.dist .env.test     # variables utilisées par la suite e2e
pnpm all:dev:docker:build  # API + worker + Postgres + Redis + agent Datadog
```

Les deux fichiers sont à créer soi-même et ne sont **pas** versionnés ; voir [« Configuration »](#configuration) pour ce qu'il faut remplir.

L'API écoute sur **http://localhost:3002**, Swagger sur **http://localhost:3002/api**.

Le premier lancement construit l'image, installe les dépendances dans le volume et démarre en mode watch. Les migrations ne sont **pas** jouées automatiquement en local :

```bash
docker exec api pnpm db:create   # si la base n'existe pas encore
docker exec api pnpm db:migrate
docker exec api pnpm db:seed     # référentiels (secteurs, langues, contrats, départements, nudges…)
```

Aucun compte n'est créé par `db:seed`. Pour avoir un compte administrateur et des comptes de test, voir juste en dessous.

### Données de test (seed de développement)

Pour avoir de quoi tester sans créer de comptes à la main, un script distinct crée un admin, **10 candidats, 10 coachs, 2 prescripteurs et 2 admins d'entreprise** (avec leurs organisations et entreprises), incarnés par des personnages de **Breaking Bad / Better Call Saul, Harry Potter, Retour vers le futur, Mario et Les Simpson**. Les profils sont variés (zones, secteurs, métiers, compétences, langues, contrats, disponibilité, onboarding, avec ou sans coach, un candidat en emploi) :

```bash
docker exec api pnpm db:seed:dev   # après db:migrate et db:seed (référentiels)
```

> **Emails** : `prenom.nom@example.org` (domaine réservé : aucun mail réel ne peut partir), par exemple `jesse.pinkman@example.org`.

| Rôle | Personnages |
|---|---|
| Admin du site | Albus Dumbledore (`admin@entourage.social`) |
| Candidats | Jesse Pinkman (coach : Walter White, rattaché à Saul Goodman), Harry Potter (onboarding en cours), Homer Simpson (en emploi), Marty McFly, Ron Weasley et Neville Longbottom (rattachés à Minerva McGonagall), Luigi Mario (indisponible), Toad Champignon, Bart Simpson (onboarding non commencé), George McFly |
| Coachs | Walter White, Hermione Granger, Mike Ehrmantraut, Emmett Brown, Princesse Peach, Marge Simpson, Kim Wexler, Rubeus Hagrid (indisponible), Moe Szyslak, Ned Flanders |
| Prescripteurs | Saul Goodman (Mission Locale d'Albuquerque), Minerva McGonagall (Mission Locale de Poudlard) |
| Admins d'entreprise | Gustavo Fring (Los Pollos Hermanos, membre : Mike Ehrmantraut), Mario Mario (Mario Bros Plomberie, membre : Princesse Peach) |

> **Mot de passe commun** : `Mot de passe de test, ne pas réutiliser !`
> **Admin** : `admin@entourage.social` (Albus Dumbledore), avec le même mot de passe commun. C'est le seul endroit où un compte admin est créé : `db:seed` n'en crée plus, et il n'existe donc aucun admin avec un mot de passe connu hors de cette commande.

Ce n'est **pas** un seeder Sequelize : il vit dans [src/db/dev-seed/](src/db/dev-seed/), hors de `src/db/seeders/`, donc `pnpm db:seed` ne le joue jamais et rien ne le lance automatiquement. Il refuse de tourner si `NODE_ENV=production` ou si l'hôte de `DATABASE_URL` n'est pas local. Il est relançable sans doublon (un email déjà présent n'est pas recréé, seul son mot de passe est réaligné). Les adresses en `example.org` sont réservées : aucun mail réel ne peut partir.

### Sans Docker

Nécessite un Postgres 17 avec l'extension `vector` et un Redis joignables via `DATABASE_URL` / `REDIS_URL`.

```bash
pnpm install
pnpm db:migrate
pnpm api:dev      # API en watch
pnpm worker:dev   # worker en watch (autre terminal)
```

### Compiler et lancer comme en production

```bash
pnpm build        # nest build → dist/
pnpm api:start    # node dist/main
pnpm worker:start # node dist/worker
```

### Charger un dump SQL dans la base de dev

```bash
docker exec -i db psql -U entourage_pro -d entourage_pro < dump.sql
```

Ou en interactif (mot de passe : `entourage_pro`, cf. [docker-compose.yml](docker-compose.yml)) :

```bash
docker exec -it db sh
psql -d entourage_pro -p 5432 -U entourage_pro -W
```

---

## Les deux processus

Le repo produit **deux applications** à partir de la même base de code, avec deux racines de modules distinctes :

| Processus | Entrée | Module racine | Rôle |
|---|---|---|---|
| **API** | [src/main.ts](src/main.ts) | [`AppModule`](src/app.module.ts) | HTTP : controllers, auth JWT, throttling, Swagger, producteurs de jobs |
| **Worker** | [src/worker.ts](src/worker.ts) | [`WorkerModule`](src/worker.module.ts) | Consommateurs BullMQ + `@nestjs/schedule` — aucun port ouvert |

Le worker partage la configuration Sequelize de l'API (`getSequelizeOptions()` exporté par `app.module.ts`) avec un pool élargi (`max: 10`), et n'importe que `ConsumersModule` + `CronModule`.

Sur Heroku, les trois process du [Procfile](Procfile) : `release` (migrations), `web` (API), `mainWorker` (worker).

```bash
pnpm api:dev:docker      # API seule (+ db, redis, datadog)
pnpm worker:dev:docker   # API + worker
pnpm all:dev:docker      # idem, alias explicite
```

---

## Architecture

### Organisation du code

Un dossier par domaine sous [src/](src/), chacun suivant la même convention :

```
src/<domain>/
├── <domain>.module.ts        # câblage NestJS
├── <domain>.controller.ts    # routes HTTP
├── <domain>.service.ts       # logique métier
├── <domain>.types.ts         # enums, unions, types partagés
├── <domain>.utils.ts         # helpers purs
├── <domain>.attributes.ts    # listes d'attributs Sequelize réutilisables
├── <domain>.includes.ts      # includes Sequelize réutilisables
├── dto/                      # DTO validés par class-validator
└── models/                   # modèles sequelize-typescript
```

Le domaine **utilisateur** est volontairement éclaté en modules à responsabilité unique plutôt qu'en un gros `UsersModule` — `users`, `users-creation`, `users-deletion`, `users-stats`, `user-profiles`, et une famille `user-profile-*` (experiences, formations, skills, languages, interests, media, embeddings, recommendations, moderation, analytics, contracts, nudges, shares, sector-occupations…).

Les intégrations tierces sont regroupées sous [src/external-services/](src/external-services/) : `mailjet`, `salesforce`, `slack`, `vonage`, `pusher`, `anthropic`, `cv-extraction`, `voyageai`, `linkedin`, `shortio`, `aws`, plus l'observabilité LLM (`ai-observability`, `llm-metrics`).

À côté des dossiers de domaine, [src/](src/) contient :

| Fichier / dossier | Rôle |
|---|---|
| [app.module.ts](src/app.module.ts) | Module racine de l'API — expose aussi `getSequelizeOptions()` et `getRedisOptions()`, réutilisés par le worker |
| [worker.module.ts](src/worker.module.ts) | Module racine du worker |
| [main.ts](src/main.ts) / [worker.ts](src/worker.ts) | Les deux points d'entrée |
| [tracer.ts](src/tracer.ts) | Initialisation de l'APM Datadog — **doit** rester le premier import des deux entrées |
| [logging.interceptor.ts](src/logging.interceptor.ts) | Log des requêtes HTTP |
| [src/db/](src/db/) | `config/` (accès Sequelize), `migrations/`, `models/`, `seeders/` |
| [src/utils/](src/utils/) | Types et helpers transverses (zones, filtres, validation…) |
| [src/common/](src/common/) | Décorateurs, interceptors et module `reviews` partagés |

### Principaux domaines fonctionnels

| Domaine | Ce qu'il couvre |
|---|---|
| `auth` / `current-user` | Inscription, login, JWT, reset de mot de passe, permissions |
| `user-profiles` | Profil public, annuaire, disponibilité, complétion |
| `user-profile-recommendations` | Recommandations de profils par similarité vectorielle |
| `messaging` | Messagerie interne (conversations, participants, notifications) — voir [docs/messaging.md](docs/messaging.md) |
| `ai-assistant` | Assistant de coaching pour les coachs — voir [docs/ai-assistant.md](docs/ai-assistant.md) |
| `profile-generation` / `read-documents` | Extraction de CV PDF → profil — voir [docs/cv-extraction.md](docs/cv-extraction.md) |
| `companies` | Entreprises partenaires, membres, invitations |
| `recruitement-alerts` | Alertes de recrutement et mises en relation |
| `gamification` | Achievements, engagement, expirations |
| `elearning` | Parcours et complétions de formation |
| `public-cv` / `external-cvs` | CV publics et CV externes attachés au profil |
| `events`, `nudge`, `medias`, `revisions`, `feature-flags` | Briques transverses |
| `business-sectors`, `occupations`, `contracts`, `languages`, `skills`, `passions`, `interests`, `locations`, `departments` | Référentiels |

### Sécurité des routes

`JwtAuthGuard` est monté en **guard global** (`APP_GUARD`) : toute route est authentifiée par défaut. Une route publique doit être explicitement annotée avec le décorateur `@Public()` ([src/auth/guards/public.decorator.ts](src/auth/guards/public.decorator.ts)).

Sont également globaux : `ThrottlerGuard` (100 requêtes / 60 s), `TimeoutInterceptor` (ajustable par route via `@Timeout()`) et un `LoggingInterceptor`.

**Rôles** (`UserRoles`) : `Candidat`, `Coach`, `Prescripteur`, `Admin`.
**Permissions** (`Permissions`) : les mêmes, plus `Restricted_Coach` — un `Coach` porte `[Coach, Restricted_Coach]`. Voir [src/users/users.types.ts](src/users/users.types.ts).

### Recherche vectorielle

Postgres tourne sur l'image `pgvector/pgvector:pg17`. Les embeddings de profils sont produits via **VoyageAI** (`voyage-4-lite`, 1024 dimensions), stockés dans `UserProfileEmbeddings` et interrogés par un index **HNSW** (`embedding <=>`). Deux types d'embeddings : `profile` et `needs`.

Le score de recommandation combine `profil (40 %) + besoins (20 %) + activité (30 %) + compatibilité géographique (10 %)`. Détails et paramétrage : [docs/profile-recommendations.md](docs/profile-recommendations.md).

---

## Jobs asynchrones et tâches planifiées

Quatre files BullMQ sur Redis, déclarées dans [src/queues/queues.utils.ts](src/queues/queues.utils.ts) :

| File | Processeur | Contenu |
|---|---|---|
| `work` | [work-queue.processor.ts](src/queues/consumers/work-queue.processor.ts) | Mails, SMS, synchronisation Salesforce, newsletter, onboarding |
| `cron-tasks` | [cron-tasks.processor.ts](src/queues/consumers/cron-tasks/cron-tasks.processor.ts) | Toutes les campagnes de relance et de nettoyage |
| `profile-generation` | [profile-generator.processor.ts](src/queues/consumers/profile-generator.processor.ts) | Génération de profil depuis un CV PDF |
| `embedding` | [embedding-queue.processor.ts](src/queues/consumers/embedding-queue.processor.ts) | Calcul d'embeddings, unitaire et par lot |

Les noms de jobs sont centralisés dans l'objet `Jobs` de [src/queues/queues.types.ts](src/queues/queues.types.ts).

[`CronService`](src/cron/cron.service.ts) porte une trentaine de `@Cron` qui, plutôt que d'exécuter le travail en ligne, **poussent un job dans la file `cron-tasks`** — relances d'onboarding incomplet, mails de recommandation, passage automatique en indisponible, expiration d'achievements, suppression des comptes inactifs, alertes de recrutement, feedbacks… `CronTasksSlackReporterService` publie un compte-rendu d'exécution sur Slack.

### Monitoring des files

**Bull Board** est monté sur **http://localhost:3002/queues** dès que `QUEUES_ADMIN_PASSWORD` est défini — il permet d'inspecter les jobs actifs, en attente, terminés et échoués, et de les relancer.

> **Identifiant** : `admin`
> **Mot de passe** : la valeur de `QUEUES_ADMIN_PASSWORD` dans le `.env`

---

## Base de données

Sequelize + `sequelize-typescript`, ~59 modèles, 175 migrations. La configuration CLI vit dans [.sequelizerc](.sequelizerc) / [src/db/config/config.js](src/db/config/config.js) et lit `DATABASE_URL` (`.env`, ou `.env.test` quand `NODE_ENV=dev-test`).

```bash
pnpm db:create        # créer la base
pnpm db:migrate       # appliquer les migrations
pnpm db:migrate:undo  # annuler la dernière
pnpm db:seed          # jouer les seeders (référentiels)
pnpm db:dump          # dumper le schéma
pnpm db:drop          # supprimer la base
```

`autoLoadModels: true` — les modèles sont enregistrés par leurs modules, mais `synchronize: false` : ils ne sont **jamais synchronisés automatiquement** (ni API, ni worker, ni tests) et tout changement de schéma passe par une migration. Après avoir tiré une branche, rejouer les migrations (`docker exec api pnpm db:migrate`).

---

## Tests

```bash
pnpm test              # ts-check + eslint + e2e, dans cet ordre
pnpm test:ts-check     # tsc --noEmit
pnpm test:eslint       # eslint --fix, zéro warning toléré
```

La suite est essentiellement **end-to-end** (Jest + supertest, [tests/](tests/)) : chaque spec démarre un module de test complet ([tests/custom-testing.module.ts](tests/custom-testing.module.ts)), remplit la base via des factories `@faker-js/faker` ([tests/test-data/](tests/test-data/)) et tape les vraies routes HTTP. [tests/database.helper.ts](tests/database.helper.ts) gère le reset et les interactions bas niveau avec la base, [tests/mocks.types.ts](tests/mocks.types.ts) définit les mocks de services externes.

### Avec Docker — voie recommandée

```bash
pnpm test:e2e:docker                                    # toute la suite
pnpm test:e2e:docker -- tests/users/users.e2e-spec.ts   # un fichier
pnpm test:e2e:docker -- -t "should return 403"          # filtrage par nom de test
```

Le script lance un conteneur `api-test` jetable, câblé sur le Postgres `db-test` et alimenté par `.env.test`. Son entrypoint ([docker-entrypoint.test.sh](docker-entrypoint.test.sh)) enchaîne : installation des dépendances → `db:drop` → `db:create` → `db:migrate` sur la branche courante → exécution des specs. Aucune initialisation manuelle n'est donc nécessaire.

### En local, hors Docker — pour un fichier ou quelques-uns

```bash
pnpm test:e2e:local -- --testPathPatterns=tests/checkin   # un dossier ou un fichier
pnpm test:e2e:local -- -t "should return 403"             # filtrage par nom de test
```

Le script ([scripts/test-e2e-local.sh](scripts/test-e2e-local.sh)) garde Postgres dans Docker mais lance Jest sur la machine : il démarre `db-test` si besoin, crée la base au premier lancement, rejoue les migrations (sans `db:drop`), puis lance les specs avec `NODE_ENV=dev-test` et un `DATABASE_URL` pointé sur `localhost`. Le port est celui de `db-test` (**5433**, ou `DB_TEST_HOST_PORT` dans un worktree Orca). Pas de conteneur Node, pas de `pnpm install` à chaque lancement : c'est la voie la plus rapide pour itérer sur un fichier. Les dépendances doivent être installées sur la machine (`pnpm install`).

Hors production, la connexion à Postgres désactive le JIT (`-c jit=off`, dans `getSequelizeOptions`) : sa compilation coûtait bien plus qu'elle ne rapportait sur les lectures complètes d'un utilisateur.

---

## Configuration

Toutes les variables sont listées dans [.env.dist](.env.dist), à copier en `.env` (et `.env.test` pour les tests). Les grandes familles :

| Famille | Variables |
|---|---|
| **Application** | `PORT`, `NODE_ENV`, `FRONT_URL`, `ENABLE_SWAGGER`, `SERVER_TIMEOUT` |
| **Infra** | `DATABASE_URL`, `REDIS_URL` / `REDIS_TLS_URL`, `JWT_SECRET` |
| **Worker** | `DEBUG_JOBS`, `JOBS_BACKOFF_DELAY`, `QUEUES_ADMIN_PASSWORD` |
| **Stockage AWS** | `AWSS3_*`, `CDN_ID`, `CV_PDF_GENERATION_AWS_URL` |
| **Mail (Mailjet)** | `MAILJET_*` (dont `MAILJET_RELAY_URL` et `MAILJET_RELAY_SECRET` : relais Lambda optionnel, appel direct à Mailjet s'il est absent), et les `STAFF_CONTACT_*` par territoire |
| **SMS / temps réel** | `VONAGE_API_*`, `PUSHER_*` |
| **IA** | `ANTHROPIC_API_KEY`, `CV_EXTRACTION_MAX_TOKENS`, `VOYAGEAI_API_KEY` |
| **CRM** | `ENABLE_SF`, `SALESFORCE_*`, `SF_*` |
| **Divers** | `SLACK_*`, `SHORTIO_*`, `LINKEDIN_*`, `WHATSAPP_*_URL_*`, `TOOLBOX_*_URL` |
| **Observabilité** | `DD_*` (Datadog APM via [src/tracer.ts](src/tracer.ts), importé en tout premier dans `main.ts` et `worker.ts`) |

`ENABLE_SF=false` et `ANTHROPIC_API_KEY` vide permettent de travailler en local sans consommer les intégrations payantes.

Les territoires couverts (`ZoneName`) structurent une partie de la configuration : Paris, Lyon, Lille, Lorient, Rennes, Sud-Ouest, et hors-zone (`HZ`).

---

## Conventions

- **Commentaires et JSDoc en anglais**, quelle que soit la langue de la PR ou de la conversation.
- Un domaine = un module ; pas de service transverse fourre-tout. Préférer un nouveau module à responsabilité unique.
- Les DTO valident les entrées (`class-validator` + `class-transformer`) ; les controllers restent fins, la logique va dans les services.
- Les `attributes.ts` / `includes.ts` évitent la duplication des `attributes` et `include` Sequelize entre requêtes.
- Toute modification de schéma passe par une migration versionnée.
- Dépendances circulaires : `UserProfilesService` ↔ `UserProfileRecommendationsService` s'injectent mutuellement via `forwardRef` **des deux côtés** — ne pas retirer les wrappers.
- **Cross-repo** : un changement de contrat d'API se fait dans la même session côté `entourage-job-front` (`src/api/types.ts` + saga/hook consommateur).

Formatage et lint sont appliqués au commit : le hook [.husky/pre-commit](.husky/pre-commit) lance `lint-staged`, qui déclenche `test:ts-check` puis `test:eslint` sur les fichiers `.ts` mis en scène ([.lintstagedrc.js](.lintstagedrc.js)).

```bash
pnpm format   # prettier sur src/ et tests/
```

### Outillage à la racine

| Fichier | Rôle |
|---|---|
| [package.json](package.json) · [pnpm-lock.yaml](pnpm-lock.yaml) · [pnpm-workspace.yaml](pnpm-workspace.yaml) | Dépendances, versions verrouillées, plateformes et scripts de build autorisés |
| [tsconfig.json](tsconfig.json) · [tsconfig.build.json](tsconfig.build.json) · [tsconfig.eslint.json](tsconfig.eslint.json) | TypeScript : édition, build, lint |
| [eslint.config.mjs](eslint.config.mjs) · [.prettierrc](.prettierrc) · [.editorconfig](.editorconfig) | Lint et formatage |
| [nest-cli.json](nest-cli.json) · [nest-cli.worker.json](nest-cli.worker.json) | Config Nest CLI de l'API (avec le plugin Swagger) et du worker |
| [.sequelizerc](.sequelizerc) | Chemins que la CLI Sequelize doit utiliser dans `src/db/` |
| [Dockerfile](Dockerfile) · [.dockerignore](.dockerignore) | Image de base commune aux trois conteneurs Node |
| [docker-compose.yml](docker-compose.yml) · [docker-compose.worker.yml](docker-compose.worker.yml) · [docker-compose.test.yml](docker-compose.test.yml) | Stack de dev, surcouche worker, stack de test |
| [docker-entrypoint.sh](docker-entrypoint.sh) · [docker-entrypoint.worker.sh](docker-entrypoint.worker.sh) · [docker-entrypoint.test.sh](docker-entrypoint.test.sh) | Entrypoints correspondants |
| [dump-db-schema.sh](dump-db-schema.sh) | Génère un dump de la structure de la base (`pnpm db:dump`) |
| [Procfile](Procfile) | Process Heroku lancés après déploiement |

---

## CI/CD et déploiement

[.github/workflows/ci.yml](.github/workflows/ci.yml) — sur chaque PR et sur `master` / `develop` : `setup` → `ts-check`, `lint`, `build` en parallèle → `e2e` contre un service Postgres `pgvector/pgvector:pg17`. Les variables nécessaires aux tests sont déclarées dans le workflow et alimentées par les **secrets du repository GitHub** (environnement `entourage-job-back-test`).

[.github/workflows/release-please.yml](.github/workflows/release-please.yml) — sur chaque push vers `master` : [release-please](https://github.com/googleapis/release-please) calcule la prochaine version à partir des [Conventional Commits](https://www.conventionalcommits.org/) et maintient une PR de release unique (bump de version + changelog). Une notification Slack est postée sur `#releases-pro` à l'ouverture/mise à jour de cette PR. Le merge de cette PR de release déclenche le job `deploy`, qui pousse la version taguée sur Heroku et poste une seconde notification Slack — c'est la **seule** façon dont `master` est déployé en production.

| Branche | Environnement | URL | Déploiement |
|---|---|---|---|
| `develop` | Pré-production | https://entourage-job-preprod.herokuapp.com | Auto Deploy Heroku natif, sur chaque push |
| `master` | Production | https://api.entourage-pro.fr | Job `deploy` de `release-please.yml`, seulement au merge de la PR de release |

Sur chaque déploiement, la phase `release` du [Procfile](Procfile) applique les migrations avant le démarrage des dynos `web` et `mainWorker`.

---

## Stack technique

![Stack technique Entourage Pro](./stack.svg)

---

## Licence

ISC — voir [LICENSE](LICENSE).

## Worktrees Orca : ports et bases isolés

À la création d'un worktree, `orca.yaml` lance [scripts/orca-worktree-env.sh](scripts/orca-worktree-env.sh), qui attribue un **slot** (1–99) au worktree, enregistré dans `~/.entourage-orca-port-slots`. Le registre est partagé avec `entourage-job-front` et `entourage-assistant-api` via [scripts/orca-slots.sh](scripts/orca-slots.sh), un fichier identique dans les trois repos (à modifier dans les trois) : même clé = même slot, donc le front et l'assistant pointent vers le bon back. La clé est la branche ; les worktrees préparés par `entourage-specs` (`tools/orca-setup.sh`) passent `ORCA_PORT_KEY=specs:<nom du worktree>`. Le script écrit dans `.env` :

- `PORT` (API) = 5000+slot, `WORKER_PORT` = 5100+slot, `FRONT_URL` / `LINKEDIN_REDIRECT_URI` → front en 4000+slot ;
- `COMPOSE_PROJECT_NAME` + `CONTAINER_PREFIX` : chaque worktree a sa propre stack Docker (conteneurs, réseau, volumes → **base de données dédiée**, y compris `db-test`), y compris quand `docker compose` est lancé depuis un lien symbolique ;
- ports hôte Postgres 6000+slot, Redis 6100+slot, db-test 6200+slot, Datadog 6300/6400+slot ;
- `PG_SHARED_BUFFERS=256MB` : moins de mémoire pour Postgres que dans le checkout principal (3GB), car plusieurs stacks partagent la VM Docker.

**Aucun conteneur ne démarre à la création** : la stack démarre à la demande (`pnpm api:dev:docker`, `pnpm test:e2e:docker`…). La base de dev d'un nouveau worktree est vide ; au premier lancement : `docker compose exec api pnpm db:migrate`, puis `docker compose exec api pnpm db:seed`, et `docker compose exec api pnpm db:seed:dev` pour les comptes de test (voir [« Données de test »](#données-de-test-seed-de-développement)).

Le checkout principal garde les ports par défaut. Dans un worktree, les conteneurs sont préfixés : `docker exec wt<slot>-api pnpm db:migrate` (ou `docker compose exec api …`). Les scripts `api:dev:local` et `worker:dev:local` (hors Docker) ont `localhost:5432` (Postgres) et `localhost:6379` (Redis) écrits en dur dans `package.json` : `DB_HOST_PORT` et `REDIS_HOST_PORT` ne changent que les ports publiés par Docker, pas ces URL. Dans un worktree, lancer plutôt l'API via Docker, ou passer à la main `DATABASE_URL` / `REDIS_URL` avec les ports décalés.

### Datadog

L'agent Datadog local ne démarre plus par défaut (profil compose `datadog`), dans le checkout principal comme dans les worktrees. Pour l'activer : `docker compose --profile datadog up` (ou `COMPOSE_PROFILES=datadog` dans l'environnement).

### Nettoyage à la suppression

À la suppression du worktree, Orca lance [scripts/orca-worktree-cleanup.sh](scripts/orca-worktree-cleanup.sh) (`scripts.archive` de `orca.yaml`) : `docker compose down --volumes` du projet du worktree, arrêt des processus restés à l'écoute sur les ports du slot (jamais ceux de Docker), puis libération du slot. Le script ne fait jamais échouer la suppression ; il est relançable à la main, par exemple si Docker était arrêté :

```bash
sh scripts/orca-worktree-cleanup.sh                 # tout retirer
sh scripts/orca-worktree-cleanup.sh --keep-volumes  # arrêter les conteneurs, garder volumes et slot
```

Les slots attribués avant ce nettoyage ne sont jamais libérés : purger à la main les lignes de `~/.entourage-orca-port-slots` dont le worktree n'existe plus (`git worktree list`).
