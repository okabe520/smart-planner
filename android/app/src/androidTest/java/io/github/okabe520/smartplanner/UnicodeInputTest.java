package io.github.okabe520.smartplanner;

import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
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
            var result = match(ui.getRootInActiveWindow(), predicate);
            if (result != null) return result;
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
        var context = instrumentation.getTargetContext();
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        assertNotNull(launch);
        instrumentation.startActivitySync(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        var add = waitFor(ui, labels("New task", "新任务"));
        assertNotNull("New task is accessible", add);
        assertTrue(add.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        var field = waitFor(ui, node -> node.isEditable() && node.isFocused());
        assertNotNull("Task field has initial focus", field);
        String name = "中文输入验证";
        Bundle text = new Bundle();
        text.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, name);
        assertTrue(field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, text));
        var save = waitFor(ui, labels("Save task", "保存任务"));
        assertNotNull(save);
        assertTrue(save.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        assertNotNull("Task with Chinese text persisted", waitFor(ui, labels(name)));
    }
}
