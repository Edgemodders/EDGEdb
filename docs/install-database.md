---
title: Install on the server
---

# Install EDGEdb on the server

For the Claude session on the edgemods.ai server ("Lost Realms Server Monitor"), which does server work for the EDGE tools. **The owner said yes to all of it on 2026-12-28:** load the database, run the API as a service, and open it on the website behind the EDGEmods sign-in, for the owner and the database admin only ("Yes. Let me know when the database and service are ready and I should be able to access it from the website somehow as well"). The design is in [Design](design.html) ("The cleaned edition, recovery-v1", "DB2 built", "The server").

Part A loads the data, Part B runs the service, Part C opens it on the website. Report to the EDGEmods session after each part. **Stop and tell the owner** at any stop point below; nothing here may drop, overwrite or recreate something that is already there without the owner's yes.

## What it loads

| Thing | Value |
|---|---|
| The edition | **recovery-v1**, the team member's cleaned, current edition (their repository jjsr420/EDGEdb, release `recovery-v1`): 347 tables, 129,942,874 rows, both game builds, no personal details. Not the December 24 dump |
| The file | `EDGEdb-complete.pgarchive`, a `pg_dump` custom archive, 6,849,755,528 bytes in 26 parts on the release, SHA-256 `35b99d674a4b95505ecf8191debc640128caeaa738e55d54d6c77afa61a7b97a` |
| Loaded | About 25 GB, plus about 0.9 GB of search indexes |
| Tried | On the dev PC on 2026-12-27: fetched and checked, loaded in 5 minutes with one transaction, every table's row count matched the team member's inventory, the API answered every route |
| Later | The team member is fixing a few more things and will publish a new release. Loading that one later is the same steps into a new database, then a switch (ask the EDGEmods session) |

It is data read from the game's files: never in a git repository, a public bucket or a log.

## Part A: load the database

### A1. Check first (read only)

| Check | Command (as `postgres`, or the owner login `edge`) | Must be |
|---|---|---|
| PostgreSQL version | `psql -tAc 'SHOW server_version'` | 18.3 or newer |
| Free disk where PostgreSQL keeps its data | `df -h "$(psql -tAc 'SHOW data_directory')"` | 60 GB or more |
| Free disk for the download | `df -h /var/tmp` | 15 GB or more (or another folder with room; never one that holds anything else) |
| Node | `node --version` | 20 or newer (EDGEmods' service already runs on it) |
| The `edgedb` database exists, in UTF8 | `psql -tAc "SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname = 'edgedb'"` | `UTF8` |
| It is empty | `psql -d edgedb -tAc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')"` | `0` |

**Stop and tell the owner** if a check fails, and above all if `edgedb` already has tables (the database admin may have loaded something there).

### A2. Get this repository and the backup

```bash
sudo git clone https://github.com/Edgemodders/EDGEdb.git /opt/edgedb/src     # or git -C /opt/edgedb/src pull if it is there
sudo install -d -m 0750 -o postgres -g postgres /var/tmp/edgedb-load
sudo -u postgres node /opt/edgedb/src/deploy/fetch-release.mjs --tag recovery-v1 --dest /var/tmp/edgedb-load
```

`fetch-release.mjs` reads the release's own list of parts and SHA-256 values, fetches each part, checks it, joins them and checks the whole. It refuses a folder that holds other files, and a second run keeps the parts already checked. It ends with the path and `SHA-256 35b99d67…, as the release says`. Any other ending: stop and report it.

### A3. Load it

As the owner login `edge`, so every object belongs to it. One transaction: a failure leaves the database as it was. Run it detached and never start a second copy while one runs.

```bash
cd /var/tmp/edgedb-load
sudo -u postgres nohup env PGCLIENTENCODING=UTF8 pg_restore -d edgedb -U edge -h 127.0.0.1 \
  --no-owner --no-privileges --single-transaction --exit-on-error EDGEdb-complete.pgarchive > restore.log 2>&1 &
```

`edge`'s password: through `PGPASSWORD` or a `~/.pgpass` of the user running it (its address is `EDGEMODS_DATABASE_URL` in `/etc/edgemods.env`), never on the command line or in a log.

Done when no `pg_restore` is left (`pgrep -a pg_restore`), `restore.log` is empty or has no `error` line, and A5 matches. About 5 minutes on the dev PC; longer on a small machine. On a failure, keep `restore.log`, report its last lines and stop.

### A4. Statistics and the search indexes

```bash
psql -d edgedb -U edge -h 127.0.0.1 -c 'ANALYZE;'
psql -d edgedb -U edge -h 127.0.0.1 -v ON_ERROR_STOP=1 -f /opt/edgedb/src/api/sql/search-indexes.sql
```

The second needs `pg_trgm` from PostgreSQL's contrib package; if `psql -tAc "SELECT 1 FROM pg_available_extensions WHERE name = 'pg_trgm'"` gives nothing, install the contrib package matching the server's PostgreSQL first (check the name with `dnf list installed 'postgresql*'`). `pg_trgm` is a trusted extension, so `edge` may create it.

### A5. Check the counts

```sql
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast');   -- 347
SELECT count(*) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'; -- 74
SELECT (SELECT count(*) FROM edb_edges) AS edges,             -- 10,089,822
       (SELECT count(*) FROM edb_names) AS names,             -- 3,161,317
       (SELECT count(*) FROM edb_deep_links) AS deep_links,   -- 8,225,919
       (SELECT count(*) FROM s_tails.pages) AS tail_pages,    -- 3,116,267
       (SELECT count(*) FROM edb_documents) AS documents;     -- 222
SELECT pg_size_pretty(pg_database_size('edgedb'));            -- about 26 GB
```

Then delete the download (`rm /var/tmp/edgedb-load/EDGEdb-complete.pgarchive`, keep `restore.log`).

**The nightly backup:** the server's nightly `pg_dump` of `edgedb` to `s3://edgemodders/postgres/edgedb/` now writes about 7 GB a night into a versioned bucket, while the data only changes when it is loaded again. Tell the owner, and change it (weekly, or after a load only) only with the owner's yes.

## Part B: the API as a service

### B1. The API's own read-only login

As `postgres`: a login that may only read, so a bug in the API cannot change the data.

```sql
CREATE ROLE edgedb_reader LOGIN PASSWORD '<a new random password>';
GRANT CONNECT ON DATABASE edgedb TO edgedb_reader;
\c edgedb
DO $$ DECLARE s text; BEGIN
  FOR s IN SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema' LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO edgedb_reader', s);
    EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO edgedb_reader', s);
  END LOOP; END $$;
ALTER ROLE edgedb_reader SET default_transaction_read_only = on;
```

Make the password with `openssl rand -base64 24 | tr -d '/+='`, type it into the `CREATE ROLE` line through `psql`'s prompt or a file only root reads, and put it only in B4's settings file. Check: as `edgedb_reader`, `SELECT count(*) FROM edb_names` answers and `DELETE FROM edb_meta` is refused.

### B2. Its system user

```bash
sudo useradd --system --no-create-home --shell /sbin/nologin edgedb
```

### B3. The code

The same shape as EDGEmods': a release folder per commit, root-owned, and a `current` link.

```bash
COMMIT=$(git -C /opt/edgedb/src rev-parse --short HEAD)
sudo git -C /opt/edgedb/src worktree add --detach /opt/edgedb/releases/$COMMIT HEAD   # or a fresh clone of the same commit
cd /opt/edgedb/releases/$COMMIT && sudo npm ci -w api --ignore-scripts --no-audit --no-fund && sudo npm run build -w api
# -w api: the API's packages only, not the VS Code extension's (since DB4 the repository has both; a plain npm ci
# also works, about 137 MB bigger). -w api on the server is untried as of 2027-01-01.
sudo ln -sfn /opt/edgedb/releases/$COMMIT /opt/edgedb/current
```

### B4. Its settings

```bash
sudo install -m 0640 -o root -g edgedb /opt/edgedb/current/deploy/edgedb.env.example /etc/edgedb.env
sudoedit /etc/edgedb.env      # EDGEDB_DATABASE_URL=postgresql://edgedb_reader:<password>@127.0.0.1:5432/edgedb
```

A new settings file: the owner's yes of 2026-12-28 covers it. Never show its contents in a report.

### B5. The service

```bash
sudo cp /opt/edgedb/current/deploy/systemd/edgedb.service /etc/systemd/system/edgedb.service
sudo systemctl daemon-reload && sudo systemctl enable --now edgedb
journalctl -u edgedb -n 20
curl -s http://127.0.0.1:8801/health        # {"ok":true,"catalogs":2}
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8801/api/catalogs   # 401: behind the gate, nobody is anybody
```

## Part C: open it on the website

### C1. EDGEmods' own part

EDGEmods answers nginx's question and keeps EDGEdb's allow list. It needs **commit f15c0f5 or later** of EDGEmods (the check from bc4c3ad, the allow list and the menu link from f15c0f5). Update EDGEmods as its [deploy page](https://edgemodders.github.io/EDGEmods/deploy.html) says, then in `/etc/edgemods.env`:

```
EDGEMODS_EDGEDB_ACCESS=admins
EDGEMODS_EDGEDB_USERS=<the database admin's email address, as the owner gives it>
```

and `sudo systemctl restart edgemods`. Ask the owner for the database admin's address; it counts once Auth0 has verified it (an email sign-in they confirmed, or Google). The owner gets in as an EDGEmods admin.

### C2. nginx

```bash
sudo cp /opt/edgedb/current/deploy/nginx/edgedb.locations.conf /etc/nginx/edgedb.locations.conf
```

Add `include /etc/nginx/edgedb.locations.conf;` inside edgemods.ai's own `server { ... }` block (the HTTPS one), beside its other locations. Its IP rule (open only to the owner's address for now) then covers `/edgedb/` too. Then `sudo nginx -t && sudo systemctl reload nginx`.

### C3. Check

| Check | Expect |
|---|---|
| `curl -s -o /dev/null -w '%{http_code}' https://edgemods.ai/edgedb/api/catalogs` from the owner's address, signed out | `401`, and the answer says to sign in to EDGEmods |
| `curl -s -o /dev/null -w '%{http_code}' https://edgemods.ai/api/v1/edgedb/check` | `401` |
| The owner signs in on edgemods.ai | **EDGEdb** in their account menu; it opens `https://edgemods.ai/edgedb/` |
| `journalctl -u edgedb -n 20` and `journalctl -u edgemods -n 20` | no errors |

Report to the EDGEmods session: A1's checks, the restore's time, A5's numbers, B5's two answers and C3's.
