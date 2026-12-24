package fm.mes.video;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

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
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

/**
 * MES Video Editor's own copy, grown out of office-apps/native/ (adds: videos into Photos / the gallery, reading a handed-over file in pieces, keeping the screen on).
 *  saveBegin({name}), saveChunk({data: base64}), saveEnd({mode, mime, folder}):
 *    "save"     pictures into the gallery (Pictures/<folder>), anything else into Download/<folder>
 *    "download" Download/<folder>
 *    "files"    the system's "save as" window (any folder, Google Drive, OneDrive...)
 *    "keep"     Download/<folder>, writing over the file of that name this app made before (automatic copies)
 *    "share"    the share sheet
 *    "print"    an HTML page to the print window (printer or Save as PDF)
 *  takeOpened() + "opened" event: files and texts other apps opened in or shared with this app.
 */
@CapacitorPlugin(name = "AppSave")
public class AppSavePlugin extends Plugin {
    private static final ArrayList<File> opened = new ArrayList<>();
    private static AppSavePlugin live;
    private File out;
    private String outName;
    private WebView printView;   // kept while the print window reads from it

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
            if (n > 0) a.runOnUiThread(() -> android.widget.Toast.makeText(a, n == 1 ? "That file could not be opened. Use + Import in the app instead." : n + " files could not be opened. Use + Import in the app instead.", android.widget.Toast.LENGTH_LONG).show());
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

    @PluginMethod
    public void saveBegin(PluginCall call) {
        outName = clean(call.getString("name", "file"));
        File dir = new File(getContext().getCacheDir(), "out");
        dir.mkdirs();
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        out = new File(dir, outName);
        try { new FileOutputStream(out).close(); call.resolve(); } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void saveChunk(PluginCall call) {
        if (out == null) { call.reject("saveBegin first"); return; }
        try (FileOutputStream o = new FileOutputStream(out, true)) {
            o.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void saveEnd(PluginCall call) {
        if (out == null) { call.reject("saveBegin first"); return; }
        String mode = call.getString("mode", "share"), mime = call.getString("mime", "application/octet-stream"), folder = call.getString("folder", "MES");
        if ("print".equals(mode)) { print(call); return; }
        if ("files".equals(mode)) {
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, outName);
            try { startActivityForResult(call, i, "picked"); return; } catch (Exception e) { mode = "download"; }
        }
        JSObject r = new JSObject();
        if (!"share".equals(mode) && Build.VERSION.SDK_INT >= 29) {
            boolean vid = "save".equals(mode) && mime.startsWith("video/"), img = vid || "save".equals(mode) && mime.startsWith("image/");
            Uri base = vid ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : img ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            String rel = (vid ? "Movies/" : img ? "Pictures/" : "Download/") + folder;
            try {
                Uri u = "keep".equals(mode) ? mine(base, rel) : null;
                if (u == null) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, outName);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel);
                    u = getContext().getContentResolver().insert(base, v);
                }
                if (u == null) throw new Exception("could not create the file");
                try (InputStream in = new FileInputStream(out); OutputStream os = getContext().getContentResolver().openOutputStream(u, "rwt")) { copy(in, os); }
                r.put("msg", (img ? "Saved to your gallery (" + (vid ? "Movies" : "Pictures") + " / " + folder + "): " : "Saved to Downloads / " + folder + ": ") + outName);
                r.put("saved", true);
                call.resolve(r);
                return;
            } catch (Exception e) {
                if ("keep".equals(mode)) { call.reject(e.getMessage()); return; }
                r.put("msg", "Could not save (" + e.getMessage() + "), opened the share sheet instead");
            }
        }
        if ("keep".equals(mode)) { call.reject("needs Android 10"); return; }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TITLE, outName).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(outName, uri));
        Intent ch = Intent.createChooser(send, "Share " + outName);
        ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(ch);
        call.resolve(r);
    }

    /** The file of this name this app put there before (Android only shows an app its own files). */
    private Uri mine(Uri base, String rel) {
        try (Cursor c = getContext().getContentResolver().query(base, new String[]{MediaStore.MediaColumns._ID},
                MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{outName, rel + "/"}, null)) {
            return c != null && c.moveToFirst() ? ContentUris.withAppendedId(base, c.getLong(0)) : null;
        } catch (Exception e) { return null; }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult res) {
        if (call == null) return;
        JSObject r = new JSObject();
        Uri u = res.getResultCode() == Activity.RESULT_OK && res.getData() != null ? res.getData().getData() : null;
        if (u == null) { r.put("saved", false); call.resolve(r); return; }
        try (InputStream in = new FileInputStream(out); OutputStream os = getContext().getContentResolver().openOutputStream(u, "rwt")) {
            copy(in, os);
            r.put("saved", true);
            r.put("msg", "Saved " + outName);
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    private void print(PluginCall call) {
        final File f = out;
        final String title = outName.replaceAll("(?i)\\.html$", "");
        getActivity().runOnUiThread(() -> {
            try {
                printView = new WebView(getActivity());
                printView.getSettings().setAllowFileAccess(true);
                printView.setWebViewClient(new WebViewClient() {
                    private boolean done;
                    @Override public void onPageFinished(WebView v, String url) {
                        if (done) return;
                        done = true;
                        PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        pm.print(title, v.createPrintDocumentAdapter(title), new PrintAttributes.Builder().build());
                        call.resolve(new JSObject());
                    }
                });
                printView.loadUrl(Uri.fromFile(f).toString());
            } catch (Exception e) { call.reject(e.getMessage()); }
        });
    }
}
