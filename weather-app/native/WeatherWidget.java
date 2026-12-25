package fm.mes.weather;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;

/** The home-screen widget: the weather at the place chosen in the app. The system calls it every half hour; it asks mes.fm/api/weather for a new forecast only when one is due
    (the server says when: MET Norway wants no request before that) and otherwise moves on in the forecast it has. */
public class WeatherWidget extends AppWidgetProvider {
    private static final String STORE = "widget", KEY = "json";
    private static final int[][] HOURS = {{R.id.h1, R.id.h1t, R.id.h1p, R.id.h1d}, {R.id.h2, R.id.h2t, R.id.h2p, R.id.h2d}, {R.id.h3, R.id.h3t, R.id.h3p, R.id.h3d}, {R.id.h4, R.id.h4t, R.id.h4p, R.id.h4d}, {R.id.h5, R.id.h5t, R.id.h5p, R.id.h5d}};

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    static void store(Context c, String json) { prefs(c).edit().putString(KEY, json).apply(); }
    static JSONObject load(Context c) { try { return new JSONObject(prefs(c).getString(KEY, "")); } catch (Exception e) { return null; } }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        paintAll(c); JSONObject o = load(c); if (o == null || System.currentTimeMillis() < o.optLong("next")) return;
        PendingResult wait = goAsync();
        new Thread(() -> { try { if (fetch(c, o)) paintAll(c); } finally { try { wait.finish(); } catch (Exception e) { /* called without a broadcast */ } } }).start();
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { paint(c, m, id); }

    /** false = nothing new: the old forecast stays, with its time */
    static boolean fetch(Context c, JSONObject o) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL("https://mes.fm/api/weather?lat=" + o.get("lat") + "&lon=" + o.get("lon")).openConnection();
            h.setConnectTimeout(4000); h.setReadTimeout(5000); if (h.getResponseCode() != 200) return false;
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; InputStream in = h.getInputStream(); for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            JSONObject r = new JSONObject(b.toString("UTF-8")); JSONArray all = r.getJSONObject("d").getJSONArray("rows"), rows = new JSONArray(); for (int i = 0; i < all.length() && i < 64; i++) rows.put(all.get(i));
            JSONObject now = load(c); if (now == null || !now.get("lat").equals(o.get("lat")) || !now.get("lon").equals(o.get("lon"))) return false;   // another place was chosen meanwhile
            now.put("rows", rows).put("t", r.getLong("t")).put("next", r.getLong("next")); store(c, now.toString()); return true;
        } catch (Exception e) { return false; } finally { if (h != null) h.disconnect(); }
    }

    static void paintAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c); if (m == null) return;
        for (int id : m.getAppWidgetIds(new ComponentName(c, WeatherWidget.class))) paint(c, m, id);
    }

    static List<Object[]> rows(JSONObject o) throws Exception {
        JSONArray a = o.getJSONArray("rows"); List<Object[]> out = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) { JSONArray r = a.getJSONArray(i); Object[] x = new Object[r.length()]; for (int k = 0; k < x.length; k++) x[k] = r.isNull(k) ? null : r.get(k); out.add(x); }
        return out;
    }

    private static void paint(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.weather_widget); Bundle opt = m.getAppWidgetOptions(id);
        int w = opt == null ? 0 : opt.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), h = opt == null ? 0 : opt.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        JSONObject o = load(c); WxBrief.Glance g = null; TimeZone tz = TimeZone.getDefault(); long now = System.currentTimeMillis(); boolean h24 = false; String name = "MES Weather";
        try { if (o != null) { name = o.optString("n", name); tz = TimeZone.getTimeZone(o.optString("tz", "UTC")); h24 = o.optBoolean("h24"); g = WxBrief.brief(rows(o), now, tz, o.optString("temp", "c"), h24); } } catch (Exception e) { g = null; }
        v.setTextViewText(R.id.place, name);
        if (g == null) {
            v.setTextViewText(R.id.temp, "–"); v.setTextViewText(R.id.rain, o == null ? "Open the app and choose a place" : "No new forecast: open the app"); v.setTextViewText(R.id.hilo, ""); v.setViewVisibility(R.id.pic, View.GONE); v.setViewVisibility(R.id.hours, View.GONE);
            m.updateAppWidget(id, v); return;
        }
        boolean old = now - o.optLong("t") > 4 * 3600000L;
        v.setTextViewText(R.id.temp, g.temp); v.setTextViewText(R.id.hilo, g.text + "  " + g.hi + " / " + g.lo); v.setTextViewText(R.id.rain, old ? "Forecast from " + WxBrief.clock(o.optLong("t"), tz, h24) : g.rain);
        v.setViewVisibility(R.id.pic, View.VISIBLE); v.setImageViewResource(R.id.pic, pic(c, g.sym)); v.setContentDescription(R.id.root, name + ": " + g.temp + ", " + g.text + ". " + g.rain);
        int n = w >= 250 ? 5 : w >= 200 ? 4 : w >= 150 ? 3 : 0; boolean room = h >= 130 && n > 0; v.setViewVisibility(R.id.hours, room ? View.VISIBLE : View.GONE);
        for (int i = 0; i < HOURS.length; i++) {
            boolean on = i < n && i < g.hours.size(); v.setViewVisibility(HOURS[i][0], on ? View.VISIBLE : View.GONE); if (!on) continue; WxBrief.Hour x = g.hours.get(i);
            v.setTextViewText(HOURS[i][1], x.t); v.setImageViewResource(HOURS[i][2], pic(c, x.sym)); v.setTextViewText(HOURS[i][3], x.temp);
        }
        m.updateAppWidget(id, v);
    }

    private static int pic(Context c, String sym) { int r = c.getResources().getIdentifier(WxBrief.picture(sym), "drawable", c.getPackageName()); return r != 0 ? r : R.drawable.wx_cloudy_day; }
}
