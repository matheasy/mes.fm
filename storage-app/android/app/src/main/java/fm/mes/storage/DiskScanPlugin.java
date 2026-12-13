package fm.mes.storage;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.StatFs;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.ArrayList;

/**
 * MES Storage: what a phone app is allowed to see, honestly.
 *  pick()            = the system folder picker (Storage Access Framework). Read-only access to that one folder, kept after a restart.
 *  scan({id})        = walks the picked folder tree (one query per folder: name, size, date), in the background.
 *                      Progress events "progress" {files, dirs, bytes, path}; resolves {n, errors}.
 *  chunk({from, n})  = the scanned items as [path, size, mtime, isDir] rows, a piece at a time.
 *  cancel(), list() (folders picked before), forget({id}), space() = phone storage free / total.
 *  Android does not let any app pick the top of the storage, Download or Android/data, so people pick one folder at a time.
 */
@CapacitorPlugin(name = "DiskScan")
public class DiskScanPlugin extends Plugin {
    private static final String PREFS = "diskscan";
    private final ArrayList<Object[]> items = new ArrayList<>();
    private final ArrayList<String[]> errors = new ArrayList<>();
    private volatile boolean cancel = false;
    private volatile boolean running = false;

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject(); r.put("cancelled", true); call.resolve(r); return;
        }
        Uri tree = result.getData().getData();
        try { getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { /* still usable this session */ }
        String name = nameOf(tree);
        remember(tree.toString(), name);
        JSObject r = new JSObject(); r.put("id", tree.toString()); r.put("name", name); call.resolve(r);
    }

    private String nameOf(Uri tree) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
            try (Cursor c = getContext().getContentResolver().query(doc, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
            }
            int k = docId.lastIndexOf(':'); String s = k >= 0 ? docId.substring(k + 1) : docId;
            k = s.lastIndexOf('/'); return k >= 0 ? s.substring(k + 1) : (s.isEmpty() ? "Folder" : s);
        } catch (Exception e) { return "Folder"; }
    }

    private void remember(String id, String name) {
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]")), out = new JSONArray();
            JSONObject me = new JSONObject(); me.put("id", id); me.put("name", name); me.put("t", System.currentTimeMillis());
            out.put(me);
            for (int i = 0; i < old.length() && out.length() < 8; i++) if (!id.equals(old.getJSONObject(i).optString("id"))) out.put(old.getJSONObject(i));
            prefs().edit().putString("recent", out.toString()).apply();
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSArray out = new JSArray();
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]"));
            ArrayList<String> ok = new ArrayList<>();
            for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) if (p.isReadPermission()) ok.add(p.getUri().toString());
            for (int i = 0; i < old.length(); i++) { JSONObject o = old.getJSONObject(i); if (ok.contains(o.optString("id"))) out.put(o); }
        } catch (Exception ignored) { }
        JSObject r = new JSObject(); r.put("folders", out); call.resolve(r);
    }

    @PluginMethod
    public void forget(PluginCall call) {
        String id = call.getString("id", "");
        try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(id), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
        try {
            JSONArray old = new JSONArray(prefs().getString("recent", "[]")), out = new JSONArray();
            for (int i = 0; i < old.length(); i++) if (!id.equals(old.getJSONObject(i).optString("id"))) out.put(old.getJSONObject(i));
            prefs().edit().putString("recent", out.toString()).apply();
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void space(PluginCall call) {
        JSObject r = new JSObject();
        try {
            StatFs s = new StatFs(Environment.getDataDirectory().getPath());
            r.put("free", s.getAvailableBytes()); r.put("total", s.getTotalBytes());
        } catch (Exception e) { r.put("error", String.valueOf(e.getMessage())); }
        call.resolve(r);
    }

    @PluginMethod
    public void cancel(PluginCall call) { cancel = true; call.resolve(); }

    @PluginMethod
    public void scan(final PluginCall call) {
        final String id = call.getString("id");
        if (id == null) { call.reject("no folder"); return; }
        if (running) { call.reject("A scan is already running"); return; }
        running = true; cancel = false;
        new Thread(() -> {
            try {
                walk(Uri.parse(id));
                JSObject r = new JSObject(); r.put("n", items.size()); r.put("cancelled", cancel);
                JSArray er = new JSArray(); for (String[] e : errors) { JSArray a = new JSArray(); a.put(e[0]); a.put(e[1]); er.put(a); }
                r.put("errors", er);
                call.resolve(r);
            } catch (SecurityException e) {
                call.reject("Android no longer lets this app read that folder. Pick it again.");
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            } finally { running = false; }
        }, "diskscan").start();
    }

    private void walk(Uri tree) {
        items.clear(); errors.clear();
        ContentResolver cr = getContext().getContentResolver();
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        ArrayDeque<String[]> q = new ArrayDeque<>();          // {docId, relative path, depth}
        q.add(new String[]{DocumentsContract.getTreeDocumentId(tree), "", "0"});
        long files = 0, dirs = 0, bytes = 0, last = 0;
        while (!q.isEmpty() && !cancel) {
            String[] job = q.poll();
            int depth = Integer.parseInt(job[2]);
            Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, job[0]);
            try (Cursor c = cr.query(kids, cols, null, null, null)) {
                if (c == null) { errors.add(new String[]{job[1], "Could not read this folder"}); continue; }
                while (c.moveToNext()) {
                    String doc = c.getString(0), name = c.getString(1), mime = c.getString(2);
                    if (name == null) name = "?";
                    String path = job[1].isEmpty() ? name : job[1] + "/" + name;
                    long mt = c.isNull(4) ? 0 : c.getLong(4);
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        dirs++;
                        items.add(new Object[]{path, 0L, mt, true});
                        if (depth + 1 > 64) errors.add(new String[]{path, "Too deep: skipped"});
                        else q.add(new String[]{doc, path, String.valueOf(depth + 1)});
                    } else {
                        long sz = c.isNull(3) ? 0 : c.getLong(3);
                        files++; bytes += sz;
                        items.add(new Object[]{path, sz, mt, false});
                    }
                }
            } catch (SecurityException se) { throw se; }
            catch (Exception e) { errors.add(new String[]{job[1], "Could not read this folder (" + e.getClass().getSimpleName() + ")"}); }
            long now = System.currentTimeMillis();
            if (now - last > 250) {
                last = now;
                JSObject p = new JSObject(); p.put("files", files); p.put("dirs", dirs); p.put("bytes", bytes); p.put("path", job[1]);
                notifyListeners("progress", p);
            }
        }
    }

    @PluginMethod
    public void chunk(PluginCall call) {
        int from = call.getInt("from", 0), n = call.getInt("n", 4000);
        JSArray rows = new JSArray();
        for (int i = from; i < Math.min(items.size(), from + n); i++) {
            Object[] it = items.get(i);
            JSArray a = new JSArray(); a.put(it[0]); a.put(it[1]); a.put(it[2]); a.put(it[3]);
            rows.put(a);
        }
        JSObject r = new JSObject(); r.put("rows", rows); r.put("total", items.size()); call.resolve(r);
    }
}
