package fm.mes.openlimits

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * "A new version is ready", with Update (opens the app's page in Google Play) and Later (not for 3 days). The Play Store app on the phone is asked, so this app needs no internet permission.
 * Shows nothing in a copy that did not come from Google Play. The same file is in dimvolume-app and openlimits-app.
 * Test in a debug build: adb shell am start -n fm.mes.openlimits/.MainActivity --ez updtest true
 */
object UpdateNote {
    const val LATER = 3L * 24 * 3600 * 1000
    /** Is it time to show version [found] (0 = none)? [put] = the version Later was pressed for, at [putAt]. */
    fun due(found: Int, put: Int, putAt: Long, now: Long) = found > 0 && (found != put || now - putAt > LATER || now < putAt)

    fun check(c: Context, got: (Int) -> Unit) {
        val debug = c.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        if (debug && (c as? ComponentActivity)?.intent?.getBooleanExtra("updtest", false) == true) return got(Int.MAX_VALUE)
        try {
            AppUpdateManagerFactory.create(c.applicationContext).appUpdateInfo.addOnSuccessListener {
                got(if (it.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE) it.availableVersionCode() else 0)
            }
        } catch (_: Exception) { }
    }
    fun open(c: Context) {
        val web = Uri.parse("https://play.google.com/store/apps/details?id=" + c.packageName)
        try { c.startActivity(Intent(Intent.ACTION_VIEW, web).setPackage("com.android.vending")) }
        catch (_: Exception) { try { c.startActivity(Intent(Intent.ACTION_VIEW, web)) } catch (_: Exception) { } }
    }
}

@Composable
fun UpdateCard(modifier: Modifier = Modifier) {
    val c = LocalContext.current
    val sp = remember { c.getSharedPreferences("update-note", Context.MODE_PRIVATE) }
    var v by remember { mutableIntStateOf(0) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        UpdateNote.check(c) { v = if (UpdateNote.due(it, sp.getInt("later", 0), sp.getLong("laterAt", 0), System.currentTimeMillis())) it else 0 }
    }
    if (v == 0) return
    Card(modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
        Row(Modifier.padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("A new version is ready", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = MaterialTheme.colorScheme.onPrimaryContainer)
                Text("Fixes and new features.", fontSize = 13.sp, color = MaterialTheme.colorScheme.onPrimaryContainer)
            }
            Button(onClick = { UpdateNote.open(c) }) { Text("Update") }
            TextButton(onClick = { sp.edit().putInt("later", v).putLong("laterAt", System.currentTimeMillis()).apply(); v = 0 }) {
                Text("Later", color = MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
    }
}
