# Changelog

## [4.0.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v3.0.0...v4.0.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* **db:** pnpm db:seed no longer creates an admin account; use pnpm db:seed:dev locally.

### Features

* add Salesforce contact ID to logs and enhance Salesforce mocks for backfill operations ([c48c161](https://github.com/ReseauEntourage/entourage-job-back/commit/c48c161872e2144438829470e6945cfc783efcaa))
* add unverified account relaunch email functionality; schedule daily job and implement related services ([2dcadc5](https://github.com/ReseauEntourage/entourage-job-back/commit/2dcadc5a41da51a4e461680e00dd3e64adda2c78))
* **ai-assistant:** un fil d'échange par destinataire (EN-9792) ([44a1264](https://github.com/ReseauEntourage/entourage-job-back/commit/44a1264b885e18c31de6d595962b3fd89181b911))
* **ai:** reasoning tokens in the traces and a model setting per AI usage ([7c3d968](https://github.com/ReseauEntourage/entourage-job-back/commit/7c3d968a4edb4260974cd631cebda5486d7b1e98))
* **assistant-tools:** add GET /assistant-tools/identity for the AI assistant ([cfedc0f](https://github.com/ReseauEntourage/entourage-job-back/commit/cfedc0fae6a827dc8ea599d8ef2d4263b0f7ec35))
* **auth:** enforce the new password policy and per-account login limit ([#712](https://github.com/ReseauEntourage/entourage-job-back/issues/712)) ([87d8746](https://github.com/ReseauEntourage/entourage-job-back/commit/87d8746e2171535db59b3e2f515195d12a793f04))
* **checkin:** add completedAt field to ConversationCheckins and update on rating submission ([1cd92b8](https://github.com/ReseauEntourage/entourage-job-back/commit/1cd92b8b908b428048769942dd2647ed98890a20))
* **checkin:** add one-shot catchup script and eligibility logic for checkin invitations ([c430f82](https://github.com/ReseauEntourage/entourage-job-back/commit/c430f825326fd38c80b5f62f85bfa96a8da00226))
* **checkin:** implement atomic note sending for conversation check-ins ([8726010](https://github.com/ReseauEntourage/entourage-job-back/commit/872601007f4ed9e57b6ebb0a4e27e43051013da4))
* **checkin:** implement sending checkin note notification email to other participant ([4fac8ca](https://github.com/ReseauEntourage/entourage-job-back/commit/4fac8cab19a735f2124625430e70b0433e17c779))
* **checkin:** include messaging participants in conversation retrieval ([7c8ae08](https://github.com/ReseauEntourage/entourage-job-back/commit/7c8ae0899ad67f9dab0a5e3c52cff9257d2eb859))
* **checkin:** remove conversationId parameter from sendCheckinNoteMail method ([106bb0f](https://github.com/ReseauEntourage/entourage-job-back/commit/106bb0fb43f74f1aa39b4b2dedc377d6e616487f))
* **checkin:** update eligibility check to require at least one answer field ([ff3e22e](https://github.com/ReseauEntourage/entourage-job-back/commit/ff3e22ea10d790459cc5db29c5a813e55f437d0e))
* **communication-logs:** record SMS and emails sent to users ([f2d8844](https://github.com/ReseauEntourage/entourage-job-back/commit/f2d8844afb0d6cf5b5c7f9461895761e0f2988b2))
* **communication-logs:** store the provider message id ([5d1a04a](https://github.com/ReseauEntourage/entourage-job-back/commit/5d1a04a7b797319621fd9ca5dc29f07638026b2e))
* **current-user:** bloc de don du tableau de bord (EN-9865) ([#680](https://github.com/ReseauEntourage/entourage-job-back/issues/680)) ([3672e80](https://github.com/ReseauEntourage/entourage-job-back/commit/3672e80f176e259ce2343aec4eb3fbe40b3e49be))
* **cv-extraction:** extract the CV in two passes behind a switch ([f545f9a](https://github.com/ReseauEntourage/entourage-job-back/commit/f545f9aa85edd8c6fc033818d1c73f6d19d67d26))
* **cv-extraction:** store the text read from the CV, drop extracted data with the account ([00897bc](https://github.com/ReseauEntourage/entourage-job-back/commit/00897bc8d89226e8f83313485a6fc4f0e2b89391))
* **db:** add a dev seed with 10 candidates and 10 coaches ([ff2c9ca](https://github.com/ReseauEntourage/entourage-job-back/commit/ff2c9caf85b0cf57a609d0f5c6e08576f2cb4137))
* **db:** add a dev seed with 10 candidates and 10 coaches ([3fb4043](https://github.com/ReseauEntourage/entourage-job-back/commit/3fb404325f45154257dd6340beb2cb858c35a112))
* **db:** add referers and company admins to the dev seed ([ae25295](https://github.com/ReseauEntourage/entourage-job-back/commit/ae252950591b5f03ac08a6c57be44c2bc3c68936))
* **db:** use fictional characters in the dev seed ([4440be2](https://github.com/ReseauEntourage/entourage-job-back/commit/4440be249e37bbbc4ffe8e6e0550a1af7687e4ce))
* **events:** add Bordeaux to the in-person events format ([#703](https://github.com/ReseauEntourage/entourage-job-back/issues/703)) ([05971e9](https://github.com/ReseauEntourage/entourage-job-back/commit/05971e9077bec1e858efc640428f01822585462b))
* **events:** add FRIENDLINESS event type and update related logic; enhance Salesforce integration ([92f7884](https://github.com/ReseauEntourage/entourage-job-back/commit/92f78845de73d0031aa41f09c5e359176719e5b0))
* **events:** recognize awareness workshop Salesforce campaigns ([33a73e8](https://github.com/ReseauEntourage/entourage-job-back/commit/33a73e85e2e2ccc2df9df7cd5d1269e7b2d39db7))
* **events:** recognize awareness workshop Salesforce campaigns (EN-9855) ([eaf0c8a](https://github.com/ReseauEntourage/entourage-job-back/commit/eaf0c8a37688e48b4e9db2e5c87e320dcd3ed23d))
* **help-groups:** add help groups foundation (data model, admin and read APIs) ([4d1f497](https://github.com/ReseauEntourage/entourage-job-back/commit/4d1f497687440e7adc545d577e5d6ab8096dad87))
* **help-groups:** add help groups foundation (data model, admin and read APIs) ([b627141](https://github.com/ReseauEntourage/entourage-job-back/commit/b6271411cb188c1279257dc27eaf0083909b92b7))
* **help-groups:** constrain the AI title output to a JSON schema ([63c584a](https://github.com/ReseauEntourage/entourage-job-back/commit/63c584ab8ca13ed4c6c595d455f981531ac43699))
* **help-groups:** epic Groupes d'entraide (EN-9598), merge de epic/help-groups dans develop ([3e25763](https://github.com/ReseauEntourage/entourage-job-back/commit/3e2576384fee0a2ed9b9d6d6f36ed50602767beb))
* **help-groups:** list the members of a group, drop the welcome invite ([c81e208](https://github.com/ReseauEntourage/entourage-job-back/commit/c81e2080cb04f38423364375ffa8d722bc55e055))
* **help-groups:** liste des membres d'un groupe, retrait de l'invitation à se présenter ([3afb2f2](https://github.com/ReseauEntourage/entourage-job-back/commit/3afb2f2ff69d0ea27422056a180a7021d306563c))
* **help-groups:** notifications center, immediate emails and weekly digest ([f724ecd](https://github.com/ReseauEntourage/entourage-job-back/commit/f724ecd87c21ea42666e902d2b52d880b4c132fe))
* **help-groups:** notifier les nouvelles discussions (cloche + email quotidien 18 h) ([afb15da](https://github.com/ReseauEntourage/entourage-job-back/commit/afb15da052b41c39b8b9d401200940b8ddb39c8b))
* **help-groups:** notify new discussions in the bell and by a daily 6pm email (EN-9679) ([0013fa3](https://github.com/ReseauEntourage/entourage-job-back/commit/0013fa36024ce6cd739b9f6f229c84fad94b84d8))
* **help-groups:** report a forbidden expression automatically ([e3aacd5](https://github.com/ReseauEntourage/entourage-job-back/commit/e3aacd5ce5f08340acf3a6a64f0cee5fdd5de5e9))
* **help-groups:** report a message and hide it automatically ([d851e08](https://github.com/ReseauEntourage/entourage-job-back/commit/d851e08dca5dbdfd605270f2779f90f1adc3c2af))
* **help-groups:** report a message and hide it automatically ([98f9fed](https://github.com/ReseauEntourage/entourage-job-back/commit/98f9fed00506123e2b0fc77e7653dc1770f0cf27))
* historique des SMS et emails envoyés (EN-9645) ([0b0838a](https://github.com/ReseauEntourage/entourage-job-back/commit/0b0838a1689b38d114c9860abf69b6c689dda1ac))
* implement guard-rail for Salesforce contact resolution and add Slack alert handling ([6a438dd](https://github.com/ReseauEntourage/entourage-job-back/commit/6a438dd1d21c7037ec9ae899662e5de4805748ad))
* implement inactive user deletion based on months since last connection; add corresponding tests ([65a9212](https://github.com/ReseauEntourage/entourage-job-back/commit/65a9212452c524dff8560aca8aab9515b4d193a0))
* **llm-observability:** tag AI flows by feature, trace the CV extraction, split it in two passes and move it to Anthropic ([c84a551](https://github.com/ReseauEntourage/entourage-job-back/commit/c84a5516ccfc5cc18eea429d4d222077b5f64487))
* **llm-observability:** tag every AI flow by feature and trace CV pages ([f7ba150](https://github.com/ReseauEntourage/entourage-job-back/commit/f7ba15046c163b7abb9d39e4cca8403d058e5f6b))
* **mailjet:** route Mailjet requests through the relay lambda ([93725e0](https://github.com/ReseauEntourage/entourage-job-back/commit/93725e03947d98cb98cc1410e5ada68332ae9b9c))
* **mailjet:** route Mailjet requests through the relay lambda ([9fcd6e4](https://github.com/ReseauEntourage/entourage-job-back/commit/9fcd6e4675e9016c9393f0d4f4081ff27f081ebb))
* **mailjet:** utiliser le template 8425539 pour les notifications des groupes ([544dbfd](https://github.com/ReseauEntourage/entourage-job-back/commit/544dbfd092b2bb9a2a46e993c8a1b2b522408a71))
* **mails:** mail d'invitation à la réunion de bienvenue après l'onboarding ([#709](https://github.com/ReseauEntourage/entourage-job-back/issues/709)) ([5d2f211](https://github.com/ReseauEntourage/entourage-job-back/commit/5d2f2118c0de908bd8b62950c457a0bc88440a91))
* **moderation:** boutons d'action et statut « Traité » dans les alertes Slack ([164629d](https://github.com/ReseauEntourage/entourage-job-back/commit/164629db2766beeeaeeff8889285e517aabbafa8))
* **moderation:** boutons d'action et statut « Traité » dans les alertes Slack ([44923c0](https://github.com/ReseauEntourage/entourage-job-back/commit/44923c05fef74f26e2e23ead1d3b72a768b5e155))
* **notifications:** POST /notifications/seen-all marks every notification seen ([cdcd03c](https://github.com/ReseauEntourage/entourage-job-back/commit/cdcd03c2cfc3477d42bd29ba02704e84e62bfca6))
* **onboarding:** complete the onboarding on arrival at the webinar step (EN-9847) ([7e132ef](https://github.com/ReseauEntourage/entourage-job-back/commit/7e132ef56f4bf40f766138ffb3f1f4c18733a0c5))
* optimize unverified account relaunch mail sending; implement batching for improved performance ([e6faa36](https://github.com/ReseauEntourage/entourage-job-back/commit/e6faa36a6876a96ed8e82d652b38bedd1cc7eac4))
* **posts:** expose hasPicture on message authors ([4d6ec5f](https://github.com/ReseauEntourage/entourage-job-back/commit/4d6ec5f0307cfc7e9c1e2e5f85d5b4e488d39aac))
* **profile-generation:** AI presentation proposal (EN-9628) ([f0572cf](https://github.com/ReseauEntourage/entourage-job-back/commit/f0572cf98a981fb4421fce2f7277249066c6a959))
* **profile-generation:** generate an AI presentation proposal (EN-9628) ([0cb1e8e](https://github.com/ReseauEntourage/entourage-job-back/commit/0cb1e8eabb6a3280e826272a44f0d11d0ecd9b10))
* **queues:** add bull-board historical metrics (EN-9450) ([3d033d0](https://github.com/ReseauEntourage/entourage-job-back/commit/3d033d0c1cf469097e0c45a6180b8c275e4624c8))
* **queues:** add the onboarding completion backfill job ([7ec710f](https://github.com/ReseauEntourage/entourage-job-back/commit/7ec710f9ec5cb08c6d27822a9da0f3d1b2fe806f))
* **queues:** historique des métriques sur le board BullMQ (EN-9450) ([f4d6bb9](https://github.com/ReseauEntourage/entourage-job-back/commit/f4d6bb9144861fac84bd41ba2a556f9cc4b3611f))
* **queues:** skip the staff welcome message when asked ([23af44f](https://github.com/ReseauEntourage/entourage-job-back/commit/23af44f0bffdef53f856e772568766d90e2b121e))
* **reports-admin:** discussion title and edited flag in the reported message context ([c9c8924](https://github.com/ReseauEntourage/entourage-job-back/commit/c9c8924348876c066debac87adc6f86998a85c6f))
* **reports:** signalements de conversation et de profil stockés, API d'administration des signalements ([7579f3e](https://github.com/ReseauEntourage/entourage-job-back/commit/7579f3e67370544bfaa8d5f219a8fcddd4a1f4e5))
* **reports:** store conversation and profile reports, admin reports API ([dcd0949](https://github.com/ReseauEntourage/entourage-job-back/commit/dcd0949e132a1e24442f6d9648c32e72a3fd4cb6))
* **salesforce:** resilient user-to-Contact identity resolution via appId (sfContactId, backfill, event fixes) ([d2478b4](https://github.com/ReseauEntourage/entourage-job-back/commit/d2478b4427bb0c9d325fe020aca41b5aa7a5efe6))
* **slack:** configure Slack channels per environment ([4623a3f](https://github.com/ReseauEntourage/entourage-job-back/commit/4623a3ff191beb69aaeb71b2688ff5f0936cd4e3))
* **slack:** configure Slack channels per environment ([dbe98ab](https://github.com/ReseauEntourage/entourage-job-back/commit/dbe98abaa2fc1144c4c88d3f32bdd0e7582aaa83))
* **tests:** add helper for CronTasksProcessor and refactor related tests ([8e37084](https://github.com/ReseauEntourage/entourage-job-back/commit/8e3708483cd3081d880421c035db05352009509a))
* **user-profile:** remove hasExternalCv field and related migration … ([42bea4c](https://github.com/ReseauEntourage/entourage-job-back/commit/42bea4c7cb544343cbb0125a6dded55e46bc3eae))
* **user-profile:** remove hasExternalCv field and related migration script ([f4390ba](https://github.com/ReseauEntourage/entourage-job-back/commit/f4390ba59194dac467fc0aceb25c4d7288fe36fa))
* **users-stats:** count only long-term support conversations in profile stats ([b60f8bd](https://github.com/ReseauEntourage/entourage-job-back/commit/b60f8bd32420953b7e58d2ada255355050d8fc2c))
* **users-stats:** count only long-term support conversations in profile stats ([3e8ae91](https://github.com/ReseauEntourage/entourage-job-back/commit/3e8ae9178192dcd00cc8a489ba38bf10585d0cad))
* **users:** complete the onboarding with one conditional update ([f69fe1f](https://github.com/ReseauEntourage/entourage-job-back/commit/f69fe1f2c74bc776833026ca4210bdae9ef31487))
* **users:** select the accounts stuck before the onboarding completion ([fe00968](https://github.com/ReseauEntourage/entourage-job-back/commit/fe009683350f3979e41133a20e9b2b7b05d5ddc9))
* **zone-referents:** manage zone referents from the back office ([7a9430a](https://github.com/ReseauEntourage/entourage-job-back/commit/7a9430ad01c1b27a2e01314eba69e9347f36d931))
* **zones:** make Laure the NORD candidate and coach referent ([#713](https://github.com/ReseauEntourage/entourage-job-back/issues/713)) ([147780c](https://github.com/ReseauEntourage/entourage-job-back/commit/147780caef40aed9af9f5cc535972be51f3ef377))


### Bug Fixes

* **ai-assistant:** stop silently truncating long streamed answers (EN-9593) ([4b721fc](https://github.com/ReseauEntourage/entourage-job-back/commit/4b721fc3c1b5d3e8500cbbc2deb6da31f6f962ae))
* **ai-assistant:** stop silently truncating long streamed answers (EN-9593) ([e42c74a](https://github.com/ReseauEntourage/entourage-job-back/commit/e42c74a254def2ac6d734bfa80f21d7740e84bac))
* **ci:** fournir des valeurs de test en dur pour l'E2E au lieu de secrets ([eda83d6](https://github.com/ReseauEntourage/entourage-job-back/commit/eda83d6860041d4977af6a781ee7e517cbf6b8ff))
* **ci:** garder SLACK_BOT_TOKEN/SLACK_SIGNING_SECRET en secrets réels ([1e81641](https://github.com/ReseauEntourage/entourage-job-back/commit/1e816410b97aff6cdc82307d62c315bb1053cc05))
* **cv-extraction:** clarify CECRL-to-level mapping to prevent overstatement ([adf7d86](https://github.com/ReseauEntourage/entourage-job-back/commit/adf7d86d02b081617fbc264a5d0aece01b61022f))
* **cv-extraction:** clarify CECRL-to-level mapping to prevent overstatement ([b4cf842](https://github.com/ReseauEntourage/entourage-job-back/commit/b4cf8428ce9eb811e589c64282fe696715a2cd36))
* **cv-extraction:** map language levels from keywords and test scores ([#613](https://github.com/ReseauEntourage/entourage-job-back/issues/613)) ([36ef1fa](https://github.com/ReseauEntourage/entourage-job-back/commit/36ef1faa9448f72028a9b79a60cdc3bbaa23cb4a))
* **cv-extraction:** the reading pass also omits birth date, nationality and family status ([c2929f4](https://github.com/ReseauEntourage/entourage-job-back/commit/c2929f47bf65dad31aee8d1fe840d9ccd30235ee))
* **database:** turn postgres jit off only in the test environments ([317a9ad](https://github.com/ReseauEntourage/entourage-job-back/commit/317a9adedcf39bd5cb9c02e66c3297d4ff92f69c))
* **db:** create the admin user profile in the dev seed ([afeb07c](https://github.com/ReseauEntourage/entourage-job-back/commit/afeb07cb32ccfce24a595ace3d1f0f05f4515118))
* **db:** désactiver la synchronisation auto des modèles Sequelize (EN-9066) ([5db2ae7](https://github.com/ReseauEntourage/entourage-job-back/commit/5db2ae7ce3b22061aa1c648256d6cca9dd0abf5b))
* **db:** disable Sequelize model auto-sync and drop dead Passions table ([eb56660](https://github.com/ReseauEntourage/entourage-job-back/commit/eb5666062aab8ffb3fda62d0b88b2c26e1e3b982))
* **db:** make the dev seed admin account usable ([83463f7](https://github.com/ReseauEntourage/entourage-job-back/commit/83463f7ef329ab5870f485ee1b4b4e73af5a6867))
* **deps-dev:** pin @faker-js/faker to the last CJS-compatible major (8.x) ([fb2da0e](https://github.com/ReseauEntourage/entourage-job-back/commit/fb2da0eb5e3eceeb9f6ac9fd842359d125868c94))
* **deps:** adapt code to @slack/bolt 5 ([8301294](https://github.com/ReseauEntourage/entourage-job-back/commit/830129447b5ab25b013a0725af673d71c47c8a88))
* **deps:** align [@bull-board](https://github.com/bull-board) packages on 9.14.0 ([08229a3](https://github.com/ReseauEntourage/entourage-job-back/commit/08229a398e6a30ac77ecc877748e5e5b4316ab2b))
* **deps:** align bull-board packages and ignore @parcel/watcher build ([496c0b6](https://github.com/ReseauEntourage/entourage-job-back/commit/496c0b640b1448bb88d3a8695e8ead0689202613))
* **deps:** patch transitive vulnerabilities flagged by Dependabot ([#701](https://github.com/ReseauEntourage/entourage-job-back/issues/701)) ([3b68f74](https://github.com/ReseauEntourage/entourage-job-back/commit/3b68f7402baa85ccfcd90c0babc15408952b42bc))
* **deps:** remove the duplicated proxy-addr entry from the lockfile ([#681](https://github.com/ReseauEntourage/entourage-job-back/issues/681)) ([00398eb](https://github.com/ReseauEntourage/entourage-job-back/commit/00398eb3525dae2845836524dcb70dab562e1026))
* **deps:** repair pnpm lockfile missing pg@8.22.0 entry ([#676](https://github.com/ReseauEntourage/entourage-job-back/issues/676)) ([9ec7df4](https://github.com/ReseauEntourage/entourage-job-back/commit/9ec7df49fbcf7e7c9e9cb34f40252d74502a70ec))
* **deps:** update bull-board monorepo to v9.14.0 ([#631](https://github.com/ReseauEntourage/entourage-job-back/issues/631)) ([7d55761](https://github.com/ReseauEntourage/entourage-job-back/commit/7d55761980786ebf3bcecb4cb6ffa8b0897c5310))
* **deps:** update dependency @anthropic-ai/sdk to ^0.137.0 ([#654](https://github.com/ReseauEntourage/entourage-job-back/issues/654)) ([ae5cb80](https://github.com/ReseauEntourage/entourage-job-back/commit/ae5cb80801283c6f615705cd2f9b42684dbb9530))
* **deps:** update dependency @anthropic-ai/sdk to v1 ([#666](https://github.com/ReseauEntourage/entourage-job-back/issues/666)) ([e4bedfe](https://github.com/ReseauEntourage/entourage-job-back/commit/e4bedfebda43e5a3e5d7e1a477176c6464113057))
* **deps:** update dependency @slack/bolt to v5 ([c9cd7a9](https://github.com/ReseauEntourage/entourage-job-back/commit/c9cd7a9c8f625f578a8915d7ef8ef916a91d4392))
* **deps:** update dependency @slack/bolt to v5 ([0a1f192](https://github.com/ReseauEntourage/entourage-job-back/commit/0a1f1923d69c7668253a2b394d3769608aa85353))
* **deps:** update dependency @types/express to v5 ([#668](https://github.com/ReseauEntourage/entourage-job-back/issues/668)) ([1592c19](https://github.com/ReseauEntourage/entourage-job-back/commit/1592c19e1578d5c36d941ad8c2646f585d3d9c50))
* **deps:** update dependency @types/multer to v2 ([2abd5c6](https://github.com/ReseauEntourage/entourage-job-back/commit/2abd5c6ff4fcc0c8ab089de741807073b7501cdc))
* **deps:** update dependency @types/multer to v2 ([2188470](https://github.com/ReseauEntourage/entourage-job-back/commit/21884705a29e9b10ec986c2b798e25e533f029f9))
* **deps:** update dependency bullmq to v6 ([#640](https://github.com/ReseauEntourage/entourage-job-back/issues/640)) ([04dbdf4](https://github.com/ReseauEntourage/entourage-job-back/commit/04dbdf4a2b20281aeffdcdbf1e991382cd151053))
* **deps:** update dependency check-password-strength to v3 ([76a2b16](https://github.com/ReseauEntourage/entourage-job-back/commit/76a2b160d21bc79b882d4483d2b17521baa0ccad))
* **deps:** update dependency check-password-strength to v3 ([de5a9bf](https://github.com/ReseauEntourage/entourage-job-back/commit/de5a9bf7b4456581ae2f09491fc09d7623d68bd9))
* **deps:** update dependency class-validator to ^0.15.0 ([#655](https://github.com/ReseauEntourage/entourage-job-back/issues/655)) ([31c1eda](https://github.com/ReseauEntourage/entourage-job-back/commit/31c1edafab839e5f878baa913374e5be70a75563))
* **deps:** update dependency dotenv to v18 ([#641](https://github.com/ReseauEntourage/entourage-job-back/issues/641)) ([d1bf29b](https://github.com/ReseauEntourage/entourage-job-back/commit/d1bf29b91f57c16d94283c0b3f6388f8c42c4203))
* **deps:** update dependency ioredis to v6 ([#642](https://github.com/ReseauEntourage/entourage-job-back/issues/642)) ([4a8ed99](https://github.com/ReseauEntourage/entourage-job-back/commit/4a8ed9908125d181f9b734fe393e213390ff3b10))
* **deps:** update dependency jsforce to v3 ([#671](https://github.com/ReseauEntourage/entourage-job-back/issues/671)) ([b2118f4](https://github.com/ReseauEntourage/entourage-job-back/commit/b2118f4e1df5b16c37d9376d174305fe18763cfa))
* **deps:** update dependency moment-timezone to ^0.6.0 ([#656](https://github.com/ReseauEntourage/entourage-job-back/issues/656)) ([b4e7657](https://github.com/ReseauEntourage/entourage-job-back/commit/b4e7657d236e847febc38bec205601e5501c64ee))
* **deps:** update dependency passport to ^0.7.0 ([#657](https://github.com/ReseauEntourage/entourage-job-back/issues/657)) ([1a91c7a](https://github.com/ReseauEntourage/entourage-job-back/commit/1a91c7a93bef6de97e1c02f15730651d5cf0e123))
* **deps:** update dependency rimraf to v6 ([#643](https://github.com/ReseauEntourage/entourage-job-back/issues/643)) ([0fa2c0f](https://github.com/ReseauEntourage/entourage-job-back/commit/0fa2c0f891e838f0db30705ff8683563f75c8010))
* **deps:** update dependency uuid to v11 ([b6a27c7](https://github.com/ReseauEntourage/entourage-job-back/commit/b6a27c7a6f939bdd939458a9154b253cab47b83a))
* **deps:** update dependency uuid to v11 [security] ([2665b87](https://github.com/ReseauEntourage/entourage-job-back/commit/2665b8753cca3aeefffd924385b27818baed0efb))
* **deps:** update dependency uuid to v14 ([#644](https://github.com/ReseauEntourage/entourage-job-back/issues/644)) ([3e41aa2](https://github.com/ReseauEntourage/entourage-job-back/commit/3e41aa2720e43e133aedc74c1551d3f4b48848c4))
* **deps:** update dependency voyageai to ^0.6.0 ([#658](https://github.com/ReseauEntourage/entourage-job-back/issues/658)) ([534d030](https://github.com/ReseauEntourage/entourage-job-back/commit/534d0308463685da8086cee507b825a5ed622a3c))
* **deps:** update nestjs to v12 ([47d0c92](https://github.com/ReseauEntourage/entourage-job-back/commit/47d0c92550549952c61c11f821195fa74781e90f))
* **deps:** update nestjs to v12 ([5762bb1](https://github.com/ReseauEntourage/entourage-job-back/commit/5762bb12cf626cadb81731318ea7f663cc538a45))
* **dev:** lock slot allocation, English comments, document local e2e URL ([4158cfc](https://github.com/ReseauEntourage/entourage-job-back/commit/4158cfc029290f442e04c88ca46ede4597007782))
* **dev:** never evict a live lock owner, fail on registry write errors ([c4cfd40](https://github.com/ReseauEntourage/entourage-job-back/commit/c4cfd40f53096244d11f7e3098eaefe907423cea))
* **events:** avoid NOT group before OR in the Salesforce events query ([d457e46](https://github.com/ReseauEntourage/entourage-job-back/commit/d457e4643b52a94caf19237d3eacdb97d4c6559f))
* **events:** avoid NOT group before OR in the Salesforce events query ([1f66720](https://github.com/ReseauEntourage/entourage-job-back/commit/1f6672052526649877595de6d37816af8823f1ec))
* **events:** exclude incomplete awareness workshops before pagination ([9fb124a](https://github.com/ReseauEntourage/entourage-job-back/commit/9fb124a10cf65fd6a2efce65cd5ff8fcb1509697))
* **events:** filter awareness workshops by impact in Salesforce query ([639818b](https://github.com/ReseauEntourage/entourage-job-back/commit/639818b3a190ab85d37347f464df4642a92c1261))
* **gamification:** handle deleted user in processExpiredAchievements ([ee7a495](https://github.com/ReseauEntourage/entourage-job-back/commit/ee7a49576ef2d4b6ac3ecdbd093f3137fd18ad5f))
* **gamification:** handle deleted user in processExpiredAchievements ([0e92ecb](https://github.com/ReseauEntourage/entourage-job-back/commit/0e92ecbf5670c4955fa734ae4365f05b40a5b614))
* garder les liens de pièces jointes de la messagerie valides 1 h ([560ab8e](https://github.com/ReseauEntourage/entourage-job-back/commit/560ab8e5816a0c875afd81a7f19bb1aec5628481))
* **help-groups:** address review findings on indexes, slug retry and limit parsing ([a620f9f](https://github.com/ReseauEntourage/entourage-job-back/commit/a620f9facaea9cd9a1d2191cfd129a7d5aaf6495))
* **help-groups:** address review findings on indexes, slug retry and limit parsing ([2397d2a](https://github.com/ReseauEntourage/entourage-job-back/commit/2397d2a17d13c70802f99b850efda9b4a6c84bc2))
* **help-groups:** always propose a title, even for thanks or joyful messages ([79e4f13](https://github.com/ReseauEntourage/entourage-job-back/commit/79e4f138f5cd96f0da31e1533b1de52bbb6d170e))
* **help-groups:** check under the lock that the reported message is not hidden ([b837e6a](https://github.com/ReseauEntourage/entourage-job-back/commit/b837e6a5d76fcb60356c018797f9c17baff0edf2))
* **help-groups:** close the reports of deleted replies, no re-hiding after a restoration ([abb37c0](https://github.com/ReseauEntourage/entourage-job-back/commit/abb37c02deb345a339bb2c2060660e14b599ca73))
* **help-groups:** create a report under the message row lock ([a035c29](https://github.com/ReseauEntourage/entourage-job-back/commit/a035c29f1049d467f51aab9ab2cc2ecdfbe07808))
* **help-groups:** envoyer les variables manquantes du template de notification ([2273104](https://github.com/ReseauEntourage/entourage-job-back/commit/2273104687eb6869a22a09d0268ed0c854c98a6b))
* **help-groups:** force the title prompt to answer on a single line ([3e19dc6](https://github.com/ReseauEntourage/entourage-job-back/commit/3e19dc63607ee11f792841bd8dbd9fb5a05d01bd))
* **help-groups:** leave null variables out of the daily email (Mailjet 400) ([93b3042](https://github.com/ReseauEntourage/entourage-job-back/commit/93b3042f088f3eead77e097db67db382b017f03f))
* **help-groups:** leave out of the bell a removed reaction ([e0f804c](https://github.com/ReseauEntourage/entourage-job-back/commit/e0f804cc12ec63fdbf16e08f570b94525887ee9c))
* **help-groups:** lock edited rows, scope admin routes to help groups, previous titles as data ([dfa010b](https://github.com/ReseauEntourage/entourage-job-back/commit/dfa010bfc5d26492766439a11d9f46b52df032ca))
* **help-groups:** lock edited rows, scope admin routes to help groups, previous titles as data ([46ee7fe](https://github.com/ReseauEntourage/entourage-job-back/commit/46ee7fe6064159a752120acf8b7873f3dfab464c))
* **help-groups:** one weekly digest run at a time ([5e8a4da](https://github.com/ReseauEntourage/entourage-job-back/commit/5e8a4da7b7f89fb67e4e46a837816a60b689daed))
* **help-groups:** re-check visibility before a late automatic alert ([91c3f9e](https://github.com/ReseauEntourage/entourage-job-back/commit/91c3f9e8adb9627fe8eab8ab93796ea4a53a2977))
* **help-groups:** refuse non string Pusher auth fields, no welcome invite in an unpublished preview ([515197f](https://github.com/ReseauEntourage/entourage-job-back/commit/515197f995f8ce3f133fc9ebfc1681e4ab16f5e5))
* **help-groups:** refuse non string Pusher auth fields, no welcome invite in an unpublished preview ([17e2356](https://github.com/ReseauEntourage/entourage-job-back/commit/17e235673a28647dfb528d2d17499ca9275c573d))
* **help-groups:** review fixes on notification emails, digest and unseen count ([4cd3ad9](https://github.com/ReseauEntourage/entourage-job-back/commit/4cd3ad925d387c6eb52071d1ce2aed7e8eeb9d21))
* **help-groups:** review fixes on reports and automatic hiding ([a97558d](https://github.com/ReseauEntourage/entourage-job-back/commit/a97558d88720575ddf45a254164c54c3284691fc))
* **help-groups:** review fixes on reports and automatic hiding ([fbd97b5](https://github.com/ReseauEntourage/entourage-job-back/commit/fbd97b5685da678155922765a8793d44b82119c4))
* **help-groups:** serialize a reply report with the deletion of its discussion ([a5254dd](https://github.com/ReseauEntourage/entourage-job-back/commit/a5254ddd0205c23cc323bd8b78e1c943f9a3e0c4))
* **help-groups:** the weekly digest leaves its last 5 minutes to the next one ([9063690](https://github.com/ReseauEntourage/entourage-job-back/commit/9063690f236499be558a44a214ac6985068e5241))
* keep messaging attachment links valid for one hour ([376d717](https://github.com/ReseauEntourage/entourage-job-back/commit/376d71739e64704c7d657f0ab3a4bfc47b5eb16b))
* **linkedin:** report expired token as unlinked account (EN-9663) ([583befe](https://github.com/ReseauEntourage/entourage-job-back/commit/583befe090c97545d6153a4d9996e95e20a2965d))
* **linkedin:** signaler un token expiré comme compte non lié (EN-9663) ([6d461ef](https://github.com/ReseauEntourage/entourage-job-back/commit/6d461effae33441f9d40d5da19f925e0139d839a))
* **mailjet:** address Copilot review of the relay transport ([1fd5616](https://github.com/ReseauEntourage/entourage-job-back/commit/1fd5616cc57fad5981247d362df276b71876f939))
* **mails:** add staffContact variable to recommendations and super engaged reminder/expired emails ([310edaf](https://github.com/ReseauEntourage/entourage-job-back/commit/310edaf7d480ab66d405c70e19551b396ecde007))
* **mails:** ajouter la variable staffContact à 3 emails ([483f237](https://github.com/ReseauEntourage/entourage-job-back/commit/483f237287f201a5e80e79bee0ef8c81fd0c6077))
* **mails:** envoyer une chaîne vide plutôt que null dans les notifications de groupes d'entraide ([47234a1](https://github.com/ReseauEntourage/entourage-job-back/commit/47234a1a115622edd45d5d6310f89a6bd7697f15))
* **mails:** send empty string instead of null for help group notification variables ([9aa9a1e](https://github.com/ReseauEntourage/entourage-job-back/commit/9aa9a1e40ede87445b73605d76530bbf57c544cb))
* **messaging:** tag referents of all conversation participants on report (EN-9641) ([582a809](https://github.com/ReseauEntourage/entourage-job-back/commit/582a8093f29919ee3682fe32c86fc21cb324ee3d))
* **messaging:** tag referents of all conversation participants on report (EN-9641) ([948a077](https://github.com/ReseauEntourage/entourage-job-back/commit/948a077cb86645e30239eb41f8fc627df82887c5))
* **notifications:** seen state and unseen count from the events shown ([59ecdaa](https://github.com/ReseauEntourage/entourage-job-back/commit/59ecdaacc8fc3144090ffa340d0fa0b0e1dc3013))
* **openai:** never ask the model to estimate a missing CV end date ([deff11f](https://github.com/ReseauEntourage/entourage-job-back/commit/deff11f07320f8363b9c31823423715d0332498a))
* pass no_otp as otpCode when sending verification mail without OTP ([dfa4ac2](https://github.com/ReseauEntourage/entourage-job-back/commit/dfa4ac273c83dd43d3c22f3998299bb1890c66ac))
* pass no_otp as otpCode when sending verification mail without OTP ([1e08040](https://github.com/ReseauEntourage/entourage-job-back/commit/1e08040b998c9d4f9b3d30b55e18970288b4331f))
* **profile-generation:** answer the presentation route with HTTP 200 ([862c6ae](https://github.com/ReseauEntourage/entourage-job-back/commit/862c6aee383e2d274b89b99ad8c64307730dc258))
* **profile-generation:** cap the CV-imported presentation at 500 characters ([c6ec219](https://github.com/ReseauEntourage/entourage-job-back/commit/c6ec219563059ec2bac5c03033e44434e52f3f73))
* **profile-generation:** log the error message with the stack ([a9d24ea](https://github.com/ReseauEntourage/entourage-job-back/commit/a9d24eac02923a0459bff6c6bd7d0eb271a1d7c8))
* **profile-generation:** ne plus remplacer les dates manquantes d'un CV par la date du jour ([0ed2c4d](https://github.com/ReseauEntourage/entourage-job-back/commit/0ed2c4d515ff6d3ba8a90550c265c50cf76f866c))
* **profile-generation:** never default CV-imported dates to today ([8e36cc8](https://github.com/ReseauEntourage/entourage-job-back/commit/8e36cc8eee871fceb4dc7ce02614785a0c053e95))
* **profile-generation:** stop reporting a cancelled CV extraction as an error ([a28f4b6](https://github.com/ReseauEntourage/entourage-job-back/commit/a28f4b601911ad90ec3ea9a5dcfb011b9f7c4a1a))
* **queues-board:** switch to async configuration for BullBoardModule ([f0a9a41](https://github.com/ReseauEntourage/entourage-job-back/commit/f0a9a417d85a0ae7f2766529d4caac6c199211c2))
* **queues:** ignorer le message staff si le destinataire n'existe plus ([97b0cee](https://github.com/ReseauEntourage/entourage-job-back/commit/97b0cee1b1112602213807d2baffcd500326141c))
* **queues:** reject invalid numeric options in the onboarding backfill ([99de01c](https://github.com/ReseauEntourage/entourage-job-back/commit/99de01c60e4ed15125134b26c92e3aee96e2e856))
* **queues:** reject unknown categories in the onboarding backfill ([8ebe552](https://github.com/ReseauEntourage/entourage-job-back/commit/8ebe5524419daf15c74cae80a62a4e2f7fd36a6c))
* **queues:** skip staff messaging job when addressee no longer exists ([932124a](https://github.com/ReseauEntourage/entourage-job-back/commit/932124a676459bbeda11d70ebd477dbd53b23f24))
* **reports:** address Copilot review findings on PR [#616](https://github.com/ReseauEntourage/entourage-job-back/issues/616) ([2f8a9e1](https://github.com/ReseauEntourage/entourage-job-back/commit/2f8a9e14d4d32d61ba0b7dc95d5b28d7b7141594))
* **reports:** make resolveTarget atomic, fix the dead Slack action ([d5a237c](https://github.com/ReseauEntourage/entourage-job-back/commit/d5a237c0991eef360dcc36f42050e419c331dc67))
* **reports:** review of the reports API ([350f83e](https://github.com/ReseauEntourage/entourage-job-back/commit/350f83eae57e452d486c7ea938b95e1d0d2f9844))
* review Alex conversation checkins ([ead0007](https://github.com/ReseauEntourage/entourage-job-back/commit/ead0007b83c764eed795263e231aa737a3a7fca1))
* **search:** match each word of a multi-word member search (EN-9798) ([#682](https://github.com/ReseauEntourage/entourage-job-back/issues/682)) ([024d387](https://github.com/ReseauEntourage/entourage-job-back/commit/024d387f62659847ee7f16ed679e4fdae2ac3f66))
* **tests:** migrate test factories to the faker v10 API ([7458156](https://github.com/ReseauEntourage/entourage-job-back/commit/745815646096fa485b84ef42c00cdd84b31965e9))
* **tests:** transform ESM-only @faker-js/faker v10 in jest e2e config ([cb775d3](https://github.com/ReseauEntourage/entourage-job-back/commit/cb775d33ab8787eac0db8d2a9b485d354440070a))
* update business sector ID mapping in user profile retrieval ([9ccd6ce](https://github.com/ReseauEntourage/entourage-job-back/commit/9ccd6ceb08733d1aa9dce1eabb00a663cb1e8cfc))
* **user-profile-nudges:** dedupe list nudges sent twice in one update (EN-9661) ([465e60c](https://github.com/ReseauEntourage/entourage-job-back/commit/465e60c9fa2b589cb3fa175ecd2ee4c51dc40824))
* **user-profiles:** delete skill links before removing experiences and formations ([2394316](https://github.com/ReseauEntourage/entourage-job-back/commit/2394316556ce027e813662e5b5d9ff639d29cc97))
* **user-profiles:** delete skill links before removing experiences and formations ([566a1bb](https://github.com/ReseauEntourage/entourage-job-back/commit/566a1bb19ca8f4cef88424aee76ae788928596a2))
* **user-profiles:** keep unavailableAt updatable after @nestjs/swagger 12 PartialType change ([be6837a](https://github.com/ReseauEntourage/entourage-job-back/commit/be6837af836b34908707f0a5327da185590b6d5f))
* **user-profiles:** list undated experiences and formations last ([1ae77cd](https://github.com/ReseauEntourage/entourage-job-back/commit/1ae77cd98a5cad3df8540dbfbac8af339f7965a6))
* **user-profiles:** scope custom nudges deletion to custom rows (EN-9661) ([888caa9](https://github.com/ReseauEntourage/entourage-job-back/commit/888caa9797d1d1d008adf915c2a3790e80d06e2a))
* **user-profiles:** scope custom nudges deletion to custom rows (EN-9661) ([c03fa7a](https://github.com/ReseauEntourage/entourage-job-back/commit/c03fa7a8bfa4c347e1b21c49b112db71238fcfce))
* **users:** appliquer le filtre isEmailVerified dans getUsersNotCompletedOnboarding (EN-9633) ([d1cb18a](https://github.com/ReseauEntourage/entourage-job-back/commit/d1cb18ae7253282d538a0b2ba1b9dfda5a396df5))
* **users:** apply isEmailVerified filter in getUsersNotCompletedOnboarding (EN-9633) ([5eaf545](https://github.com/ReseauEntourage/entourage-job-back/commit/5eaf545de5490f41b85368d0c161b397ac9388ba))
* **users:** backfill elearningCompletedAt for referers ([f97726c](https://github.com/ReseauEntourage/entourage-job-back/commit/f97726cc7305ec9f17e59170459dbf2495d10ab1))
* **users:** backfill elearningCompletedAt pour les prescripteurs créés avant le correctif ([12db11e](https://github.com/ReseauEntourage/entourage-job-back/commit/12db11e4b1fb831d73ddb5825c365635e244e5da))
* **users:** keep the user history and write the other fields first ([eb55f47](https://github.com/ReseauEntourage/entourage-job-back/commit/eb55f4734ccbf934db26e578964ee1e2010eb07b))
* **users:** skip soft-deleted profiles in the onboarding backfill ([9fd2b41](https://github.com/ReseauEntourage/entourage-job-back/commit/9fd2b414eb9ab42adbe17988df04845c76e0b619))
* **zone-referents:** return explicit error codes on a refused save ([f0b884a](https://github.com/ReseauEntourage/entourage-job-back/commit/f0b884a214d7d5eb25a7be73f74520d7ae420673))
* **zone-referents:** start without Redis and handle concurrent saves ([99b8de3](https://github.com/ReseauEntourage/entourage-job-back/commit/99b8de3abbb91d2cadffddbfc4581a5f5a82cee4))
* **zone-referents:** tell an invalid body apart from an invalid referent ([6f4373e](https://github.com/ReseauEntourage/entourage-job-back/commit/6f4373e339acdfe375ed716172b2cb316b7c9348))


### Performance Improvements

* **auth:** read only the password and salt to check a sign-in ([8913e7a](https://github.com/ReseauEntourage/entourage-job-back/commit/8913e7ad4b212c6566655fc6af6617e72a3f5560))
* **db:** turn Postgres JIT off outside production ([a787140](https://github.com/ReseauEntourage/entourage-job-back/commit/a787140236a95c7f07147cafd960a45f8a099e1e))
* **e2e:** speed up the back e2e suite (EN-9936) ([adbe43e](https://github.com/ReseauEntourage/entourage-job-back/commit/adbe43eca5769d1231245d6e37b998d15f940564))
* **revisions:** write the changes of a revision in one statement ([7acf20a](https://github.com/ReseauEntourage/entourage-job-back/commit/7acf20a0a255823a1855bdba2461ac83c300ee14))
* **users:** skip the full user reload for callers that ignore it ([49fee12](https://github.com/ReseauEntourage/entourage-job-back/commit/49fee124bfd41ad5532f9c5dff7f3b53842682cd))


### Reverts

* **ci:** remettre DATABASE_URL/JWT_SECRET et l'environment e2e ([ffa383e](https://github.com/ReseauEntourage/entourage-job-back/commit/ffa383e746035309336573deb2250b7096bdf3d6))


### Code Refactoring

* **db:** move the admin account creation to the dev seed ([d1f89e7](https://github.com/ReseauEntourage/entourage-job-back/commit/d1f89e7236c0c50729f3225ab93b23f9329c6435))

## [3.0.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v2.39.0...v3.0.0) (2026-12-17)


### ⚠ BREAKING CHANGES

* **db:** pnpm db:seed no longer creates an admin account; use pnpm db:seed:dev locally.

### Features

* **db:** add a dev seed with 10 candidates and 10 coaches ([ff2c9ca](https://github.com/ReseauEntourage/entourage-job-back/commit/ff2c9caf85b0cf57a609d0f5c6e08576f2cb4137))
* **db:** add a dev seed with 10 candidates and 10 coaches ([3fb4043](https://github.com/ReseauEntourage/entourage-job-back/commit/3fb404325f45154257dd6340beb2cb858c35a112))
* **db:** add referers and company admins to the dev seed ([ae25295](https://github.com/ReseauEntourage/entourage-job-back/commit/ae252950591b5f03ac08a6c57be44c2bc3c68936))
* **db:** use fictional characters in the dev seed ([4440be2](https://github.com/ReseauEntourage/entourage-job-back/commit/4440be249e37bbbc4ffe8e6e0550a1af7687e4ce))


### Bug Fixes

* **database:** turn postgres jit off only in the test environments ([317a9ad](https://github.com/ReseauEntourage/entourage-job-back/commit/317a9adedcf39bd5cb9c02e66c3297d4ff92f69c))
* **db:** create the admin user profile in the dev seed ([afeb07c](https://github.com/ReseauEntourage/entourage-job-back/commit/afeb07cb32ccfce24a595ace3d1f0f05f4515118))
* **db:** make the dev seed admin account usable ([83463f7](https://github.com/ReseauEntourage/entourage-job-back/commit/83463f7ef329ab5870f485ee1b4b4e73af5a6867))
* **zone-referents:** return explicit error codes on a refused save ([f0b884a](https://github.com/ReseauEntourage/entourage-job-back/commit/f0b884a214d7d5eb25a7be73f74520d7ae420673))
* **zone-referents:** start without Redis and handle concurrent saves ([99b8de3](https://github.com/ReseauEntourage/entourage-job-back/commit/99b8de3abbb91d2cadffddbfc4581a5f5a82cee4))
* **zone-referents:** tell an invalid body apart from an invalid referent ([6f4373e](https://github.com/ReseauEntourage/entourage-job-back/commit/6f4373e339acdfe375ed716172b2cb316b7c9348))


### Performance Improvements

* **e2e:** speed up the back e2e suite (EN-9936) ([adbe43e](https://github.com/ReseauEntourage/entourage-job-back/commit/adbe43eca5769d1231245d6e37b998d15f940564))


### Code Refactoring

* **db:** move the admin account creation to the dev seed ([d1f89e7](https://github.com/ReseauEntourage/entourage-job-back/commit/d1f89e7236c0c50729f3225ab93b23f9329c6435))

## [2.39.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v2.38.0...v2.39.0) (2026-12-09)


### Features

* **auth:** enforce the new password policy and per-account login limit ([#712](https://github.com/ReseauEntourage/entourage-job-back/issues/712)) ([87d8746](https://github.com/ReseauEntourage/entourage-job-back/commit/87d8746e2171535db59b3e2f515195d12a793f04))
* **zones:** make Laure the NORD candidate and coach referent ([#713](https://github.com/ReseauEntourage/entourage-job-back/issues/713)) ([147780c](https://github.com/ReseauEntourage/entourage-job-back/commit/147780caef40aed9af9f5cc535972be51f3ef377))

## [2.38.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v2.37.0...v2.38.0) (2026-12-07)


### Features

* **events:** add Bordeaux to the in-person events format ([#703](https://github.com/ReseauEntourage/entourage-job-back/issues/703)) ([05971e9](https://github.com/ReseauEntourage/entourage-job-back/commit/05971e9077bec1e858efc640428f01822585462b))


### Bug Fixes

* **deps:** patch transitive vulnerabilities flagged by Dependabot ([#701](https://github.com/ReseauEntourage/entourage-job-back/issues/701)) ([3b68f74](https://github.com/ReseauEntourage/entourage-job-back/commit/3b68f7402baa85ccfcd90c0babc15408952b42bc))

## [2.37.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v2.36.0...v2.37.0) (2026-12-03)


### Features

* **users-stats:** count only long-term support conversations in profile stats ([b60f8bd](https://github.com/ReseauEntourage/entourage-job-back/commit/b60f8bd32420953b7e58d2ada255355050d8fc2c))
* **users-stats:** count only long-term support conversations in profile stats ([3e8ae91](https://github.com/ReseauEntourage/entourage-job-back/commit/3e8ae9178192dcd00cc8a489ba38bf10585d0cad))


### Bug Fixes

* **deps:** update dependency @slack/bolt to v5 ([c9cd7a9](https://github.com/ReseauEntourage/entourage-job-back/commit/c9cd7a9c8f625f578a8915d7ef8ef916a91d4392))
* **deps:** update nestjs to v12 ([47d0c92](https://github.com/ReseauEntourage/entourage-job-back/commit/47d0c92550549952c61c11f821195fa74781e90f))
* **deps:** update nestjs to v12 ([5762bb1](https://github.com/ReseauEntourage/entourage-job-back/commit/5762bb12cf626cadb81731318ea7f663cc538a45))
* **dev:** lock slot allocation, English comments, document local e2e URL ([4158cfc](https://github.com/ReseauEntourage/entourage-job-back/commit/4158cfc029290f442e04c88ca46ede4597007782))
* **dev:** never evict a live lock owner, fail on registry write errors ([c4cfd40](https://github.com/ReseauEntourage/entourage-job-back/commit/c4cfd40f53096244d11f7e3098eaefe907423cea))
* **user-profiles:** keep unavailableAt updatable after @nestjs/swagger 12 PartialType change ([be6837a](https://github.com/ReseauEntourage/entourage-job-back/commit/be6837af836b34908707f0a5327da185590b6d5f))

## [2.36.0](https://github.com/ReseauEntourage/entourage-job-back/compare/v2.35.4...v2.36.0) (2026-11-27)


### Features

* **current-user:** bloc de don du tableau de bord (EN-9865) ([#680](https://github.com/ReseauEntourage/entourage-job-back/issues/680)) ([3672e80](https://github.com/ReseauEntourage/entourage-job-back/commit/3672e80f176e259ce2343aec4eb3fbe40b3e49be))


### Bug Fixes

* **deps:** remove the duplicated proxy-addr entry from the lockfile ([#681](https://github.com/ReseauEntourage/entourage-job-back/issues/681)) ([00398eb](https://github.com/ReseauEntourage/entourage-job-back/commit/00398eb3525dae2845836524dcb70dab562e1026))
* **deps:** repair pnpm lockfile missing pg@8.22.0 entry ([#676](https://github.com/ReseauEntourage/entourage-job-back/issues/676)) ([9ec7df4](https://github.com/ReseauEntourage/entourage-job-back/commit/9ec7df49fbcf7e7c9e9cb34f40252d74502a70ec))
* **deps:** update bull-board monorepo to v9.14.0 ([#631](https://github.com/ReseauEntourage/entourage-job-back/issues/631)) ([7d55761](https://github.com/ReseauEntourage/entourage-job-back/commit/7d55761980786ebf3bcecb4cb6ffa8b0897c5310))
* **deps:** update dependency @anthropic-ai/sdk to ^0.137.0 ([#654](https://github.com/ReseauEntourage/entourage-job-back/issues/654)) ([ae5cb80](https://github.com/ReseauEntourage/entourage-job-back/commit/ae5cb80801283c6f615705cd2f9b42684dbb9530))
* **deps:** update dependency @anthropic-ai/sdk to v1 ([#666](https://github.com/ReseauEntourage/entourage-job-back/issues/666)) ([e4bedfe](https://github.com/ReseauEntourage/entourage-job-back/commit/e4bedfebda43e5a3e5d7e1a477176c6464113057))
* **deps:** update dependency @types/express to v5 ([#668](https://github.com/ReseauEntourage/entourage-job-back/issues/668)) ([1592c19](https://github.com/ReseauEntourage/entourage-job-back/commit/1592c19e1578d5c36d941ad8c2646f585d3d9c50))
* **deps:** update dependency @types/multer to v2 ([2abd5c6](https://github.com/ReseauEntourage/entourage-job-back/commit/2abd5c6ff4fcc0c8ab089de741807073b7501cdc))
* **deps:** update dependency @types/multer to v2 ([2188470](https://github.com/ReseauEntourage/entourage-job-back/commit/21884705a29e9b10ec986c2b798e25e533f029f9))
* **deps:** update dependency bullmq to v6 ([#640](https://github.com/ReseauEntourage/entourage-job-back/issues/640)) ([04dbdf4](https://github.com/ReseauEntourage/entourage-job-back/commit/04dbdf4a2b20281aeffdcdbf1e991382cd151053))
* **deps:** update dependency check-password-strength to v3 ([76a2b16](https://github.com/ReseauEntourage/entourage-job-back/commit/76a2b160d21bc79b882d4483d2b17521baa0ccad))
* **deps:** update dependency class-validator to ^0.15.0 ([#655](https://github.com/ReseauEntourage/entourage-job-back/issues/655)) ([31c1eda](https://github.com/ReseauEntourage/entourage-job-back/commit/31c1edafab839e5f878baa913374e5be70a75563))
* **deps:** update dependency dotenv to v18 ([#641](https://github.com/ReseauEntourage/entourage-job-back/issues/641)) ([d1bf29b](https://github.com/ReseauEntourage/entourage-job-back/commit/d1bf29b91f57c16d94283c0b3f6388f8c42c4203))
* **deps:** update dependency ioredis to v6 ([#642](https://github.com/ReseauEntourage/entourage-job-back/issues/642)) ([4a8ed99](https://github.com/ReseauEntourage/entourage-job-back/commit/4a8ed9908125d181f9b734fe393e213390ff3b10))
* **deps:** update dependency jsforce to v3 ([#671](https://github.com/ReseauEntourage/entourage-job-back/issues/671)) ([b2118f4](https://github.com/ReseauEntourage/entourage-job-back/commit/b2118f4e1df5b16c37d9376d174305fe18763cfa))
* **deps:** update dependency moment-timezone to ^0.6.0 ([#656](https://github.com/ReseauEntourage/entourage-job-back/issues/656)) ([b4e7657](https://github.com/ReseauEntourage/entourage-job-back/commit/b4e7657d236e847febc38bec205601e5501c64ee))
* **deps:** update dependency passport to ^0.7.0 ([#657](https://github.com/ReseauEntourage/entourage-job-back/issues/657)) ([1a91c7a](https://github.com/ReseauEntourage/entourage-job-back/commit/1a91c7a93bef6de97e1c02f15730651d5cf0e123))
* **deps:** update dependency rimraf to v6 ([#643](https://github.com/ReseauEntourage/entourage-job-back/issues/643)) ([0fa2c0f](https://github.com/ReseauEntourage/entourage-job-back/commit/0fa2c0f891e838f0db30705ff8683563f75c8010))
* **deps:** update dependency uuid to v14 ([#644](https://github.com/ReseauEntourage/entourage-job-back/issues/644)) ([3e41aa2](https://github.com/ReseauEntourage/entourage-job-back/commit/3e41aa2720e43e133aedc74c1551d3f4b48848c4))
* **deps:** update dependency voyageai to ^0.6.0 ([#658](https://github.com/ReseauEntourage/entourage-job-back/issues/658)) ([534d030](https://github.com/ReseauEntourage/entourage-job-back/commit/534d0308463685da8086cee507b825a5ed622a3c))
* **search:** match each word of a multi-word member search (EN-9798) ([#682](https://github.com/ReseauEntourage/entourage-job-back/issues/682)) ([024d387](https://github.com/ReseauEntourage/entourage-job-back/commit/024d387f62659847ee7f16ed679e4fdae2ac3f66))
