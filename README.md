# Gün Sonu

A B2C marketplace where bakeries, cafés and restaurants sell discounted end-of-day surplus food, which customers order online and pick up within a set time window.

## About

Gün Sonu is the term project for BIL372 Database Systems at TOBB University of Economics and Technology. Businesses publish surplus food as discounted packages with a fixed pickup window, and customers reserve and pay for them online before collecting them in person. The project focuses on a carefully designed relational schema in MySQL, with constraints, triggers, stored procedures and reporting views backing a Spring Boot web application.

Team members: Yusuf Çakır, Yusuf Enes Kütük, Efe Deniz Kahvecioğlu.

What the application covers:

- customers filter purchasable packages, order from one business with a simulated payment, cancel with a refund before the pickup window, and rate delivered orders;
- businesses apply for approval, publish and manage daily packages, verify pickup codes and read their sales reports;
- administrators decide applications, manage users, roles and businesses, inspect listings and read platform reports through a read-only reporting account;
- a generated data set of 250,000 orders is used to measure the analytical queries and to choose the indexes.

## Tech stack

- Java 25 (Eclipse Temurin) and Spring Boot 4.1, built with the Maven Wrapper
- MySQL 8.4 LTS, run locally with Docker Compose
- Flyway for schema migrations
- Spring JdbcClient for data access
- Spring Security with session-based authentication
- Plain HTML, CSS and JavaScript (ES modules) for the frontend, without a framework or build step
- JUnit 5, AssertJ and Testcontainers for testing
- Python 3.12+ with Faker and MySQL Connector/Python for the data generator and the measurements

## Prerequisites

- JDK 25
- Docker Desktop (WSL 2 backend on Windows)
- Git
- Python 3.12+ (only for the performance data)

## Getting started

1. Clone the repository and copy `.env.example` to `.env`. Replace the placeholder passwords with your own values.

   ```shell
   git clone https://github.com/yusuffeness/end-of-day-marketplace.git
   cd end-of-day-marketplace
   cp .env.example .env          # PowerShell: Copy-Item .env.example .env
   ```

2. If port 3306 is already in use on your machine (for example by a local MySQL installation), set `MYSQL_PORT` in `.env` to a free port such as `3307`.
3. Start the database:

   ```shell
   docker compose up -d
   ```

4. Check that the `mysql` service reports `healthy`:

   ```shell
   docker compose ps
   ```

> **Warning:** `docker compose down -v` deletes the database volume; the init script runs again only on a fresh volume.
>
> The init script creates the database accounts and their roles (eod_role_app, eod_role_report), which migration V8
> needs. A volume created before the roles were introduced must be recreated once: `docker compose down -v` for the
> development database and `docker compose --profile perf down -v` for the performance database.

5. Start the backend with the `dev` profile. It reads the database settings from the `.env` file in the repository root, applies the Flyway migrations and loads the demo data.

   ```shell
   cd backend
   ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
   ```

   On Windows, use the `mvnw.cmd` wrapper instead. In PowerShell, quote the property:

   ```powershell
   cd backend
   .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"
   ```

6. Check that the application is up:

   ```shell
   curl http://localhost:8080/actuator/health
   ```

   The response contains `"status":"UP"`. Open <http://localhost:8080> in a browser and sign in with a demo account (see below).

### Running tests

Docker Desktop must be running. From the `backend` directory, run:

```shell
./mvnw verify
```

On Windows, use `.\mvnw.cmd verify`. The build checks the code formatting, runs all tests and checks coverage. Integration tests start a throwaway MySQL container with the same image, server settings and init script as `compose.yaml`, so they do not use or change the local database.

The Python code in `datagen/` is checked with Ruff, as in CI:

```shell
cd datagen
ruff check .
ruff format --check .
```

## Demo data

The `dev` profile loads fictional demo data from `backend/src/main/resources/db/seed/R__seed_demo_data.sql`. It is a
Flyway repeatable migration: it runs after the schema migrations and again whenever the file changes. The `test` and
`perf` profiles never load it.

> **Warning:** the demo data file first deletes all rows of every table except `ROL`, including data you created
> yourself.

All demo accounts are fictional and use the password `GunSonu2026!`. Useful accounts:

| Role | Email |
| --- | --- |
| Administrator | `selin.aydemir@ornek.test` |
| Business owner (two branches) | `mehmet.karaca@ornek.test` |
| Customer | `ahmet.yilmaz@ornek.test` |

The demo data contains September and October 2026 history with fixed dates and a live part relative to the time it is
loaded: every approved business has an active listing whose pickup window opens 3 hours later, and one confirmed order
waits for pickup. The live part is valid for a few hours only; after the window ends, the scheduled event marks the open
order as not picked up.

To reload the demo data before a demo, reset the local database:

```shell
docker compose down -v
docker compose up -d
docker compose ps        # wait until mysql is healthy
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
```

On Windows PowerShell, start the backend with `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"`.

## Performance data

The 250,000-order data set lives in a separate MySQL server, so the demo data is never touched. In short (the full
steps, parameters and results are in [docs/data-generation.md](docs/data-generation.md)):

```shell
# from the repository root
docker compose --profile perf up -d mysql-perf          # published on MYSQL_PERF_PORT, default 3308

# create the schema: start the backend once against it with the perf profile, stop it after "Started ..."
# (stop a running dev backend first: both use port 8080)
cd backend
MYSQL_PORT=3308 ./mvnw spring-boot:run -Dspring-boot.run.profiles=perf
# PowerShell: $env:MYSQL_PORT = "3308"; .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=perf"
cd ../datagen

python -m venv .venv
.venv/bin/pip install -e ".[dev]"        # Windows: .venv\Scripts\pip install -e ".[dev]"
.venv/bin/python generate.py             # about one minute; writes out/*.csv
.venv/bin/python load.py --reset         # about one minute; loads and runs verify.sql
.venv/bin/python measure.py              # about 20 minutes; measures the indexes, rewrites docs/performance.md
```

`docker compose down -v` without `--profile perf` keeps the performance volume.

## Database accounts

The application never connects as the schema owner. Privileges are granted with GRANT to MySQL roles and the
accounts receive them only through their default role (init script and `V8__grant_privileges_to_roles.sql`):

| Database account | Role | Privileges |
| --- | --- | --- |
| eod_owner | - | Owns the schema; runs the Flyway migrations, the triggers, the event and the procedure run as it |
| eod_app | eod_role_app | SELECT and INSERT on the tables, UPDATE only on the columns the application changes, DELETE only on KULLANICI_ROL |
| eod_report | eod_role_report | SELECT on the six report views only |

## Documentation

| Document | Content |
| --- | --- |
| [docs/erd/eer-diagram.md](docs/erd/eer-diagram.md) | EER diagram in Chen notation (specialization, weak entity, composite and derived attributes) |
| [docs/erd/eer-to-relational.md](docs/erd/eer-to-relational.md) | Mapping of the EER model to the tables, step by step |
| [docs/erd/](docs/erd/) | Crow's-foot ER diagram, relational schema and foreign key rules |
| [docs/glossary.md](docs/glossary.md) | Turkish database names and their English code names, status values |
| [docs/normalization.md](docs/normalization.md) | Functional dependencies and normal forms |
| [docs/constraint-tests.md](docs/constraint-tests.md) | Every constraint and trigger with the test that proves it |
| [docs/api.md](docs/api.md), [docs/api.http](docs/api.http) | API contract and runnable examples |
| [docs/error-codes.md](docs/error-codes.md) | Problem details and the EOD error codes |
| [docs/traceability.md](docs/traceability.md) | Report menus to endpoints to tests |
| [docs/analytical-queries.md](docs/analytical-queries.md) | The five analytical queries of report section 8.2 |
| [docs/data-generation.md](docs/data-generation.md) | The 250,000-order data set: generation, loading, checks |
| [docs/performance.md](docs/performance.md) | Index measurements with EXPLAIN ANALYZE, kept and dropped indexes |
| [docs/demo.md](docs/demo.md) | Ten-minute demo script |
| [docs/clarifications.md](docs/clarifications.md) | Details the project report left open and how they were resolved |
| [docs/screenshots/](docs/screenshots/) | Screenshots of every menu of report section 6 |

## Repository structure

| Path | Description |
| --- | --- |
| `.github/` | CI workflow, issue templates and code owners |
| `backend/` | Spring Boot application, including Flyway migrations, seed data and the static frontend |
| `database/` | Database and account initialization scripts and analytical queries |
| `datagen/` | Python generator, loader and checks of the 250,000-order data set, and the index measurements |
| `docs/` | Project documentation (see above) |
| `compose.yaml` | Docker Compose definition of the local MySQL service and the separate performance database |
| `.env.example` | Template for local environment variables |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for workflow, commit and code style guidelines.

## License

All rights reserved. This repository is coursework and is not licensed for reuse.
