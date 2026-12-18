# Changelog

## [3.0.1](https://github.com/ReseauEntourage/entourage-job-back/compare/v3.0.0...v3.0.1) (2026-12-18)


### Code Refactoring

* **zone-referents:** address the review of the missing line handling ([4b80dc1](https://github.com/ReseauEntourage/entourage-job-back/commit/4b80dc130fcb463cded226a6f384bb26f9e7273a))
* **zone-referents:** remove the legacy staff contact fallback ([297d68c](https://github.com/ReseauEntourage/entourage-job-back/commit/297d68cb1580647d04ae2c94c4d80a95f892deb7))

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
