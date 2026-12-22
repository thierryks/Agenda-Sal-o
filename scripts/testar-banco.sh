#!/usr/bin/env bash
# Cria um banco de teste do zero, roda todas as migrações (e repete as duas últimas) e os testes das regras.
# Precisa de um Postgres local, nunca o de produção. Ex.: PGHOST=localhost PGUSER=postgres scripts/testar-banco.sh
set -euo pipefail
cd "$(dirname "$0")/.."
case "${PGHOST:-localhost}" in localhost|127.0.0.1|/*) ;; *) echo "Só roda num Postgres local."; exit 1 ;; esac
DB=agenda_teste
export PGOPTIONS='--client-min-messages=notice'
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
run -d postgres -c "drop database if exists $DB" -c "create database $DB" 2>/dev/null
run -d "$DB" -f supabase/tests/00_supabase_falso.sql
for f in supabase/migrations/*.sql; do run -1 -d "$DB" -f "$f" >/dev/null 2>&1 || { echo "Falhou: $f"; run -1 -d "$DB" -f "$f"; exit 1; }; done
for f in $(ls supabase/migrations/*.sql | tail -2); do run -1 -d "$DB" -f "$f" >/dev/null 2>&1 || { echo "Falhou ao repetir: $f"; exit 1; }; done
run -d "$DB" -At -f supabase/tests/10_regras.sql 2>&1 | sed -n 's/^.*NOTICE:  //p;/^---/p;/ERROR/p;/TUDO/p' | tee /tmp/testar-banco.log
grep -q 'TUDO CERTO' /tmp/testar-banco.log
