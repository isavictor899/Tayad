package ke.tayad.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * The phone's whole storage (and memory card), once the person has turned it on and Android's
 * "All files access" is given. Folders picked one by one can't cover it: Android won't let anyone
 * pick Downloads or the top of the storage. Only documents are looked at, and only read.
 */
final class PhoneStorage {
    /** Stands for the whole storage wherever a folder has a uri. */
    static final String ID = "tayad:storage";
    static final String NAME = "Phone storage";
    private static final String ON = "phoneStorage";
    private static final Set<String> DOCUMENTS = new HashSet<>(Arrays.asList("pdf", "doc", "docx", "ppt", "pptx"));

    static boolean permitted(Context ctx) {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return ctx.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    /** Turned on in Tayad and still allowed by Android. */
    static boolean on(Context ctx) {
        return ctx.getSharedPreferences(Cloud.PREFS, Context.MODE_PRIVATE).getBoolean(ON, false) && permitted(ctx);
    }

    static void turn(Context ctx, boolean on) {
        ctx.getSharedPreferences(Cloud.PREFS, Context.MODE_PRIVATE).edit().putBoolean(ON, on).commit();
    }

    /** The phone's own storage first, then any memory card. */
    private static List<File> roots(Context ctx) {
        List<File> out = new ArrayList<>();
        out.add(Environment.getExternalStorageDirectory());
        // Android names a folder for Tayad on each one, like /storage/1234-ABCD/Android/data/…: the card is what comes before.
        for (File own : ctx.getExternalFilesDirs(null)) {
            int at = own == null ? -1 : own.getPath().indexOf("/Android/data/");
            if (at <= 0) continue;
            File root = new File(own.getPath().substring(0, at));
            if (!out.contains(root)) out.add(root);
        }
        return out;
    }

    /** Adds every document to `out`. False if some may be missing: storage that wouldn't open, or more than `max`. */
    static boolean list(Context ctx, int max, List<NotesIndex.Entry> out, NotesIndex.Progress progress) {
        boolean complete = true;
        List<File> roots = roots(ctx);
        for (int r = 0; r < roots.size(); r++) {
            ArrayDeque<Object[]> queue = new ArrayDeque<>(); // { folder, path shown in Tayad, levels down }
            queue.add(new Object[] { roots.get(r), r == 0 ? NAME : "Memory card", 0 });
            while (!queue.isEmpty() && out.size() < max) {
                Object[] at = queue.poll();
                File[] inside = ((File) at[0]).listFiles();
                int level = (Integer) at[2];
                if (inside == null) {
                    if (level == 0) complete = false;
                    continue; // a folder Android keeps closed
                }
                for (File f : inside) {
                    String name = f.getName();
                    if (name.startsWith(".")) continue;
                    if (f.isDirectory()) {
                        // Other apps' working files. Android/media stays in: WhatsApp keeps received documents there.
                        boolean appData = level == 1 && "Android".equals(((File) at[0]).getName()) && !"media".equals(name);
                        if (!appData) queue.add(new Object[] { f, at[1] + "/" + name, level + 1 });
                        continue;
                    }
                    if (!isDocument(name) || f.length() <= 0 || NotesIndex.SKIP.matcher(name).find()) continue;
                    NotesIndex.Entry e = new NotesIndex.Entry();
                    e.folderUri = ID;
                    e.uri = Uri.fromFile(f).toString();
                    e.path = at[1] + "/" + name;
                    e.name = name;
                    e.size = f.length();
                    e.modified = f.lastModified();
                    out.add(e);
                    if (progress != null && out.size() % 50 == 0) progress.listed(NAME, out.size());
                    if (out.size() >= max) break;
                }
            }
        }
        if (progress != null) progress.listed(NAME, out.size());
        return complete && out.size() < max;
    }

    /** The document a file: address points to, or null when it isn't one Tayad may show. */
    static File file(Context ctx, String uri) {
        Uri u = Uri.parse(uri);
        if (!"file".equals(u.getScheme()) || u.getPath() == null || !on(ctx)) return null;
        try {
            File f = new File(u.getPath()).getCanonicalFile();
            if (!isDocument(f.getName())) return null;
            for (File root : roots(ctx)) if (f.getPath().startsWith(root.getCanonicalPath() + "/")) return f;
        } catch (IOException ignored) {}
        return null;
    }

    static String mime(String name) {
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext(name));
    }

    private static boolean isDocument(String name) {
        return DOCUMENTS.contains(ext(name));
    }

    private static String ext(String name) {
        return name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    }

    private PhoneStorage() {}
}
