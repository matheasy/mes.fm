package fm.mes.calendar;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Source: calendar-app/native/, copied in by build-www.py; do not edit the copy. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (ReminderAlarms.FIRE.equals(a)) { ReminderAlarms.show(c); ReminderAlarms.arm(c); }
        else if (ReminderAlarms.SNOOZE.equals(a)) ReminderAlarms.snooze(c, i.getStringExtra("x"), i.getIntExtra("n", 0));
        else if (Intent.ACTION_TIMEZONE_CHANGED.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a)) ReminderAlarms.restore(c, true);
        else ReminderAlarms.restore(c, false);   // BOOT_COMPLETED, MY_PACKAGE_REPLACED, exact alarms allowed again
    }
}
