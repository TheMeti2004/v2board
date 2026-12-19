<img src="https://avatars.githubusercontent.com/u/56885001?s=200&v=4" alt="logo" width="130" height="130" align="right"/>

[![](https://img.shields.io/badge/TgChat-@UnOfficialV2board讨论-blue.svg)](https://t.me/unofficialV2board)

## 本分支支持的后端
 - [修改版V2bX](https://github.com/wyx2685/V2bX)
 - [v2node](https://github.com/wyx2685/v2node)

## Development and installation for this fork

This fork runs Laravel 13 on PHP 8.5. Both panels open in the original UI by default. Keep the local Docker environment private.

New installations start with UTC. Upgrading preserves the existing operational calendar. English is the default for the four-language policy, with Persian, Simplified Chinese and Russian available in both panels. Read the [language and time guide](docs/p11-preferences.md) or [Persian guide](docs/p11-preferences.fa.md) before enabling the three optional features. Existing sites need schema 001 for personal settings.

| Starting point | First step |
| --- | --- |
| New Windows installation | Install Docker Desktop with Linux containers and PowerShell 7.4+. Follow the [fresh install commands](docker/README.fa.md#fresh). The user panel opens at `http://127.0.0.1:8080/`. The private admin URL and first login are in `.local-admin.txt`. |
| Existing P8 installation | Keep the current checkout intact. Follow the [local transition guide](docker/README.fa.md#transition) from a separate checkout. Preserve the application key, data volumes, settings and old runtime. |
| Linux server | Use the [release guide](docs/release.md). New sites need an empty database. Existing P8 sites reuse the schema and shared state. |
| Development or review | Follow [the test commands](CONTRIBUTING.md). The tests create their own services. |

Start from the reviewed revision of [TheMeti2004/v2board](https://github.com/TheMeti2004/v2board). Use `develop` for contributions. The project root contains the Docker Compose configuration, dependency lock and PHPUnit settings.

- [Local Docker setup in Persian](docker/README.fa.md)
- [Frontend preview in Persian](frontend/README.fa.md)
- [Build, test and translate](CONTRIBUTING.md)
- [Install from a package or Git, upgrade and roll back](docs/release.md)
- [Unreleased changes](docs/changes.md) and [asset review](docs/assets.md)

本分支的安装、升级和回滚步骤见上方部署指南。请先备份数据库、环境文件和自定义主题。不要在现有数据库上运行全新安装程序。

# **V2Board**

Tested backend for this fork

- PHP 8.5.x with phpredis 6.3 and the extensions in [docker/Dockerfile](docker/Dockerfile)
- Composer 2 with the root [lock file](composer.lock)
- MySQL 8.4 and Redis 7
- Laravel 13 with Horizon 5
- PHPUnit 12 and PDO SQLite for development

Run `node scripts/test-php85.mjs` to verify clean development and production dependency installs with Docker.

## Upstream reference
[Original V2Board site](https://v2board.com)

## Sponsors
Thanks to the open source project license provided by [Jetbrains](https://www.jetbrains.com/)

## Community
🔔Telegram Group: [@unofficialV2board](https://t.me/unofficialV2board)  

## How to Feedback
Follow the template in the issue to submit your question correctly, and we will have someone follow up with you.
