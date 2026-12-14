#!/usr/bin/env node
/**
 * Jeu de données de développement : 10 candidats et 10 coachs aux profils variés,
 * 2 prescripteurs (avec leurs organisations), 2 admins d'entreprise (avec leurs
 * entreprises), un admin, et un mot de passe commun pour se connecter sans passer par l'inscription.
 *
 *   pnpm db:seed:dev
 *   docker compose exec api pnpm db:seed:dev
 *
 * Ce script n'est PAS un seeder Sequelize (il n'est pas dans src/db/seeders, seul dossier lu par sequelize-cli) :
 * `pnpm db:seed` et tout ce qui rejoue les seeders ne le lancent donc jamais.
 * Il est lancé à la main, uniquement sur une base locale :
 *   - refus si NODE_ENV=production ;
 *   - refus si l'hôte de DATABASE_URL n'est pas local (localhost, 127.0.0.1, db…).
 *
 * Prérequis : `pnpm db:migrate` puis `pnpm db:seed` (référentiels : secteurs,
 * langues, contrats, départements, nudges). Idempotent : un compte dont l'email
 * existe déjà n'est pas recréé (seul son mot de passe est réaligné), donc le script
 * est relançable.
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
];

// secteur (valeur BusinessSectors) → métiers possibles
const SECTORS = {
  la: ['Cariste', 'Chauffeur-livreur'],
  aa: ['Assistant administratif'],
  bat: ['Maçon', 'Électricien'],
  cd: ['Employé de commerce'],
  id: ['Développeur web'],
  mi: ['Mécanicien', 'Électricien'],
  pr: ['Agent de propreté'],
  rh: ['Cuisinier', 'Serveur'],
  sm: ['Aide-soignant'],
  sec: ['Agent de sécurité'],
  sa: ['Animateur social'],
  tra: ['Chauffeur-livreur'],
};

const ZONES = ['PARIS', 'LYON', 'LILLE', 'RENNES', 'SUDOUEST', 'LORIENT', 'HORS ZONE'];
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
const NUDGES = ['tips', 'interview', 'cv', 'network', 'discovery'];

const FIRST_NAMES = [
  ['Amina', 1], ['Karim', 0], ['Sophie', 1], ['Mamadou', 0], ['Léa', 1],
  ['Yanis', 0], ['Fatou', 1], ['Thomas', 0], ['Nadia', 1], ['Julien', 0],
];
const LAST_NAMES = [
  'Benali', 'Diallo', 'Martin', 'Nguyen', 'Garcia', 'Petit', 'Haddad', 'Lefèvre', 'Traoré', 'Moreau',
];

/**
 * 10 candidats : situations volontairement variées (zone, secteur, onboarding,
 * disponibilité, en emploi, avec ou sans coach).
 */
const candidates = Array.from({ length: 10 }, (_, i) => {
  const sectorValues = Object.keys(SECTORS);
  return {
    index: i + 1,
    firstName: FIRST_NAMES[i][0],
    gender: FIRST_NAMES[i][1],
    lastName: LAST_NAMES[i],
    zone: ZONES[i % ZONES.length],
    sectors: [sectorValues[i % sectorValues.length], sectorValues[(i + 5) % sectorValues.length]],
    // 1 candidat par situation « limite », les autres sont des profils complets
    onboardingStatus: i === 8 ? 'in_progress' : i === 9 ? 'not_started' : 'completed',
    available: i !== 6,
    employed: i === 3,
    hasCoach: i < 7,
    contracts: i % 3 === 0 ? [0, 1] : [i % 3],
    languages: i % 2 === 0 ? [['fr', 'Natif'], ['en', 'Intermédiaire']] : [['fr', 'Courant'], ['ar', 'Natif']],
    nudges: [NUDGES[i % NUDGES.length], NUDGES[(i + 2) % NUDGES.length]],
    description: [
      'À la recherche d’un emploi stable après une longue période d’inactivité.',
      'Je souhaite me reconvertir dans un métier en tension.',
      'Motivée, j’ai besoin d’aide pour refaire mon CV et préparer mes entretiens.',
      'Je cherche un contrat en alternance pour passer un titre professionnel.',
      'Disponible immédiatement, mobile dans toute la région.',
    ][i % 5],
  };
});

/** 10 coachs : métiers, zones, formats d'accompagnement différents. */
const COACH_JOBS = [
  'Responsable logistique', 'Directrice des ressources humaines', 'Chef cuisinier',
  'Développeur senior', 'Infirmière', 'Conducteur de travaux', 'Responsable de magasin',
  'Consultante en communication', 'Électricien indépendant', 'Chargé de mission associatif',
];
const COACH_FIRST_NAMES = [
  ['Claire', 1], ['Mehdi', 0], ['Hélène', 1], ['Pierre', 0], ['Aïcha', 1],
  ['Antoine', 0], ['Camille', 1], ['Bruno', 0], ['Inès', 1], ['Olivier', 0],
];
const COACH_LAST_NAMES = [
  'Dubois', 'Bensaïd', 'Roux', 'Lambert', 'Camara', 'Fontaine', 'Girard', 'Mercier', 'Boulanger', 'Perrin',
];

const coaches = Array.from({ length: 10 }, (_, i) => {
  const sectorValues = Object.keys(SECTORS);
  return {
    index: i + 1,
    firstName: COACH_FIRST_NAMES[i][0],
    gender: COACH_FIRST_NAMES[i][1],
    lastName: COACH_LAST_NAMES[i],
    zone: ZONES[(i + 2) % ZONES.length],
    currentJob: COACH_JOBS[i],
    sectors: [sectorValues[(i + 1) % sectorValues.length]],
    available: i !== 9,
    allowPhysicalEvents: i % 3 !== 0,
    allowRemoteEvents: i % 4 !== 3,
    languages: i % 3 === 0 ? [['fr', 'Natif'], ['en', 'Courant']] : [['fr', 'Natif']],
    nudges: [NUDGES[i % NUDGES.length], NUDGES[(i + 1) % NUDGES.length], NUDGES[(i + 3) % NUDGES.length]],
    description: `${COACH_JOBS[i]} depuis plus de dix ans, je souhaite transmettre mon expérience et aider un candidat à trouver sa voie.`,
  };
});

/** 2 organisations et leurs prescripteurs (rôle « Prescripteur », rattaché à une organisation). */
const organizations = [
  { name: 'Association Les Portes Ouvertes (dev)', address: '12 rue de la Paix, 75002 Paris', zone: 'PARIS' },
  { name: 'Mission Locale du Rhône (dev)', address: '8 place Bellecour, 69002 Lyon', zone: 'LYON' },
];
const referers = [
  { index: 1, firstName: 'Valérie', lastName: 'Chevalier', gender: 1, organization: 0, zone: 'PARIS', currentJob: 'Conseillère en insertion', refers: [5, 6] },
  { index: 2, firstName: 'Samir', lastName: 'Bouzid', gender: 0, organization: 1, zone: 'LYON', currentJob: 'Chargé d’accompagnement', refers: [7] },
].map((r) => ({
  ...r,
  sectors: [],
  languages: [['fr', 'Natif']],
  nudges: [],
  description: `${r.currentJob}, j’oriente des personnes vers Entourage Pro.`,
}));

/**
 * 2 entreprises, chacune avec un admin d'entreprise (compte Coach + CompanyUsers.isAdmin)
 * et un membre simple pris parmi les coachs ci-dessus (un utilisateur n'a qu'une entreprise).
 */
const companies = [
  { name: 'Logistique du Nord (dev)', city: 'Lille', description: 'Entreprise de transport et de logistique.', admin: { index: 1, firstName: 'Nicolas', lastName: 'Delattre', gender: 0, zone: 'LILLE', currentJob: 'Directeur', role: 'executive' }, memberCoach: 1 },
  { name: 'Cuisine Solidaire (dev)', city: 'Rennes', description: 'Restauration collective et insertion.', admin: { index: 2, firstName: 'Marie', lastName: 'Le Goff', gender: 1, zone: 'RENNES', currentJob: 'Responsable RH', role: 'rh' }, memberCoach: 2 },
].map((c) => ({
  ...c,
  admin: {
    ...c.admin,
    sectors: ['rh'],
    languages: [['fr', 'Natif']],
    nudges: ['tips'],
    description: `${c.admin.currentJob} chez ${c.name}, administrateur de la page entreprise.`,
  },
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
    const coachUserIds = [];

    const createAccount = async (role, p, label) => {
      p = { phoneBase: role === 'Coach' ? 200 : 100, ...p };
      const email = `${label}${String(p.index).padStart(2, '0')}@${EMAIL_DOMAIN}`;
      const [existing] = await q('SELECT id FROM "Users" WHERE email = :email', { email });
      if (existing) {
        // Compte déjà créé : on réaligne seulement son mot de passe sur le mot de passe commun
        await exec('UPDATE "Users" SET password = :hash, salt = :salt WHERE id = :id', {
          hash, salt, id: existing.id,
        });
        return { id: existing.id, email, isNew: false };
      }

      const userId = randomUUID();
      const profileId = randomUUID();
      await exec(
        `INSERT INTO "Users"
           (id, email, "firstName", "lastName", role, password, salt, gender, phone, zone,
            "isEmailVerified", "onboardingStatus", "onboardingCompletedAt", "elearningCompletedAt",
            "OrganizationId", "createdAt", "updatedAt")
         VALUES (:userId, :email, :firstName, :lastName, :role, :hash, :salt, :gender, :phone, :zone,
            true, :onboardingStatus, :onboardingCompletedAt, :now, :organizationId, :now, :now)`,
        {
          userId, email, role, hash, salt, now,
          firstName: p.firstName,
          lastName: p.lastName,
          gender: p.gender,
          organizationId: p.organizationId || null,
          phone: `+3360000${String(p.phoneBase + p.index).padStart(4, '0')}`,
          zone: p.zone,
          onboardingStatus: p.onboardingStatus || 'completed',
          onboardingCompletedAt: (p.onboardingStatus || 'completed') === 'completed' ? now : null,
        }
      );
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
          unavailableAt: p.available ? null : now,
          unavailabilityReason: p.available ? null : 'Indisponible pour le moment',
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
          title: p.currentJob || OCCUPATIONS[p.index % OCCUPATIONS.length],
          description: 'Expérience générée par le seed de développement.',
          company: `Entreprise ${p.index}`,
          location: p.zone,
          startDate: new Date(2018 + (p.index % 4), 0, 1),
          endDate: role === 'Coach' ? null : new Date(2022, 5, 30),
        }
      );
      return { id: userId, email, isNew: true };
    };

    for (const p of coaches) {
      const account = await createAccount('Coach', p, 'coach');
      coachUserIds.push(account.id);
      created.Coach.push(account);
    }
    for (const p of candidates) {
      const account = await createAccount('Candidat', p, 'candidat');
      created.Candidat.push(account);
      if (!account.isNew) continue;
      // Le lien candidat → coach (et la ligne de suivi) est créé pour chaque candidat
      await exec(
        `INSERT INTO "User_Candidats" (id, "candidatId", "coachId", employed, hidden, url, "createdAt", "updatedAt")
         VALUES (:id, :candidatId, :coachId, :employed, false, :url, :now, :now)`,
        {
          id: randomUUID(), now,
          candidatId: account.id,
          coachId: p.hasCoach ? coachUserIds[p.index % coachUserIds.length] : null,
          employed: p.employed,
          url: `${p.firstName}-${p.lastName}-${account.id.slice(0, 8)}`.toLowerCase(),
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
        `INSERT INTO "${table}" (id, name, ${names.map((n) => `"${n}"`).join(', ')}, "createdAt", "updatedAt")
         VALUES (:id, :name, ${names.map((n) => `:${n}`).join(', ')}, :now, :now)`,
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
      const account = await createAccount('Prescripteur', { ...r, organizationId, phoneBase: 300 }, 'prescripteur');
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
          phone: `+3360000${String(300 + r.index).padStart(4, '0')}`,
        }
      );
      for (const candidateIndex of r.refers) {
        await exec('UPDATE "Users" SET "refererId" = :refererId WHERE id = :candidateId', {
          refererId: account.id, candidateId: created.Candidat[candidateIndex - 1].id,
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
    for (const c of companies) {
      const companyId = await upsertByName('Companies', c.name, { city: c.city, description: c.description });
      const account = await createAccount('Coach', { ...c.admin, phoneBase: 400 }, 'entreprise');
      created.Entreprise.push(account);
      await addCompanyUser(companyId, account.id, c.admin.role, true);
      await addCompanyUser(companyId, coachUserIds[c.memberCoach - 1], 'employee', false);
    }

    // Admin : seul compte admin de l'environnement de développement (l'ancien seeder
    // `insert-admin` a été supprimé). Créé s'il manque, réparé sinon (email vérifié,
    // onboarding terminé, mot de passe commun).
    const adminEmail = 'admin@entourage.social';
    const [admin] = await q('SELECT id FROM "Users" WHERE email = :adminEmail', { adminEmail });
    if (admin) {
      await exec(
        `UPDATE "Users" SET password = :hash, salt = :salt, "isEmailVerified" = true,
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
         VALUES (:id, :adminEmail, 'John', 'Doe', 'Admin', :hash, :salt, 0, '+33699999999', 'HORS ZONE',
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
    console.log(`Seed de développement terminé : ${count(created.Candidat)} candidats et ${count(created.Coach)} coachs créés.`);
    console.log(`Prescripteurs : ${count(created.Prescripteur)} créés, admins d'entreprise : ${count(created.Entreprise)} créés.`);
    console.log(`Comptes déjà présents (mot de passe réaligné) : ${Object.values(created).flat().filter((a) => !a.isNew).length}.`);
    console.log(`Mot de passe commun : ${COMMON_PASSWORD}`);
    console.log(`Emails : candidat01…10, coach01…10, prescripteur01…02, entreprise01…02 (admins d'entreprise), tous en @${EMAIL_DOMAIN}`);
    console.log(`Admin : ${adminEmail} (même mot de passe)`);
  } finally {
    await sequelize.close();
  }
}

main().catch((error) => {
  console.error(`seed:dev - ${error.message}`);
  process.exit(1);
});
