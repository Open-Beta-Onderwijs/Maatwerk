#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when a tracked source file lacks the SPDX header in its first 3 lines.
# Exempt: vendored Typst packages (their own licences, THIRD_PARTY_LICENSES.md) and
# base_assignment.typ, which becomes the start of a teacher's own opdracht file, and the
# generated opdracht fixtures (teacher files, tools/fixtures/export-opdrachten.mjs), and the
# migration fixtures (synthetic teacher files in a data folder), and the example opdrachten
# (docs/assignment-examples, meant to be copied as teacher files), and the ARIA snapshots
# (ui/e2e/aria.spec.ts-snapshots and niveaus-aria.spec.ts-snapshots, written by Playwright). Config files in TOML and YAML
# carry the header too; plain JSON cannot hold a comment. Copyright: one project line in README.md, no
# per-file lines (git history records authorship).
set -euo pipefail

missing=0
while IFS= read -r file; do
  case "$file" in
    crates/maatwerk-core/assets/packages/* | crates/maatwerk-core/assets/templates/base_assignment.typ | crates/maatwerk-core/tests/fixtures/opdrachten/* | crates/maatwerk-core/tests/fixtures/folder/* | docs/assignment-examples/* | ui/e2e/aria.spec.ts-snapshots/* | ui/e2e/niveaus-aria.spec.ts-snapshots/*) continue ;;
  esac
  if ! head -n 3 "$file" | grep -q 'SPDX-License-Identifier: AGPL-3.0-or-later'; then
    echo "missing SPDX header: $file"
    missing=1
  fi
done < <(git ls-files '*.rs' '*.ts' '*.js' '*.mjs' '*.cjs' '*.css' '*.html' '*.sh' '*.typ' '*.toml' '*.yml' '*.yaml' \
  '*.hbs' '*.ps1' '*.py' '*.jsonc' '*.xml' '*.plist')

exit "$missing"
