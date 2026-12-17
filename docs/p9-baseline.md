# P9.0 · P8 recovery baseline

The starting point for P9 is [develop at b5dfb282](https://github.com/TheMeti2004/v2board/tree/b5dfb28206685a86790cd117846b4f1cfe38c269). Both rows below use that same source tree. Identify a recovery target by the commit, PHP image, dependency lock and Compose configuration together.

| P8 configuration | Laravel | PHP | phpredis | Installed packages including development tools | Rehearsal input |
| --- | --- | --- | --- | --- | --- |
| Root configuration | 8.83.29 | 8.2.36 | 6.2.0 | 108 | Full package |
| PHP 8.5 override | 13.47.0 | 8.5.13 | 6.3.0 | 116 | Git export plus matching frontend assets |

The PHP 8.5 override was active on the development installation at capture time. Its recovery target is the P8 version of Laravel 13. Preserve the original project name, data volumes and private settings. Never run the installer to restore an existing database.

## Reproduce the baseline

1. Use a separate checkout at the pinned commit. Keep the live checkout on its original branch. Follow the [package build procedure](release.md) with Node 26.13.0. Record the release manifest digest and the two package digests from that build. Archive the Git history and verify the recovered commit.
2. Retain both Composer file pairs, both Dockerfiles, the Compose files, the frontend lock, the PHP extensions and the exact Linux image IDs. Export the two installed dependency trees separately from read-only mounts. Compare names, versions and source and distribution references against the corresponding lock. Preserve the PHP images, MySQL, Redis, nginx and optional phpMyAdmin image outside Git.
3. Start isolated projects with separate temporary stores and no published ports. Run the pinned [release verifier](https://github.com/TheMeti2004/v2board/blob/b5dfb28206685a86790cd117846b4f1cfe38c269/scripts/release.php) before selecting the matching Composer pair. Restore only that runtime's dependencies and run `composer check-platform-reqs` offline. Seed a fresh test database using the guarded P8 fixtures. Keep mail in memory.
4. Check both HTTP entry points, MySQL and Redis readiness, authenticated plan data for an administrator and the signed-in user's own profile. Start one Horizon master after enqueuing a test message. Confirm the job completed, all six queues drained, no jobs failed and a scheduled task updated the heartbeat after startup. Remove only the disposable projects. Compare the running development services against their initial inventory.

## Evidence from the 2026-12-16 build

Both configurations passed three rounds of offline recovery checks with Composer 2.11.3, MySQL 8.4.13 and Redis 7.4.12. The two archive formats came from the same build with 689 source files and six generated frontend files plus a license report. Both configurations served the original and preview entry points. All six files fetched over the private network matched the manifest and the local build. The values below identify this specific build. A new build must keep its own digests.

| Object | SHA-256 |
| --- | --- |
| Root Composer lock | `9aa9d5abf8146adefcabc0b9e60d02bfebda155ee7bf8b598379340605cbd060` |
| PHP 8.5 Composer lock | `ea3c89a47df3a2bebfea4ecb8386c393d600d3fcd320def3f21739234e33e50a` |
| Release manifest | `654abdf48832eacc9af2e4b62fb201cdfefb1883a1a2d2738a9de7d34ffb1dc6` |
| Full package | `eca18ca2dea75873ac5d84e72bae2bf110d6dda35a370902db1fe9f733787efc` |
| Frontend overlay | `7c064b4a456567e1634edeba904d30d7ba2cf984333688a28ac81acd38f039d1` |

The rehearsal used synthetic records, development dependencies and locally cached images verified against the saved archive. It did not import images on a second host or restore live data. Fresh encrypted backups and a separate restore check for MySQL, persistent Redis data, private settings and custom files are still required before changing the live installation. Keep the recovery kit and machine-specific evidence private.
