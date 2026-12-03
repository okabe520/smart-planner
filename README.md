# Smart Planner

**Turn a task list into a plan you can actually follow.** Smart Planner finds available time for your work, keeps commitments visible, and lets you review a revised plan when the day changes.

[Open the Web App](https://okabe520.github.io/smart-planner/) · [Download Android APK](https://github.com/okabe520/smart-planner/releases/tag/v1.0.0) · [Android build guide](docs/android.md)

![Smart Planner desktop workspace running in Chromium](docs/screenshots/desktop.png)

| Android home | Create a task | Review a plan |
| --- | --- | --- |
| ![Android home](docs/screenshots/android-home.png) | ![Android create task](docs/screenshots/android-task.png) | ![Android plan](docs/screenshots/android-calendar.png) |

## What you can do

- Capture tasks with a time estimate, priority, deadline, predecessors, optional splitting and recurrence.
- Plan across work windows and breaks, around busy events, and fill gaps left earlier in the week.
- Lock blocks that must stay put. Add a meeting, review what moves, and apply or undo the proposal.
- Switch between today's calendar, the week, a chronological agenda, and your inbox, unscheduled and completed tasks.
- Save JSON backups, restore across devices, and exchange events as ICS files.
- Use English or Simplified Chinese, with light, dark or system appearance.

The Android APK contains the complete application. It offers optional local reminders and uses the system picker for files. Android and the Web/PWA keep separate local data. To move your data between them, export JSON on one device and restore on the other.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Run `npm run build` to create static files in `dist/`. Use `npm run preview` to test the built app locally. Install the web version from a supported browser over HTTPS. The app caches the interface for subsequent offline use.

For Android install and signed-build instructions, see the [Android guide](docs/android.md).

## Moving from the previous Web address

Open the [current Web app](https://okabe520.github.io/smart-planner/) in the same browser profile. The two URLs share one origin, so the app opens the existing local IndexedDB. The former `/smart-planner-next/` page has been retired. If the current app opens an empty workspace, check the original browser profile and whether its site data is still present. If you have a JSON backup, or are moving to another browser or device, open **Backup and import → Restore or migrate from JSON** at the current address and review the import before confirming.

## Privacy and backups

Tasks and calendar data live in IndexedDB on your device. Scheduling runs locally in a worker. Core usage needs no account, database server, paid API or subscription. Keep JSON backups before changing host, clearing browser storage, changing devices or uninstalling. The restore dialog previews record counts before replacing any data. The original Planner's v1 JSON format is supported. Calendars can be copied using ICS, which expands recurring events within the import window.

## Verification

```sh
npm test
npm run benchmark
npm run build
npm run test:browser
```

The browser test uses Playwright Chromium, or a local Chrome binary via `PLANNER_CHROME`. The benchmark verifies hard constraints, compares the scheduler against HiGHS on small exact-reference scenarios, and measures 30-, 60-, and 100-task workloads. Benchmark scores characterize those workloads and the defined scheduling objective. See [validation details](docs/verification.md).

## Credits and license

Smart Planner is [MIT licensed](LICENSE). Web and Android use one UI, scheduling engine and data model. See [third-party notices](THIRD_PARTY_NOTICES.md) for the project’s dependencies and upstream attributions. The [historical master branch](https://github.com/okabe520/smart-planner/tree/master) retains uni-app and BLE. The [correctness-repair branch](https://github.com/okabe520/smart-planner/tree/correctness-repair) preserves the subsequent fixes.
