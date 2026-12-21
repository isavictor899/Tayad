package ke.tayad.app;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayDeque;

/**
 * Lets Tayad read the notes folders the person picks, in place, without copying them.
 * Folders are remembered across restarts with Android's persistable read permission.
 * Read only: nothing here writes, moves or deletes the person's files.
 */
@CapacitorPlugin(name = "TayadFiles")
public class TayadFilesPlugin extends Plugin {

    private static final int MAX_FILES = 20000;
    private static final int MAX_CHUNK = 8 * 1024 * 1024;

    /** Opens Android's folder picker. Returns { uri, name }. */
    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "folderPicked");
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            call.reject("cancelled", "CANCELLED");
            return;
        }
        Uri tree = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException e) {
            call.reject("Android did not let Tayad keep access to that folder", e);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("uri", tree.toString());
        ret.put("name", displayName(DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))));
        call.resolve(ret);
    }

    /** Folders Tayad still has access to. */
    @PluginMethod
    public void listFolders(PluginCall call) {
        JSArray out = new JSArray();
        for (UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
            if (!p.isReadPermission()) continue;
            Uri tree = p.getUri();
            JSObject o = new JSObject();
            o.put("uri", tree.toString());
            try {
                o.put("name", displayName(DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))));
            } catch (Exception e) {
                o.put("name", tree.getLastPathSegment());
            }
            out.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("folders", out);
        call.resolve(ret);
    }

    @PluginMethod
    public void forgetFolder(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null) {
            call.reject("uri missing");
            return;
        }
        try {
            getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {}
        call.resolve();
    }

    /** Every file under a folder: [{ uri, path, name, size, modified, mime }]. Runs off the main thread. */
    @PluginMethod
    public void listFiles(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri missing");
            return;
        }
        execute(() -> {
            try {
                Uri tree = Uri.parse(uriStr);
                ContentResolver cr = getContext().getContentResolver();
                JSArray files = new JSArray();
                ArrayDeque<String[]> queue = new ArrayDeque<>(); // { documentId, relativePath }
                queue.add(new String[] { DocumentsContract.getTreeDocumentId(tree), "" });
                String[] cols = {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                };
                int count = 0;
                while (!queue.isEmpty() && count < MAX_FILES) {
                    String[] dir = queue.poll();
                    Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]);
                    try (Cursor c = cr.query(children, cols, null, null, null)) {
                        if (c == null) continue;
                        while (c.moveToNext()) {
                            String id = c.getString(0);
                            String name = c.getString(1);
                            String mime = c.getString(2);
                            String path = dir[1].isEmpty() ? name : dir[1] + "/" + name;
                            if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                                if (!name.startsWith(".")) queue.add(new String[] { id, path });
                                continue;
                            }
                            JSObject f = new JSObject();
                            f.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                            f.put("path", path);
                            f.put("name", name);
                            f.put("size", c.isNull(3) ? 0 : c.getLong(3));
                            f.put("modified", c.isNull(4) ? 0 : c.getLong(4));
                            f.put("mime", mime);
                            files.put(f);
                            if (++count >= MAX_FILES) break;
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("files", files);
                call.resolve(ret);
            } catch (SecurityException e) {
                call.reject("Tayad no longer has access to this folder. Add it again.", "NO_ACCESS", e);
            } catch (Exception e) {
                call.reject("Could not list the folder: " + e.getMessage(), e);
            }
        });
    }

    /** Reads part of a file: { data (base64), bytesRead, size }. */
    @PluginMethod
    public void read(PluginCall call) {
        String uriStr = call.getString("uri");
        long offset = call.getLong("offset", 0L);
        int length = Math.min(call.getInt("length", MAX_CHUNK), MAX_CHUNK);
        if (uriStr == null) {
            call.reject("uri missing");
            return;
        }
        execute(() -> {
            Uri uri = Uri.parse(uriStr);
            try (ParcelFileDescriptor pfd = getContext().getContentResolver().openFileDescriptor(uri, "r")) {
                if (pfd == null) throw new IOException("File not found");
                long size = pfd.getStatSize();
                byte[] out;
                try (FileInputStream in = new FileInputStream(pfd.getFileDescriptor()); FileChannel ch = in.getChannel()) {
                    long want = Math.max(0, Math.min(length, (size >= 0 ? size : Long.MAX_VALUE) - offset));
                    ByteBuffer buf = ByteBuffer.allocate((int) want);
                    ch.position(offset);
                    while (buf.hasRemaining()) {
                        if (ch.read(buf) < 0) break;
                    }
                    out = new byte[buf.position()];
                    buf.flip();
                    buf.get(out);
                } catch (IOException seekFailed) {
                    // Some providers give a stream that cannot seek: skip forward instead.
                    try (InputStream is = getContext().getContentResolver().openInputStream(uri)) {
                        if (is == null) throw new IOException("File not found");
                        long skipped = 0;
                        while (skipped < offset) {
                            long s = is.skip(offset - skipped);
                            if (s <= 0) break;
                            skipped += s;
                        }
                        byte[] tmp = new byte[length];
                        int total = 0;
                        int n;
                        while (total < length && (n = is.read(tmp, total, length - total)) > 0) total += n;
                        out = java.util.Arrays.copyOf(tmp, total);
                    }
                }
                JSObject ret = new JSObject();
                ret.put("data", Base64.encodeToString(out, Base64.NO_WRAP));
                ret.put("bytesRead", out.length);
                ret.put("size", size);
                call.resolve(ret);
            } catch (SecurityException e) {
                call.reject("Tayad no longer has access to this file's folder.", "NO_ACCESS", e);
            } catch (Exception e) {
                call.reject("Could not read the file: " + e.getMessage(), "NOT_FOUND", e);
            }
        });
    }

    /** Opens a file in another app (for old .ppt/.doc files Tayad can't show). */
    @PluginMethod
    public void openWith(PluginCall call) {
        String uriStr = call.getString("uri");
        String mime = call.getString("mime", "*/*");
        if (uriStr == null) {
            call.reject("uri missing");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(Uri.parse(uriStr), mime);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(Intent.createChooser(intent, "Open with"));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone can open this file.", "NO_APP");
        }
    }

    private String displayName(Uri doc) {
        try (Cursor c = getContext().getContentResolver().query(doc, new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        return doc.getLastPathSegment();
    }
}
