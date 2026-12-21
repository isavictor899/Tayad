package ke.tayad.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Lists the picked notes folders and recognises each file by its contents. Read only. */
final class NotesIndex {
    static final int EDGE = 256 * 1024;
    private static final int MAX_FILES = 30000;
    private static final Pattern SKIP = Pattern.compile("(^~\\$|^~wrl|^\\.|desktop\\.ini$|thumbs\\.db$|\\.tmp$|\\.lnk$)", Pattern.CASE_INSENSITIVE);
    private static final String CACHE_FILE = "tayad-index.json";

    static final class Entry {
        String folderUri;
        String uri;
        String path; // starts with the folder's own name
        String name;
        long size;
        long modified;
        String fp;
    }

    interface Progress {
        void listed(String folder, int count);
    }

    static List<Uri> folders(Context ctx) {
        List<Uri> out = new ArrayList<>();
        for (UriPermission p : ctx.getContentResolver().getPersistedUriPermissions()) if (p.isReadPermission()) out.add(p.getUri());
        return out;
    }

    static String folderName(Context ctx, Uri tree) {
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor c = ctx.getContentResolver().query(doc, new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        return doc.getLastPathSegment();
    }

    static List<Entry> list(Context ctx, Uri tree, Progress progress) {
        ContentResolver cr = ctx.getContentResolver();
        String folder = folderName(ctx, tree);
        List<Entry> out = new ArrayList<>();
        ArrayDeque<String[]> queue = new ArrayDeque<>();
        queue.add(new String[] { DocumentsContract.getTreeDocumentId(tree), folder });
        String[] cols = {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        };
        while (!queue.isEmpty() && out.size() < MAX_FILES) {
            String[] dir = queue.poll();
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]);
            try (Cursor c = cr.query(children, cols, null, null, null)) {
                if (c == null) continue;
                while (c.moveToNext()) {
                    String name = c.getString(1);
                    if (name == null) continue;
                    String path = dir[1] + "/" + name;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2))) {
                        if (!name.startsWith(".")) queue.add(new String[] { c.getString(0), path });
                        continue;
                    }
                    long size = c.isNull(3) ? 0 : c.getLong(3);
                    if (size <= 0 || SKIP.matcher(name).find()) continue;
                    Entry e = new Entry();
                    e.folderUri = tree.toString();
                    e.uri = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)).toString();
                    e.path = path;
                    e.name = name;
                    e.size = size;
                    e.modified = c.isNull(4) ? 0 : c.getLong(4);
                    out.add(e);
                    if (progress != null && out.size() % 50 == 0) progress.listed(folder, out.size());
                }
            } catch (Exception ignored) {
                // A folder Android won't open: skip it, keep the rest.
            }
        }
        if (progress != null) progress.listed(folder, out.size());
        return out;
    }

    /**
     * Same recipe as src/lib/files/fingerprint.ts, so phone and laptop agree:
     * SHA-256 of "size:" + first 256 KB + last 256 KB (only when the file is over 512 KB), first 16 bytes in hex.
     */
    static String fingerprint(ContentResolver cr, Uri uri, long size) throws IOException {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update((size + ":").getBytes(StandardCharsets.UTF_8));
            md.update(read(cr, uri, 0, (int) Math.min(EDGE, size)));
            if (size > EDGE * 2L) md.update(read(cr, uri, size - EDGE, EDGE));
            byte[] d = md.digest();
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 16; i++) sb.append(String.format("%02x", d[i] & 0xff));
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    static byte[] read(ContentResolver cr, Uri uri, long offset, int length) throws IOException {
        try (ParcelFileDescriptor pfd = cr.openFileDescriptor(uri, "r")) {
            if (pfd == null) throw new IOException("File not found");
            try (FileInputStream in = new FileInputStream(pfd.getFileDescriptor()); FileChannel ch = in.getChannel()) {
                ByteBuffer buf = ByteBuffer.allocate(length);
                ch.position(offset);
                while (buf.hasRemaining()) if (ch.read(buf) < 0) break;
                byte[] out = new byte[buf.position()];
                buf.flip();
                buf.get(out);
                return out;
            } catch (IOException seekFailed) {
                try (InputStream is = cr.openInputStream(uri)) {
                    if (is == null) throw new IOException("File not found");
                    long skipped = 0;
                    while (skipped < offset) {
                        long s = is.skip(offset - skipped);
                        if (s <= 0) break;
                        skipped += s;
                    }
                    byte[] tmp = new byte[length];
                    int total = 0, n;
                    while (total < length && (n = is.read(tmp, total, length - total)) > 0) total += n;
                    return java.util.Arrays.copyOf(tmp, total);
                }
            }
        }
    }

    // Fingerprints already worked out, keyed by file uri: { size, modified, fp, path }.
    static synchronized JSONObject loadCache(Context ctx) {
        File f = new File(ctx.getFilesDir(), CACHE_FILE);
        if (!f.exists()) return new JSONObject();
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int off = 0, n;
            while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            return new JSONObject(new String(b, 0, off, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static synchronized void saveCache(Context ctx, JSONObject cache) {
        File tmp = new File(ctx.getFilesDir(), CACHE_FILE + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(cache.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            return;
        }
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(new File(ctx.getFilesDir(), CACHE_FILE));
    }

    private NotesIndex() {}
}
