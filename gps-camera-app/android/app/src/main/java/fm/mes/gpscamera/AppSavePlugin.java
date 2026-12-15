package fm.mes.gpscamera;

import android.app.Activity;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.provider.OpenableColumns;
import com.getcapacitor.JSArray;
import java.util.ArrayList;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * MES app save helper (Android):
 *  saveBegin({name}), saveChunk({data: base64}), saveEnd({mode: "share" | "save" | "download", mime, folder}) - a finished file to the share
 *  sheet, or saved into the phone's gallery (Pictures/<folder>) for images and Download/<folder> for anything else
 *  (MediaStore, Android 10+; older phones get the share sheet).
 */
@CapacitorPlugin(name = "AppSave")
public class AppSavePlugin extends Plugin {
    private static final ArrayList<File> opened = new ArrayList<>();
    private static AppSavePlugin live;
    private File out;

    @Override
    public void load() { live = this; }

    /** PDFs another app opened or shared with MES GPS Camera (VIEW / SEND / SEND_MULTIPLE): copied into cache/in, then "opened" fires. */
    public static void addFromIntent(Activity a, Intent it) {
        if (it == null) return;
        ArrayList<Uri> uris = new ArrayList<>();
        String act = it.getAction();
        if (Intent.ACTION_VIEW.equals(act) && it.getData() != null) uris.add(it.getData());
        else if (Intent.ACTION_SEND.equals(act)) { Uri u = it.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) uris.add(u); }
        else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) { ArrayList<Uri> l = it.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) uris.addAll(l); }
        if (uris.isEmpty()) return;
        File dir = new File(a.getCacheDir(), "in"); dir.mkdirs();
        boolean added = false;
        for (Uri u : uris) {
            String name = "photo.jpg";
            try (Cursor c = a.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            } catch (Exception ignored) { if (u.getLastPathSegment() != null) name = u.getLastPathSegment(); }
            name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            File sub = new File(dir, Long.toString(System.nanoTime(), 36)); sub.mkdirs();
            File f = new File(sub, name);
            try (InputStream in = a.getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(f)) {
                byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) os.write(b, 0, n);
                synchronized (opened) { opened.add(f); } added = true;
            } catch (Exception ignored) {}
        }
        it.setAction(null); it.setData(null);
        if (added && live != null) live.notifyListeners("opened", new JSObject());
    }

    @PluginMethod
    public void takeOpened(PluginCall call) {
        JSArray arr = new JSArray();
        synchronized (opened) { for (File f : opened) { JSObject o = new JSObject(); o.put("name", f.getName()); o.put("path", f.getAbsolutePath()); arr.put(o); } opened.clear(); }
        JSObject r = new JSObject(); r.put("files", arr); call.resolve(r);
    }
    private String outName;

    @PluginMethod
    public void saveBegin(PluginCall call) {
        String name = call.getString("name", "file");
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        File dir = new File(getContext().getCacheDir(), "out");
        dir.mkdirs();
        File[] old = dir.listFiles(); if (old != null) for (File f : old) f.delete();
        out = new File(dir, name); outName = name;
        try { new FileOutputStream(out).close(); call.resolve(); } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void saveChunk(PluginCall call) {
        if (out == null) { call.reject("saveBegin first"); return; }
        try (FileOutputStream o = new FileOutputStream(out, true)) {
            o.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT)); call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void saveEnd(PluginCall call) {
        if (out == null) { call.reject("saveBegin first"); return; }
        String mode = call.getString("mode", "share"), mime = call.getString("mime", "application/octet-stream");
        String folder = call.getString("folder", "MES");
        JSObject r = new JSObject();
        if ("print".equals(mode)) {
            final File pf = out; final String pn = outName;
            getActivity().runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getActivity().getSystemService(android.content.Context.PRINT_SERVICE);
                pm.print(pn, new PrintDocumentAdapter() {
                    @Override public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback cb, Bundle b) {
                        if (c.isCanceled()) { cb.onLayoutCancelled(); return; }
                        cb.onLayoutFinished(new PrintDocumentInfo.Builder(pn).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), true);
                    }
                    @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor dest, CancellationSignal c, WriteResultCallback cb) {
                        try (InputStream in = new FileInputStream(pf); OutputStream os = new FileOutputStream(dest.getFileDescriptor())) {
                            byte[] bb = new byte[65536]; int k; while ((k = in.read(bb)) > 0) os.write(bb, 0, k);
                            cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
                        } catch (Exception e) { cb.onWriteFailed(e.getMessage()); }
                    }
                }, null);
            });
            call.resolve(r); return;
        }
        if (("save".equals(mode) || "download".equals(mode)) && Build.VERSION.SDK_INT >= 29) {
            boolean img = "save".equals(mode) && mime.startsWith("image/");
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, outName);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, (img ? "Pictures/" : "Download/") + folder);
                Uri base = img ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                Uri u = getContext().getContentResolver().insert(base, v);
                if (u == null) throw new Exception("could not create the file");
                try (InputStream in = new FileInputStream(out); OutputStream os = getContext().getContentResolver().openOutputStream(u)) {
                    byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) os.write(b, 0, n);
                }
                r.put("msg", (img ? "Saved to your gallery (Pictures / " + folder + "): " : "Saved to Downloads / " + folder + ": ") + outName);
                r.put("saved", true);
                call.resolve(r); return;
            } catch (Exception e) { r.put("msg", "Could not save (" + e.getMessage() + "), opened the share sheet instead"); }
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TITLE, outName).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent ch = Intent.createChooser(send, "Share " + outName);
        ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(ch);
        if (!r.has("msg")) r.put("msg", "Opened the share sheet for " + outName);
        call.resolve(r);
    }
}
