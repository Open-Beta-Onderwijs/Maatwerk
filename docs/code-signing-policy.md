# Code signing policy

Windows releases of Maatwerk are signed through SignPath Foundation (once accepted; until then
they are unsigned).

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by
[SignPath Foundation](https://signpath.org/).

## What is signed

Only `maatwerk.exe` from a GitHub Actions build of a version tag (`v*`) of this repository
(`.github/workflows/ci.yml`). Every file in the build comes from this repository or from the
dependencies listed in `THIRD_PARTY_LICENSES.md` and `THIRD_PARTY_NOTICES.txt`. Local builds
are never signed.

## Team roles

- **Committers and reviewers:** the members of the
  [Open-Beta-Onderwijs](https://github.com/Open-Beta-Onderwijs) organisation with write access
  to [the repository](https://github.com/Open-Beta-Onderwijs/Maatwerk).
- **Approvers:** the maintainer of Open-Beta-Onderwijs. Every release signing request is
  approved by hand in SignPath.

Everyone with write access uses multi-factor authentication on GitHub and SignPath.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically
requested by the user or the person installing or operating it.

Maatwerk keeps its data in a folder the school chooses. It only reaches the network when the
user starts an AI assistant: that runs an AI command-line program the user installed and
signed in to themselves, which sends what the user gives it to that program's provider.
