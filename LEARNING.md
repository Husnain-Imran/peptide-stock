# Learning log

## 2026-12-01

- Finished Docker (Phase 1, Lessons 1–9), ~5 days ahead of the Dec 6 target
- Revision guide: `docs/docker-revision.pdf`
- Image = class, container = object; data lives in volumes, not containers
- `-p HOST:CONTAINER`: left = Mac door, right = container door; two containers can't share a Mac port
- In Compose, services find each other by name on the container port: `db:3306`
- `environment:` wins over `env_file:` (`{ ...envFile, ...environment }`)
- Layer cache: order steps rarely-changing → often-changing; one miss rebuilds everything after it
- Started ≠ ready: healthcheck + `depends_on: condition: service_healthy`
- One-time jobs (migrate) use `condition: service_completed_successfully`
- Multi-stage build: 811MB → 574MB; only the last stage is shipped
- Pin Node in both stages (`node:24.22.3-slim`), since native modules like bcrypt must match
- `USER node` after setup, before `CMD`; the app can't modify its own files
- Exit 137 = SIGKILL; `app.enableShutdownHooks()` made stop 10.5s → 0.39s
- Migrations in the image: `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`
- Tables come from migrations, data comes from the volume
- Debug order: `ps -a` → `logs` → `config | grep` → `exec` / `inspect`
- `ENOTFOUND` = wrong name / not running; `ECONNREFUSED` = wrong port / not ready
- Code or Dockerfile change → `docker compose up -d --build`
- Never `docker compose down -v` (deletes volumes)
- Habits to keep: verify (`git status`, `config --quiet`) before saying "done"; read errors word by word
