package io.github.okabe520.smartplanner;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "PlannerFiles")
public class PlannerFilesPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime");
        String contents = call.getString("contents");
        if (name == null || mime == null || contents == null ||
            !(mime.equals("application/json") || mime.equals("text/calendar"))) {
            call.reject("Invalid export");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("The file provider did not return a destination");
            return;
        }
        byte[] bytes = call.getString("contents").getBytes(StandardCharsets.UTF_8);
        new Thread(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IOException("File provider returned no output stream");
                stream.write(bytes);
                call.resolve(new JSObject().put("saved", true));
            } catch (IOException | SecurityException exception) {
                call.reject("Could not save the export", exception);
            }
        }, "planner-file-export").start();
    }
}
