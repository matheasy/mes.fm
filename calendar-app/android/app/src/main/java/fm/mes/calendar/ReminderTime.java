package fm.mes.calendar;

import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.TimeZone;

/** When a repeating reminder rings next. Plain Java, no Android: tool_apps_src/calendar-app-tests.js runs this file against calendar-app/plan.js.
 *  Source: calendar-app/native/, copied in by build-www.py; do not edit the copy. */
public final class ReminderTime {
    private ReminderTime() {}

    /** the first moment after `now` with this wall-clock time in `tz` ("" = the phone's own zone); wd 0 = Sunday or -1, d day of the month or 0, mo month 1-12 or 0. -1 = never */
    public static long next(int h, int m, int wd, int d, int mo, String tz, long now) {
        TimeZone z = tz == null || tz.isEmpty() ? TimeZone.getDefault() : TimeZone.getTimeZone(tz);
        GregorianCalendar c = new GregorianCalendar(z);
        c.setTimeInMillis(now);
        int y0 = c.get(Calendar.YEAR), mo0 = c.get(Calendar.MONTH), d0 = c.get(Calendar.DAY_OF_MONTH);
        for (int i = 0; i < 3000; i++) {
            c.clear();
            c.set(y0, mo0, d0 + i, 12, 0, 0);
            if (wd >= 0 && c.get(Calendar.DAY_OF_WEEK) - 1 != wd) continue;
            if (d > 0 && c.get(Calendar.DAY_OF_MONTH) != d) continue;
            if (mo > 0 && c.get(Calendar.MONTH) + 1 != mo) continue;
            c.set(Calendar.HOUR_OF_DAY, h);
            c.set(Calendar.MINUTE, m);
            long t = c.getTimeInMillis();
            if (t > now) return t;
        }
        return -1;
    }

    /** "2027-01-05T09:00" on the phone's own clock -> the moment; -1 if it is no such text */
    public static long local(String wall) {
        java.util.regex.Matcher q = java.util.regex.Pattern.compile("(\\d{4})-(\\d\\d)-(\\d\\d)T(\\d\\d):(\\d\\d)").matcher(wall == null ? "" : wall);
        if (!q.matches()) return -1;
        GregorianCalendar c = new GregorianCalendar(TimeZone.getDefault());
        c.clear();
        c.set(Integer.parseInt(q.group(1)), Integer.parseInt(q.group(2)) - 1, Integer.parseInt(q.group(3)), Integer.parseInt(q.group(4)), Integer.parseInt(q.group(5)), 0);
        return c.getTimeInMillis();
    }
}
