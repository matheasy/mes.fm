package fm.mes.converter;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.util.ArrayList;
import java.util.HashMap;

/**
 * MES Converter: handing results on, and taking files from other apps (grown out of office-apps/native/; the source is converter-app/native/, copied in by build-www.py).
 *  outClear(), then for each file outBegin({name}) + outChunk({data: base64}) ..., then deliver({mode}):
 *    "share"    the share sheet with all files
 *    "photos"   pictures and videos into the gallery (Pictures / Movies / MES Converter)
 *    "download" Download/MES Converter, folders inside "name" stay folders
 *    "files"    the system's window: one file "save as", several into a folder of the person's choice
 *  takeOpened() + "opened" event: files other apps opened in or shared with this app.
 */
@CapacitorPlugin(name = "AppSave")
public class AppSavePlugin extends Plugin {
    private static final ArrayList<File> opened = new ArrayList<>();
    private static AppSavePlugin live;
    private static final String FOLDER = "MES Converter";
    private final ArrayList<String> out = new ArrayList<>();   // names below cache/out

    @Override
    public void load() { live = this; }

    public static void addFromIntent(Activity a, Intent it) {
        if (it == null) return;
        ArrayList<Uri> uris = new ArrayList<>();
        String act = it.getAction();
        if (Intent.ACTION_VIEW.equals(act) && it.getData() != null) uris.add(it.getData());
        else if (Intent.ACTION_SEND.equals(act)) {
            Uri u = it.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) {
            ArrayList<Uri> l = it.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (l != null) uris.addAll(l);
        }
        it.setAction(null);
        it.setData(null);
        addUris(a, uris);
    }

    private static void addUris(Activity a, ArrayList<Uri> uris) {
        if (uris.isEmpty()) return;
        File dir = new File(a.getCacheDir(), "in");
        dir.mkdirs();
        // a long video takes a while to copy: never on the app's main thread
        new Thread(() -> {
            int bad = 0;
            boolean added = false;
            for (Uri u : uris) {
                String name = null;
                try (Cursor c = a.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst()) name = c.getString(0);
                } catch (Exception ignored) { }
                if (name == null) name = u.getLastPathSegment() != null ? u.getLastPathSegment() : "file";
                File f = place(dir, name);
                try (InputStream in = a.getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(f)) {
                    copy(in, os);
                    synchronized (opened) { opened.add(f); }
                    added = true;
                } catch (Exception e) {
                    bad++;
                    f.delete();
                    if (f.getParentFile() != null) f.getParentFile().delete();
                }
            }
            final int n = bad;
            if (n > 0) a.runOnUiThread(() -> android.widget.Toast.makeText(a, n == 1 ? "That file could not be opened. Use Choose files in the app instead." : n + " files could not be opened. Use Choose files in the app instead.", android.widget.Toast.LENGTH_LONG).show());
            if (added && live != null) live.notifyListeners("opened", new JSObject());
        }).start();
    }

    private static File place(File dir, String name) {
        File sub = new File(dir, Long.toString(System.nanoTime(), 36));
        sub.mkdirs();
        name = clean(name);
        return new File(sub, name.length() > 120 ? name.substring(name.length() - 120) : name);
    }

    private static String clean(String n) { return n.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_"); }

    private static void copy(InputStream in, OutputStream os) throws java.io.IOException {
        byte[] b = new byte[65536];
        int n;
        while ((n = in.read(b)) > 0) os.write(b, 0, n);
    }

    /** the clock and battery at the top: light on a dark page, dark on a light one (the activity is not restarted when night mode changes) */
    @PluginMethod
    public void bars(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getActivity().getWindow(), getActivity().getWindow().getDecorView());
            c.setAppearanceLightStatusBars(!dark); c.setAppearanceLightNavigationBars(!dark);
            call.resolve();
        });
    }

    @PluginMethod
    public void takeOpened(PluginCall call) {
        JSArray arr = new JSArray();
        synchronized (opened) {
            for (File f : opened) { JSObject o = new JSObject(); o.put("name", f.getName()); o.put("path", f.getAbsolutePath()); arr.put(o); }
            opened.clear();
        }
        JSObject r = new JSObject();
        r.put("files", arr);
        call.resolve(r);
    }

    /** Text on the clipboard (Android's WebView does not let a page read it). */
    @PluginMethod
    public void clipText(PluginCall call) {
        JSObject r = new JSObject();
        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData d = cm == null ? null : cm.getPrimaryClip();
        CharSequence t = d == null || d.getItemCount() == 0 ? null : d.getItemAt(0).coerceToText(getContext());
        r.put("text", t == null ? "" : t.toString());
        call.resolve(r);
    }

    /** Only files this app itself put into its cache (addFromIntent) can be read or removed. */
    private File ours(PluginCall call) {
        try {
            String p = call.getString("path"), dir = new File(getContext().getCacheDir(), "in").getCanonicalPath() + File.separator;
            File f = p == null ? null : new File(p).getCanonicalFile();
            return f != null && f.getPath().startsWith(dir) ? f : null;
        } catch (Exception e) { return null; }
    }

    /** readPart({path, at, len}): a piece of a handed-over file as base64, empty at its end */
    @PluginMethod
    public void readPart(PluginCall call) {
        File f = ours(call);
        if (f == null) { call.reject("not a file of this app"); return; }
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            double at = call.getData().optDouble("at", 0);
            byte[] b = new byte[(int) Math.min(8388608, Math.max(0, Math.min(call.getInt("len", 2097152), r.length() - (long) at)))];
            r.seek((long) at);
            r.readFully(b);
            JSObject o = new JSObject();
            o.put("data", Base64.encodeToString(b, Base64.NO_WRAP));
            call.resolve(o);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void dropFile(PluginCall call) {
        File f = ours(call);
        if (f != null && f.delete() && f.getParentFile() != null) f.getParentFile().delete();
        call.resolve();
    }

    /** pick(): videos and pictures from the gallery with Android's own picker; they arrive like shared files. (The web page's own file box can't read what the
     *  picker gives: "The requested file could not be read".) Answers {n: how many were picked}. */
    @PluginMethod
    public void pick(PluginCall call) {
        startActivityForResult(call, new ActivityResultContracts.PickMultipleVisualMedia(50).createIntent(getContext(),
                new PickVisualMediaRequest.Builder().setMediaType(ActivityResultContracts.PickVisualMedia.ImageAndVideo.INSTANCE).build()), "gallery");
    }

    @ActivityCallback
    private void gallery(PluginCall call, ActivityResult res) {
        ArrayList<Uri> l = new ArrayList<>();
        Intent d = res.getData();
        if (res.getResultCode() == Activity.RESULT_OK && d != null) {
            if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri());
            else if (d.getData() != null) l.add(d.getData());
        }
        addUris(getActivity(), l);
        if (call != null) { JSObject o = new JSObject(); o.put("n", l.size()); call.resolve(o); }
    }

    /** The screen stays on while a video is exported. */
    @PluginMethod
    public void awake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    private File outDir() { return new File(getContext().getCacheDir(), "out"); }

    private static void wipe(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) wipe(x);
        f.delete();
    }

    private static String mime(String name) {
        String e = name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        String m = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(e);
        return m != null ? m : "avif".equals(e) ? "image/avif" : "application/octet-stream";
    }

    private static String leaf(String n) { return n.substring(n.lastIndexOf('/') + 1); }

    private static String folderOf(String n) { return n.indexOf('/') < 0 ? "" : n.substring(0, n.lastIndexOf('/')); }

    @PluginMethod
    public void outClear(PluginCall call) {
        out.clear();
        wipe(outDir());
        call.resolve();
    }

    @PluginMethod
    public void outBegin(PluginCall call) {
        StringBuilder b = new StringBuilder();
        for (String p : call.getString("name", "file").split("/")) if (!p.isEmpty() && !p.equals(".") && !p.equals("..")) b.append(b.length() > 0 ? "/" : "").append(clean(p));
        String n = b.length() == 0 ? "file" : b.toString();
        File f = new File(outDir(), n);
        f.getParentFile().mkdirs();
        try { new FileOutputStream(f).close(); out.add(n); call.resolve(); } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void outChunk(PluginCall call) {
        if (out.isEmpty()) { call.reject("outBegin first"); return; }
        try (FileOutputStream o = new FileOutputStream(new File(outDir(), out.get(out.size() - 1)), true)) {
            o.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void deliver(PluginCall call) {
        if (out.isEmpty()) { call.reject("nothing to hand on"); return; }
        String mode = call.getString("mode", "share");
        if ("files".equals(mode)) {
            try {
                if (out.size() == 1) startActivityForResult(call, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime(out.get(0))).putExtra(Intent.EXTRA_TITLE, leaf(out.get(0))), "picked");
                else startActivityForResult(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "folder");
                return;
            } catch (Exception e) { mode = "download"; }   // a device without the system's file window
        }
        if ("share".equals(mode)) { share(call); return; }
        final boolean photos = "photos".equals(mode);
        final ArrayList<String> names = new ArrayList<>(out);
        new Thread(() -> {
            int good = 0;
            String why = "";
            for (String n : names) {
                String m = mime(n);
                boolean vid = photos && m.startsWith("video/"), img = photos && m.startsWith("image/");
                String rel = (vid ? "Movies/" : img ? "Pictures/" : "Download/") + FOLDER + (folderOf(n).isEmpty() ? "" : "/" + folderOf(n));
                Uri u = null;
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, leaf(n));
                    v.put(MediaStore.MediaColumns.MIME_TYPE, m);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel);
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    u = getContext().getContentResolver().insert(vid ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : img ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new Exception("the file could not be made");
                    write(n, u);
                    v.clear();
                    v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContext().getContentResolver().update(u, v, null, null);
                    good++;
                } catch (Exception e) {
                    why = e.getMessage();
                    if (u != null) getContext().getContentResolver().delete(u, null, null);
                }
            }
            if (good == 0) { call.reject("Could not save: " + why); return; }
            String where = photos ? "your gallery" : "Downloads / " + FOLDER;
            done(call, (good == 1 ? "Saved to " + where : good + " files saved to " + where) + (good < names.size() ? ". " + (names.size() - good) + " could not be saved: " + why : ""));
        }).start();
    }

    private void write(String n, Uri u) throws java.io.IOException {
        try (InputStream in = new FileInputStream(new File(outDir(), n)); OutputStream os = getContext().getContentResolver().openOutputStream(u, "rwt")) { copy(in, os); }
    }

    private static void done(PluginCall call, String msg) {
        JSObject r = new JSObject();
        r.put("saved", true);
        r.put("msg", msg);
        call.resolve(r);
    }

    private void share(PluginCall call) {
        ArrayList<Uri> l = new ArrayList<>();
        String type = null;
        for (String n : out) {
            l.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", new File(outDir(), n)));
            String m = mime(n);
            type = type == null || type.equals(m) ? m : type.split("/")[0].equals(m.split("/")[0]) ? m.split("/")[0] + "/*" : "*/*";
        }
        Intent send = new Intent(l.size() == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE).setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (l.size() == 1) send.putExtra(Intent.EXTRA_STREAM, l.get(0)).putExtra(Intent.EXTRA_TITLE, leaf(out.get(0)));
        else send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, l);
        ClipData d = ClipData.newRawUri("", l.get(0));
        for (int i = 1; i < l.size(); i++) d.addItem(new ClipData.Item(l.get(i)));
        send.setClipData(d);
        getActivity().startActivity(Intent.createChooser(send, l.size() == 1 ? "Share " + leaf(out.get(0)) : "Share " + l.size() + " files").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        call.resolve();
    }

    private static Uri target(ActivityResult res) { return res.getResultCode() == Activity.RESULT_OK && res.getData() != null ? res.getData().getData() : null; }

    private static void nothing(PluginCall call) {
        JSObject r = new JSObject();
        r.put("saved", false);
        call.resolve(r);
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult res) {
        if (call == null) return;
        Uri u = target(res);
        if (u == null || out.isEmpty()) { nothing(call); return; }
        new Thread(() -> { try { write(out.get(0), u); done(call, "Saved " + leaf(out.get(0))); } catch (Exception e) { call.reject(e.getMessage()); } }).start();
    }

    /** several files into a folder of the person's choice; the system gives a second file of the same name a number */
    @ActivityCallback
    private void folder(PluginCall call, ActivityResult res) {
        if (call == null) return;
        Uri tree = target(res);
        if (tree == null) { nothing(call); return; }
        final ArrayList<String> names = new ArrayList<>(out);
        new Thread(() -> {
            try {
                HashMap<String, Uri> dirs = new HashMap<>();
                dirs.put("", DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)));
                for (String n : names) write(n, DocumentsContract.createDocument(getContext().getContentResolver(), inside(dirs, folderOf(n)), mime(n), leaf(n)));
                done(call, names.size() + " files saved");
            } catch (Exception e) { call.reject("Not everything could be saved there: " + e.getMessage()); }
        }).start();
    }

    private Uri inside(HashMap<String, Uri> dirs, String path) throws Exception {
        Uri u = dirs.get(path);
        if (u == null) {
            u = DocumentsContract.createDocument(getContext().getContentResolver(), inside(dirs, folderOf(path)), DocumentsContract.Document.MIME_TYPE_DIR, leaf(path));
            dirs.put(path, u);
        }
        return u;
    }
}
