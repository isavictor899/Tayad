package ke.tayad.app;

import android.content.Context;
import android.content.SharedPreferences;

/** The square home screen widget. Each one you place shows the one thing you chose for it; TayadWidget draws it. */
public class TayadSquare extends TayadWidget {
    static final String CLASS = "class";
    static final String READING = "reading";
    static final String BALANCE = "balance";
    /** Apart from the widget's data, so signing out doesn't undo your choices. */
    private static final String PREFS = "tayad-square";

    private static SharedPreferences choices(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean chosen(Context ctx, int id) {
        return choices(ctx).contains(String.valueOf(id));
    }

    static String shows(Context ctx, int id) {
        return choices(ctx).getString(String.valueOf(id), CLASS);
    }

    static void choose(Context ctx, int id, String show) {
        choices(ctx).edit().putString(String.valueOf(id), show).apply();
        refresh(ctx);
    }

    @Override
    public void onDeleted(Context ctx, int[] ids) {
        SharedPreferences.Editor e = choices(ctx).edit();
        for (int id : ids) e.remove(String.valueOf(id));
        e.apply();
    }

    /** A new phone set up from a backup gives each widget a new number. */
    @Override
    public void onRestored(Context ctx, int[] oldIds, int[] newIds) {
        String[] shown = new String[oldIds.length];
        for (int i = 0; i < oldIds.length; i++) shown[i] = shows(ctx, oldIds[i]);
        SharedPreferences.Editor e = choices(ctx).edit().clear();
        for (int i = 0; i < newIds.length; i++) e.putString(String.valueOf(newIds[i]), shown[i]);
        e.apply();
    }
}
