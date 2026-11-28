# Release verification

The Android APK and Web/PWA share one scheduling engine, Vue interface, calendar model, validation rules, and backup format.

## Scheduling quality

The benchmark measures the implementation's stated objective, which rewards scheduled tasks by priority and deadline, subject to hard constraints.

| Test | Result |
| --- | --- |
| Earlier-gap regression | Legacy scheduler assigns 2 of 3 tasks. The new scheduler assigns all 3. |
| HiGHS exact-reference comparison | 20 of 21 cases match the optimum. The remaining case reaches 99.8% of the optimum. |
| 100-task, 14-day workload | 100 assigned in all 10 runs. The local Node.js run took a median of 64 ms. |
| Chromium mobile viewport with 4× CPU throttling | 100 tasks assigned. Measured from clicking Generate plan to seeing the preview, 362 ms in one run. |

The HiGHS reference cases use discrete, non-splittable tasks and the same weighted objective. These results characterize the reference fixtures and the test machine.

## Product and build checks

- 17 automated engine and persistence tests pass. The suite covers hard constraints, stable plans, migration, corrupt input, concurrency, and ICS recurrence and daylight saving transitions.
- The Playwright scenario runs the production build in desktop Chromium and a mobile viewport. It tests conditional replanning, lock conflicts, undo, backup transfer, browser offline restart, language switching, and dark mode.
- A fresh source-only folder succeeds with `npm ci`, tests, the benchmark, production Web/PWA build, Capacitor asset sync and an Android release build.
- The delivered APK passes APK v2 and v3 signature verification and bundles the UI and worker. Its manifest targets Android API 35 with minSdk 26. It contains no CPU-specific native libraries.
- Android 15 x86-64 emulator validation is tracked separately from Playwright. The original signed test build (`versionCode 1`) and release (`versionCode 10000`) have the same package ID and installed in place. The task created before upgrade was present afterwards. No physical Android device was used.

On the Android 15 emulator, the signed release was installed and launched, and tasks were created, edited, completed, reopened and deleted. The checks covered calendar display, a new fixed event, replan preview, plan application, undo, system Back, force-stop recovery and airplane-mode task creation and scheduling. The native Downloads picker saved a JSON backup and restored a deleted task. Android notification permission and the reminders toggle were exercised separately. The instrumented test also entered and saved a Simplified Chinese task name through Android accessibility.

The deployed HTTPS site was opened in Chromium with a phone viewport. The test verified the standalone manifest and service worker, then reloaded offline, created a synthetic task and generated a plan.

The original repository retains the earlier uni-app and BLE code.
