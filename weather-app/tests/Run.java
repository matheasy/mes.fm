package fm.mes.weather;
import java.nio.file.*; import java.util.*;
/** tests/brief.mjs gives a file of plain lines: "case <now> <tz> <unit> <h24>", then its rows (cells split by tabs, "-" = nothing). Prints one line per case. */
public class Run {
    public static void main(String[] a) throws Exception {
        String[] head = null; List<Object[]> rows = new ArrayList<>(); List<String> L = new ArrayList<>(Files.readAllLines(Paths.get(a[0]))); L.add("case end");
        for (String l : L) if (l.startsWith("case ")) {
            if (head != null) { WxBrief.Glance g = WxBrief.brief(rows, Double.parseDouble(head[1]), TimeZone.getTimeZone(head[2]), head[3], head[4].equals("true")); StringBuilder b = new StringBuilder(); if (g == null) b.append("null"); else { b.append(String.join("|", g.temp, g.sym, g.text, g.hi, g.lo, g.rain)); for (WxBrief.Hour h : g.hours) b.append("|" + h.t + " " + h.sym + " " + h.temp); b.append("|" + WxBrief.picture(g.sym)); } System.out.println(b); }
            head = l.split(" "); rows = new ArrayList<>();
        } else { String[] c = l.split("\t"); Object[] r = new Object[c.length]; for (int i = 0; i < c.length; i++) try { r[i] = c[i].equals("-") ? null : (Object) Double.valueOf(c[i]); } catch (NumberFormatException e) { r[i] = c[i]; } rows.add(r); }
    }
}
