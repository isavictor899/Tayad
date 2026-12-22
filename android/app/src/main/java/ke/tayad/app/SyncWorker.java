package ke.tayad.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.ForegroundInfo;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Looks through the notes folders and sorts new files, even when Tayad is closed.
 * Runs every 15 minutes (Android's shortest interval), when a folder is added, and when the app opens.
 * Everything is saved in small batches, so if Android stops it, the next run carries on where it left off.
 */
public class SyncWorker extends Worker {
    static final String NOW = "tayad-sync-now";
    static final String PERIODIC = "tayad-sync-periodic";
    private static final String CHANNEL = "sync";
    private static final int NOTIFICATION = 4242;
    private static final int BATCH = 40;

    public SyncWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    static void schedulePeriodic(Context ctx) {
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(SyncWorker.class, 15, TimeUnit.MINUTES).setConstraints(c).build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req);
    }

    static void runNow(Context ctx) {
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(SyncWorker.class)
            .setConstraints(c)
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP, req);
    }

    private static final class Stopped extends Exception {}

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        TayadWidget.refresh(ctx); // in case Android dropped the widget's own timer
        Cloud cloud = Cloud.from(ctx);
        if (cloud == null) return Result.success(); // not signed in yet
        SyncStatus st = new SyncStatus(ctx);
        if (!st.tryStart()) return Result.success(); // another run is already at it
        try {
            int[] counts = run(ctx, cloud, st);
            st.finish(null, counts[0], counts[1], counts[2]);
            return Result.success();
        } catch (Stopped s) {
            st.finish("Paused; it will carry on shortly.", 0, 0, 0);
            return Result.retry();
        } catch (Exception e) {
            st.finish(e.getMessage() == null ? e.toString() : e.getMessage(), 0, 0, 0);
            return getRunAttemptCount() < 3 ? Result.retry() : Result.success();
        } finally {
            st.release();
            ((NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NOTIFICATION);
        }
    }

    /** This run is reading the whole storage. */
    private boolean storage;

    private void checkStopped() throws Stopped {
        // Phone storage turned off half-way: drop what was found there and start over without it.
        if (isStopped() || (storage && !PhoneStorage.on(getApplicationContext()))) throw new Stopped();
    }

    private int[] run(Context ctx, Cloud cloud, SyncStatus st) throws Exception {
        List<Uri> folders = NotesIndex.folders(ctx);
        List<Uri> picked = NotesIndex.pickedFiles(ctx);
        storage = PhoneStorage.on(ctx);
        // Nothing to read. After the last folder is removed, one more run forgets the files that were in it.
        if (folders.isEmpty() && picked.isEmpty() && !storage && NotesIndex.loadCache(ctx).length() == 0) return new int[] { 0, 0, 0 };
        showProgress(ctx, "Looking through your notes…", 0, 0);

        // 1. Every file in every folder.
        List<NotesIndex.Entry> entries = new ArrayList<>();
        boolean allListed = true;
        for (Uri f : folders) {
            List<NotesIndex.Entry> got = NotesIndex.list(ctx, f, (name, n) -> st.progress("listing", entries.size() + n, 0, name));
            if (got.isEmpty()) allListed = false;
            entries.addAll(got);
            checkStopped();
        }
        for (Uri f : picked) {
            NotesIndex.Entry e = NotesIndex.picked(ctx, f);
            if (e != null) entries.add(e);
        }
        if (storage) {
            List<NotesIndex.Entry> got = new ArrayList<>();
            boolean complete = PhoneStorage.list(ctx, NotesIndex.MAX_FILES, got, (name, n) -> st.progress("listing", entries.size() + n, 0, name));
            if (got.isEmpty() || !complete) allListed = false;
            entries.addAll(got);
            checkStopped();
        }

        // 2. Recognise each file by its contents (cached, so only new or changed files are read).
        JSONObject old = NotesIndex.loadCache(ctx);
        JSONObject cache = new JSONObject();
        int i = 0, fresh = 0;
        for (NotesIndex.Entry e : entries) {
            i++;
            JSONObject c = old.optJSONObject(e.uri);
            if (c != null && c.optLong("size") == e.size && c.optLong("modified") == e.modified) e.fp = c.optString("fp");
            else {
                try {
                    e.fp = NotesIndex.fingerprint(ctx.getContentResolver(), Uri.parse(e.uri), e.size);
                } catch (Exception unreadable) {
                    continue;
                }
                if (++fresh % 50 == 0) {
                    NotesIndex.saveCache(ctx, merge(old, cache));
                    checkStopped();
                }
            }
            cache.put(e.uri, new JSONObject().put("size", e.size).put("modified", e.modified).put("fp", e.fp).put("path", e.path));
            if (i % 25 == 0) {
                st.progress("reading", i, entries.size(), null);
                showProgress(ctx, "Recognising files", i, entries.size());
            }
        }
        Map<String, List<NotesIndex.Entry>> byFp = new LinkedHashMap<>();
        for (NotesIndex.Entry e : entries) if (e.fp != null && !e.fp.isEmpty()) byFp.computeIfAbsent(e.fp, k -> new ArrayList<>()).add(e);
        // A file in a folder you chose is also met in the whole storage: the folder decides, so nothing moves shelf.
        for (List<NotesIndex.Entry> same : byFp.values()) {
            boolean inFolder = false;
            for (NotesIndex.Entry e : same) inFolder |= !e.picked && !PhoneStorage.ID.equals(e.folderUri);
            if (!inFolder) continue;
            for (Iterator<NotesIndex.Entry> it = same.iterator(); it.hasNext(); ) {
                NotesIndex.Entry e = it.next();
                if (!PhoneStorage.ID.equals(e.folderUri)) continue;
                cache.getJSONObject(e.uri).put("twin", true);
                it.remove();
            }
        }
        NotesIndex.saveCache(ctx, cache);

        // 3. What the library already has.
        Map<String, JSONObject> known = new HashMap<>();
        for (int off = 0; ; off += 1000) {
            JSONArray page = cloud.get("tayad_files?select=id,fingerprint,user_filed,reason,section,unit,clinical,kind,pages&order=created_at&limit=1000&offset=" + off);
            for (int k = 0; k < page.length(); k++) known.put(page.getJSONObject(k).getString("fingerprint"), page.getJSONObject(k));
            if (page.length() < 1000) break;
        }
        checkStopped();

        // 4. Sort and save new files, a batch at a time.
        List<String> newFps = new ArrayList<>();
        for (String fp : byFp.keySet()) if (!known.containsKey(fp)) newFps.add(fp);
        Map<String, String> idByFp = new HashMap<>();
        for (Map.Entry<String, JSONObject> k : known.entrySet()) idByFp.put(k.getKey(), k.getValue().getString("id"));
        int added = 0;
        for (int b = 0; b < newFps.size(); b += BATCH) {
            List<String> chunk = newFps.subList(b, Math.min(b + BATCH, newFps.size()));
            JSONArray rows = new JSONArray();
            for (String fp : chunk) {
                NotesIndex.Entry e = deepest(byFp.get(fp));
                Sorter.Result r = sort(byFp.get(fp), e, 0);
                String ext = e.name.contains(".") ? e.name.substring(e.name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
                rows.put(new JSONObject()
                    .put("fingerprint", fp).put("title", Sorter.cleanTitle(e.name)).put("file_name", e.name).put("ext", ext).put("size", e.size)
                    .put("section", r.section).put("unit", r.unit == null ? JSONObject.NULL : r.unit).put("clinical", r.clinical == null ? JSONObject.NULL : r.clinical)
                    .put("kind", r.kind).put("confidence", r.confidence).put("reason", r.reason).put("user_filed", false));
            }
            JSONArray inserted = cloud.post("tayad_files?on_conflict=user_id,fingerprint", rows.toString(), "resolution=ignore-duplicates,return=representation");
            for (int k = 0; k < inserted.length(); k++) idByFp.put(inserted.getJSONObject(k).getString("fingerprint"), inserted.getJSONObject(k).getString("id"));
            added += inserted.length();
            // Added a moment ago by another device: look their ids up.
            List<String> missing = new ArrayList<>();
            for (String fp : chunk) if (!idByFp.containsKey(fp)) missing.add(fp);
            if (!missing.isEmpty()) {
                JSONArray got = cloud.get("tayad_files?select=id,fingerprint&fingerprint=in.(" + String.join(",", missing) + ")");
                for (int k = 0; k < got.length(); k++) idByFp.put(got.getJSONObject(k).getString("fingerprint"), got.getJSONObject(k).getString("id"));
            }
            saveCopies(cloud, chunk, byFp, idByFp);
            int done = Math.min(b + BATCH, newFps.size());
            st.progress("sorting", done, newFps.size(), null);
            showProgress(ctx, "Sorting new files", done, newFps.size());
            checkStopped();
        }

        // 5. Files sorted before the rules improved (e.g. Radiology added) move to their better shelf.
        //    Never anything you filed yourself, or anything sorted from its first page.
        int resorted = 0;
        for (Map.Entry<String, List<NotesIndex.Entry>> en : byFp.entrySet()) {
            JSONObject k = known.get(en.getKey());
            if (k == null || k.optBoolean("user_filed") || k.optString("reason", "").startsWith("First page")) continue;
            NotesIndex.Entry e = deepest(en.getValue());
            Sorter.Result r = sort(en.getValue(), e, k.optInt("pages", 0));
            if (same(k, "section", r.section) && same(k, "unit", r.unit) && same(k, "clinical", r.clinical) && same(k, "kind", r.kind)) continue;
            JSONObject patch = new JSONObject().put("section", r.section).put("unit", r.unit == null ? JSONObject.NULL : r.unit)
                .put("clinical", r.clinical == null ? JSONObject.NULL : r.clinical).put("kind", r.kind).put("confidence", r.confidence)
                .put("reason", r.reason).put("updated_at", iso(new Date()));
            cloud.patch("tayad_files?id=eq." + k.getString("id") + "&user_filed=eq.false", patch.toString());
            resorted++;
        }
        checkStopped();

        // 6. Which files this phone has, and where.
        List<String> knownHere = new ArrayList<>();
        for (String fp : byFp.keySet()) if (known.containsKey(fp)) knownHere.add(fp);
        for (int b = 0; b < knownHere.size(); b += 400) {
            saveCopies(cloud, knownHere.subList(b, Math.min(b + 400, knownHere.size())), byFp, idByFp);
            checkStopped();
        }

        // 7. Forget copies that are gone (only after every folder was read in full).
        if (allListed) {
            Set<String> here = new HashSet<>();
            for (Map.Entry<String, List<NotesIndex.Entry>> en : byFp.entrySet()) {
                String id = idByFp.get(en.getKey());
                if (id != null) for (NotesIndex.Entry e : en.getValue()) here.add(id + "|" + e.path);
            }
            for (int off = 0; ; off += 1000) {
                JSONArray page = cloud.get("tayad_file_copies?select=file_id,path&device_id=eq." + cloud.deviceId + "&order=file_id&limit=1000&offset=" + off);
                List<String[]> gone = new ArrayList<>();
                for (int k = 0; k < page.length(); k++) {
                    JSONObject c = page.getJSONObject(k);
                    if (!here.contains(c.getString("file_id") + "|" + c.getString("path"))) gone.add(new String[] { c.getString("file_id"), c.getString("path") });
                }
                for (String[] g : gone) cloud.delete("tayad_file_copies?device_id=eq." + cloud.deviceId + "&file_id=eq." + g[0] + "&path=eq." + Cloud.enc(g[1]));
                if (page.length() < 1000) break;
                off -= gone.size();
            }
        }

        cloud.patch("tayad_devices?id=eq." + cloud.deviceId, new JSONObject().put("last_seen", iso(new Date())).toString());
        return new int[] { added, byFp.size(), resorted };
    }

    private static JSONObject merge(JSONObject old, JSONObject fresh) throws org.json.JSONException {
        JSONObject out = new JSONObject(old.toString());
        for (Iterator<String> it = fresh.keys(); it.hasNext(); ) {
            String k = it.next();
            out.put(k, fresh.get(k));
        }
        return out;
    }

    private static boolean same(JSONObject row, String key, String value) {
        Object v = row.opt(key);
        String s = v == null || v == JSONObject.NULL ? null : v.toString();
        return s == null ? value == null : s.equals(value);
    }

    /** The copy in the most telling folder: the deepest path, like the app does. */
    private static NotesIndex.Entry deepest(List<NotesIndex.Entry> list) {
        NotesIndex.Entry best = list.get(0);
        for (NotesIndex.Entry e : list) if (e.path.split("/").length > best.path.split("/").length) best = e;
        return best;
    }

    /** Where a file goes. One you added yourself is never kept off the shelves: at worst it waits in To sort. */
    private static Sorter.Result sort(List<NotesIndex.Entry> copies, NotesIndex.Entry e, int pages) {
        Sorter.Result r = Sorter.sort(relPath(e), e.size, null, pages);
        boolean picked = false;
        for (NotesIndex.Entry c : copies) picked |= c.picked;
        if (picked && "skip".equals(r.section)) {
            r.section = "notes";
            r.confidence = 0;
            r.reason = "Added by you";
        }
        return r;
    }

    /** Path inside the picked folder (without the folder's own name), as the sorter expects. */
    private static String relPath(NotesIndex.Entry e) {
        int slash = e.path.indexOf('/');
        String rel = slash >= 0 ? e.path.substring(slash + 1) : "";
        return rel.isEmpty() ? e.name : rel;
    }

    private static void saveCopies(Cloud cloud, List<String> fps, Map<String, List<NotesIndex.Entry>> byFp, Map<String, String> idByFp) throws Exception {
        JSONArray rows = new JSONArray();
        String now = iso(new Date());
        for (String fp : fps) {
            String id = idByFp.get(fp);
            if (id == null) continue;
            // The same file picked twice has one path: Postgres refuses a row that comes twice in one go.
            Set<String> paths = new HashSet<>();
            for (NotesIndex.Entry e : byFp.get(fp)) if (paths.add(e.path)) rows.put(new JSONObject().put("file_id", id).put("device_id", cloud.deviceId).put("path", e.path).put("seen_at", now));
        }
        if (rows.length() > 0) cloud.post("tayad_file_copies?on_conflict=file_id,device_id,path", rows.toString(), "resolution=merge-duplicates,return=minimal");
    }

    private static String iso(Date d) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(d);
    }

    // ---- the "Sorting your notes" notification ----

    private ForegroundInfo info(Context ctx, String text, int done, int total) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Sorting your notes", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while Tayad looks through your folders");
            nm.createNotificationChannel(ch);
        }
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("Tayad")
            .setContentText(total > 0 ? text + " · " + done + " of " + total : text)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setSilent(true)
            .setProgress(total, done, total == 0);
        if (pi != null) b.setContentIntent(pi);
        if (Build.VERSION.SDK_INT >= 29) return new ForegroundInfo(NOTIFICATION, b.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        return new ForegroundInfo(NOTIFICATION, b.build());
    }

    @NonNull
    @Override
    public ForegroundInfo getForegroundInfo() {
        return info(getApplicationContext(), "Sorting your notes…", 0, 0);
    }

    private void showProgress(Context ctx, String text, int done, int total) {
        try {
            setForegroundAsync(info(ctx, text, done, total));
        } catch (Throwable notAllowed) {
            // Android may refuse a foreground notice when started from the background; the work still runs.
        }
    }
}
