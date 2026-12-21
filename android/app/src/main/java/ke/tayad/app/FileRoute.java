package ke.tayad.app;

import android.content.Context;
import android.content.UriPermission;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Streams a file from a picked notes folder straight into the app's viewer:
 * https://localhost/_tayad_file_?u=<content uri>. Supports "Range" so a 300 MB textbook only sends
 * the pages being read. Only files inside folders the person picked are served, and only to the app itself.
 */
final class FileRoute {
    static final String PATH = "/_tayad_file_";
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");

    static WebResourceResponse serve(Context ctx, WebResourceRequest req) {
        String u = req.getUrl().getQueryParameter("u");
        if (u == null || !allowed(ctx, u)) return error(403, "Forbidden");
        ParcelFileDescriptor pfd;
        try {
            pfd = ctx.getContentResolver().openFileDescriptor(Uri.parse(u), "r");
            if (pfd == null) return error(404, "Not found");
        } catch (Exception e) {
            return error(404, "Not found");
        }
        long size = pfd.getStatSize();
        String mime = ctx.getContentResolver().getType(Uri.parse(u));
        if (mime == null) mime = "application/octet-stream";

        long start = 0, end = size - 1;
        boolean partial = false;
        String range = header(req, "Range");
        if (range != null && size > 0) {
            Matcher m = RANGE.matcher(range.trim());
            if (m.matches()) {
                partial = true;
                if (!m.group(1).isEmpty()) start = Long.parseLong(m.group(1));
                if (!m.group(2).isEmpty()) end = Math.min(Long.parseLong(m.group(2)), size - 1);
                if (m.group(1).isEmpty() && !m.group(2).isEmpty()) {
                    start = Math.max(0, size - Long.parseLong(m.group(2)));
                    end = size - 1;
                }
                if (start > end || start >= size) {
                    closeQuietly(pfd);
                    Map<String, String> h = baseHeaders();
                    h.put("Content-Range", "bytes */" + size);
                    return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                }
            }
        }
        long length = size < 0 ? -1 : end - start + 1;
        InputStream body;
        try {
            FileInputStream in = new ParcelFileDescriptor.AutoCloseInputStream(pfd);
            if (start > 0) in.getChannel().position(start);
            body = length >= 0 ? new Bounded(in, length) : in;
        } catch (IOException e) {
            closeQuietly(pfd);
            return error(500, "Could not read");
        }
        Map<String, String> h = baseHeaders();
        h.put("Accept-Ranges", "bytes");
        if (length >= 0) h.put("Content-Length", String.valueOf(length));
        if (partial) h.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
        return new WebResourceResponse(mime, null, partial ? 206 : 200, partial ? "Partial Content" : "OK", h, body);
    }

    /** Only files inside a folder the person picked (Android keeps that list for us). */
    private static boolean allowed(Context ctx, String uri) {
        for (UriPermission p : ctx.getContentResolver().getPersistedUriPermissions()) {
            if (p.isReadPermission() && uri.startsWith(p.getUri().toString() + "/document/")) return true;
        }
        return false;
    }

    private static String header(WebResourceRequest req, String name) {
        for (Map.Entry<String, String> e : req.getRequestHeaders().entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }

    private static Map<String, String> baseHeaders() {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return h;
    }

    private static WebResourceResponse error(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, baseHeaders(), new ByteArrayInputStream(reason.getBytes()));
    }

    private static void closeQuietly(ParcelFileDescriptor pfd) {
        try {
            pfd.close();
        } catch (IOException ignored) {}
    }

    /** Reads at most `left` bytes, then reports the end. */
    private static final class Bounded extends InputStream {
        private final InputStream in;
        private long left;

        Bounded(InputStream in, long left) {
            this.in = in;
            this.left = left;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int b = in.read();
            if (b >= 0) left--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(in.available(), left);
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }

    private FileRoute() {}
}
