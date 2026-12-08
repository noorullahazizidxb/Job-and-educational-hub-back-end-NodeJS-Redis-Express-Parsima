import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import {
  addDays,
  createEnsure,
  createSeedTally,
  seedLifecycle,
  seedSlugWhere,
  toSlug,
} from "./seedHelpers.js";

// Prisma 7 clients require a driver adapter, which the shared client already builds.
const shared = await import(path.resolve(process.cwd(), "src/lib/prisma.js"));
const prisma = shared.prisma;

// Idempotent and safe to run against production: every record is looked up by a natural key
// (slug, email, title) and refreshed in place or created when missing. Only seed-owned rows
// are touched; real user content is never read for modification or deleted.

const SEED_PASSWORD = "password123";
const BULK_COMPANIES = { first: 11, last: 50 };
const BULK_USERS = { first: 20, last: 50 };
const BULK_JOBS = { first: 12, last: 50 };
const BULK_SERVICES = { first: 11, last: 50 };

const runStart = new Date();
const lifecycle = seedLifecycle(runStart);
const tally = createSeedTally();
const ensure = createEnsure(prisma, tally);

function range({ first, last }) {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

function copySamplePdfs() {
  const uploadsDir = path.resolve(process.cwd(), "uploads");
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  const files = {};
  for (const name of ["cv.pdf", "coverletter.pdf"]) {
    const source = path.resolve(process.cwd(), name);
    const dest = path.join(uploadsDir, name);
    try {
      if (fs.existsSync(source) && !fs.existsSync(dest)) fs.copyFileSync(source, dest);
    } catch {
      // Sample PDFs are optional; applications fall back to no attachment.
    }
    files[name] = fs.existsSync(dest) ? `/uploads/${name}` : null;
  }
  return { cvUrl: files["cv.pdf"], coverLetter: files["coverletter.pdf"] };
}

async function seedCities() {
  const cities = [
    { name: "Kabul", province: "Kabul", country: "Afghanistan" },
    { name: "Herat", province: "Herat", country: "Afghanistan" },
    { name: "Mazar-i-Sharif", province: "Balkh", country: "Afghanistan" },
    { name: "Kandahar", province: "Kandahar", country: "Afghanistan" },
    { name: "Jalalabad", province: "Nangarhar", country: "Afghanistan" },
    { name: "Kunduz", province: "Kunduz", country: "Afghanistan" },
    { name: "Ghazni", province: "Ghazni", country: "Afghanistan" },
    { name: "Bamyan", province: "Bamyan", country: "Afghanistan" },
    { name: "Maimana", province: "Faryab", country: "Afghanistan" },
    { name: "Sheberghan", province: "Jowzjan", country: "Afghanistan" },
  ];
  const rows = [];
  for (const city of cities) {
    rows.push(
      await ensure("city", { name: city.name, country: city.country }, { create: city, update: city }),
    );
  }
  // Jobs and services rotate through the three largest cities.
  return rows.slice(0, 3);
}

async function seedCategories() {
  const names = ["Engineering", "Design", "Marketing", "Finance", "HR", "Sales", "Operations", "Support", "Legal", "IT"];
  const categories = [];
  for (const name of names) {
    const slug = toSlug(name);
    categories.push(await ensure("category", { slug }, { create: { name, slug }, update: { name } }));
  }
  return categories;
}

const LOGO_URLS = [
  "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcToIq3KIVyxaLMZ1w4Y-FrZDpw4TU5Kvv1i3g&s",
  "https://www.allrecipes.com/thmb/wyo41T1opm7uI0jUj6iVkwsicYQ=/750x0/filters:no_upscale():max_bytes(150000):strip_icc():format(webp)/AR-Coke-4x3-4-68e225a056314b0a8a0b549f433f0b81.jpg",
  "https://images.seeklogo.com/logo-png/49/1/ariana-afghan-airlines-logo-png_seeklogo-497725.png",
  "https://upload.wikimedia.org/wikipedia/commons/4/44/Logo_2013_Google.png",
];

function companyDefinitions() {
  const named = [
    {
      name: "Acme Corp",
      slug: "acme-corp",
      website: "https://acme.example.com",
      industry: "Technology",
      size: "51-200",
      about: "We build awesome stuff.",
      description: "Longer description about Acme.",
      address: "123 Main St",
    },
    ...["Globex Corporation", "Initech", "Umbrella Corp", "Stark Industries", "Wayne Enterprises", "Hooli", "Soylent Corp", "Cyberdyne Systems", "Wonka Industries"].map(
      (name) => ({
        name,
        slug: toSlug(name),
        website: `https://${toSlug(name)}.example.com`,
        industry: "Technology",
        size: "11-50",
        about: `${name} about`,
        description: `${name} description`,
        address: "Some Street",
      }),
    ),
  ];
  const bulk = range(BULK_COMPANIES).map((i) => {
    const name = `Seed Company ${i}`;
    return {
      name,
      slug: toSlug(name),
      website: `https://${toSlug(name)}.example.com`,
      industry: "Services",
      size: "11-50",
      about: `${name} about`,
      description: `${name} description`,
      address: "Seed Address",
    };
  });
  return [...named, ...bulk].map((company, index) => ({
    ...company,
    logoUrl: LOGO_URLS[index % LOGO_URLS.length],
  }));
}

async function seedCompanies() {
  const companies = [];
  for (const company of companyDefinitions()) {
    companies.push(
      await ensure("company", seedSlugWhere(company.slug, "name", company.name), {
        create: company,
        update: { name: company.name, logoUrl: company.logoUrl },
      }),
    );
  }
  return companies;
}

async function seedUsers(companies) {
  const seedHash = await bcrypt.hash(SEED_PASSWORD, 10);
  // Existing accounts keep their password: `update` never touches passwordHash.
  const ensureUser = (email, create, update) =>
    ensure("user", { email }, { create: { email, passwordHash: seedHash, ...create }, update });

  const adminEmail = process.env.ADMIN_EMAIL || "admin@example.com";
  const adminPass = process.env.ADMIN_PASSWORD || SEED_PASSWORD;
  const admin = await ensure(
    "user",
    { email: adminEmail },
    {
      create: {
        email: adminEmail,
        passwordHash: await bcrypt.hash(adminPass, 10),
        role: "admin",
        name: "Site Admin",
        about: "Administrator account",
      },
      update: { role: "admin" },
    },
  );

  const [acme, ...otherCompanies] = companies;
  const users = [
    await ensureUser(
      "company@example.com",
      { role: "company", name: "Acme HR", companyId: acme.id, about: "HR contact for Acme", phone: "020000000", address: "123 Main St" },
      { role: "company", companyId: acme.id },
    ),
  ];
  for (const [index, company] of otherCompanies.slice(0, 9).entries()) {
    users.push(
      await ensureUser(
        `company${index + 1}@example.com`,
        { role: "company", name: `HR ${company.name}`, companyId: company.id, about: `HR for ${company.name}` },
        { role: "company", companyId: company.id },
      ),
    );
  }
  for (let i = 1; i <= 8; i++) {
    users.push(
      await ensureUser(
        `user${i}@example.com`,
        { role: "common", name: `User ${i}`, about: `I am User ${i}`, skills: "communication,teamwork" },
        { name: `User ${i}` },
      ),
    );
  }
  for (const i of range(BULK_USERS)) {
    const companyId = i % 3 === 0 ? companies[i % companies.length].id : null;
    users.push(
      await ensureUser(`seeduser${i}@example.com`, {
        role: companyId ? "company" : "common",
        name: `Seed User ${i}`,
        companyId,
      }),
    );
  }
  return { admin, adminEmail, users };
}

function jobDefinitions({ companies, cities, categories }) {
  const types = ["full_time", "part_time", "contract", "internship", "temporary", "remote"];
  const experiences = ["entry", "mid", "senior", "lead"];
  const educations = ["diploma", "bachelor", "master"];
  const [acme] = companies;
  const [kabul] = cities;

  const primary = {
    slug: "frontend-developer-acme",
    data: {
      title: "Frontend Developer",
      type: "full_time",
      location: "Kabul",
      salaryMin: 800,
      salaryMax: 2000,
      currency: "USD",
      description: "Build and ship UI for our core product using React and Tailwind.",
      skills: "React, TypeScript, Tailwind, REST",
      benefits: "Health Insurance,Paid Time Off,Remote Work",
      applyEmail: "careers@acme.example.com",
      contactEmail: "hr@acme.example.com",
      postedAt: runStart,
      vacancies: 2,
      experience: "mid",
      education: "bachelor",
      gender: "any",
      orgType: "private",
      featured: true,
      featuredUntil: addDays(runStart, 15),
      cityId: kabul?.id ?? null,
      companyId: acme.id,
    },
    categoryIds: categories.filter((c) => ["engineering", "it"].includes(c.slug)).map((c) => c.id),
  };

  const detailed = range({ first: 1, last: 10 }).map((i) => {
    const slug = toSlug(`Seed Job ${i}-acme`);
    const city = cities[i % cities.length];
    const featured = i % 3 === 0;
    return {
      slug,
      data: {
        title: `Seed Job ${i}`,
        type: types[i % types.length],
        location: city?.name || "Kabul",
        salaryMin: 400 + i * 50,
        salaryMax: 1000 + i * 80,
        currency: "USD",
        description: `Comprehensive seeded job ${i} for testing all attributes and listings.`,
        skills: "JavaScript,Node.js,SQL,Docker",
        benefits: "Health Insurance,Paid Time Off,Annual Bonus,Remote Work",
        applyUrl: `https://acme.example.com/jobs/${slug}`,
        contactEmail: "hr@acme.example.com",
        postedAt: addDays(runStart, -i),
        vacancies: (i % 4) + 1,
        experience: experiences[i % experiences.length],
        education: educations[i % educations.length],
        gender: "any",
        orgType: "private",
        featured,
        featuredUntil: featured ? addDays(runStart, 14) : null,
        cityId: city?.id ?? null,
        companyId: companies[i % companies.length].id,
      },
      categoryIds: range({ first: 0, last: i % 3 }).map((offset) => categories[(i + offset) % categories.length].id),
    };
  });

  const bulk = range(BULK_JOBS).map((n) => {
    const title = `Bulk Seed Job ${n}`;
    const slug = toSlug(title);
    const city = cities[n % cities.length];
    return {
      slug,
      data: {
        title,
        type: types[n % types.length],
        location: city?.name || "Kabul",
        salaryMin: 300 + n * 10,
        salaryMax: 800 + n * 10,
        currency: "USD",
        description: `Bulk seeded job ${n}`,
        skills: "Node.js,SQL",
        applyUrl: `https://example.com/jobs/${slug}`,
        postedAt: runStart,
        vacancies: 1,
        experience: experiences[n % experiences.length],
        education: educations[n % educations.length],
        gender: "any",
        orgType: "private",
        featured: n % 5 === 0,
        cityId: city?.id ?? null,
        companyId: companies[n % companies.length].id,
      },
      categoryIds: [categories[n % categories.length].id],
    };
  });

  return [primary, ...detailed, ...bulk];
}

async function seedJobs(context) {
  const seedCompanyIds = context.companies.map((c) => c.id);
  const jobs = [];
  for (const { slug, data, categoryIds } of jobDefinitions(context)) {
    const refreshed = { ...data, ...lifecycle, status: "published" };
    const job = await ensure(
      "job",
      { AND: [seedSlugWhere(slug, "title", data.title), { companyId: { in: seedCompanyIds } }] },
      { create: { slug, ...refreshed }, update: refreshed },
    );
    for (const categoryId of categoryIds) {
      await ensure("jobCategory", { jobId: job.id, categoryId }, { create: { jobId: job.id, categoryId } });
    }
    jobs.push(job);
  }
  return jobs;
}

function serviceDefinitions({ companies, cities }) {
  const [acme] = companies;
  const acmeService = { organization: "Acme Foundation", companyId: acme.id, country: "Afghanistan", postedAt: runStart };
  const primary = {
    slug: "acme-scholarship-2025",
    data: {
      ...acmeService,
      type: "scholarship",
      title: "Acme Scholarship 2025",
      description: "Scholarship details...",
      category: "STEM",
      tags: "scholarship,education",
      eligibility: "Undergrad",
    },
  };
  const named = range({ first: 1, last: 9 }).map((i) => ({
    slug: `acme-scholarship-2025-${i}`,
    data: {
      ...acmeService,
      type: i % 2 === 0 ? "procurement" : "scholarship",
      title: `Acme Scholarship 2025 #${i}`,
      description: "Seeded service for testing.",
      category: i % 2 === 0 ? "IT" : "Education",
      tags: "seed,test",
      eligibility: "Open",
    },
  }));
  const types = ["procurement", "scholarship"];
  const bulk = range(BULK_SERVICES).map((n) => {
    const title = `Bulk Seed Service ${n}`;
    return {
      slug: toSlug(title),
      data: {
        title,
        type: types[n % types.length],
        description: `Bulk seeded service ${n}`,
        organization: `Org ${n}`,
        companyId: companies[n % companies.length].id,
        cityId: cities[n % cities.length]?.id ?? null,
        country: "Afghanistan",
        category: "General",
        tags: "seed",
        eligibility: "Open",
        postedAt: runStart,
      },
    };
  });
  return [primary, ...named, ...bulk];
}

async function seedServices(context) {
  const seedCompanyIds = context.companies.map((c) => c.id);
  const services = [];
  for (const { slug, data } of serviceDefinitions(context)) {
    const refreshed = { ...data, ...lifecycle, status: "published" };
    services.push(
      await ensure(
        "service",
        { AND: [seedSlugWhere(slug, "title", data.title), { companyId: { in: seedCompanyIds } }] },
        { create: { slug, ...refreshed }, update: refreshed },
      ),
    );
  }
  return services;
}

async function seedReviews(jobs, users) {
  const reviewers = users.filter((u) => u.role === "common");
  for (const [index, job] of jobs.slice(0, 10).entries()) {
    const howMany = Math.min((index % 3) + 1, reviewers.length);
    for (let u = 0; u < howMany; u++) {
      const review = {
        jobId: job.id,
        userId: reviewers[u].id,
        comment: `Seeded review ${u + 1} for job ${job.slug}`,
      };
      await ensure("jobReview", review, { create: { ...review, rating: ((3 + index + u) % 5) + 1 } });
    }
  }
}

async function seedNotification(data, recipients) {
  const existing = await prisma.notification.findFirst({
    where: { title: data.title, createdById: data.createdById },
    select: { id: true },
  });
  if (existing) {
    tally.record("notification", "unchanged");
    return;
  }
  const notification = await prisma.notification.create({ data });
  tally.record("notification", "created");
  if (recipients.length) {
    await prisma.notificationRecipient.createMany({
      data: recipients.map((recipient) => ({ notificationId: notification.id, ...recipient })),
    });
  }
}

async function seedNotifications(admin, users, companies) {
  // Recipients are seed accounts only, so a reseed never notifies real users.
  const common = users.filter((u) => u.role === "common");
  const companyUsers = users.filter((u) => u.role === "company");
  const base = { createdById: admin.id, targetAll: false };
  await seedNotification(
    { ...base, title: "Welcome commons", body: "Hello common users — this is a broadcast message.", targetRole: "common" },
    common.map((u) => ({ userId: u.id })),
  );
  await seedNotification(
    { ...base, title: "Welcome companies", body: "Hello company users — important update for organizations.", targetRole: "company" },
    companyUsers.map((u) => ({ userId: u.id })),
  );
  await seedNotification(
    { ...base, title: "Direct message", body: "This notification was sent to specific recipients only.", link: "https://example.com/special" },
    [
      ...[common[0], common[1], companyUsers[0]].filter(Boolean).map((u) => ({ userId: u.id })),
      ...companies.slice(0, 3).map((c) => ({ companyId: c.id })),
    ],
  );
}

async function seedAdvertisements() {
  const imageUrls = [
    "https://images.unsplash.com/photo-1508830524289-0adcbe822b40?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1491553895911-0055eca6402d?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1506765515384-028b60a970df?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1515378791036-0648a3ef77b2?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1522199710521-72d69614c702?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1496307042754-b4aa456c4a2d?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1448932223592-d1fc686e76ea?auto=format&fit=crop&w=1200&q=80",
  ];
  const ads = [
    { title: "Homepage Hero Banner", placement: "home_page_after_pagenation_1", imageUrl: imageUrls[0], isActive: true, priority: 10 },
    ...range({ first: 2, last: 10 }).map((i) => ({
      title: `Ad ${i}`,
      placement: i % 2 === 0 ? "home_page_after_pagenation_2" : "job_list_top",
      imageUrl: imageUrls[i % imageUrls.length],
      isActive: i % 3 !== 0,
      priority: i,
    })),
  ];
  // Matched by title and created only when missing: admins may have edited existing ads.
  for (const ad of ads) {
    await ensure("advertisement", { title: ad.title }, { create: { ...ad, targetUrl: "https://example.com" } });
  }
}

async function seedApplications({ admin, adminEmail, users, jobs, services, attachments }) {
  const ensureJobApplication = (job, user, fullName, update) =>
    ensure(
      "jobApplication",
      { jobId: job.id, userId: user.id },
      { create: { jobId: job.id, userId: user.id, fullName, email: user.email, status: "applied", ...update }, update },
    );
  const ensureServiceApplication = (service, user, fullName, update) =>
    ensure(
      "serviceApplication",
      { serviceId: service.id, userId: user.id },
      { create: { serviceId: service.id, userId: user.id, fullName, email: user.email, status: "applied", ...update }, update },
    );

  const adminUser = { id: admin.id, email: adminEmail };
  await ensureJobApplication(jobs[0], adminUser, "Seeded Admin", attachments);
  await ensureServiceApplication(services[0], adminUser, "Seeded Admin", attachments);
  for (const [index, job] of jobs.slice(1, 10).entries()) {
    await ensureJobApplication(job, adminUser, `Admin Applicant ${index + 2}`);
  }
  for (const [index, service] of services.slice(1, 10).entries()) {
    await ensureServiceApplication(service, adminUser, `Admin Applicant S${index + 2}`);
  }
  for (const [index, job] of jobs.entries()) {
    const user = users[(index + 3) % users.length];
    await ensureJobApplication(job, user, user.name || `Applicant ${user.id}`);
  }
  for (const [index, service] of services.entries()) {
    const user = users[(index + 5) % users.length];
    await ensureServiceApplication(service, user, user.name || `Applicant ${user.id}`);
  }
}

async function main() {
  const attachments = copySamplePdfs();
  const cities = await seedCities();
  const categories = await seedCategories();
  const companies = await seedCompanies();
  const { admin, adminEmail, users } = await seedUsers(companies);
  const jobs = await seedJobs({ companies, cities, categories });
  const services = await seedServices({ companies, cities });
  await seedReviews(jobs, users);
  await seedNotifications(admin, users, companies);
  await seedAdvertisements();
  await seedApplications({ admin, adminEmail, users, jobs, services, attachments });
}

main()
  .then(async () => {
    console.log(`Seed complete (seededAt ${runStart.toISOString()})`);
    for (const line of tally.lines()) console.log(`  ${line}`);
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
