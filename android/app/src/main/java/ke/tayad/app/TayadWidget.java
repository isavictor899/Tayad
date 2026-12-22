package ke.tayad.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The home screen widget: your next class, the file you were reading, and a nudge when a rotation is left behind.
 * The app saves what to show (src/lib/widget.ts); this draws it, and redraws when a class starts or ends.
 */
public class TayadWidget extends AppWidgetProvider {
    private static final String PREFS = "tayad-widget";
    private static final String TICK = "ke.tayad.app.WIDGET_TICK";
    private static final long INEXACT_WINDOW = 10 * 60_000L;
    /** Below this height (dp) there's room for one line of title and no details. */
    private static final int ROOMY = 150;

    // ---- what the app tells us ----

    static void save(Context ctx, String part, String value) {
        prefs(ctx).edit().putString(part, value).apply();
        refresh(ctx);
    }

    static void clear(Context ctx) {
        prefs(ctx).edit().clear().apply();
        refresh(ctx);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject part(Context ctx, String name) {
        try {
            return new JSONObject(prefs(ctx).getString(name, ""));
        } catch (JSONException nothingYet) {
            return null;
        }
    }

    // ---- when to draw ----

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (TICK.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) refresh(ctx);
        else super.onReceive(ctx, intent);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        refresh(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager manager, int id, Bundle options) {
        refresh(ctx);
    }

    @Override
    public void onDisabled(Context ctx) {
        ctx.getSystemService(AlarmManager.class).cancel(tick(ctx));
    }

    /** Redraws every Tayad widget on the home screen. Does nothing if there are none. */
    static void refresh(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, TayadWidget.class));
        if (ids.length == 0) return;
        LocalDateTime now = LocalDateTime.now();
        for (int id : ids) {
            RemoteViews views;
            if (Build.VERSION.SDK_INT >= 31) {
                Map<SizeF, RemoteViews> sizes = new HashMap<>();
                sizes.put(new SizeF(220, 110), draw(ctx, now, false));
                sizes.put(new SizeF(220, ROOMY), draw(ctx, now, true));
                views = new RemoteViews(sizes);
            } else {
                // Upright, a widget is as tall as its largest height.
                views = draw(ctx, now, manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) >= ROOMY);
            }
            manager.updateAppWidget(id, views);
        }
        JSONObject classes = part(ctx, "classes");
        schedule(ctx, WidgetPick.nextChange(classes == null ? null : WidgetPick.next(slots(classes), now), now));
    }

    private static PendingIntent tick(Context ctx) {
        Intent i = new Intent(ctx, TayadWidget.class).setAction(TICK);
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Doesn't wake a sleeping phone: a redraw that falls due while the screen is off waits until it's next awake. */
    private static void schedule(Context ctx, LocalDateTime when) {
        AlarmManager alarms = ctx.getSystemService(AlarmManager.class);
        long at = when.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExact(AlarmManager.RTC, at, tick(ctx));
        else alarms.setWindow(AlarmManager.RTC, at, INEXACT_WINDOW, tick(ctx));
    }

    // ---- drawing ----

    static RemoteViews draw(Context ctx, LocalDateTime now, boolean roomy) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.tayad_widget);
        JSONObject reading = part(ctx, "reading");
        boolean nudged = nudge(ctx, v, reading, now);
        nextClass(ctx, v, part(ctx, "classes"), now, roomy, nudged);
        keepReading(ctx, v, reading, roomy, nudged);
        return v;
    }

    private static void nextClass(Context ctx, RemoteViews v, JSONObject classes, LocalDateTime now, boolean roomy, boolean nudged) {
        v.setOnClickPendingIntent(R.id.widget_class, open(ctx, classes == null ? "/" : "/schedule"));
        v.setInt(R.id.widget_class_title, "setMaxLines", roomy || !nudged ? 2 : 1);
        WidgetPick.Slot s = classes == null ? null : WidgetPick.next(slots(classes), now);
        if (s == null) {
            String title =
                classes == null ? "Open Tayad to see your classes here"
                : !classes.optBoolean("any") ? "Add your timetable"
                : now.toLocalDate().toString().compareTo(classes.optString("until")) > 0 ? "Open Tayad to update your classes"
                : "Nothing coming up";
            v.setTextViewText(R.id.widget_class_label, "Classes");
            v.setViewVisibility(R.id.widget_class_time, View.GONE);
            v.setTextViewText(R.id.widget_class_title, title);
            v.setViewVisibility(R.id.widget_class_sub, View.GONE);
            return;
        }
        LocalDate day = s.starts.toLocalDate();
        long ahead = ChronoUnit.DAYS.between(now.toLocalDate(), day);
        boolean on = s.onAt(now);
        String label =
            on ? "On now, until"
            : ahead == 0 ? "Next class"
            : ahead == 1 ? "Tomorrow"
            : DateFormat.format(ahead < 7 ? "EEEE" : "EEE d MMM", date(s.starts)).toString();
        v.setTextViewText(R.id.widget_class_label, label);
        v.setViewVisibility(R.id.widget_class_time, View.VISIBLE);
        v.setTextViewText(R.id.widget_class_time, DateFormat.getTimeFormat(ctx).format(date(on ? s.ends : s.starts)));
        v.setTextViewTextSize(R.id.widget_class_time, TypedValue.COMPLEX_UNIT_SP, roomy || !nudged ? 24 : 19);
        v.setTextViewText(R.id.widget_class_title, s.title);
        v.setTextViewText(R.id.widget_class_sub, s.sub);
        v.setViewVisibility(R.id.widget_class_sub, roomy && !s.sub.isEmpty() ? View.VISIBLE : View.GONE);
    }

    private static void keepReading(Context ctx, RemoteViews v, JSONObject reading, boolean roomy, boolean nudged) {
        JSONObject f = reading == null ? null : reading.optJSONObject("file");
        int[] c = colours(f == null ? "none" : f.optString("rot"));
        v.setInt(R.id.widget_read_tile, "setColorFilter", c[0]);
        for (int id : new int[] { R.id.widget_read_label, R.id.widget_read_title, R.id.widget_read_where }) v.setTextColor(id, c[1]);
        v.setViewVisibility(R.id.widget_read_label, roomy || !nudged ? View.VISIBLE : View.GONE);
        v.setInt(R.id.widget_read_title, "setMaxLines", roomy && !nudged ? 3 : roomy || !nudged ? 2 : 1);
        if (f == null) {
            v.setTextViewText(R.id.widget_read_label, "Reading");
            v.setTextViewText(R.id.widget_read_title, "Pick something to read");
            v.setViewVisibility(R.id.widget_read_where, View.GONE);
            v.setViewVisibility(R.id.widget_read_bar, View.GONE);
            v.setOnClickPendingIntent(R.id.widget_read, open(ctx, reading == null ? "/" : "/notes"));
            return;
        }
        int percent = f.optInt("percent");
        v.setTextViewText(R.id.widget_read_label, "Keep reading");
        v.setTextViewText(R.id.widget_read_title, f.optString("title"));
        v.setTextViewText(R.id.widget_read_where, f.optString("where"));
        v.setViewVisibility(R.id.widget_read_where, View.VISIBLE);
        v.setProgressBar(R.id.widget_read_bar, 100, percent, false);
        v.setViewVisibility(R.id.widget_read_bar, percent > 0 ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.widget_read, open(ctx, "/read/" + f.optString("id")));
    }

    /** Shows the nudge only when a rotation needs one. Returns whether it did. */
    private static boolean nudge(Context ctx, RemoteViews v, JSONObject reading, LocalDateTime now) {
        JSONArray list = reading == null ? null : reading.optJSONArray("rotations");
        List<String> last = new ArrayList<>();
        for (int i = 0; list != null && i < list.length(); i++) last.add(list.optJSONObject(i).optString("last"));
        int at = WidgetPick.nudge(last, now);
        v.setViewVisibility(R.id.widget_nudge, at < 0 ? View.GONE : View.VISIBLE);
        if (at < 0) return false;
        JSONObject r = list.optJSONObject(at);
        long days = WidgetPick.daysSince(last.get(at), now);
        v.setTextViewText(R.id.widget_nudge_text, r.optString("name") + (days < 0 ? ": nothing read yet" : ": nothing read for " + days + " days"));
        v.setInt(R.id.widget_nudge_dot, "setColorFilter", colours(r.optString("id"))[0]);
        v.setOnClickPendingIntent(R.id.widget_nudge, open(ctx, "/unit/" + r.optString("id")));
        return true;
    }

    private static List<WidgetPick.Slot> slots(JSONObject classes) {
        List<WidgetPick.Slot> out = new ArrayList<>();
        JSONArray list = classes.optJSONArray("list");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject c = list.optJSONObject(i);
            WidgetPick.Slot s = WidgetPick.Slot.of(c.optString("day"), c.optString("starts"), c.optString("ends"), c.optString("title"), c.optString("sub"));
            if (s != null) out.add(s);
        }
        return out;
    }

    private static Date date(LocalDateTime t) {
        return Date.from(t.atZone(ZoneId.systemDefault()).toInstant());
    }

    /** Opens a screen in the app. widgetRoute in src/lib/widget.ts lists the ones allowed. */
    private static PendingIntent open(Context ctx, String route) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("ke.tayad.app://open" + route), ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** { background, text }: the same colours as --rot and --rot-ink in styles.css. */
    private static int[] colours(String rotation) {
        switch (rotation) {
            case "imed": return new int[] { 0xFFF26D5B, 0xFF2B0D08 };
            case "surg": return new int[] { 0xFF139FD8, 0xFF021A27 };
            case "paeds": return new int[] { 0xFFF7BD3C, 0xFF33230A };
            case "rh": return new int[] { 0xFFF094B4, 0xFF3B0F21 };
            case "special": return new int[] { 0xFF2DAB91, 0xFF06251F };
            case "pharm": return new int[] { 0xFF9785E8, 0xFF1B1340 };
            case "comh": return new int[] { 0xFF93BF4B, 0xFF1D2A0A };
            default: return new int[] { 0xFFB9C0C9, 0xFF1A1F26 };
        }
    }
}
