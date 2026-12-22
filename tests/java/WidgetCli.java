package ke.tayad.app;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Args: "now", the last-read days joined by commas, then one "day|starts|ends|title" per class. Prints the choices, tab-separated. */
public class WidgetCli {
    public static void main(String[] a) {
        LocalDateTime now = LocalDateTime.parse(a[0]);
        List<WidgetPick.Slot> list = new ArrayList<>();
        for (int i = 2; i < a.length; i++) {
            String[] c = a[i].split("\\|");
            WidgetPick.Slot s = WidgetPick.Slot.of(c[0], c[1], c[2], c[3], "");
            if (s != null) list.add(s);
        }
        WidgetPick.Slot s = WidgetPick.next(list, now);
        System.out.println((s == null ? "none" : s.title) + "\t" + (s != null && s.onAt(now)) + "\t" + WidgetPick.nextChange(s, now) + "\t" + WidgetPick.nudge(Arrays.asList(a[1].split(",", -1)), now) + "\t" + WidgetPick.longestFirst(Arrays.asList(a[1].split(",", -1)), now));
    }
}
