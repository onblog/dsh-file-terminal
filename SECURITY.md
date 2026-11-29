# Security policy

## Supported versions

The latest `1.x` release receives security fixes.

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) instead of a public issue. Include the affected version, a minimal reproduction, and the impact you observed. You will get an acknowledgement when the report is triaged; a fix and a coordinated disclosure date are arranged from there.

Do not include real credentials, private keys, personal file contents or production hostnames in a report.

## Security model

`dsh-file-terminal` is a local-first tool and makes two deliberate choices you should know about:

- **The file API and terminal need a host session.** `/dsh-file-terminal/api/*` and the terminal WebSocket reuse the host login check, only expose paths inside the configured home directory, and reject traversal and out-of-root symlinks.
- **Read-only share links are public by design.** `/dsh-file-terminal/raw/<path>` needs no login, because the point of the feature is to hand a URL to someone else. Anyone who can reach the instance and knows the URL can read that file. Hidden paths, private keys and common credential names are refused, but the check is name-based. Run dsh-file-terminal on `127.0.0.1` or behind an authenticated reverse proxy if the instance is reachable from an untrusted network.

The plugin does not phone home, collect telemetry, or send files to a third-party service. Dependencies are installed from the public npm registry.
