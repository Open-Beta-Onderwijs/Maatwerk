---
name: step-finish
description: Finish a Maatwerk step - full gate, fresh-context review by the reviewer subagent, triage, STATE to the archive, pull request. Only when the user types /step-finish (the step plan says when).
disable-model-invocation: true
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Finish the step

1. **Gate** on the final commit, all of `CLAUDE.md` "Commands" (cargo from PowerShell): fmt,
   clippy, cargo test, lint, typecheck, `npm test`, `npm run test:e2e`, `npm run links`,
   `npm run licenses`, `cargo deny check licenses bans sources advisories`,
   `bash tools/check-spdx.sh`, `npm run knip`; `npm run notices -- --check` if dependencies
   changed. Fix what is red first.
2. **Review**: spawn the `reviewer` subagent (decision 259) with only: the step id, the step's
   `PLAN.md` section (path and heading), the base (`git merge-base origin/main HEAD`) and the
   review file path (`docs/reviews/<step>.md`). No summary of your own: it reads the diff.
3. **Triage** the review: fix every blocker and major (a failing test first for a bug); fix
   minors or move them to the `ROADMAP.md` intake with the review's id; nits as you judge. Note
   in the review file under "Triage" what was done with each finding. Rerun the gate.
4. **STATE**: move the step's section from `docs/STATE.md` to
   `docs/archive/M<n>/state/<step>.md` (create the folder; SPDX comment at the top); leave
   STATE with its header, open questions and "Next: the next step of `PLAN.md`". Mark the step
   done in the `PLAN.md` status table.
5. **Push and PR**: the last step of a milestone: first the date of the release (`docs/release.md`,
   section 3). `git push -u origin <branch>`, then `gh pr create --base main` with a title
   `<step>: <title>` and a body: summary (what changed and why), how to try it, the review
   link, ARIA snapshot changes and which views, anything the user must check. End the body
   with the attribution line. When `gh pr` is refused, use REST:
   `gh api repos/<owner>/<repo>/pulls -f title=… -f head=<branch> -f base=main -F body=@<file>`.
6. Wait for CI on the PR (`gh pr checks --watch`; with REST
   `gh api repos/<owner>/<repo>/commits/<sha>/check-runs`). Then stop and report: PR link, CI result,
   review summary, what the user should look at. The user merges; the next `/next-step` tags.
   In a remote session: report right after the PR, do not wait for CI; the orchestrator watches it
   (`docs/process/remote-session.md`).
