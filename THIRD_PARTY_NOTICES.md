# Third-party notices

The MIT license at the repository root applies to Smart Planner's own source and visual assets. The libraries, checked-in build wrappers and unmodified upstream components retain their own licenses.

| Component | License | Use |
| --- | --- | --- |
| [Vue](https://github.com/vuejs/core) | MIT | Application rendering and state |
| [FullCalendar Standard](https://github.com/fullcalendar/fullcalendar) | MIT | Calendar rendering, selection, agenda and drag interaction |
| [Luxon](https://github.com/moment/luxon) | MIT | Named time zones in FullCalendar |
| [Dexie](https://github.com/dexie/Dexie.js) | Apache 2.0 | IndexedDB transactions and persistence |
| [Temporal polyfill](https://github.com/js-temporal/temporal-polyfill) | ISC | Calendar date arithmetic, time zones and daylight saving |
| [ical.js](https://github.com/kewisch/ical.js) | MPL 2.0 | ICS parsing, recurrence expansion and export |
| [Lucide](https://github.com/lucide-icons/lucide) | ISC | Interface icons |
| [Capacitor](https://github.com/ionic-team/capacitor) and [official plugins](https://github.com/ionic-team/capacitor-plugins) | MIT | Android scaffold, bridge, lifecycle, notifications and sharing |
| [AndroidX](https://developer.android.com/jetpack/androidx) and [Gradle Wrapper](https://github.com/gradle/gradle) | Apache 2.0 | Native platform and build |
| [Vite PWA](https://github.com/vite-pwa/vite-plugin-pwa) and [Workbox](https://github.com/GoogleChrome/workbox) | MIT | Offline web bundle |
| [HiGHS WASM package](https://github.com/lovasoa/highs-js) | MIT | Offline test oracle, excluded from the shipped app |

Exact versions are in the package lockfile and Android Gradle files. The build collects shipped npm license texts into `THIRD-PARTY-LICENSES.txt` alongside the web assets. The same file is packaged in the APK.

`ical.js` is used as an unmodified library. Its corresponding source is available in the npm source package pinned in the lockfile and the [upstream releases](https://github.com/kewisch/ical.js/releases). Its source files remain MPL 2.0.

Smart Planner implements its own scheduling, constraints, persistence schema, workflow, and Android save-to-document bridge. The [legacy Planner code](https://github.com/okabe520/smart-planner/tree/5e470e7ae109d3fc29caa79793af0feb2407e071) supplies migration and the benchmark baseline. [Annado](https://github.com/ABeehive/Annado) was an MIT-licensed research reference for scheduling. The release contains no copied Annado implementation. The original BLE implementation is preserved on the [historical master branch](https://github.com/okabe520/smart-planner/tree/master).
