# Come Up Hither NOW!

A mobile-first Christian spiritual growth, evangelism and discipleship tracker.

## Current version
A static Progressive Web App built with HTML, CSS and vanilla JavaScript. The public site includes search metadata and structured application information. User data is stored locally in IndexedDB; there is no account system or remote database.

## Features
- Personal challenge ending March 1, 2027; each participant starts when they complete onboarding.
- Daily tracking for people evangelised, people converted, prayer hours and Bible chapters.
- Current disciple count with plus/minus controls.
- Daily entries lock after submission; previous dates cannot be edited.
- Weekly summaries, challenge progress and final report.
- JSON/TXT backup export and validated backup import for future migration.
- Printable report (choose Save as PDF in the browser print dialog).
- Installable PWA with offline app-shell caching.
- Donation page with one church beneficiary and a transparent developer website credit.

## Run locally
Open `index.html` in a local static server. For example:
```bash
python -m http.server 8000
```
Then visit http://localhost:8000.

## Deployment
Import this repository into Vercel and deploy as a static site. No build command is required; use the repository root as the output directory.

## Data and privacy
Records remain in the user's browser on that device. Clearing browser data can erase them. Users should export backups regularly. This version does not sync data between devices or expose public dashboards.

## Future migration
Backups use the `come-up-hither-now` JSON format with a `format_version` field. Keep import compatibility when introducing accounts and an online database.

## Notifications
Browser notifications require permission and browser support. This no-backend version cannot guarantee scheduled reminders while the app is fully closed; reminders can be surfaced while the app is open.
