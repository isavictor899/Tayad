package ke.tayad.app;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/** Which class and which nudge the widget shows at a given moment. Plain Java, so the tests can run it. */
final class WidgetPick {

    static final class Slot {
        final LocalDateTime starts;
        final LocalDateTime ends;
        final String title;
        final String sub;

        private Slot(LocalDateTime starts, LocalDateTime ends, String title, String sub) {
            this.starts = starts;
            this.ends = ends;
            this.title = title;
            this.sub = sub;
        }

        /** A class from the app's list, or null if its day or time can't be read. No end time counts as an hour. */
        static Slot of(String day, String starts, String ends, String title, String sub) {
            try {
                LocalDateTime from = LocalDate.parse(day).atTime(LocalTime.parse(starts));
                LocalDateTime to = from.plusHours(1);
                try {
                    LocalDateTime end = LocalDate.parse(day).atTime(LocalTime.parse(ends));
                    if (end.isAfter(from)) to = end;
                } catch (DateTimeParseException noEnd) {
                    // keep the hour
                }
                return new Slot(from, to, title, sub);
            } catch (DateTimeParseException e) {
                return null;
            }
        }

        boolean onAt(LocalDateTime now) {
            return !starts.isAfter(now) && ends.isAfter(now);
        }
    }

    /** The class that's on now, otherwise the next one, today or later. The list is in time order. */
    static Slot next(List<Slot> list, LocalDateTime now) {
        for (Slot s : list) if (s.ends.isAfter(now)) return s;
        return null;
    }

    /** When the widget next needs redrawing: the class starts or ends, or the day changes. */
    static LocalDateTime nextChange(Slot s, LocalDateTime now) {
        LocalDateTime at = now.toLocalDate().plusDays(1).atStartOfDay();
        if (s == null) return at;
        LocalDateTime edge = s.onAt(now) ? s.ends : s.starts;
        return edge.isBefore(at) ? edge : at;
    }

    /** Days without reading before a rotation counts as left behind. */
    static final int LEFT_BEHIND = 7;

    /** Calendar days since a rotation was read (yesterday is 1), or -1 if it never was. */
    static long daysSince(String last, LocalDateTime now) {
        try {
            return Math.max(0, ChronoUnit.DAYS.between(LocalDate.parse(last), now.toLocalDate()));
        } catch (DateTimeParseException never) {
            return -1;
        }
    }

    /** The rotation to nudge about: the one left longest (a week or more), then one never opened, else -1. */
    static int nudge(List<String> lastRead, LocalDateTime now) {
        int longest = -1;
        int never = -1;
        long most = LEFT_BEHIND - 1;
        for (int i = 0; i < lastRead.size(); i++) {
            long days = daysSince(lastRead.get(i), now);
            if (days < 0) {
                if (never < 0) never = i;
            } else if (days > most) {
                most = days;
                longest = i;
            }
        }
        return longest >= 0 ? longest : never;
    }

    /** Which rotations to list, by position: never opened first, then longest left, down to read today. */
    static List<Integer> longestFirst(List<String> lastRead, LocalDateTime now) {
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < lastRead.size(); i++) order.add(i);
        order.sort((a, b) -> Long.compare(rank(lastRead.get(b), now), rank(lastRead.get(a), now)));
        return order;
    }

    private static long rank(String last, LocalDateTime now) {
        long days = daysSince(last, now);
        return days < 0 ? Long.MAX_VALUE : days;
    }

    private WidgetPick() {}
}
