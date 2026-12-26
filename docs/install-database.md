---
title: Install the database
---

# Install the database on the server

For the Claude session on the edgemods.ai server ("Lost Realms Server Monitor"), which does server work for the EDGE tools. It loads the EDGEdb database into the server's PostgreSQL from the database admin's backup. The owner asked for it on 2026-12-26 ("Can we push this database to our remote server running postgres? And put install notes in this repo for the server session to install it?").

**Scope: the data only.** No new service, no nginx change, no settings file: those are DB3's (design, "Slices") and each needs the owner's yes on the server's side. Part B is for later.

## What it is

| Thing | Value |
|---|---|
| The backup | `edgedb_18.3.dump`, a `pg_dump` custom-format archive made by the database admin on 2026-12-24 with pg_dump 18.3, `--no-owner --no-privileges`: no roles, passwords or grants in it |
| Size | 12,072,341,159 bytes. Restored: about 49 GB (measured), plus about 0.9 GB of search indexes (Part A, step 6) |
| SHA-256 | `080cbb3256345f3120db0d0535a21d7bc57037ee4018b631ce8f0c5248fb99c8` |
| Where the server gets it | `s3://edgemodders/edgedb/edgedb_18.3.dump` (the owner uploads it there; the server's IAM role already reads and writes this bucket for backups) |
| Tried | Restored in full on the dev PC on 2026-12-26 into PostgreSQL 18.7: 8 minutes with 8 workers on a fast disk, exit 0, every count in step 5 matched (design, "DB1 on the real database") |

It is data read from the game's files. It stays private: never in a git repository, a public bucket or a log, and the bucket object is not made public.

## Part A: load the data

### 1. Check first (read only)

| Check | Command (as the `postgres` superuser, or the database's owner `edge`) | Must be |
|---|---|---|
| PostgreSQL version | `psql -tAc 'SHOW server_version'` | 18.3 or newer (the server ran 18.4 on 2026-12-24). Older cannot read the archive |
| Free disk where PostgreSQL keeps its data | `df -h "$(psql -tAc 'SHOW data_directory')"` | 120 GB or more |
| Free disk for the download | `df -h /var/tmp` | 15 GB or more (or pick another folder with room; never a folder that holds anything else) |
| The `edgedb` database exists, in UTF8 | `psql -tAc "SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname = 'edgedb'"` | `UTF8` |
| It is empty | `psql -d edgedb -tAc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')"` | `0` |

**Stop and tell the owner** if any check fails: an older PostgreSQL, too little disk, a database that is not UTF8, or **a database that already has tables** (the database admin may have loaded something; nothing here may overwrite it). Dropping or recreating `edgedb` needs the owner's yes.

Memory: on the 4 GB machine, use 2 workers in step 3; on a larger machine, 4.

### 2. Get the backup and check it

```bash
sudo install -d -m 0750 -o postgres -g postgres /var/tmp/edgedb-load
sudo -u postgres aws s3 cp s3://edgemodders/edgedb/edgedb_18.3.dump /var/tmp/edgedb-load/edgedb_18.3.dump
sha256sum /var/tmp/edgedb-load/edgedb_18.3.dump
```

The SHA-256 must be `080cbb3256345f3120db0d0535a21d7bc57037ee4018b631ce8f0c5248fb99c8`. Anything else: stop and tell the owner. (Use the AWS credentials the server already has, as the backups do; if the `postgres` user cannot reach them, download as the user that can and `chown postgres` the file.)

### 3. Restore it

As the database's owner login `edge`, so every object belongs to it (the archive has no owners of its own). It takes a while: run it detached, log to a file, and never start a second copy while one runs (they would write over each other).

```bash
cd /var/tmp/edgedb-load
sudo -u postgres nohup env PGCLIENTENCODING=UTF8 pg_restore -d edgedb -U edge -h 127.0.0.1 \
  -j 2 --no-owner --no-privileges --exit-on-error edgedb_18.3.dump > restore.log 2>&1 &
```

`edge`'s password: the server already keeps its address in `EDGEMODS_DATABASE_URL` in `/etc/edgemods.env`; give it through `PGPASSWORD` or a `~/.pgpass` of the user running the command, never on the command line or in a log. Connecting as `postgres` and then running `ALTER DATABASE`/`REASSIGN OWNED` is the fallback if `edge` cannot be used; report it.

Done when: no `pg_restore` process is left (`pgrep -a pg_restore`), `restore.log` has no `error` line (`grep -ci error restore.log` gives `0`), and step 5 matches. On a failure, keep `restore.log`, report its last lines and stop: do not drop anything or retry without the owner.

### 4. Statistics

```bash
psql -d edgedb -U edge -h 127.0.0.1 -c 'ANALYZE;'
```

About 4 minutes on the dev PC; longer on a small machine.

### 5. Check the counts

```sql
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast');  -- 639 tables
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'i' AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast');        -- 503 indexes (before step 6)
SELECT count(*) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema';  -- 74 schemas
SELECT 'public.edb_deep_links', count(*) FROM public.edb_deep_links   -- 8,225,919
UNION ALL SELECT 'public.edb_edges', count(*) FROM public.edb_edges   -- 10,089,822
UNION ALL SELECT 'public.edb_names', count(*) FROM public.edb_names   -- 3,161,317
UNION ALL SELECT 's_tails.pages', count(*) FROM s_tails.pages         -- 3,116,267
UNION ALL SELECT 's_world_visible.node', count(*) FROM s_world_visible.node        -- 3,648,272
UNION ALL SELECT 's_p4_records.directory', count(*) FROM s_p4_records.directory;   -- 12,883,596
SELECT pg_size_pretty(pg_database_size('edgedb'));  -- about 49 GB
```

### 6. The search indexes

The API's word search needs `pg_trgm`, which ships in PostgreSQL's contrib package. Install the package that matches the server's PostgreSQL if `pg_available_extensions` lacks it (`psql -tAc "SELECT 1 FROM pg_available_extensions WHERE name = 'pg_trgm'"`): for PGDG builds on Amazon Linux it is `postgresql18-contrib` (check the name with `dnf list installed 'postgresql*'` first). Then, from a checkout of this repository (or the file alone):

```bash
psql -d edgedb -U edge -h 127.0.0.1 -v ON_ERROR_STOP=1 -f api/sql/search-indexes.sql
```

`pg_trgm` is a trusted extension, so the database's owner may create it. About 40 seconds on the dev PC; 16 indexes named `edbx_trgm_*`, about 0.9 GB.

### 7. Tidy up and report

- Delete the downloaded copy: `rm /var/tmp/edgedb-load/edgedb_18.3.dump` (keep `restore.log`). The copy in the bucket stays: it is the source for a later load.
- **The nightly backup.** The server's nightly `pg_dump` of `edgedb` to `s3://edgemodders/postgres/edgedb/` now writes about 12 GB a night into a versioned bucket, while the data only changes when it is loaded again. Tell the owner, and change it (weekly, or after a load only) only with the owner's yes.
- Report to the owner (or to the EDGEmods session, which looks after EDGEdb): the checks of step 1, the SHA-256, how long the restore and ANALYZE took, step 5's numbers, step 6's result, and anything unexpected.

## Part B: for DB3, not now

Each of these needs the owner's yes on the server's side, as DB3 (design, "Slices", and "The server").

| Step | What |
|---|---|
| The API's login | `edgedb_reader`: `LOGIN`, `CONNECT` on `edgedb`, `USAGE` on every schema, `SELECT` on every table, `ALTER ROLE edgedb_reader SET default_transaction_read_only = on`. Its password only in the API's own settings file |
| The service | The API (`api/bin/edgedb-api.mjs`) as its own user and systemd unit on `127.0.0.1:8801`, with `EDGEDB_TRUST_GATE=1` and its own settings file (not EDGEmods') |
| nginx | `deploy/nginx/edgedb.locations.conf` included in edgemods.ai's server block |
| EDGEmods | `EDGEMODS_EDGEDB_ACCESS=admins` (the default) in `/etc/edgemods.env` |
| Only 2.51 | The owner wants only stock 2.51 going forward (design, "Decided"). The 2.5 rows can be left out later, once the way each structure schema marks its build is worked out on the dev PC's copy |
