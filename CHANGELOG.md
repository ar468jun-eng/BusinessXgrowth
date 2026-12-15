# Business & Wages
## Official Release History

This changelog acts as the official registry of distribution, version management, and release history for the **Business & Wages** platform. Every future release must be fully documented in this file before distribution.

---

# Version 1.0.0-beta1

- **Release Date**: 2026-07-15
- **Release ID**: `BW-20260715-001`
- **Build Number**: `001`
- **Edition**: Free Edition
- **License**: Free
- **Status**: Release Candidate

## New Features
*   **Business Registration**: Multi-step business on-boarding capturing owner details, contact configurations, and instant credentials provisioning.
*   **Business Login**: High-security credential gating for business administrators with automated session restoration.
*   **Worker Login**: Frictionless PIN-based access portal designed for tablet, terminal, or individual device operations.
*   **Employee Management**: Centralized profiles, customized employee records, and dynamic security registries.
*   **Attendance Management**: Real-time logging of employee check-ins and check-outs with dynamic location indicators.
*   **Leave Requests**: Self-service application for worker leave, structured authorization, and workflow feedback.
*   **Attendance Corrections**: Administrative oversight panel and worker submission gates for correcting manual log errors.
*   **Wage Settings**: Versatile configuration support for hourly rates, overtime thresholds, and custom payment frequencies.
*   **Payroll Engine**: High-performance local payroll calculator computing hours worked, overtime allocations, and dynamic wage slips.
*   **Wage Snapshots**: Locked, immutable historic payroll records preserving calculations for legal auditing.
*   **Payment History**: Searchable payment distribution logs, balance sheet indicators, and audit trails.
*   **Business Dashboard**: Dynamic visual indicators (D3/Recharts) reporting attendance percentages, payroll expenses, and active worker counts.
*   **Offline-First Local Storage**: State engines caching data locally for uninterrupted operation under fluctuating connectivity.
*   **Supabase Cloud Synchronization**: Robust background cloud synchronization for syncing local tables with high-availability Supabase backends.
*   **Email Notifications (Gmail SMTP)**: Transactional welcome emails and notifications queued dynamically for reliability.
*   **Version Management**: Fully decoupled settings panel summarizing system health, build diagnostics, and dynamic version state.
*   **Update Service**: Isolated service checking for remote updates (optional/mandatory releases) with structured changelog disclosures and APK download support.
*   **Release Identity**: Standardized visual identity (`BW-YYYYMMDD-BUILDNUMBER`) populated across settings, dialogs, and diagnostic trackers.
*   **Help & Support**: Built-in interactive self-help portal with responsive diagnostics rendering the active Release Identity.

---

## Architecture
*   **Local-First Hub**: Redundant local state engines keeping operations active regardless of remote backend connectivity.
*   **Cloud Sync Service**: Event-driven client layer feeding background synchronization queues for Supabase backend.
*   **SMTP Service Interface**: Standardized backend endpoint abstracting mail-delivery queues for robust transactional notifications.
*   **Centralized Version Configuration**: Unified state model controlling and publishing identity, building diagnostics, and support reports.
*   **Release ID Convener**: Automated string generator compiling platform, database status, and business code into reusable diagnostic JSON packages.
*   **Production-Ready Update Service**: Retrofitted client framework designed to handle optional updates, mandatory security blocks, and remote server maintenance modes safely.

---

## Bug Fixes
*   **Registration Rollback Guard**: Fixed data pipeline rollback failures during incomplete business registrations.
*   **Database Schema Alignment**: Reconciled local storage models with Supabase backend tables to eliminate sync errors.
*   **Session State Synchronization**: Resolved intermittent user authentication drops when shifting from offline to online states.
*   **Dashboard Redirection Trap**: Addressed visual routing glitches on startup that caused incorrect redirect loops.
*   **Email Gateway Integration**: Migrated mail delivery code from volatile direct calls to resilient queued endpoint delivery, resolving UI freezes.
*   **Development Option Seal**: Hardened and froze production builds to make sure diagnostic simulators are locked away in release APKs.

---

## Known Limitations
*   **Manual APK Distribution**: Currently requires manual installation of downloaded APK files.
*   **Manual Installation Actions**: Automatic in-app package installations will arrive in a future major upgrade.
*   **Locked Features**: Premium tier features and flags are prepared architecturally but remain disabled in the default Free Edition.

---

## Planned for Version 1.1
*   **Automatic Update Notifications**: Startup background checks with unobtrusive notification triggers.
*   **Improved Reporting**: Detailed exportable CSV/PDF spreadsheets for tax compliance audits.
*   **Performance Improvements**: Optimized synchronization routines to further reduce data overhead.
*   **UI Refinements**: Native transition effects and visual improvements for smaller viewport configurations.
*   **Additional Payroll Features**: Support for tiered overtime models and automated tax deductions.

---

## Future Release Policy
Every single distribution version of **Business & Wages** must append its release metadata at the top of this changelog.

### Documentation Requirements
Each release entry must explicitly define:
1.  **Version Number**: Semantic version string (e.g. `1.1.0-beta2`).
2.  **Release ID**: Conforming to `BW-YYYYMMDD-BUILDNUMBER` guidelines.
3.  **Build Number**: Incrementing sequentially (e.g. `002`).
4.  **Release Date**: Standard date format (`YYYY-MM-DD`).
5.  **Summary of Changes**: Bulleted breakdown of new enhancements.
6.  **Bug Fixes**: User-impacting resolutions.
7.  **Breaking Changes**: API or local-storage structural changes.
8.  **Database Changes**: Schema migration steps.
9.  **Upgrade Notes**: Special instructions for updating installed versions.

Previous release history must **never** be overwritten or deleted.
