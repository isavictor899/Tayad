package ke.tayad.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/** What the background sync is doing, for the app to show. */
final class SyncStatus {
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private final SharedPreferences prefs;

    SyncStatus(Context ctx) {
        prefs = ctx.getSharedPreferences("tayad_sync_status", Context.MODE_PRIVATE);
    }

    boolean tryStart() {
        if (!RUNNING.compareAndSet(false, true)) return false;
        prefs.edit().putBoolean("running", true).putString("phase", "listing").putInt("done", 0).putInt("total", 0).remove("error").putLong("startedAt", System.currentTimeMillis()).apply();
        return true;
    }

    void progress(String phase, int done, int total, String folder) {
        prefs.edit().putString("phase", phase).putInt("done", done).putInt("total", total).putString("folder", folder == null ? "" : folder).apply();
    }

    void finish(String error, int added, int found, int resorted) {
        SharedPreferences.Editor e = prefs.edit().putBoolean("running", false).putString("phase", "done").putLong("finishedAt", System.currentTimeMillis());
        if (error != null) e.putString("error", error);
        else e.remove("error").putInt("added", added).putInt("found", found).putInt("resorted", resorted);
        e.apply();
    }

    void release() {
        RUNNING.set(false);
        if (prefs.getBoolean("running", false)) prefs.edit().putBoolean("running", false).apply();
    }

    static boolean isRunning() {
        return RUNNING.get();
    }

    JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("running", RUNNING.get());
            o.put("phase", prefs.getString("phase", "idle"));
            o.put("done", prefs.getInt("done", 0));
            o.put("total", prefs.getInt("total", 0));
            o.put("folder", prefs.getString("folder", ""));
            o.put("finishedAt", prefs.getLong("finishedAt", 0));
            o.put("added", prefs.getInt("added", 0));
            o.put("found", prefs.getInt("found", 0));
            o.put("resorted", prefs.getInt("resorted", 0));
            if (prefs.contains("error")) o.put("error", prefs.getString("error", ""));
        } catch (Exception ignored) {}
        return o;
    }
}
