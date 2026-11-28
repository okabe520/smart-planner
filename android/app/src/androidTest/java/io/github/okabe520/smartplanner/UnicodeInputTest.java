package io.github.okabe520.smartplanner;

import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.function.Predicate;

@RunWith(AndroidJUnit4.class)
public final class UnicodeInputTest {
    private AccessibilityNodeInfo match(AccessibilityNodeInfo node, Predicate<AccessibilityNodeInfo> predicate) {
        if (node == null || predicate.test(node)) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            var result = match(node.getChild(i), predicate);
            if (result != null) return result;
        }
        return null;
    }

    private AccessibilityNodeInfo waitFor(UiAutomation ui, Predicate<AccessibilityNodeInfo> predicate) {
        for (int i = 0; i < 45; i++) {
            for (var window : ui.getWindows()) {
                if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
                var result = match(window.getRoot(), predicate);
                if (result != null) return result;
            }
            var active = match(ui.getRootInActiveWindow(), predicate);
            if (active != null) return active;
            SystemClock.sleep(200);
        }
        return null;
    }

    private Predicate<AccessibilityNodeInfo> labels(String... values) {
        return node -> {
            for (String value : values) {
                if (value.contentEquals(node.getText() == null ? "" : node.getText()) ||
                    value.contentEquals(node.getContentDescription() == null ? "" : node.getContentDescription())) return true;
            }
            return false;
        };
    }

    @Test
    public void entersAndSavesChineseTextThroughAndroidAccessibility() {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        UiAutomation ui = instrumentation.getUiAutomation();
        var service = ui.getServiceInfo();
        service.flags |= AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS |
            AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        ui.setServiceInfo(service);
        var context = instrumentation.getTargetContext();
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        assertNotNull(launch);
        instrumentation.startActivitySync(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        var add = waitFor(ui, labels("New task", "新任务"));
        assertNotNull("New task is accessible", add);
        assertTrue(add.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        var dialog = waitFor(ui, node -> "android.app.Dialog".contentEquals(node.getClassName()));
        assertNotNull("Task dialog is accessible", dialog);
        var field = match(dialog, node -> "android.widget.EditText".contentEquals(node.getClassName()) && node.isEditable());
        assertNotNull("Task name field is editable", field);
        field.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        String name = "中文输入验证";
        Bundle text = new Bundle();
        text.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, name);
        assertTrue(field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, text));
        if (ui.getWindows().stream().anyMatch(window -> window.getType() == AccessibilityWindowInfo.TYPE_INPUT_METHOD)) {
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        }
        var save = waitFor(ui, labels("Save task", "保存任务"));
        assertNotNull(save);
        assertTrue(save.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        assertNotNull("Task with Chinese text persisted", waitFor(ui,
            node -> node.getText() != null && node.getText().toString().contains(name)));
    }
}
