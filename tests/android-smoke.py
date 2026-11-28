"""Run a synthetic smoke test on a dedicated Android emulator with adb."""
import argparse
import pathlib
import re
import subprocess
import time
import xml.etree.ElementTree as ET

APP = "io.github.okabe520.smartplanner"
ACTIVITY = APP + "/.MainActivity"
parser = argparse.ArgumentParser()
parser.add_argument("--serial", required=True)
parser.add_argument("--adb", default="adb")
parser.add_argument("--screenshots", type=pathlib.Path, required=True)
parser.add_argument("--initial", action="store_true", help="Create the marker for an in-place upgrade test")
parser.add_argument("--resume", action="store_true", help="Continue the remaining task and offline checks")
parser.add_argument("--after-edit", action="store_true", help="Continue native file and reminder checks after editing")
parser.add_argument("--picker-open", action="store_true", help="Continue after Android shows the restore picker")
parser.add_argument("--files", action="store_true", help="Verify the Android file picker and reminder permission")
args = parser.parse_args()
if not re.fullmatch(r"emulator-\d+", args.serial):
    parser.error("Use an emulator dedicated to synthetic test data.")
args.screenshots.mkdir(parents=True, exist_ok=True)


def adb(*parts, timeout=20):
    return subprocess.check_output(
        [args.adb, "-s", args.serial, *map(str, parts)], timeout=timeout
    )


def shell(*parts, timeout=20):
    return adb("shell", *parts, timeout=timeout).decode("utf-8", errors="replace").strip()


def ui():
    file = "/data/local/tmp/planner-ui.xml"
    shell("uiautomator", "dump", "--compressed", file)
    return ET.fromstring(adb("exec-out", "cat", file)).iter("node")


def find(*labels, timeout=25, partial=False):
    end = time.monotonic() + timeout
    observed = []
    while time.monotonic() < end:
        try:
            nodes = list(ui())
        except (ET.ParseError, subprocess.SubprocessError):
            time.sleep(1)
            continue
        observed = [
            value for node in nodes for value in (
                node.get("text", ""), node.get("content-desc", "")
            ) if value
        ]
        for node in nodes:
            values = node.get("text", ""), node.get("content-desc", "")
            if any(label == v or partial and label in v for label in labels for v in values):
                return node
        time.sleep(.3)
    raise AssertionError(f"Missing {labels}. Screen labels: {observed}")


def tap_node(node):
    coords = list(map(int, re.findall(r"\d+", node.attrib["bounds"])))
    if coords[2] - coords[0] < 8 or coords[3] - coords[1] < 8:
        raise AssertionError("The action is clipped outside the Android viewport: " + repr(node.attrib))
    shell("input", "tap", (coords[0] + coords[2]) // 2, (coords[1] + coords[3]) // 2)


def tap(*labels, partial=False):
    tap_node(find(*labels, partial=partial))


def focus_below(*labels):
    node = find(*labels)
    left, top, right, bottom = map(int, re.findall(r"\d+", node.attrib["bounds"]))
    shell("input", "tap", (left + right) // 2, bottom + max(12, bottom - top))


def type_text(value):
    shell("input", "text", value.replace(" ", "%s"))


def press(key):
    shell("input", "keyevent", key)


def capture(name):
    (args.screenshots / name).write_bytes(adb("exec-out", "screencap", "-p"))


def launch():
    shell("am", "start", "-W", "-n", ACTIVITY)
    find("My plan", "我的计划")


def new_task(name, screenshot=None):
    tap("New task", "新任务")
    if screenshot:
        capture(screenshot)
    focus_below("Task name", "任务名称")
    type_text(name)
    press("KEYCODE_BACK")
    tap("Save task", "保存任务")
    find("Task added", "已添加任务")
    try:
        find(name, partial=True, timeout=8)
    except AssertionError:
        shell("input", "swipe", 550, 1980, 550, 980, 350)
        find(name, partial=True)
        shell("input", "swipe", 550, 820, 550, 2080, 350)



def finish_task_checks():
    tap("Inbox", "待办")
    tap("Dismiss notice", "关闭提示")
    tap("All", "全部")
    shell("input", "swipe", 550, 1760, 550, 1210, 350)
    tap("Complete task Organize notes", "完成任务 Organize notes")
    find("Task completed", "任务已完成")

    tap("Completed", "已完成")
    find("Organize notes", partial=True)
    tap("Reopen task Organize notes", "恢复任务 Organize notes")
    print("PASS: complete and reopen task.")
    tap("All", "全部")
    shell("input", "swipe", 550, 1980, 550, 980, 350)
    try:
        tap_node(find("Reopen task Weekly review", "恢复任务 Weekly review", timeout=5))
    except AssertionError:
        pass
    tap("Weekly review 30 min", "Weekly review 30 分钟")
    find("Edit task", "编辑任务")
    press("KEYCODE_BACK")
    try:
        find("My plan", "我的计划", timeout=5)
    except AssertionError:
        press("KEYCODE_BACK")
        find("My plan", "我的计划")
    shell("am", "force-stop", APP)
    launch()
    find("Weekly review", partial=True)
    print("PASS: Android back button and process-death persistence.")
    shell("cmd", "connectivity", "airplane-mode", "enable")
    try:
        shell("am", "force-stop", APP)
        launch()
        new_task("Airplane task")
        tap("Generate plan", "生成计划")
        find("Plan preview", "排程预览")
        print("PASS: complete offline startup, task creation and scheduling.")
        press("KEYCODE_BACK")
    finally:
        shell("cmd", "connectivity", "airplane-mode", "disable")

def finish_file_checks():
    find("Edit task", "编辑任务")
    press("KEYCODE_BACK")
    try:
        find("Edit task", "编辑任务", timeout=5)
    except AssertionError:
        shell("input", "swipe", 550, 1990, 550, 950, 350)
        tap("Edited offline task 30 min", "Edited offline task 30 分钟")
        find("Edit task", "编辑任务")
        press("KEYCODE_BACK")
    shell("input", "swipe", 820, 1870, 820, 1120, 350)
    tap("Delete", "删除")
    tap("Confirm deletion", "确认删除")
    find("Task deleted", "已删除任务")
    print("PASS: native keyboard edits, then deletes a task.")

    shell("input", "swipe", 550, 490, 550, 2010, 450)
    tap("Backup and import", "备份与导入")
    tap("Restore or migrate from JSON", "从 JSON 恢复或迁移")
    finish_restore()

def finish_restore():
    names = [node.get("text", "") for node in ui()]
    backup = next(name for name in names if name.startswith("smart-planner-") and name.endswith(".json"))
    tap(backup)
    tap("Confirm import", "确认导入")
    find("Airplane task", partial=True)
    print("PASS: Android file picker restores the exported JSON and recovers the deleted task.")

    tap("Availability and preferences", "可用时间设置")
    tap("Enable reminders", "启用系统提醒")
    try:
        tap("Allow", "ALLOW", "允许")
    except AssertionError:
        if "android.permission.POST_NOTIFICATIONS: granted=true" not in shell("dumpsys", "package", APP):
            raise
    find("Disable reminders", "关闭系统提醒")
    assert "android.permission.POST_NOTIFICATIONS: granted=true" in shell("dumpsys", "package", APP)
    print("PASS: Android 13+ notification permission and opt-in toggle.")
    tap("Close", "关闭")

if args.picker_open:
    finish_restore()
elif args.after_edit:
    finish_file_checks()
elif args.resume:
    finish_task_checks()
elif args.files:
    shell("am", "force-stop", APP)
    launch()
    tap("New task", "新任务")
    find("Task name", "任务名称")
    capture("android-task.png")
    press("KEYCODE_BACK")
    tap("Close", "关闭")
    tap("Calendar", "日程")
    find("Fixed event", "固定日程")
    shell("input", "swipe", 550, 1910, 550, 940, 400)
    time.sleep(.5)
    capture("android-calendar.png")
    shell("am", "force-stop", APP)
    launch()

    tap("Backup and import", "备份与导入")
    tap("Export JSON backup", "导出 JSON 备份")
    tap("Save", "SAVE", "保存")
    find("Backup and import", "备份与导入")
    tap("Close", "关闭")
    find("Export saved", "已保存导出文件")
    print("PASS: JSON backup saved through Android's document picker.")

    shell("input", "swipe", 550, 1990, 550, 950, 350)
    tap("Airplane task 30 min", "Airplane task 30 分钟")
    find("Edit task", "编辑任务")
    focus_below("Task name", "任务名称")
    shell("input", "keycombination", 113, 29)
    type_text("Edited offline task")
    press("KEYCODE_BACK")
    tap("Save task", "保存任务")
    find("Edited offline task", partial=True)
    tap("Edited offline task 30 min", "Edited offline task 30 分钟")
    finish_file_checks()
elif args.initial:
    launch()
    new_task("Upgrade marker")
    shell("am", "force-stop", APP)
    launch()
    find("Upgrade marker", partial=True)
    print("PASS: installed APK creates tasks and survives process termination.")
else:
    launch()
    find("Upgrade marker", partial=True)
    print("PASS: the installed upgrade preserved the prior version's task.")
    new_task("Weekly review", "android-task.png")
    new_task("Organize notes")
    time.sleep(1)
    capture("android-home.png")
    tap("Generate plan", "生成计划")
    find("Plan preview", "排程预览")
    capture("android-calendar.png")
    tap("Apply plan", "应用计划")
    find("Undo", "撤销")
    print("PASS: task entry, recurrence-capable planner, worker preview and apply.")
    tap("Fixed event", "固定日程")
    focus_below("Event name", "日程名称")
    type_text("Appointment")
    press("KEYCODE_BACK")
    tap("Save event", "保存日程")
    tap("Generate plan", "生成计划")
    find("Plan preview", "排程预览")
    tap("Apply plan", "应用计划")
    tap("Undo", "撤销")
    find("Previous plan restored", "已还原上一份计划")
    print("PASS: fixed event, replan and undo.")
    finish_task_checks()
