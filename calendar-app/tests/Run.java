import fm.mes.calendar.ReminderTime;
import java.util.Scanner;
/** lines "h m wd d mo tz now n" -> the next n moments */
public class Run {
    public static void main(String[] a) {
        Scanner s = new Scanner(System.in);
        StringBuilder o = new StringBuilder();
        while (s.hasNext()) {
            int h = s.nextInt(), m = s.nextInt(), wd = s.nextInt(), d = s.nextInt(), mo = s.nextInt(); String tz = s.next(); long now = s.nextLong(); int n = s.nextInt();
            for (int i = 0; i < n; i++) { now = ReminderTime.next(h, m, wd, d, mo, tz.equals("-") ? "" : tz, now); o.append(now).append(i + 1 < n ? "," : "\n"); }
        }
        System.out.print(o);
    }
}
