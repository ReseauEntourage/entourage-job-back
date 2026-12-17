#!/usr/bin/env node
/**
 * Jeu de données de développement peuplé de personnages de fiction (Breaking Bad /
 * Better Call Saul, Harry Potter, Retour vers le futur, Mario, Les Simpson) :
 * un admin, 10 candidats, 10 coachs, 2 prescripteurs (avec leurs organisations) et
 * 2 admins d'entreprise (avec leurs entreprises), tous avec le même mot de passe
 * pour se connecter sans passer par l'inscription.
 *
 *   pnpm db:seed:dev
 *   docker compose exec api pnpm db:seed:dev
 *
 * Ce script n'est PAS un seeder Sequelize (il n'est pas dans src/db/seeders, seul
 * dossier lu par sequelize-cli) : `pnpm db:seed` et tout ce qui rejoue les seeders
 * ne le lancent donc jamais. Il est lancé à la main, uniquement sur une base locale :
 *   - refus si NODE_ENV=production ;
 *   - refus si l'hôte de DATABASE_URL n'est pas local (localhost, 127.0.0.1, db…).
 *
 * Prérequis : `pnpm db:migrate` puis `pnpm db:seed` (référentiels : secteurs,
 * langues, contrats, départements, nudges). Idempotent : un compte dont l'email
 * existe déjà n'est pas recréé (seul son mot de passe est réaligné), donc le script
 * est relançable. Les emails sont de la forme prenom.nom@example.org.
 */
const path = require('path');
const { pbkdf2Sync, randomBytes, randomUUID } = require('crypto');
const dotenv = require('dotenv');
const { Sequelize, QueryTypes } = require('sequelize');

// Les variables déjà présentes dans l'environnement priment sur le .env
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const COMMON_PASSWORD = 'Mot de passe de test, ne pas réutiliser !';
const EMAIL_DOMAIN = 'example.org'; // domaine réservé : aucun mail réel possible
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', 'db', 'host.docker.internal'];

// ---------------------------------------------------------------- garde-fous

function assertLocalDatabase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NODE_ENV=production : le seed de développement est refusé.');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL est absent (voir .env).');
  }
  const { hostname } = new URL(process.env.DATABASE_URL);
  if (!LOCAL_HOSTS.includes(hostname)) {
    throw new Error(
      `Hôte « ${hostname} » non local : le seed de développement est refusé.`
    );
  }
}

// ------------------------------------------------------------------ données

// Même algorithme que le hachage des mots de passe de l'application (pbkdf2, sha512)
function encryptPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = pbkdf2Sync(password, salt, 10000, 512, 'sha512').toString('hex');
  return { hash, salt };
}

// « Jesse Pinkman » -> jesse.pinkman@example.org (sans accents ni espaces)
const emailOf = (firstName, lastName) =>
  `${`${firstName}.${lastName}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '')}@${EMAIL_DOMAIN}`;

const SKILLS = [
  'Relation client', 'Travail en équipe', 'Autonomie', 'Excel', 'Conduite de chariot',
  'Soudure', 'Cuisine', 'Anglais professionnel', 'Gestion de caisse', 'Secourisme',
  'Maçonnerie', 'Électricité', 'Aide à la personne', 'Bureautique', 'Permis B',
  'HTML / CSS', 'Gestion du stress', 'Organisation', 'Vente', 'Communication orale',
];

const OCCUPATIONS = [
  'Agent de propreté', 'Aide-soignant', 'Cariste', 'Cuisinier', 'Développeur web',
  'Électricien', 'Employé de commerce', 'Chauffeur-livreur', 'Assistant administratif',
  'Maçon', 'Agent de sécurité', 'Animateur social', 'Mécanicien', 'Serveur',
  'Plombier', 'Jardinier', 'Juriste', 'Enseignant',
];

// secteur (valeur BusinessSectors) → métiers possibles (aucun = secteur seul)
const SECTORS = {
  aev: ['Jardinier'],
  aa: ['Assistant administratif'],
  bat: ['Plombier', 'Maçon', 'Électricien'],
  ca: [],
  cd: ['Employé de commerce'],
  fjr: ['Juriste'],
  id: ['Développeur web'],
  la: ['Cariste', 'Chauffeur-livreur'],
  mi: ['Mécanicien', 'Électricien'],
  rh: ['Cuisinier', 'Serveur'],
  sa: ['Animateur social'],
  sec: ['Agent de sécurité'],
  tra: ['Chauffeur-livreur'],
};

const DEPARTMENTS_BY_ZONE = {
  PARIS: ['75', '92', '93'],
  LYON: ['69', '38'],
  LILLE: ['59'],
  RENNES: ['35'],
  SUDOUEST: ['33', '31'],
  LORIENT: ['56'],
  'HORS ZONE': ['13'],
};

const CONTRACTS = ['Contrat à durée indéterminée (CDI)', 'Contrat à durée déterminée (CDD)', 'Alternance'];
const FR_NATIVE = [['fr', 'Natif']];

/**
 * 10 candidats. Situations volontairement variées : onboarding en cours / non commencé,
 * indisponible, en emploi, avec ou sans coach (`coach` = email du coach), rattaché ou non
 * à un prescripteur (voir `referers`).
 */
const candidates = [
  { firstName: 'Jesse', lastName: 'Pinkman', gender: 0, zone: 'LILLE', currentJob: 'Ouvrier polyvalent', sectors: ['bat', 'rh'], contracts: [0, 1], languages: FR_NATIVE, nudges: ['tips', 'interview'], coach: ['Walter', 'White'], description: 'Je veux un métier stable et honnête. Bon avec mes mains, prêt à apprendre. Yo.' },
  { firstName: 'Harry', lastName: 'Potter', gender: 0, zone: 'PARIS', currentJob: 'Sans emploi', sectors: ['sec', 'sa'], contracts: [1], languages: [['fr', 'Courant'], ['en', 'Natif']], nudges: ['cv', 'discovery'], onboardingStatus: 'in_progress', coach: ['Hermione', 'Granger'], description: 'Premier emploi recherché. Doué pour résoudre les problèmes, moins pour les formulaires administratifs.' },
  { firstName: 'Homer', lastName: 'Simpson', gender: 0, zone: 'SUDOUEST', currentJob: 'Opérateur en centrale', sectors: ['mi'], contracts: [0], languages: [['fr', 'Courant'], ['en', 'Natif']], nudges: ['tips'], employed: true, coach: ['Marge', 'Simpson'], description: 'Déjà en poste, mais je cherche une formation pour évoluer. Mmm, beignets.' },
  { firstName: 'Marty', lastName: 'McFly', gender: 0, zone: 'RENNES', currentJob: 'Étudiant', sectors: ['ca', 'cd'], contracts: [2], languages: [['fr', 'Courant'], ['en', 'Natif']], nudges: ['network', 'cv'], coach: ['Emmett', 'Brown'], description: 'Guitariste et fan de skateboard, je cherche un job étudiant. Je viens du futur… ou presque.' },
  { firstName: 'Ron', lastName: 'Weasley', gender: 0, zone: 'LYON', currentJob: 'Aide en magasin', sectors: ['cd', 'la'], contracts: [0, 1], languages: FR_NATIVE, nudges: ['interview', 'network'], description: 'Fidèle en équipe, un peu stressé aux entretiens. Je cherche un poste dans le commerce.' },
  { firstName: 'Neville', lastName: 'Longbottom', gender: 0, zone: 'LORIENT', currentJob: 'Jardinier', sectors: ['aev'], contracts: [0], languages: FR_NATIVE, nudges: ['discovery', 'tips'], coach: ['Rubeus', 'Hagrid'], description: 'Passionné de plantes, je cherche un poste dans les espaces verts. Je prends de plus en plus confiance en moi.' },
  { firstName: 'Luigi', lastName: 'Mario', gender: 0, zone: 'PARIS', currentJob: 'Plombier', sectors: ['bat'], contracts: [0, 2], languages: [['fr', 'Courant'], ['it', 'Natif']], nudges: ['network'], available: false, coach: ['Mario', 'Mario'], description: 'Plombier en reconversion, actuellement indisponible : j’ai une princesse à sauver.' },
  { firstName: 'Toad', lastName: 'Champignon', gender: 0, zone: 'HORS ZONE', currentJob: 'Agent d’accueil', sectors: ['aa', 'cd'], contracts: [1], languages: FR_NATIVE, nudges: ['cv', 'interview'], coach: ['Princesse', 'Peach'], description: 'Toujours le sourire, je cherche un poste d’accueil ou d’administratif.' },
  { firstName: 'Bart', lastName: 'Simpson', gender: 0, zone: 'SUDOUEST', currentJob: 'Collégien', sectors: ['mi', 'tra'], contracts: [2], languages: [['fr', 'Courant'], ['en', 'Natif']], nudges: ['discovery'], onboardingStatus: 'not_started', description: 'Plein d’énergie, je cherche un apprentissage. Ay, caramba.' },
  { firstName: 'George', lastName: 'McFly', gender: 0, zone: 'RENNES', currentJob: 'Employé de bureau', sectors: ['aa', 'ca'], contracts: [0], languages: [['fr', 'Courant'], ['en', 'Natif']], nudges: ['tips', 'cv'], description: 'Timide mais persévérant, je me reconvertis vers l’écriture et l’administratif.' },
].map((c, i) => ({ ...c, index: i + 1, phoneBase: 100, email: emailOf(c.firstName, c.lastName) }));

/** 10 coachs (rôle Coach), métiers et formats d'accompagnement différents. */
const coaches = [
  { firstName: 'Walter', lastName: 'White', gender: 0, zone: 'LILLE', currentJob: 'Professeur de chimie', sectors: ['mi'], nudges: ['tips', 'interview'], description: 'Vingt ans à enseigner la chimie : rigueur et précision. Je veux transmettre à un candidat motivé.' },
  { firstName: 'Hermione', lastName: 'Granger', gender: 1, zone: 'PARIS', currentJob: 'Juriste', sectors: ['fjr'], languages: [['fr', 'Natif'], ['en', 'Natif']], nudges: ['cv', 'interview', 'tips'], description: 'Organisée, j’ai toujours lu le dossier avant. Je prépare mes candidats à chaque entretien.' },
  { firstName: 'Mike', lastName: 'Ehrmantraut', gender: 0, zone: 'LILLE', currentJob: 'Responsable sécurité', sectors: ['sec'], nudges: ['network', 'tips'], description: 'Ancien policier. Peu bavard, très efficace : on avance étape par étape.' },
  { firstName: 'Emmett', lastName: 'Brown', gender: 0, zone: 'RENNES', currentJob: 'Électricien et inventeur', sectors: ['bat', 'mi'], nudges: ['discovery', 'tips'], description: 'Inventeur et électricien. Pour réussir, il faut viser grand et lire la notice. 1,21 gigawatt de motivation.' },
  { firstName: 'Princesse', lastName: 'Peach', gender: 1, zone: 'HORS ZONE', currentJob: 'Directrice d’un royaume', sectors: ['aa', 'cm'], nudges: ['network', 'cv'], description: 'Je dirige un royaume et je connais l’importance d’un bon réseau. Je soutiens les candidats qui osent.' },
  { firstName: 'Marge', lastName: 'Simpson', gender: 1, zone: 'SUDOUEST', currentJob: 'Responsable de magasin', sectors: ['cd'], nudges: ['tips', 'cv'], description: 'Maman de trois enfants et responsable de magasin : patience, écoute et organisation.' },
  { firstName: 'Kim', lastName: 'Wexler', gender: 1, zone: 'LYON', currentJob: 'Avocate', sectors: ['fjr'], languages: [['fr', 'Natif'], ['en', 'Courant']], nudges: ['interview', 'network'], description: 'Avocate, je vous aide à connaître vos droits et à vous présenter avec assurance.' },
  { firstName: 'Rubeus', lastName: 'Hagrid', gender: 0, zone: 'LORIENT', currentJob: 'Garde-chasse', sectors: ['aev'], nudges: ['discovery'], available: false, description: 'Garde-chasse et jardinier. Actuellement en tournée d’inspection, de retour très bientôt.' },
  { firstName: 'Moe', lastName: 'Szyslak', gender: 0, zone: 'SUDOUEST', currentJob: 'Patron de bar', sectors: ['rh'], nudges: ['tips', 'network'], description: 'Trente ans de comptoir : je connais la restauration et la relation client sur le bout des doigts.' },
  { firstName: 'Ned', lastName: 'Flanders', gender: 0, zone: 'SUDOUEST', currentJob: 'Chargé de mission associatif', sectors: ['sa'], nudges: ['network', 'discovery'], description: 'Bénévole associatif depuis toujours. Bonjour-diddly-onjour, je suis là pour vous écouter.' },
].map((c, i) => ({
  languages: FR_NATIVE, allowPhysicalEvents: i % 3 !== 0, allowRemoteEvents: i % 4 !== 3, ...c,
  index: i + 1, phoneBase: 200, email: emailOf(c.firstName, c.lastName),
}));

/** 2 organisations et leurs prescripteurs (rôle Prescripteur, rattaché à une organisation). */
const organizations = [
  { name: 'Mission Locale d’Albuquerque (dev)', address: '505 Central Avenue, Albuquerque', zone: 'LILLE' },
  { name: 'Mission Locale de Poudlard (dev)', address: 'Chemin de Traverse, 75005 Paris', zone: 'PARIS' },
];
const referers = [
  { firstName: 'Saul', lastName: 'Goodman', gender: 0, organization: 0, zone: 'LILLE', currentJob: 'Conseiller en insertion', refers: [['Jesse', 'Pinkman'], ['Toad', 'Champignon']], description: 'Conseiller en insertion : je trouve toujours une solution pour vos candidats. Better call Saul.' },
  { firstName: 'Minerva', lastName: 'McGonagall', gender: 1, organization: 1, zone: 'PARIS', currentJob: 'Conseillère en insertion', refers: [['Ron', 'Weasley'], ['Neville', 'Longbottom']], description: 'Exigeante et bienveillante, j’oriente des jeunes vers Entourage Pro depuis la Mission Locale.' },
].map((r, i) => ({
  ...r, index: i + 1, phoneBase: 300, sectors: [], languages: FR_NATIVE, nudges: [], email: emailOf(r.firstName, r.lastName),
}));

/**
 * 2 entreprises, chacune avec un admin d'entreprise (compte Coach + CompanyUsers.isAdmin)
 * et un membre simple pris parmi les coachs ci-dessus (un utilisateur n'a qu'une entreprise).
 */
const companies = [
  { name: 'Los Pollos Hermanos (dev)', city: 'Albuquerque', description: 'Restauration rapide : le poulet frit au goût inimitable.', member: ['Mike', 'Ehrmantraut'], admin: { firstName: 'Gustavo', lastName: 'Fring', gender: 0, zone: 'LILLE', currentJob: 'Gérant', role: 'executive', sectors: ['rh'], description: 'Gérant de restaurants. J’attache beaucoup d’importance à la ponctualité et à la discrétion.' } },
  { name: 'Mario Bros Plomberie (dev)', city: 'Brooklyn', description: 'Plomberie et dépannage : un bon tuyau, c’est tout un art.', member: ['Princesse', 'Peach'], admin: { firstName: 'Mario', lastName: 'Mario', gender: 0, zone: 'PARIS', currentJob: 'Plombier', role: 'executive', sectors: ['bat'], description: 'Plombier indépendant et chef d’entreprise. It’s-a me, Mario ! Je recrute des apprentis.' } },
].map((c, i) => ({
  ...c,
  admin: { ...c.admin, index: i + 1, phoneBase: 400, languages: FR_NATIVE, nudges: ['tips'], email: emailOf(c.admin.firstName, c.admin.lastName) },
}));

// ---------------------------------------------------------------- insertions

const now = new Date();

async function main() {
  assertLocalDatabase();
  const sequelize = new Sequelize(process.env.DATABASE_URL, {
    dialect: 'postgres',
    logging: false,
  });
  const q = (sql, replacements) =>
    sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const exec = (sql, replacements) => sequelize.query(sql, { replacements });

  try {
    // Référentiels indispensables (pnpm db:seed)
    const [{ n }] = await q('SELECT COUNT(*)::int AS n FROM "BusinessSectors"');
    if (n === 0) {
      throw new Error('Référentiels vides : lancer d’abord `pnpm db:migrate` puis `pnpm db:seed`.');
    }

    const idsBy = async (table, key) =>
      Object.fromEntries((await q(`SELECT id, "${key}" AS k FROM "${table}"`)).map((r) => [r.k, r.id]));
    const sectorIds = await idsBy('BusinessSectors', 'value');
    const languageIds = await idsBy('Languages', 'value');
    const departmentIds = await idsBy('Departments', 'value');
    const contractIds = await idsBy('Contracts', 'name');
    const nudgeIds = await idsBy('Nudges', 'value');

    // Compétences et métiers : absents des seeders de référence
    for (const name of SKILLS) {
      await exec(
        `INSERT INTO "Skills" (id, name, "createdAt", "updatedAt")
         SELECT :id, :name, :now, :now WHERE NOT EXISTS (SELECT 1 FROM "Skills" WHERE name = :name)`,
        { id: randomUUID(), name, now }
      );
    }
    for (const name of OCCUPATIONS) {
      await exec(
        `INSERT INTO "Occupations" (id, name, "createdAt")
         SELECT :id, :name, :now WHERE NOT EXISTS (SELECT 1 FROM "Occupations" WHERE name = :name)`,
        { id: randomUUID(), name, now }
      );
    }
    const skillIds = Object.values(await idsBy('Skills', 'name'));
    const occupationIds = await idsBy('Occupations', 'name');

    const { hash, salt } = encryptPassword(COMMON_PASSWORD);
    const created = { Candidat: [], Coach: [], Prescripteur: [], Entreprise: [] };
    const idByEmail = {};

    const createAccount = async (role, p) => {
      const { email } = p;
      const [existing] = await q('SELECT id FROM "Users" WHERE email = :email', { email });
      if (existing) {
        // Compte déjà créé : on réaligne seulement son mot de passe sur le mot de passe commun
        await exec('UPDATE "Users" SET password = :hash, salt = :salt WHERE id = :id', {
          hash, salt, id: existing.id,
        });
        idByEmail[email] = existing.id;
        return { id: existing.id, email, isNew: false };
      }

      const userId = randomUUID();
      const profileId = randomUUID();
      const onboardingStatus = p.onboardingStatus || 'completed';
      await exec(
        `INSERT INTO "Users"
           (id, email, "firstName", "lastName", role, password, salt, gender, phone, zone,
            "isEmailVerified", "onboardingStatus", "onboardingCompletedAt", "elearningCompletedAt",
            "OrganizationId", "createdAt", "updatedAt")
         VALUES (:userId, :email, :firstName, :lastName, :role, :hash, :salt, :gender, :phone, :zone,
            true, :onboardingStatus, :onboardingCompletedAt, :now, :organizationId, :now, :now)`,
        {
          userId, email, role, hash, salt, now, onboardingStatus,
          firstName: p.firstName,
          lastName: p.lastName,
          gender: p.gender,
          phone: `+3360000${String(p.phoneBase + p.index).padStart(4, '0')}`,
          zone: p.zone,
          organizationId: p.organizationId || null,
          onboardingCompletedAt: onboardingStatus === 'completed' ? now : null,
        }
      );
      const available = p.available !== false;
      await exec(
        `INSERT INTO "UserProfiles"
           (id, "userId", "currentJob", description, department, "allowPhysicalEvents", "allowRemoteEvents",
            "optInNewsletter", "optInRecommendations", "unavailableAt", "unavailabilityReason",
            "createdAt", "updatedAt")
         VALUES (:profileId, :userId, :currentJob, :description, :department, :physical, :remote,
            false, true, :unavailableAt, :unavailabilityReason, :now, :now)`,
        {
          profileId, userId, now,
          currentJob: p.currentJob || null,
          description: p.description,
          department: (DEPARTMENTS_BY_ZONE[p.zone] || [])[0] || null,
          physical: p.allowPhysicalEvents ?? true,
          remote: p.allowRemoteEvents ?? true,
          unavailableAt: available ? null : now,
          unavailabilityReason: available ? null : 'Indisponible pour le moment',
        }
      );

      let order = 0;
      for (const sector of p.sectors) {
        const occs = SECTORS[sector] || [];
        for (const occ of occs.length ? occs : [null]) {
          await exec(
            `INSERT INTO "UserProfileSectorOccupations" (id, "userProfileId", "businessSectorId", "occupationId", "order")
             VALUES (:id, :profileId, :sectorId, :occupationId, :order)`,
            { id: randomUUID(), profileId, sectorId: sectorIds[sector], occupationId: occ ? occupationIds[occ] : null, order: order++ }
          );
        }
      }
      for (let s = 0; s < 4; s++) {
        await exec(
          `INSERT INTO "UserProfileSkills" (id, "userProfileId", "skillId", "order") VALUES (:id, :profileId, :skillId, :order)`,
          { id: randomUUID(), profileId, skillId: skillIds[(p.index * 3 + s) % skillIds.length], order: s }
        );
      }
      for (const [lang, level] of p.languages) {
        if (!languageIds[lang]) continue;
        await exec(
          `INSERT INTO "UserProfileLanguages" (id, "userProfileId", "languageId", level) VALUES (:id, :profileId, :languageId, :level)`,
          { id: randomUUID(), profileId, languageId: languageIds[lang], level }
        );
      }
      for (const nudge of p.nudges) {
        if (!nudgeIds[nudge]) continue;
        await exec(
          `INSERT INTO "UserProfileNudges" (id, "userProfileId", "nudgeId", content, "createdAt")
           VALUES (:id, :profileId, :nudgeId, :content, :now)`,
          { id: randomUUID(), profileId, nudgeId: nudgeIds[nudge], content: null, now }
        );
      }
      for (const dept of (DEPARTMENTS_BY_ZONE[p.zone] || []).slice(0, 2)) {
        if (!departmentIds[dept]) continue;
        await exec(
          `INSERT INTO "UserProfileDepartments" (id, "userProfileId", "departmentId") VALUES (:id, :profileId, :departmentId)`,
          { id: randomUUID(), profileId, departmentId: departmentIds[dept] }
        );
      }
      for (const c of p.contracts || []) {
        const contractId = contractIds[CONTRACTS[c]];
        if (!contractId) continue;
        await exec(
          `INSERT INTO "UserProfileContracts" (id, "userProfileId", "contractId") VALUES (:id, :profileId, :contractId)`,
          { id: randomUUID(), profileId, contractId }
        );
      }
      await exec(
        `INSERT INTO "Experiences" (id, title, description, company, location, "startDate", "endDate", "userProfileId")
         VALUES (:id, :title, :description, :company, :location, :startDate, :endDate, :profileId)`,
        {
          id: randomUUID(), profileId,
          title: p.currentJob || 'Expérience',
          description: 'Expérience générée par le seed de développement.',
          company: `Entreprise ${p.index}`,
          location: p.zone,
          startDate: new Date(2018 + (p.index % 4), 0, 1),
          endDate: role === 'Candidat' ? new Date(2022, 5, 30) : null,
        }
      );
      idByEmail[email] = userId;
      return { id: userId, email, isNew: true };
    };

    for (const p of coaches) {
      created.Coach.push(await createAccount('Coach', p));
    }
    // Les admins d'entreprise sont des coachs : créés avant les candidats, qui peuvent les avoir pour coach
    const companyAdmins = [];
    for (const c of companies) {
      const account = await createAccount('Coach', c.admin);
      created.Entreprise.push(account);
      companyAdmins.push(account);
    }
    for (const p of candidates) {
      const account = await createAccount('Candidat', p);
      created.Candidat.push(account);
      if (!account.isNew) continue;
      // Ligne de suivi candidat → coach (le coach est retrouvé par son nom ; sans `coach`, pas de coach)
      const coachEmail = p.coach ? emailOf(p.coach[0], p.coach[1]) : null;
      await exec(
        `INSERT INTO "User_Candidats" (id, "candidatId", "coachId", employed, hidden, url, "createdAt", "updatedAt")
         VALUES (:id, :candidatId, :coachId, :employed, false, :url, :now, :now)`,
        {
          id: randomUUID(), now,
          candidatId: account.id,
          coachId: coachEmail ? idByEmail[coachEmail] || null : null,
          employed: p.employed === true,
          url: `${p.firstName}-${p.lastName}-${account.id.slice(0, 8)}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        }
      );
    }

    // Organisations et prescripteurs ; certains candidats leur sont rattachés (refererId)
    const upsertByName = async (table, name, columns) => {
      const [row] = await q(`SELECT id FROM "${table}" WHERE name = :name`, { name });
      if (row) return row.id;
      const id = randomUUID();
      const names = Object.keys(columns);
      await exec(
        `INSERT INTO "${table}" (id, name, ${names.map((c) => `"${c}"`).join(', ')}, "createdAt", "updatedAt")
         VALUES (:id, :name, ${names.map((c) => `:${c}`).join(', ')}, :now, :now)`,
        { id, name, now, ...columns }
      );
      return id;
    };
    const organizationIds = [];
    for (const o of organizations) {
      organizationIds.push(await upsertByName('Organizations', o.name, { address: o.address, zone: o.zone }));
    }
    for (const r of referers) {
      const organizationId = organizationIds[r.organization];
      const account = await createAccount('Prescripteur', { ...r, organizationId });
      created.Prescripteur.push(account);
      await exec(
        `INSERT INTO "Organization_Referents"
           (id, "OrganizationId", "UserId", "referentFirstName", "referentLastName", "referentMail", "referentPhone",
            "createdAt", "updatedAt")
         SELECT :id, :organizationId, :userId, :firstName, :lastName, :email, :phone, :now, :now
         WHERE NOT EXISTS (SELECT 1 FROM "Organization_Referents" WHERE "OrganizationId" = :organizationId AND "UserId" = :userId)`,
        {
          id: randomUUID(), organizationId, userId: account.id, now,
          firstName: r.firstName, lastName: r.lastName, email: account.email,
          phone: `+3360000${String(r.phoneBase + r.index).padStart(4, '0')}`,
        }
      );
      for (const [firstName, lastName] of r.refers) {
        await exec('UPDATE "Users" SET "refererId" = :refererId WHERE id = :candidateId', {
          refererId: account.id, candidateId: idByEmail[emailOf(firstName, lastName)],
        });
      }
    }

    // Entreprises : un admin d'entreprise (compte Coach, CompanyUsers.isAdmin) et un membre simple chacune
    const addCompanyUser = (companyId, userId, role, isAdmin) =>
      exec(
        `INSERT INTO "CompanyUsers" (id, "companyId", "userId", role, "isAdmin")
         SELECT :id, :companyId, :userId, :role, :isAdmin
         WHERE NOT EXISTS (SELECT 1 FROM "CompanyUsers" WHERE "userId" = :userId)`,
        { id: randomUUID(), companyId, userId, role, isAdmin }
      );
    for (const [i, c] of companies.entries()) {
      const companyId = await upsertByName('Companies', c.name, { city: c.city, description: c.description });
      await addCompanyUser(companyId, companyAdmins[i].id, c.admin.role, true);
      await addCompanyUser(companyId, idByEmail[emailOf(c.member[0], c.member[1])], 'employee', false);
    }

    // Admin : seul compte admin de l'environnement de développement (l'ancien seeder
    // `insert-admin` a été supprimé). Créé s'il manque, réparé sinon (email vérifié,
    // onboarding terminé, mot de passe commun, nom).
    const adminEmail = 'admin@entourage.social';
    const [admin] = await q('SELECT id FROM "Users" WHERE email = :adminEmail', { adminEmail });
    if (admin) {
      await exec(
        `UPDATE "Users" SET password = :hash, salt = :salt, "isEmailVerified" = true,
           "firstName" = 'Albus', "lastName" = 'Dumbledore',
           "onboardingStatus" = 'completed', "onboardingCompletedAt" = COALESCE("onboardingCompletedAt", :now),
           "elearningCompletedAt" = COALESCE("elearningCompletedAt", :now), "updatedAt" = :now
         WHERE id = :id`,
        { hash, salt, now, id: admin.id }
      );
    } else {
      await exec(
        `INSERT INTO "Users"
           (id, email, "firstName", "lastName", role, password, salt, gender, phone, zone,
            "isEmailVerified", "onboardingStatus", "onboardingCompletedAt", "elearningCompletedAt",
            "createdAt", "updatedAt")
         VALUES (:id, :adminEmail, 'Albus', 'Dumbledore', 'Admin', :hash, :salt, 0, '+33699999999', 'HORS ZONE',
            true, 'completed', :now, :now, :now, :now)`,
        { id: randomUUID(), adminEmail, hash, salt, now }
      );
    }
    // Le hook @AfterCreate du modèle User crée un UserProfile vide pour tout compte ; notre
    // insertion SQL le saute, on crée donc ce profil à la main pour l'admin.
    await exec(
      `INSERT INTO "UserProfiles" (id, "userId", "createdAt", "updatedAt")
       SELECT :id, u.id, :now, :now FROM "Users" u
       WHERE u.email = :adminEmail
         AND NOT EXISTS (SELECT 1 FROM "UserProfiles" p WHERE p."userId" = u.id)`,
      { id: randomUUID(), adminEmail, now }
    );

    const count = (list) => list.filter((a) => a.isNew).length;
    const existing = Object.values(created).flat().filter((a) => !a.isNew).length;
    console.log(
      `Seed de développement terminé : ${count(created.Candidat)} candidats, ${count(created.Coach)} coachs, ` +
        `${count(created.Prescripteur)} prescripteurs et ${count(created.Entreprise)} admins d'entreprise créés.`
    );
    console.log(`Comptes déjà présents (mot de passe réaligné) : ${existing}.`);
    console.log(`Mot de passe commun : ${COMMON_PASSWORD}`);
    console.log(`Emails : prenom.nom@${EMAIL_DOMAIN} (ex. ${candidates[0].email}, ${coaches[0].email}, ${companies[0].admin.email})`);
    console.log(`Admin : ${adminEmail} (Albus Dumbledore, même mot de passe)`);
  } finally {
    await sequelize.close();
  }
}

main().catch((error) => {
  console.error(`seed:dev - ${error.message}`);
  process.exit(1);
});
