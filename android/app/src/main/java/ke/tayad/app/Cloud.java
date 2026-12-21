package ke.tayad.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Talks to Supabase for the background sync, as the signed-in person (row-level security applies).
 * The sign-in is shared with the app: both read and write the same saved session, so neither logs the other out.
 */
final class Cloud {
    static final String PREFS = "tayad_sync";
    static final String AUTH = "tayad_auth";

    final Context ctx;
    final String url;
    final String key;
    final String storageKey;
    final String deviceId;

    private Cloud(Context ctx, String url, String key, String storageKey, String deviceId) {
        this.ctx = ctx;
        this.url = url;
        this.key = key;
        this.storageKey = storageKey;
        this.deviceId = deviceId;
    }

    /** Null until the app has signed in and told us where to sync. */
    static Cloud from(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String url = p.getString("url", null), key = p.getString("key", null), sk = p.getString("storageKey", null), dev = p.getString("deviceId", null);
        if (url == null || key == null || sk == null || dev == null) return null;
        if (ctx.getSharedPreferences(AUTH, Context.MODE_PRIVATE).getString(sk, null) == null) return null;
        return new Cloud(ctx, url, key, sk, dev);
    }

    private static final Object LOCK = new Object();

    String accessToken(boolean forceRefresh) throws IOException {
        synchronized (LOCK) {
            SharedPreferences auth = ctx.getSharedPreferences(AUTH, Context.MODE_PRIVATE);
            String raw = auth.getString(storageKey, null);
            if (raw == null) throw new IOException("Signed out");
            try {
                JSONObject s = new JSONObject(raw);
                long expiresAt = s.optLong("expires_at", 0);
                long now = System.currentTimeMillis() / 1000;
                if (!forceRefresh && expiresAt - now > 60) return s.getString("access_token");
                JSONObject body = new JSONObject().put("refresh_token", s.getString("refresh_token"));
                String res = http("POST", url + "/auth/v1/token?grant_type=refresh_token", body.toString(), null, null);
                JSONObject fresh = new JSONObject(res);
                if (!fresh.has("expires_at") && fresh.has("expires_in")) fresh.put("expires_at", now + fresh.getLong("expires_in"));
                // Keep the same shape the app saves, so it carries on with the new tokens.
                auth.edit().putString(storageKey, fresh.toString()).commit();
                return fresh.getString("access_token");
            } catch (JSONException e) {
                throw new IOException("Saved sign-in unreadable", e);
            }
        }
    }

    JSONArray get(String pathAndQuery) throws IOException {
        return array(call("GET", pathAndQuery, null, null));
    }

    JSONArray post(String pathAndQuery, String body, String prefer) throws IOException {
        return array(call("POST", pathAndQuery, body, prefer));
    }

    void patch(String pathAndQuery, String body) throws IOException {
        call("PATCH", pathAndQuery, body, "return=minimal");
    }

    void delete(String pathAndQuery) throws IOException {
        call("DELETE", pathAndQuery, null, "return=minimal");
    }

    private String call(String method, String pathAndQuery, String body, String prefer) throws IOException {
        String token = accessToken(false);
        try {
            return http(method, url + "/rest/v1/" + pathAndQuery, body, prefer, token);
        } catch (HttpError e) {
            if (e.status != 401) throw e;
            return http(method, url + "/rest/v1/" + pathAndQuery, body, prefer, accessToken(true));
        }
    }

    static final class HttpError extends IOException {
        final int status;
        HttpError(int status, String msg) {
            super("HTTP " + status + ": " + msg);
            this.status = status;
        }
    }

    private String http(String method, String fullUrl, String body, String prefer, String token) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(fullUrl).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        c.setRequestMethod(method);
        c.setRequestProperty("apikey", key);
        c.setRequestProperty("Authorization", "Bearer " + (token != null ? token : key));
        c.setRequestProperty("Accept", "application/json");
        if (prefer != null) c.setRequestProperty("Prefer", prefer);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = c.getOutputStream()) {
                o.write(body.getBytes(StandardCharsets.UTF_8));
            }
        }
        int status = c.getResponseCode();
        InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
        String text = "";
        if (in != null) {
            try (InputStream i = in) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = i.read(buf)) > 0) b.write(buf, 0, n);
                text = b.toString("UTF-8");
            }
        }
        c.disconnect();
        if (status >= 400) throw new HttpError(status, text.length() > 300 ? text.substring(0, 300) : text);
        return text;
    }

    private static JSONArray array(String text) throws IOException {
        if (text == null || text.trim().isEmpty()) return new JSONArray();
        try {
            return text.trim().startsWith("[") ? new JSONArray(text) : new JSONArray().put(new JSONObject(text));
        } catch (JSONException e) {
            throw new IOException("Unexpected reply", e);
        }
    }

    static String enc(String s) {
        try {
            return URLEncoder.encode(s, "UTF-8").replace("+", "%20");
        } catch (java.io.UnsupportedEncodingException e) {
            return s;
        }
    }
}
