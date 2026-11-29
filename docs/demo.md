# Demo

A ten-minute presentation of Gün Sonu. Three presenters take turns; each section names who drives the
browser or the terminal and what to say. Times are the target length of each step.

| Presenter | Sections |
| --- | --- |
| Yusuf Enes Kütük | 1 customer flow, 2 report example 6.1 |
| Efe Deniz Kahvecioğlu | 3 business and administrator screens, 4 transaction and concurrency |
| Yusuf Çakır | 5 analytical query on 250,000 orders, 6 index before and after |

## Accounts

All demo accounts are fictional and exist only in the local dev database; they share the password
`GunSonu2026!` (see the README).

| Role | Email | Used for |
| --- | --- | --- |
| Customer | `ahmet.yilmaz@ornek.test` | sections 1 and 2 |
| Business owner (two branches) | `mehmet.karaca@ornek.test` | sections 2 and 3 |
| Administrator | `selin.aydemir@ornek.test` | section 3 |
| Applicant without approval | `ayten.koc@ornek.test` (Koç Simit Fırını, BEKLEMEDE) | section 3 |

## Setting up the demo machine (the day before, about 30 minutes)

The demo runs on a machine that has not run the project yet. Its databases live in Docker volumes on that
machine; nothing of another team member's local data is needed. Requirements: JDK 25, Docker Desktop, Git
and Python 3.12+. The commands are for PowerShell on Windows; the README lists the macOS and Linux forms.

1. Get the latest `main`: `git pull`.
2. Copy `.env.example` to `.env` and fill in your own passwords. If a local MySQL already uses port 3306,
   set `MYSQL_PORT=3307`.
3. Start both databases from the repository root:

   ```powershell
   docker compose up -d
   docker compose --profile perf up -d mysql-perf
   ```

4. Create the schema of the perf database, including the indexes of V7: in `backend`, start the
   application once with the perf profile and stop it (Ctrl+C) after `Started EndOfDayBackendApplication`.

   ```powershell
   $env:MYSQL_PORT = "3308"; .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=perf"
   ```

5. Generate and load the 250,000 orders in `datagen`, in a new PowerShell window so that `MYSQL_PORT`
   is not set (about two minutes). All 22 checks at the end must print `OK`.

   ```powershell
   python -m venv .venv
   .venv\Scripts\pip install -e ".[dev]"
   .venv\Scripts\python generate.py
   .venv\Scripts\python load.py --reset
   ```

The generated dates follow the day of generation, so the row counts may differ slightly from
[data-generation.md](data-generation.md). The times in [performance.md](performance.md) were measured on
another machine; the plans of the EXPLAIN comparison in section 6 are the same on any machine, only the
milliseconds differ.

## Before the demo (about 15 minutes before)

1. Start Docker Desktop. From the repository root, start both databases:

   ```shell
   docker compose up -d
   docker compose --profile perf up -d mysql-perf
   docker compose ps        # both services healthy
   ```

2. Reload the demo data, so that its live part (listings whose pickup window opens three hours after
   loading) is fresh. The demo data file runs again when the dev database is recreated:

   ```shell
   docker compose down -v   # removes only the dev database volume; the perf volume stays
   docker compose up -d
   cd backend
   ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
   ```

   Wait for `Started EndOfDayBackendApplication`, open <http://localhost:8080> and check that the home page
   lists packages.

3. Check that the perf database holds the generated data (see [data-generation.md](data-generation.md);
   load it the day before if it is empty, it takes about two minutes):

   ```shell
   docker exec eod-mysql-perf sh -c 'mysql -u eod_owner -p"$EOD_OWNER_PASSWORD" end_of_day -e "SELECT COUNT(*) FROM SIPARIS"'
   ```

   The answer must be 250000. The indexes of V7 are created when the backend starts once with the perf
   profile, or by `datagen/measure.py`.

4. Prepare three browser windows (or profiles) for the customer, the business owner and the
   administrator, and two terminals: one in `backend/` and one for the perf database:

   ```shell
   docker exec -it eod-mysql-perf sh -c 'mysql -u eod_owner -p"$EOD_OWNER_PASSWORD" end_of_day'
   ```

5. Keep [performance.md](performance.md) open for the numbers.

## Flow

### 1. Customer flow (2 minutes, Yusuf Enes Kütük)

1. Sign in as the customer. Point out the menu: only the customer section and the account section.
2. Home page: filter by city Ankara and type Fırın; only packages that can still be bought are listed.
3. Open a package: description, allergens, normal and sale price, remaining units, address and pickup
   window.
4. Add two units to the cart, open the cart and show that it holds packages of one business only and the
   total computed from database prices.
5. Place the order: the simulated payment succeeds, the pickup code appears. Open "Siparişlerim" and show
   the order with its code and the cancel button (allowed until the window starts).

### 2. Report example 6.1 (2 minutes, Yusuf Enes Kütük)

1. Sign in as the business owner in the second window, open "İşletme Yönetimi" and publish a listing:
   5 units, normal price 120 TL, sale price 60 TL, pickup window starting a few minutes from now
   (the form rejects a sale price above the normal price and an end before the start).
2. As the customer, buy 2 units: the charge is 120 TL and the remaining stock drops to 3.
3. When the window has started, as the owner open "İşletme Siparişleri": the customer appears as
   "Ahmet Y." and the code is not shown. Enter a wrong code (server message EOD-021), then the customer's
   code: the order is delivered. Entering it again gives EOD-023.
4. As the customer, rate the order 1 to 5 in "Siparişlerim".

If the window cannot start during the demo, use the demo data's confirmed order instead, or show the
same steps with the screenshots in `docs/screenshots/`.

### 3. Business and administrator screens (2 minutes, Efe Deniz Kahvecioğlu)

1. Owner: "İşletme Raporları" for this month: units sold, cancellations, net collection, average rating
   and the rating distribution.
2. Administrator: "Başvurular" lists Koç Simit Fırını; approve it after the confirmation question.
3. In another window, the applicant opens any page and sees the business owner menu without signing in
   again.
4. Administrator: "Kullanıcılar" — remove the owner role from the applicant; the menu loses the section
   on the next page. Show that administrators cannot deactivate themselves (EOD-027).
5. Administrator: "İlan Denetimi" — deactivate a listing; "Platform Raporları" — the platform report is
   read through the read-only `eod_report` account from views only.
6. Type `/admin-users.html` as the customer: "Bu sayfaya erişim yetkiniz yok." comes from the server's 403.

### 4. Transaction and concurrency (1.5 minutes, Efe Deniz Kahvecioğlu)

First show one transaction rolling back. In `docs/api.http`, run "Place an order whose payment is
declined" (after the sign-in and listing requests above it). The answer is 402 EOD-017. The backend
terminal (dev profile) shows the transaction manager lines for that request:

```text
Creating new transaction with name [...]: PROPAGATION_REQUIRED,ISOLATION_READ_COMMITTED
Switching JDBC Connection [...] to manual commit          <- BEGIN
Initiating transaction rollback
Rolling back JDBC transaction on Connection [...]         <- ROLLBACK
```

Explain: the order row, its items and the stock decrease were already written inside the transaction;
the declined charge throws, so all of them are rolled back and the listing still shows the same
remaining quantity. A successful order ends with `Committing JDBC transaction` (COMMIT) instead.

Then the concurrency test.
In the `backend/` terminal, run the concurrency test (it starts its own MySQL container, about one
minute; start it at the beginning of section 3 so that it finishes in time):

```shell
./mvnw -q test -Dtest=OrderConcurrencyIntegrationTest
```

Explain while it runs: ten customers race for the last unit of a listing in ten rounds; the order
transaction locks the business row shared and the listing rows exclusively in id order, so exactly one
order wins each round and the stock never goes below zero. The second test sends one request id twice at
the same time and gets one order (idempotent charge). Show `OrderService.placeOrder` and the
`FOR UPDATE` statement in `ListingRepository` if time allows.

### 5. Analytical query on 250,000 orders (1.5 minutes, Yusuf Çakır)

In the perf terminal, show the size and run Q4 (where repeat customers shop) from
`database/analytics/analytical-queries.sql`:

```sql
SELECT COUNT(*) FROM SIPARIS;
SELECT i.isletme_adi, COUNT(DISTINCT u.kullanici_id) AS tekrar_eden_musteri_sayisi, COUNT(*) AS siparis_sayisi
FROM KULLANICI u
JOIN SIPARIS s ON s.musteri_id = u.kullanici_id AND s.durum <> 'IPTAL_EDILDI'
JOIN ISLETME i ON i.isletme_id = s.isletme_id
WHERE u.kullanici_id IN (SELECT s2.musteri_id FROM SIPARIS s2 WHERE s2.durum <> 'IPTAL_EDILDI'
                         GROUP BY s2.musteri_id HAVING COUNT(*) >= 2)
GROUP BY i.isletme_id, i.isletme_adi
HAVING COUNT(DISTINCT u.kullanici_id) >= 3
ORDER BY tekrar_eden_musteri_sayisi DESC, siparis_sayisi DESC, i.isletme_adi
LIMIT 10;
```

Point out the long tail of the generated data: a few businesses have thousands of repeat customers.

### 6. Index before and after (1 minute, Yusuf Çakır)

The listing search of the home page, first without and then with the index of V7. `IGNORE INDEX` shows
the plan without the index without changing the schema:

```sql
EXPLAIN ANALYZE
SELECT p.ilan_id, p.baslik, p.satis_fiyati, p.teslim_baslangic
FROM PAKET_ILANI p IGNORE INDEX (idx_paket_ilani_isletme_durum_baslangic)
JOIN ISLETME i ON i.isletme_id = p.isletme_id
WHERE p.durum = 'AKTIF' AND p.kalan_adet > 0 AND p.teslim_baslangic > NOW()
  AND i.onay_durumu = 'ONAYLANDI' AND i.aktif_mi AND i.sehir = 'İstanbul'
ORDER BY p.teslim_baslangic, p.ilan_id LIMIT 20;

EXPLAIN ANALYZE
SELECT p.ilan_id, p.baslik, p.satis_fiyati, p.teslim_baslangic
FROM PAKET_ILANI p
JOIN ISLETME i ON i.isletme_id = p.isletme_id
WHERE p.durum = 'AKTIF' AND p.kalan_adet > 0 AND p.teslim_baslangic > NOW()
  AND i.onay_durumu = 'ONAYLANDI' AND i.aktif_mi AND i.sehir = 'İstanbul'
ORDER BY p.teslim_baslangic, p.ilan_id LIMIT 20;
```

The first plan reads every listing (table scan), the second looks up only the active listings of each
business with a future window through the index. Close with the before and after table of
[performance.md](performance.md).

## If something goes wrong

| Problem | Fallback |
| --- | --- |
| The home page lists no packages | the live part of the demo data has expired; reload it (step 2 of the preparation) |
| The pickup window of the new listing has not started | use the screenshots `business-orders.png` and the pickup test `PickupIntegrationTest` |
| The concurrency test is slow | show the last successful CI run, or the test code and its assertions |
| The perf database is empty | show the numbers and plans of [performance.md](performance.md) |
