"""Measure the frequent queries with and without the candidate indexes and write docs/performance.md.

The measurement runs against the perf database (see load.py) as root, because the rows examined
by a statement are read from performance_schema. The password is read from the repository .env.

Steps:

1. ANALYZE TABLE on every table.
2. Baseline: every candidate index is removed, so only the indexes of the primary keys, unique keys
   and foreign keys of V1 remain. Every query is measured.
3. The candidate indexes of report section 8.1 are added one at a time; after each, every query is
   measured again.
4. Final: exactly the indexes of V7__create_indexes.sql (or all candidates while that file does
   not exist). Every query is measured again, then the write cost is measured without and with
   those indexes.

A measurement is one warm-up run and five timed runs; the median is reported. EXPLAIN ANALYZE of
the query gives the plan; the rows examined come from performance_schema.events_statements_history.

The tables of docs/performance.md between the "results" markers are replaced, the rest of the file
is kept. Running the script again reproduces them (times vary with the machine).
"""

import argparse
import re
import statistics
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import mysql.connector

from load import REPOSITORY, read_env

MIGRATION = REPOSITORY / "backend/src/main/resources/db/migration/V7__create_indexes.sql"
ANALYTICS = REPOSITORY / "database/analytics/analytical-queries.sql"
DOCUMENT = REPOSITORY / "docs/performance.md"
TABLES = [
    "KULLANICI",
    "KULLANICI_ROL",
    "ISLETME",
    "PAKET_ILANI",
    "SIPARIS",
    "SIPARIS_KALEMI",
    "ODEME_ISLEMI",
    "TESLIM_ALMA",
    "DEGERLENDIRME",
]

# Candidate indexes of report section 8.1: name, table, columns, the foreign key index it covers.
CANDIDATES = [
    (
        "idx_siparis_isletme_zaman",
        "SIPARIS",
        "isletme_id, olusturulma_zamani",
        "fk_siparis_isletme_id",
        "isletme_id",
    ),
    (
        "idx_siparis_musteri_zaman",
        "SIPARIS",
        "musteri_id, olusturulma_zamani",
        "fk_siparis_musteri_id",
        "musteri_id",
    ),
    (
        "idx_paket_ilani_isletme_durum_baslangic",
        "PAKET_ILANI",
        "isletme_id, durum, teslim_baslangic",
        "fk_paket_ilani_isletme_id",
        "isletme_id",
    ),
    (
        "idx_odeme_islemi_siparis_tur_durum",
        "ODEME_ISLEMI",
        "siparis_id, islem_turu, durum",
        "fk_odeme_islemi_siparis_id",
        "siparis_id",
    ),
]

# The application queries, copied from the repository classes; :name parameters.
LISTING_SEARCH = """
SELECT p.ilan_id, p.isletme_id, i.isletme_adi, i.isletme_turu, i.sehir, i.ilce, p.baslik,
       p.satis_fiyati, p.normal_fiyat, p.kalan_adet, p.teslim_baslangic, p.teslim_bitis
FROM PAKET_ILANI p
JOIN ISLETME i ON i.isletme_id = p.isletme_id
WHERE p.durum = 'AKTIF'
  AND p.kalan_adet > 0
  AND p.teslim_baslangic > :now
  AND i.onay_durumu = 'ONAYLANDI'
  AND i.aktif_mi
  AND (:city IS NULL OR i.sehir = :city)
  AND (:district IS NULL OR i.ilce = :district)
  AND (:type IS NULL OR i.isletme_turu = :type)
  AND (:minPrice IS NULL OR p.satis_fiyati >= :minPrice)
  AND (:maxPrice IS NULL OR p.satis_fiyati <= :maxPrice)
ORDER BY p.teslim_baslangic, p.ilan_id
LIMIT 20 OFFSET 0"""

MY_ORDERS = """
SELECT s.siparis_id, s.musteri_id, s.isletme_id, i.isletme_adi, s.durum, s.olusturulma_zamani,
       s.iptal_zamani,
       (SELECT COALESCE(SUM(k.adet * k.birim_fiyat), 0)
        FROM SIPARIS_KALEMI k WHERE k.siparis_id = s.siparis_id) AS toplam_tutar,
       (SELECT COALESCE(SUM(o.tutar), 0)
        FROM ODEME_ISLEMI o
        WHERE o.siparis_id = s.siparis_id AND o.islem_turu = 'IADE' AND o.durum = 'BASARILI') AS iade_tutari,
       t.teslim_kodu, t.teslim_baslangic, t.teslim_bitis, t.teslim_zamani,
       d.puan, d.yorum, d.olusturulma_zamani AS degerlendirme_zamani
FROM SIPARIS s
JOIN ISLETME i ON i.isletme_id = s.isletme_id
LEFT JOIN TESLIM_ALMA t ON t.siparis_id = s.siparis_id
LEFT JOIN DEGERLENDIRME d ON d.siparis_id = s.siparis_id
WHERE s.musteri_id = :customerId
  AND (:status IS NULL OR s.durum = :status)
ORDER BY s.olusturulma_zamani DESC, s.siparis_id DESC
LIMIT 20 OFFSET 0"""

BUSINESS_ORDERS = """
SELECT s.siparis_id, s.durum, s.olusturulma_zamani, s.iptal_zamani, k.ad, k.soyad,
       (SELECT COALESCE(SUM(sk.adet * sk.birim_fiyat), 0)
        FROM SIPARIS_KALEMI sk WHERE sk.siparis_id = s.siparis_id) AS toplam_tutar,
       (SELECT COALESCE(SUM(o.tutar), 0)
        FROM ODEME_ISLEMI o
        WHERE o.siparis_id = s.siparis_id AND o.islem_turu = 'IADE' AND o.durum = 'BASARILI') AS iade_tutari,
       t.teslim_baslangic, t.teslim_bitis, t.teslim_zamani
FROM SIPARIS s
JOIN KULLANICI k ON k.kullanici_id = s.musteri_id
JOIN TESLIM_ALMA t ON t.siparis_id = s.siparis_id
WHERE s.isletme_id = :businessId
  AND t.teslim_baslangic >= :dayStart
  AND t.teslim_baslangic < :dayEnd
  AND (:status IS NULL OR s.durum = :status)
ORDER BY t.teslim_baslangic, s.siparis_id
LIMIT 20 OFFSET 0"""

ORDERS_IN_RANGE = """s.isletme_id = :businessId
  AND s.olusturulma_zamani >= :start
  AND s.olusturulma_zamani < :end"""

BUSINESS_REPORT = [
    """
SELECT COUNT(*) AS siparis_sayisi,
       COALESCE(SUM(s.durum = 'TESLIM_EDILDI'), 0) AS teslim_sayisi,
       COALESCE(SUM(s.durum = 'IPTAL_EDILDI'), 0) AS iptal_sayisi,
       COALESCE(SUM(s.durum = 'TESLIM_ALINMADI'), 0) AS alinmayan_sayisi
FROM SIPARIS s
WHERE """
    + ORDERS_IN_RANGE,
    """
SELECT COALESCE(SUM(k.adet), 0)
FROM SIPARIS_KALEMI k
JOIN SIPARIS s ON s.siparis_id = k.siparis_id
WHERE s.durum <> 'IPTAL_EDILDI' AND """
    + ORDERS_IN_RANGE,
    """
SELECT COALESCE(SUM(CASE WHEN o.islem_turu = 'TAHSILAT' THEN o.tutar END), 0) AS tahsilat,
       COALESCE(SUM(CASE WHEN o.islem_turu = 'IADE' THEN o.tutar END), 0) AS iade
FROM ODEME_ISLEMI o
JOIN SIPARIS s ON s.siparis_id = o.siparis_id
WHERE o.durum = 'BASARILI' AND """
    + ORDERS_IN_RANGE,
    """
SELECT d.puan, COUNT(*) AS adet
FROM DEGERLENDIRME d
JOIN SIPARIS s ON s.siparis_id = d.siparis_id
WHERE """
    + ORDERS_IN_RANGE
    + " GROUP BY d.puan",
]

PICKUP_BY_CODE = """
SELECT t.siparis_id, s.isletme_id, t.teslim_baslangic, t.teslim_bitis, t.teslim_zamani
FROM TESLIM_ALMA t
JOIN SIPARIS s ON s.siparis_id = t.siparis_id
WHERE t.teslim_kodu = :code"""

WRITE_ROWS = 20_000
WRITE_OFFSET = 10_000_000


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--host", default="127.0.0.1", help="database host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=None, help="default: MYSQL_PERF_PORT or 3308")
    parser.add_argument("--runs", type=int, default=5, help="timed runs per query (default: 5)")
    parser.add_argument("--env", type=Path, default=REPOSITORY / ".env", help="the .env file")
    parser.add_argument(
        "--only", default=None, help="comma separated query keys, for a quick check"
    )
    return parser.parse_args(argv)


def pyformat(sql: str) -> str:
    return re.sub(r":(\w+)", r"%(\1)s", sql)


class Database:
    def __init__(self, args: argparse.Namespace) -> None:
        env = read_env(args.env)
        if not env.get("MYSQL_ROOT_PASSWORD"):
            raise SystemExit("MYSQL_ROOT_PASSWORD is not set; copy .env.example to .env")
        self.connection = mysql.connector.connect(
            host=args.host,
            port=args.port or int(env.get("MYSQL_PERF_PORT", "3308")),
            user="root",
            password=env["MYSQL_ROOT_PASSWORD"],
            database="end_of_day",
            autocommit=True,
        )
        self.cursor = self.connection.cursor()

    def run(self, sql: str, params: dict | None = None) -> list:
        if params:
            self.cursor.execute(pyformat(sql), params)
        else:
            self.cursor.execute(sql)
        return self.cursor.fetchall() if self.cursor.with_rows else []

    def value(self, sql: str, params: dict | None = None):
        return self.run(sql, params)[0][0]

    def last_rows_examined(self) -> int:
        return int(
            self.value(
                "SELECT ROWS_EXAMINED FROM performance_schema.events_statements_history "
                "WHERE THREAD_ID = PS_CURRENT_THREAD_ID() ORDER BY EVENT_ID DESC LIMIT 1"
            )
        )

    def indexes(self, table: str) -> dict[str, list[str]]:
        rows = self.run(
            "SELECT INDEX_NAME, COLUMN_NAME FROM information_schema.STATISTICS "
            "WHERE TABLE_SCHEMA = 'end_of_day' AND TABLE_NAME = %(t)s ORDER BY INDEX_NAME, SEQ_IN_INDEX",
            {"t": table},
        )
        result: dict[str, list[str]] = {}
        for name, column in rows:
            result.setdefault(name, []).append(column)
        return result


def analytical_queries() -> list[dict]:
    text = ANALYTICS.read_text(encoding="utf-8")
    parts = re.split(r"^-- (Q\d): (.*)$", text, flags=re.MULTILINE)
    queries = []
    for index in range(1, len(parts), 3):
        body = "\n".join(
            line for line in parts[index + 2].splitlines() if not line.strip().startswith("--")
        )
        queries.append(
            {
                "key": parts[index],
                "title": parts[index + 1].strip(),
                "sql": [body.strip().rstrip(";")],
                "params": None,
            }
        )
    return queries


def application_queries(db: Database) -> list[dict]:
    """The application queries with parameters chosen from the data: busy, realistic cases."""
    now = db.value("SELECT MAX(olusturulma_zamani) FROM SIPARIS")
    customer = db.value(
        "SELECT musteri_id FROM SIPARIS GROUP BY musteri_id ORDER BY COUNT(*) DESC, musteri_id LIMIT 1"
    )
    business = db.value(
        "SELECT isletme_id FROM SIPARIS GROUP BY isletme_id ORDER BY COUNT(*) DESC, isletme_id LIMIT 1"
    )
    day = db.value(
        "SELECT DATE(t.teslim_baslangic) FROM SIPARIS s JOIN TESLIM_ALMA t USING (siparis_id) "
        "WHERE s.isletme_id = %(b)s GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT 1",
        {"b": business},
    )
    month_start = db.value(
        "SELECT DATE_FORMAT(MAX(olusturulma_zamani) - INTERVAL 1 MONTH, '%Y-%m-01') FROM SIPARIS"
    )
    code = db.value("SELECT teslim_kodu FROM TESLIM_ALMA ORDER BY siparis_id DESC LIMIT 1")
    customer_orders = db.value(
        "SELECT COUNT(*) FROM SIPARIS WHERE musteri_id = %(c)s", {"c": customer}
    )
    business_orders = db.value(
        "SELECT COUNT(*) FROM SIPARIS WHERE isletme_id = %(b)s", {"b": business}
    )
    start = date.fromisoformat(month_start)
    end = (start + timedelta(days=32)).replace(day=1)
    return [
        {
            "key": "A1",
            "title": "Listing search: İstanbul, FIRIN, at most 100 TL, purchasable now",
            "sql": [LISTING_SEARCH],
            "params": {
                "now": now,
                "city": "İstanbul",
                "district": None,
                "type": "FIRIN",
                "minPrice": None,
                "maxPrice": "100.00",
            },
            "note": f"now = {now}",
        },
        {
            "key": "A2",
            "title": "My orders: first page of the customer with the most orders",
            "sql": [MY_ORDERS],
            "params": {"customerId": customer, "status": None},
            "note": f"customer {customer} with {customer_orders} orders",
        },
        {
            "key": "A3",
            "title": "Business orders: one day of the business with the most orders",
            "sql": [BUSINESS_ORDERS],
            "params": {
                "businessId": business,
                "dayStart": f"{day} 00:00:00",
                "dayEnd": f"{day + timedelta(days=1)} 00:00:00",
                "status": None,
            },
            "note": f"business {business} ({business_orders} orders), day {day}",
        },
        {
            "key": "A4",
            "title": "Business report: one month of the business with the most orders "
            "(four statements)",
            "sql": BUSINESS_REPORT,
            "params": {
                "businessId": business,
                "start": f"{start} 00:00:00",
                "end": f"{end} 00:00:00",
            },
            "note": f"business {business}, {start} to {end - timedelta(days=1)}",
        },
        {
            "key": "A5",
            "title": "Pickup verification: order by pickup code",
            "sql": [PICKUP_BY_CODE],
            "params": {"code": code},
            "note": "code of the newest order",
        },
    ]


ACCESS = re.compile(
    r"(Table scan|Index range scan|Index lookup|Single-row index lookup|Covering index lookup|"
    r"Covering index range scan|Index scan|Covering index scan|Single-row covering index lookup|"
    r"Constant row|Full-text index search|Index range scan \(Multi-Range Read\))"
    r" on (\w+)(?: \(.*?\))?(?: using (\w+))?"
)


def access_summary(plans: list[str]) -> str:
    """The access path of every table in the plans: 'table scan' or the index used."""
    seen = []
    for plan in plans:
        if "Rows fetched before execution" in plan:
            seen.append("constant row (unique key)")
        for kind, alias, index in ACCESS.findall(plan):
            entry = (
                f"{alias}: table scan"
                if kind == "Table scan"
                else f"{alias}: {index or kind.lower()}"
            )
            if entry not in seen:
                seen.append(entry)
    return "; ".join(seen)


def short_plan(plan: str, lines: int = 14, width: int = 150) -> str:
    rows = []
    for line in plan.splitlines()[:lines]:
        line = re.sub(r"\(cost=[^)]*\) ", "", line)
        rows.append(line if len(line) <= width else line[: width - 3] + "...")
    if len(plan.splitlines()) > lines:
        rows.append("    ...")
    return "\n".join(rows)


def measure(db: Database, query: dict, runs: int) -> dict:
    def once() -> tuple[float, int]:
        elapsed, examined = 0.0, 0
        for sql in query["sql"]:
            started = time.perf_counter()
            db.run(sql, query["params"])
            elapsed += time.perf_counter() - started
            examined += db.last_rows_examined()
        return elapsed, examined

    once()  # warm-up
    timings, examined = [], 0
    for _ in range(runs):
        elapsed, examined = once()
        timings.append(elapsed)
    plans = []
    for sql in query["sql"]:
        rows = db.run("EXPLAIN ANALYZE " + sql, query["params"])
        plans.append(rows[0][0])
    return {
        "median_ms": statistics.median(timings) * 1000,
        "examined": examined,
        "access": access_summary(plans),
        "plan": "\n\n".join(plans),
    }


def ensure_fk_index(db: Database, table: str, dropping: str, fk_index: str, column: str) -> None:
    """Puts back the plain foreign key index, which MySQL drops when a covering index arrives."""
    indexes = db.indexes(table)
    others = [cols for name, cols in indexes.items() if name not in ("PRIMARY", dropping)]
    if not any(cols[0] == column for cols in others):
        db.run(f"CREATE INDEX {fk_index} ON {table} ({column})")


def set_indexes(db: Database, wanted: list[str]) -> None:
    for name, table, columns, fk_index, column in CANDIDATES:
        present = name in db.indexes(table)
        if name in wanted and not present:
            db.run(f"CREATE INDEX {name} ON {table} ({columns})")
        elif name not in wanted and present:
            ensure_fk_index(db, table, name, fk_index, column)
            db.run(f"DROP INDEX {name} ON {table}")
    for table in TABLES:
        db.run(f"ANALYZE TABLE {table}")


def kept_indexes() -> list[str]:
    if not MIGRATION.exists():
        return [candidate[0] for candidate in CANDIDATES]
    text = MIGRATION.read_text(encoding="utf-8")
    return [name for name, *_ in CANDIDATES if re.search(rf"\b{name}\b", text)]


def write_cost(db: Database, runs: int) -> dict:
    """Median time of inserting WRITE_ROWS rows into the indexed tables, rolled back each time."""
    statements = {
        "SIPARIS": f"""INSERT INTO SIPARIS (siparis_id, musteri_id, isletme_id, olusturulma_zamani,
                                             durum, iptal_zamani)
                      SELECT siparis_id + {WRITE_OFFSET}, musteri_id, isletme_id, olusturulma_zamani,
                             durum, iptal_zamani
                      FROM SIPARIS WHERE siparis_id <= {WRITE_ROWS}""",
        "ODEME_ISLEMI": f"""INSERT INTO ODEME_ISLEMI (islem_id, siparis_id, kaynak_islem_id, istek_no,
                                                       islem_turu, tutar, durum, islem_zamani)
                           SELECT islem_id + {WRITE_OFFSET}, siparis_id + {WRITE_OFFSET}, NULL,
                                  CONCAT('write-cost-', islem_id), islem_turu, tutar, durum, islem_zamani
                           FROM ODEME_ISLEMI
                           WHERE islem_turu = 'TAHSILAT' AND siparis_id <= {WRITE_ROWS}""",
        "PAKET_ILANI": f"""INSERT INTO PAKET_ILANI (ilan_id, isletme_id, baslik, aciklama, alerjen_bilgisi,
                                                     normal_fiyat, satis_fiyati, toplam_adet, kalan_adet,
                                                     teslim_baslangic, teslim_bitis, durum,
                                                     olusturulma_zamani)
                          SELECT ilan_id + {WRITE_OFFSET}, isletme_id, baslik, aciklama, alerjen_bilgisi,
                                 normal_fiyat, satis_fiyati, toplam_adet, kalan_adet, teslim_baslangic,
                                 teslim_bitis, durum, olusturulma_zamani
                          FROM PAKET_ILANI WHERE ilan_id <= {WRITE_ROWS}""",
    }
    results = {}
    db.connection.autocommit = False
    try:
        for attempt in range(runs + 1):
            for table, sql in statements.items():
                started = time.perf_counter()
                db.run(sql)
                elapsed = time.perf_counter() - started
                if attempt:
                    results.setdefault(table, []).append(elapsed)
            db.connection.rollback()
    finally:
        db.connection.rollback()
        db.connection.autocommit = True
    return {table: statistics.median(times) * 1000 for table, times in results.items()}


def environment(db: Database) -> list[tuple[str, str]]:
    counts = [(table, db.value(f"SELECT COUNT(*) FROM {table}")) for table in TABLES]
    size = db.value(
        "SELECT ROUND(SUM(DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024) FROM information_schema.TABLES "
        "WHERE TABLE_SCHEMA = 'end_of_day'"
    )
    return [
        ("MySQL", db.value("SELECT VERSION()")),
        ("Buffer pool", f"{int(db.value('SELECT @@innodb_buffer_pool_size')) // 1024 // 1024} MB"),
        ("Database size (data and indexes, baseline)", f"{size} MB"),
    ] + [(table, f"{count:,}") for table, count in counts]


def ratio(before: float, after: float) -> str:
    return f"{before / after:.1f}x" if after > 0 else "-"


def render(env, queries, states, final_name, writes, fk_notes) -> str:
    out = ["<!-- results:start (generated by datagen/measure.py; do not edit by hand) -->", ""]
    out += ["### Environment of this run", "", "| Item | Value |", "| --- | --- |"]
    out += [f"| {key} | {value} |" for key, value in env]
    out += [
        "",
        "### Queries and parameters",
        "",
        "| Key | Query | Parameters |",
        "| --- | --- | --- |",
    ]
    out += [f"| {q['key']} | {q['title']} | {q.get('note', '-')} |" for q in queries]
    baseline, final = states["baseline"], states[final_name]
    out += [
        "",
        "### Before and after",
        "",
        "Before: only the indexes of the primary, unique and foreign keys. After: the indexes of "
        "V7__create_indexes.sql. Times are medians of five runs in milliseconds.",
        "",
        "| Query | Before (ms) | After (ms) | Speed-up | Rows examined before | Rows examined after "
        "| Access before | Access after |",
        "| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ]
    for q in queries:
        b, a = baseline[q["key"]], final[q["key"]]
        out.append(
            f"| {q['key']} | {b['median_ms']:.1f} | {a['median_ms']:.1f} | "
            f"{ratio(b['median_ms'], a['median_ms'])} | {b['examined']:,} | {a['examined']:,} | "
            f"{b['access']} | {a['access']} |"
        )
    out += [
        "",
        "### Each candidate added in turn",
        "",
        "Each column adds one more candidate to the previous one. Median time in milliseconds; "
        "rows examined in brackets.",
        "",
    ]
    names = list(states)
    out.append("| Query | " + " | ".join(names) + " |")
    out.append("| --- |" + " ---: |" * len(names))
    for q in queries:
        cells = [
            f"{states[n][q['key']]['median_ms']:.1f} ({states[n][q['key']]['examined']:,})"
            for n in names
        ]
        out.append(f"| {q['key']} | " + " | ".join(cells) + " |")
    out += [
        "",
        "### Foreign key indexes",
        "",
        "| Candidate | Covered foreign key index | Present after |",
        "| --- | --- | --- |",
    ]
    out += [f"| {a} | {b} | {c} |" for a, b, c in fk_notes]
    out += [
        "",
        "### Write cost",
        "",
        f"Median time of inserting the rows below in one statement (rolled back), {WRITE_ROWS:,} "
        "orders, their charges and listings, without and with the indexes of V7.",
        "",
        "| Table | Rows | Without (ms) | With (ms) | Change |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for table in writes["without"]:
        rows = writes["rows"][table]
        w, x = writes["without"][table], writes["with"][table]
        out.append(f"| {table} | {rows:,} | {w:.0f} | {x:.0f} | {100 * (x - w) / w:+.0f} % |")
    out += [
        "",
        "### EXPLAIN ANALYZE, shortened",
        "",
        "Cost estimates are removed and long lines cut; the actual time and row counts stay.",
        "",
    ]
    for q in queries:
        out += [
            f"#### {q['key']}: {q['title']}",
            "",
            "Before:",
            "",
            "```text",
            short_plan(baseline[q["key"]]["plan"]),
            "```",
            "",
            "After:",
            "",
            "```text",
            short_plan(final[q["key"]]["plan"]),
            "```",
            "",
        ]
    out.append("<!-- results:end -->")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    db = Database(args)
    version = db.value(
        "SELECT MAX(CAST(version AS UNSIGNED)) FROM flyway_schema_history WHERE success"
    )
    if MIGRATION.exists() and int(version) < 7:
        # The script leaves the indexes of V7 in place; Flyway would then fail to create them.
        raise SystemExit("apply V7 first: start the backend once with the perf profile")
    queries = application_queries(db) + analytical_queries()
    if args.only:
        keys = args.only.split(",")
        queries = [q for q in queries if q["key"] in keys]
    started = time.perf_counter()
    states: dict[str, dict] = {}
    set_indexes(db, [])
    env = environment(db)
    plan = [("baseline", [])]
    added: list[str] = []
    for name, *_ in CANDIDATES:
        added = [*added, name]
        plan.append((f"+{name}", added))
    final_set = kept_indexes()
    final_name = "V7" if final_set != added else plan[-1][0]
    if final_set != added:
        plan.append(("V7", final_set))
    for state, wanted in plan:
        set_indexes(db, wanted)
        states[state] = {}
        for query in queries:
            result = measure(db, query, args.runs)
            states[state][query["key"]] = result
            print(
                f"{state:<45} {query['key']}  {result['median_ms']:10.1f} ms  "
                f"{result['examined']:>10,} rows  {result['access']}",
                flush=True,
            )
    fk_notes = []
    for name, table, _, fk_index, _ in CANDIDATES:
        present = fk_index in db.indexes(table)
        fk_notes.append(
            (name, f"{fk_index} ({table})", "yes" if present else "no, dropped by MySQL")
        )
    writes = {"rows": {}, "with": write_cost(db, args.runs)}
    set_indexes(db, [])
    writes["without"] = write_cost(db, args.runs)
    for table in writes["without"]:
        writes["rows"][table] = db.value(
            {
                "SIPARIS": f"SELECT COUNT(*) FROM SIPARIS WHERE siparis_id <= {WRITE_ROWS}",
                "ODEME_ISLEMI": "SELECT COUNT(*) FROM ODEME_ISLEMI WHERE islem_turu = 'TAHSILAT' "
                f"AND siparis_id <= {WRITE_ROWS}",
                "PAKET_ILANI": f"SELECT COUNT(*) FROM PAKET_ILANI WHERE ilan_id <= {WRITE_ROWS}",
            }[table]
        )
    set_indexes(db, final_set)
    print(f"write cost without {writes['without']} with {writes['with']}")
    if args.only:
        return 0
    section = render(env, queries, states, final_name, writes, fk_notes)
    text = DOCUMENT.read_text(encoding="utf-8") if DOCUMENT.exists() else "# Performance\n\n"
    pattern = re.compile(r"<!-- results:start.*?<!-- results:end -->", re.DOTALL)
    text = (
        pattern.sub(lambda _: section, text)
        if pattern.search(text)
        else text + "\n" + section + "\n"
    )
    DOCUMENT.write_text(text, encoding="utf-8", newline="\n")
    print(f"done in {time.perf_counter() - started:.0f} s; {DOCUMENT} updated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
