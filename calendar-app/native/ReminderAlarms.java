package fm.mes.calendar;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Date;

/**
 * The reminders while the app is closed. The page hands over a plan (calendar-app/plan.js); it is kept here with the next moment of every entry
 * ("due"), and ONE exact alarm is set for the nearest. When it fires, everything due is shown and the next alarm is set, so a repeating reminder goes on
 * without the app ever being opened. After a restart, an update, a new time zone or a changed clock ReminderReceiver calls restore().
 * Source: calendar-app/native/, copied in by build-www.py; do not edit the copy.
 */
final class ReminderAlarms {
    static final String CHANNEL = "reminders", FIRE = "fm.mes.calendar.FIRE", SNOOZE = "fm.mes.calendar.SNOOZE";
    private static final long LATE = 24 * 3600000L;

    private ReminderAlarms() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("mes-reminders", Context.MODE_PRIVATE); }

    private static JSONArray list(Context c, String key) { try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); } }

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Your reminders, at the times you chose");
        ch.enableVibration(true);
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    /** a new plan replaces the old one; what has just come due is shown first, so that it can't fall between the two */
    static synchronized void set(Context c, JSONArray plan) {
        show(c);
        long now = System.currentTimeMillis();
        JSONArray out = new JSONArray();
        for (int i = 0; i < plan.length(); i++) {
            JSONObject x = plan.optJSONObject(i);
            if (x != null && due(x, now)) out.put(x);
        }
        prefs(c).edit().putString("plan", out.toString()).commit();
        arm(c);
    }

    /** writes the entry's next moment after `now` into it; false = never again */
    private static boolean due(JSONObject x, long now) {
        long t;
        if ("rep".equals(x.optString("kind"))) t = ReminderTime.next(x.optInt("h"), x.optInt("m"), x.optInt("wd", -1), x.optInt("d"), x.optInt("mo"), x.optString("tz"), Math.max(now, x.optLong("from") - 1));
        else { t = ReminderTime.local(x.optString("wall")); if (t < 0) t = x.optLong("at"); if (t <= now) return false; }
        if (t <= 0) return false;
        try { x.put("due", t); } catch (JSONException e) { return false; }
        return true;
    }

    /** shows everything that is due and moves it on */
    static synchronized void show(Context c) {
        long now = System.currentTimeMillis();
        for (String key : new String[]{"plan", "snooze"}) {
            JSONArray in = list(c, key), out = new JSONArray();
            boolean changed = false;
            for (int i = 0; i < in.length(); i++) {
                JSONObject x = in.optJSONObject(i);
                if (x == null) continue;
                long t = x.optLong("due");
                if (t > now + 400) { out.put(x); continue; }
                changed = true;
                if (now - t < LATE) post(c, x, now - t);
                if (key.equals("plan") && due(x, Math.max(now, t))) out.put(x);
            }
            if (changed) prefs(c).edit().putString(key, out.toString()).commit();
        }
    }

    /** the phone was started, the app updated, the clock or the time zone changed */
    static synchronized void restore(Context c, boolean clockChanged) {
        show(c);
        if (clockChanged) {
            long now = System.currentTimeMillis();
            JSONArray in = list(c, "plan"), out = new JSONArray();
            for (int i = 0; i < in.length(); i++) { JSONObject x = in.optJSONObject(i); if (x != null && due(x, now)) out.put(x); }
            prefs(c).edit().putString("plan", out.toString()).commit();
        }
        arm(c);
    }

    static void arm(Context c) {
        long next = Long.MAX_VALUE;
        for (String key : new String[]{"plan", "snooze"}) { JSONArray l = list(c, key); for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (x != null) next = Math.min(next, x.optLong("due", Long.MAX_VALUE)); } }
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, new Intent(c, ReminderReceiver.class).setAction(FIRE), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (next == Long.MAX_VALUE) { am.cancel(pi); return; }
        try {
            if (exact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi); }
    }

    static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms(); }

    static void post(Context c, JSONObject x, long late) {
        channel(c);
        int id = x.optString("id").hashCode();
        String body = x.optString("body");
        if (late > 5 * 60000L) body = "Was due at " + android.text.format.DateFormat.getTimeFormat(c).format(new Date(x.optLong("due")));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("item", x.optString("item"));
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_stat_calendar).setColor(0xFF2F5FD0)
            .setContentTitle(x.optString("title")).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL).setAutoCancel(true).setShowWhen(true).setWhen(x.optLong("due", System.currentTimeMillis()))
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (!x.optString("item").isEmpty()) {
            Intent s = new Intent(c, ReminderReceiver.class).setAction(SNOOZE).putExtra("x", x.toString()).putExtra("n", id);
            b.addAction(0, "Snooze 10 min", PendingIntent.getBroadcast(c, id, s, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) { /* notifications are not allowed */ }
    }

    static synchronized void snooze(Context c, String json, int note) {
        NotificationManagerCompat.from(c).cancel(note);
        try {
            JSONObject x = new JSONObject(json);
            x.put("due", System.currentTimeMillis() + 10 * 60000L).put("body", "Snoozed for 10 minutes");
            JSONArray l = list(c, "snooze"), out = new JSONArray();
            for (int i = 0; i < l.length(); i++) if (!x.optString("id").equals(l.getJSONObject(i).optString("id"))) out.put(l.get(i));
            prefs(c).edit().putString("snooze", out.put(x).toString()).commit();
        } catch (JSONException ignored) { }
        arm(c);
    }
}
