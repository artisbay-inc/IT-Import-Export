# Start-Auction platform

Artisbay's own Japanese car-auction platform. Dealer companies resell
memberships to their customers; members search the auction lots and send their
dealer a maximum bid; the dealer places the bid and enters the result.

## Who does what

| Account | What they can do |
|---|---|
| **Artisbay team** (super admin) | Add dealer companies (seats, monthly fee), pause or delete them, add their dealer staff and members, handle the bid requests of Artisbay's own members (company "Artisbay Direct"), upload auction data, set the dollar rate and help contacts, add team members. |
| **Dealer** | Add members (up to the company's seats), set and extend their access dates, pause or remove them, make sign-in links; see members' bid requests and mark them placed, declined, won (with the price) or not won. Can browse the auctions too. |
| **Member** | Search upcoming lots and past results, see details, photos, auction sheet and recent prices of the same model, keep a watchlist, send / change / withdraw bid requests, see the dealer's answer. |

Accounts are never self-service: a dealer (or Artisbay) adds the person and
gets a **one-time link** (valid 14 days) to send by WhatsApp or email; the
person opens it and chooses a password. "Forgot password" works the same way:
the dealer makes a new link (valid 3 days). No email server is needed.

Access is checked on every page: a paused account, a paused company or an
ended membership (after the "access until" day, Japan time) is stopped at once.

## Stack

- Next.js 16 (App Router, server components and server actions), React 19, TypeScript
- PostgreSQL 17 with Prisma 7 (`prisma/schema.prisma`, migrations in `prisma/migrations`)
- Sessions: signed HttpOnly cookie (`jose`, 14 days); passwords with bcrypt;
  changing a password or email signs the other devices out
- Sign-in rate limit: 8 tries per email and 30 per IP every 15 minutes
- Plain CSS design system in `src/app/globals.css` (light and dark)

```
src/app/(app)/       signed-in pages: auctions, watchlist, bids, account, dealer/*, admin/*
src/app/actions/     server actions (auth, member, people = dealer work, admin)
src/app/photo/       photos and auction sheets, fetched by the server from the supplier
src/lib/             auth, lot search, CSV feed importer, formatting, settings
scripts/             feed-pull (nightly download), feed-import (a file), sample data
```

## The auction data

The supplier opens access for **our server's IP** about one hour a night
(around 3 am Japan time) and serves a **CSV file** of lots; photos come
separately. `scripts/feed-pull.ts` downloads the file (`FEED_CSV_URL`, optional
basic auth `FEED_USER` / `FEED_PASSWORD`) and imports it. It stops after the
first good import of the day, so run it from cron every 10 minutes inside the
window, for example (server time UTC; 3 am JST = 18:00 UTC):

```
*/10 17-19 * * *  cd /srv/start-auction && docker compose run --rm tools npx tsx scripts/feed-pull.ts >> feed.log 2>&1
```

The importer (`src/lib/feed.ts`) accepts the supplier's AJES column names
(`ID, LOT, AUCTION, AUCTION_DATE, MARKA_NAME, MODEL_NAME, KUZOV, GRADE, YEAR,
MILEAGE, ENG_V, KPP, COLOR, RATE, START, FINISH, STATUS, EQUIP, IMAGES…`) and
plain English ones; comma, semicolon, tab or `|` separated. Lot number, date,
make and model are required. Known lots (same source + supplier id) are
updated, so results (sold price, status) come in with the next file.

Photos: either full URLs in the `IMAGES` column, or a template in
`FEED_PHOTO_URL` with `{id}` (supplier lot id) and `{n}` (1, 2, 3…). Members'
browsers never talk to the supplier: `/photo/<lot>/<n>` fetches the picture
through our server (which is the whitelisted IP).

Old results are removed after `FEED_KEEP_DAYS` (default 120) unless a lot has a
bid request or is on a watchlist. The admin can also upload a CSV (up to 40 MB)
on **Auction data**; bigger files: `npx tsx scripts/feed-import.ts file.csv`.

## Run it

Environment: copy `.env.example` to `.env` and fill it in (database URL, a long
random `SESSION_SECRET`, the public `SITE_URL`, the first admin's email and
password for the seed). Never commit `.env`.

On a server (build there, not on a slow connection):

```
docker compose build
docker compose run --rm tools npx prisma migrate deploy
docker compose run --rm tools npx tsx prisma/seed.ts
docker compose up -d db app
```

Development: `npm install`, `npx prisma migrate deploy`, `npm run db:seed`, `npm run dev`.
Checks: `npm run typecheck`, `npm run lint`, `npm run build`.

The demo uses `SEED_SAMPLE_LOTS=true` (2,400 sample lots in the supplier's
format) and `SEED_DEMO_PASSWORD` (two sample dealer companies with members).

## Going live checklist

1. `SEED_SAMPLE_LOTS=false`, no `SEED_DEMO_PASSWORD`; strong `SESSION_SECRET`; `SITE_URL=https://…`.
2. Serve over HTTPS only (the session cookie is `Secure` when `SITE_URL` is https).
3. Give the supplier the server's IP; set `FEED_CSV_URL` (and login) and the cron line above.
4. Admin → Auction data → remove the sample lots (if the database had them).
5. Admin → Settings: dollar rate, help WhatsApp and email.
6. If the domain is behind Cloudflare, turn **off** "Email Address Obfuscation"
   (Scrape Shield); it rewrites emails in pages and breaks React hydration.
7. Daily database backup, e.g. `docker compose exec -T db pg_dump -U startauction startauction | gzip > backup-$(date +%F).sql.gz`.
