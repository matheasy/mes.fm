package fm.mes.weather;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/** The widget's sums: the same as weather-app/brief.js (tests/brief.mjs compares them). No Android classes here, so it runs on a computer too. rows = the rows of mes.fm/api/weather, Double / String / null. */
final class WxBrief {
    static final double HR = 3600000.0;
    static final class Hour { String t, sym, temp; }
    static final class Step { double t, hrs, temp, rate; String sym; }
    static final class Glance { String temp, sym, text, hi, lo, rain; double c; final List<Hour> hours = new ArrayList<>(); }

    static String deg(double c, String unit) { return String.valueOf((long) Math.floor(("f".equals(unit) ? c * 9 / 5 + 32 : c) + 0.5)).replace("-", "\u2212") + "\u00b0"; }

    static String clock(double ms, TimeZone tz, boolean h24) {
        Calendar cal = Calendar.getInstance(tz, Locale.ROOT); cal.setTimeInMillis((long) ms); int h = cal.get(Calendar.HOUR_OF_DAY);
        return h24 ? (h < 10 ? "0" : "") + h + ":00" : (h % 12 == 0 ? 12 : h % 12) + (h < 12 ? " am" : " pm");
    }

    static String kind(String s) { return s != null && s.contains("snow") ? "Snow" : s != null && s.contains("sleet") ? "Sleet" : "Rain"; }

    static String text(String s) {
        String c = (s == null ? "" : s).replaceAll("_(day|polartwilight)$", ""); boolean night = c.endsWith("_night"); c = c.replaceAll("_night$", "");
        switch (c) {
            case "clearsky": return night ? "Clear" : "Sunny";
            case "fair": return night ? "Mostly clear" : "Mostly sunny";
            case "partlycloudy": return "Partly cloudy";
            case "cloudy": return "Cloudy";
            case "fog": return "Fog";
            default: break;
        }
        if (!c.contains("rain") && !c.contains("sleet") && !c.contains("snow")) return "Cloudy";
        if (c.endsWith("andthunder")) return "Thunder";
        String t = kind(c).toLowerCase(Locale.ROOT) + (c.contains("showers") ? " showers" : "");
        return c.startsWith("light") ? "Light " + t : c.startsWith("heavy") ? "Heavy " + t : t.substring(0, 1).toUpperCase(Locale.ROOT) + t.substring(1);
    }

    private static Double n(Object[] r, int i) { return i < r.length && r[i] instanceof Number ? ((Number) r[i]).doubleValue() : null; }
    private static String s(Object[] r, int i) { return i < r.length && r[i] instanceof String ? (String) r[i] : null; }
    private static String or(String a, String b) { return a != null ? a : b; }

    static List<Step> steps(List<Object[]> rows) {
        List<Step> out = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            Object[] r = rows.get(i); Double t = n(r, 0), temp = n(r, 1); if (t == null || temp == null) continue;
            Double nx = i + 1 < rows.size() ? n(rows.get(i + 1), 0) : null, r1 = n(r, 13), r6 = n(r, 16); double gap = nx == null ? 0 : nx - t;
            Step x = new Step(); x.t = t * HR; x.temp = temp; x.hrs = gap > 0 ? gap : r1 != null ? 1 : r6 != null ? 6 : 0;
            boolean one = r1 != null && x.hrs <= 1; Double mm = one ? r1 : r6 != null ? (Double) (r6 * Math.min(1, x.hrs / 6)) : r1;
            x.sym = one ? s(r, 12) : r6 != null ? or(s(r, 15), s(r, 12)) : or(s(r, 12), s(r, 15)); x.rate = mm == null || x.hrs == 0 ? 0 : mm / x.hrs; out.add(x);
        }
        return out;
    }

    private static boolean wet(Step x) { return x.rate >= 0.1; }

    /** null = this forecast has run out */
    static Glance brief(List<Object[]> rows, double now, TimeZone tz, String unit, boolean h24) {
        List<Step> st = steps(rows); if (st.isEmpty()) return null;
        int i = 0; for (int k = 0; k < st.size(); k++) if (st.get(k).t <= now) i = k;
        Step a = st.get(i); if (now >= a.t + Math.max(1, a.hrs) * HR) return null;
        double temp = a.temp; if (i + 1 < st.size() && now >= a.t) { Step b = st.get(i + 1); temp = a.temp + (b.temp - a.temp) * (now - a.t) / (b.t - a.t); }
        List<Step> day = new ArrayList<>(); for (int k = i; k < st.size(); k++) if (st.get(k).t < now + 24 * HR) day.add(st.get(k));
        double hi = temp, lo = temp; for (Step x : day) if (x.t >= now) { hi = Math.max(hi, x.temp); lo = Math.min(lo, x.temp); }
        int k = 0; while (k < day.size() && !wet(day.get(k))) k++;
        Glance g = new Glance();
        if (k == 0) {
            Step e = null; for (int q = 0; q < day.size() && e == null; q++) if (!wet(day.get(q)) && (day.get(q).hrs > 1 || q + 1 >= day.size() || !wet(day.get(q + 1)))) e = day.get(q);
            g.rain = kind(day.get(0).sym) + (e == null ? " on and off" : " until " + clock(e.t, tz, h24));
        } else g.rain = k < day.size() ? kind(day.get(k).sym) + " from " + clock(day.get(k).t, tz, h24) : "Dry for 24 hours";
        g.temp = deg(temp, unit); g.c = Math.round(temp * 100) / 100.0; g.sym = or(a.sym, "cloudy"); g.text = text(a.sym); g.hi = deg(hi, unit); g.lo = deg(lo, unit);
        for (int q = i + 1; q < st.size() && g.hours.size() < 6; q++) { Hour h = new Hour(); h.t = clock(st.get(q).t, tz, h24); h.sym = or(st.get(q).sym, "cloudy"); h.temp = deg(st.get(q).temp, unit); g.hours.add(h); }
        return g;
    }

    /** the picture's name in res/drawable-nodpi: wx_rain_day, wx_clearsky_night */
    static String picture(String sym) { return "wx_" + (sym.endsWith("_day") || sym.endsWith("_night") ? sym : sym.replace("_polartwilight", "") + "_day"); }
}
