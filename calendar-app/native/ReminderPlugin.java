package fm.mes.calendar;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** What calendar-app/phone.js can ask the phone for. Source: calendar-app/native/, copied in by build-www.py; do not edit the copy. */
@CapacitorPlugin(name = "Reminder", permissions = @Permission(strings = {"android.permission.POST_NOTIFICATIONS"}, alias = "notes"))
public class ReminderPlugin extends Plugin {
    private static JSObject waiting;
    private static ReminderPlugin live;

    @Override
    public void load() { live = this; ReminderAlarms.channel(getContext()); }

    /** kind = "item" (a pressed notification) or "link"; the page fetches it with takeOpened() */
    static void open(String kind, String v) {
        waiting = new JSObject().put(kind, v);
        if (live != null) live.notifyListeners("opened", new JSObject());
    }

    @PluginMethod
    public void takeOpened(PluginCall call) { JSObject w = waiting; waiting = null; call.resolve(w == null ? new JSObject() : w); }

    private JSObject state() {
        boolean on = NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        boolean ask = Build.VERSION.SDK_INT >= 33 && !on && getPermissionState("notes") != PermissionState.DENIED;
        return new JSObject().put("notes", on ? "yes" : ask ? "ask" : "no").put("exact", ReminderAlarms.exact(getContext())).put("max", 300).put("h24", android.text.format.DateFormat.is24HourFormat(getContext()));
    }

    @PluginMethod
    public void state(PluginCall call) { call.resolve(state()); }

    @PluginMethod
    public void ask(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && !NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) requestPermissionForAlias("notes", call, "asked");
        else call.resolve(state());
    }

    @PermissionCallback
    private void asked(PluginCall call) { call.resolve(state()); }

    @PluginMethod
    public void plan(PluginCall call) { ReminderAlarms.set(getContext(), call.getArray("list")); call.resolve(); }

    /** the reminders themselves, kept outside the web view as well, which a cleaning tool may empty */
    @PluginMethod
    public void keep(PluginCall call) { ReminderAlarms.prefs(getContext()).edit().putString("data", call.getString("data", "")).apply(); call.resolve(); }

    @PluginMethod
    public void kept(PluginCall call) { call.resolve(new JSObject().put("data", ReminderAlarms.prefs(getContext()).getString("data", ""))); }

    @PluginMethod
    public void share(PluginCall call) {
        getActivity().startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", "")), null));
        call.resolve();
    }

    @PluginMethod
    public void settings(PluginCall call) {
        Intent i = Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }
}
