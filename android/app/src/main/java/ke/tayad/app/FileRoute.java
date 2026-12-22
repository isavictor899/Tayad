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

/**
 * Streams a file from a picked notes folder straight into the app's viewer:
 * https://localhost/_tayad_file_?u=<content uri>. Add &from=<byte>&to=<byte> (to is not included) for
 * one part, so a 300 MB textbook only sends the pages being read. The part is asked for in the address
 * and not with a "Range" header on purpose: Android's WebView also applies that header itself, to the
 * stream returned here, so the start would be skipped twice.
 * Only files the person picked, or inside folders or storage they opened to Tayad, are served, and only to the app itself.
 */
final class FileRoute {
    static final String PATH = "/_tayad_file_";

    static WebResourceResponse serve(Context ctx, WebResourceRequest req) {
        String u = req.getUrl().getQueryParameter("u");
        if (u == null || !allowed(ctx, u)) return error(403, "Forbidden");
        long from, to;
        try {
            from = number(req, "from", 0);
            to = number(req, "to", Long.MAX_VALUE);
        } catch (NumberFormatException e) {
            return error(400, "Bad request");
        }
        if (from < 0 || to < from) return error(400, "Bad request");
        ParcelFileDescriptor pfd;
        try {
            pfd = ctx.getContentResolver().openFileDescriptor(Uri.parse(u), "r");
            if (pfd == null) return error(404, "Not found");
        } catch (Exception e) {
            return error(404, "Not found");
        }
        long size = pfd.getStatSize();
        String mime = u.startsWith("file:") ? PhoneStorage.mime(u) : ctx.getContentResolver().getType(Uri.parse(u));
        if (mime == null) mime = "application/octet-stream";

        long end = size >= 0 ? Math.min(to, size) : to;
        long length = end == Long.MAX_VALUE ? -1 : Math.max(0, end - from);
        InputStream body;
        try {
            FileInputStream in = new ParcelFileDescriptor.AutoCloseInputStream(pfd);
            if (from > 0) in.getChannel().position(from);
            body = length >= 0 ? new Bounded(in, length) : in;
        } catch (IOException e) {
            closeQuietly(pfd);
            return error(500, "Could not read");
        }
        Map<String, String> h = baseHeaders();
        if (size >= 0) h.put("Content-Length", String.valueOf(length));
        return new WebResourceResponse(mime, null, 200, "OK", h, body);
    }

    /** Only what the person picked (Android keeps that list for us), or documents in the storage once that's on. */
    private static boolean allowed(Context ctx, String uri) {
        for (UriPermission p : ctx.getContentResolver().getPersistedUriPermissions()) {
            if (p.isReadPermission() && (uri.equals(p.getUri().toString()) || uri.startsWith(p.getUri().toString() + "/document/"))) return true;
        }
        return PhoneStorage.file(ctx, uri) != null;
    }

    private static long number(WebResourceRequest req, String name, long otherwise) {
        String v = req.getUrl().getQueryParameter(name);
        return v == null ? otherwise : Long.parseLong(v);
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
