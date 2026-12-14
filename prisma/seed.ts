// Sets up a new database:
//  - the first super admin (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD), if none exists
//  - the house company "Artisbay Direct" for Artisbay's own members
//  - with SEED_SAMPLE_LOTS=true: sample auction lots, two sample dealer companies,
//    their members, watchlists and bid requests (for the demo only)
// Safe to run more than once.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { importCsv } from "../src/lib/feed";
import { todayJapan } from "../src/lib/format";
import { sampleCsv } from "../scripts/sample-data";

const addDays = (n: number) => new Date(new Date(todayJapan()).getTime() + n * 86400_000);

async function main() {
  // Super admin
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase();
  const admins = await prisma.user.count({ where: { role: "superadmin" } });
  if (!admins) {
    const pw = process.env.SEED_ADMIN_PASSWORD || "";
    if (!adminEmail || pw.length < 8) {
      throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (8+ characters) to create the first super admin.");
    }
    await prisma.user.create({
      data: { email: adminEmail, name: process.env.SEED_ADMIN_NAME || "Artisbay", role: "superadmin", passwordHash: await bcrypt.hash(pw, 11) },
    });
    console.log(`Super admin created: ${adminEmail}`);
  }

  // Artisbay's own customers
  if (!(await prisma.company.findFirst({ where: { isHouse: true } }))) {
    await prisma.company.create({
      data: { name: "Artisbay Direct", country: "Japan", city: "Tokyo", seats: 200, isHouse: true, notes: "Artisbay's own members." },
    });
    console.log("House company created: Artisbay Direct");
  }

  if (process.env.SEED_SAMPLE_LOTS !== "true") return;

  if (!(await prisma.lot.count({ where: { source: "sample" } }))) {
    const run = await importCsv(sampleCsv(2400), { source: "sample", fileName: "sample lots", today: todayJapan() });
    console.log(`Sample lots: ${run.created} added`);
  }

  if (await prisma.company.findFirst({ where: { name: "Sahel Auto Import" } })) return;
  const demoPw = process.env.SEED_DEMO_PASSWORD || "";
  if (demoPw.length < 8) {
    console.log("SEED_DEMO_PASSWORD not set: skipping the sample dealers and members.");
    return;
  }
  const hash = await bcrypt.hash(demoPw, 11);
  const house = await prisma.company.findFirstOrThrow({ where: { isHouse: true } });

  const companies = [
    {
      company: { name: "Sahel Auto Import", country: "Senegal", city: "Dakar", phone: "+221 77 000 0000", seats: 25, monthlyFeeJpy: 60000, email: "office@sahel-auto.example" },
      dealer: { email: "dealer@sahel-auto.example", name: "Moussa Diop" },
      members: [
        ["aminata@sahel-auto.example", "Aminata Fall", "Senegal", 40],
        ["ibrahima@sahel-auto.example", "Ibrahima Sow", "Senegal", 12],
        ["kofi@sahel-auto.example", "Kofi Mensah", "Ghana", -3],
      ],
    },
    {
      company: { name: "Lusaka Motors", country: "Zambia", city: "Lusaka", phone: "+260 97 000 0000", seats: 10, monthlyFeeJpy: 30000, email: "info@lusaka-motors.example" },
      dealer: { email: "dealer@lusaka-motors.example", name: "Chanda Mwila" },
      members: [
        ["bwalya@lusaka-motors.example", "Bwalya Phiri", "Zambia", 25],
        ["tendai@lusaka-motors.example", "Tendai Moyo", "Zimbabwe", 60],
      ],
    },
  ] as const;

  const upcoming = await prisma.lot.findMany({
    where: { source: "sample", status: "upcoming", auctionDate: { gte: new Date(todayJapan()) } },
    orderBy: { id: "asc" },
    take: 40,
  });
  const past = await prisma.lot.findMany({ where: { source: "sample", status: "sold" }, orderBy: { id: "asc" }, take: 10 });
  let k = 0;

  for (const c of companies) {
    const company = await prisma.company.create({ data: c.company });
    const dealer = await prisma.user.create({
      data: { ...c.dealer, role: "dealer", companyId: company.id, passwordHash: hash, phone: c.company.phone, country: c.company.country },
    });
    for (const [email, name, country, days] of c.members) {
      const m = await prisma.user.create({
        data: { email, name, country, role: "member", companyId: company.id, passwordHash: hash, accessUntil: addDays(days) },
      });
      for (let i = 0; i < 3; i++) {
        const lot = upcoming[k++ % upcoming.length];
        if (lot) await prisma.watch.create({ data: { userId: m.id, lotId: lot.id } });
      }
      const lot = upcoming[k++ % upcoming.length];
      if (lot) {
        await prisma.bidRequest.create({
          data: { memberId: m.id, companyId: company.id, lotId: lot.id, maxBidJpy: (lot.startPriceJpy ?? 500000) + 150000, memberNote: "Please check the auction sheet for rust." },
        });
      }
      const old = past[k++ % past.length];
      if (old) {
        await prisma.bidRequest.create({
          data: {
            memberId: m.id, companyId: company.id, lotId: old.id, maxBidJpy: (old.soldPriceJpy ?? 600000) + 50000, status: "won",
            finalPriceJpy: old.soldPriceJpy, decidedById: dealer.id, decidedAt: new Date(), dealerNote: "Bought. Invoice follows.",
          },
        });
      }
    }
    console.log(`Sample company: ${company.name}`);
  }
  await prisma.user.create({
    data: { email: "member@artisbay.example", name: "Joseph Banda", country: "Malawi", role: "member", companyId: house.id, passwordHash: hash, accessUntil: addDays(30) },
  });
  console.log("Sample members created (they share SEED_DEMO_PASSWORD).");
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
