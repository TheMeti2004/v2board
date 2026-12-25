# P12.7 · Reproduce the release checks

[راهنمای محلی](../docker/README.fa.md) · [راهنمای رابط‌ها](../frontend/README.fa.md)

Use a clean checkout of the exact candidate with full Git history, the
Node version in [frontend/.nvmrc](../frontend/.nvmrc), npm, installed Chrome,
Git, tar and Docker Compose with Linux containers and `!override` support.
Keep ports 18080 through 18082 free. Run one suite at a time. Use disposable
test infrastructure away from a running installation. The examples below
use a POSIX shell in the checkout root. Use a new private parent on each run.

## Source matrix

```sh
set -eu
umask 077
WORK=$(mktemp -d)
REV=$(git rev-parse HEAD)
npm --prefix frontend ci
node --test tests/release/readiness.test.mjs tests/backend/layout.test.mjs
node scripts/test-readiness.mjs matrix "$WORK/matrix"
```

PowerShell users can use the same Node commands after setting
`$WORK = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName`
and `$REV = git rev-parse HEAD`. Stop after any nonzero exit.

The runner rebuilds from source and runs only the viewport matrix on a
clean seed. Its 16 cases cover both panels, two implementations and four
languages. The 19 admin and 16 user entries at four sizes give 1,120 layout
observations. The dedicated container project is removed before the next
suite. See [accessibility checks](p12-accessibility.md) for cross-browser
coverage and the manual review list.

Check `docker info` first. On Windows, start Docker Desktop and wait for
the Linux engine. Run the release verifier in Linux. It checks canonical
Linux paths and permissions. A Windows PHP process can report a path
mismatch even for a file with the correct digest.

Open a draft pull request for automatic checks on a working branch.
Each new revision supersedes the earlier runs for that PR. Pushes to
`develop` and `master` still verify the integrated revision. Manual runs
and scheduled checks remain independent of PR updates.

In GitHub Actions, where this workflow is available, choose **Frontend**,
select the reviewed ref and enable **clean_matrix** for a manual run. The
ordinary build and the two backend checks keep their names. The matrix runs
in its own stack before the regular browser suite. No additional matrix runs
on push or pull request. Read the run summary and compare the checked SHA.
Selecting the matrix also disables package retention for that run. The local command works before workflow dispatch is available.

## Test a selected package

Keep the same checkout and shell. Use the same build that will be assessed
for release. If you have trusted packages, set `P11`, `P11_RECORD`, `OUT` and
`RECORD` to those absolute paths and skip the next block. Otherwise create
both builds privately with the [release builder](release.md).

```sh
BASE=e58b6dc32a17ff32266ec92d43b447abd781e69e
git merge-base --is-ancestor "$BASE" "$REV"
git worktree add --detach "$WORK/previous" "$BASE"
P11="$WORK/p11"
P11_RECORD="$WORK/p11.trusted.json"
OUT="$WORK/candidate"
RECORD="$WORK/candidate.trusted.json"
(cd "$WORK/previous" && node scripts/package.mjs "$BASE" "$P11" "$P11_RECORD")
node scripts/package.mjs "$REV" "$OUT" "$RECORD"
```

Follow the [rehearsal prerequisites](release.md#p12-panel-checks). Use the
reviewed `v2board-p9:php85` image and the archived `v2board-local:dev` PHP
8.2 image for the rejection check. Prepare MySQL 8.4, Redis 7 and
`nginx:stable-alpine`. Set `OLD_CACHE` and `NEW_CACHE` to the absolute
Composer cache parents for the previous and candidate production locks.
Each must contain a populated `files/` directory. When the locks are
identical both may use one read-only cache. The test stacks install their
own dependencies offline. The source matrix instead accepts the optional
`V2BOARD_COMPOSER_FILES` pointing directly to a development cache's
`files/` directory.

For a new cache, use the matching checkout and a new absolute cache path
for each distinct lock. Run the following in a disposable Linux environment
with the PHP image already built. Composer downloads locked production
archives, with the source mounted read-only and installed files in the
temporary container. Keep the two lock files separate.

```sh
warm_cache() {
  mkdir -m 700 "$2"
  docker run --rm --user "$(id -u):$(id -g)" -e COMPOSER_HOME=/tmp/composer \
    -e COMPOSER_CACHE_DIR=/cache -e COMPOSER_VENDOR_DIR=/tmp/vendor \
    -v "$1:/source:ro" -v "$2:/cache" -w /source v2board-p9:php85 \
    composer install --no-dev --no-plugins --no-scripts --no-interaction --prefer-dist
}
OLD_CACHE="$WORK/cache-old"
NEW_CACHE="$WORK/cache-new"
warm_cache "$WORK/previous" "$OLD_CACHE"
warm_cache "$PWD" "$NEW_CACHE"
```

```sh
node scripts/test-readiness.mjs package "$WORK/full-check" "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$P11_RECORD"
```

Select `git` instead of `package` with a different output path to test the
clean Git export plus matching overlay. Both commands validate both archive
digests and the pinned inventory. Neither command rebuilds a supplied package.
Keep records separate from archives. Never substitute a package from another
run, even if the source commit is identical.

1. The fresh UTC install checks the original defaults, then enables the
   language, display and account features in the test cache. Inspect
   `p12-fresh/package-p12-fresh/panels.json` for the 117 browser observations,
   actual bundle selection, reloads, custom theme and recovery.
2. The Shanghai upgrade starts on the merged P11 release, activates the
   candidate, rolls back and returns to it. Inspect
   `p12-shanghai/package-p12-shanghai/package.json` for 35 routes, rejected
   inputs, an open tab, preserved preferences and the three switch timings.
   For a Git run substitute `git` for `package` in the output names.
3. Check `summary.json` for the revision, environment, duration, outcomes
   and selected build. The source run also produces `cases.json`. A failed
   process, missing evidence, unexpected skip or incomplete run blocks
   acceptance. Discard stale evidence after a rebuild or merge. Keep raw
   screenshots and logs private. Publish only reviewed synthetic summaries.

## Independent walkthrough

Pending. A second person should use only the [quick start](../readme.md)
and [release instructions](release.md) on an empty machine. Record the
role, date, exact commit and hashes, OS, tool versions, elapsed time,
commands that needed clarification, observed panels before and after the
switch, health response and rollback outcome. Confirm that the previous
release can serve the same synthetic customer, order and calendar. Report
failed and skipped steps separately. Automated rehearsals do not establish
whether the instructions were sufficient for a newcomer.
