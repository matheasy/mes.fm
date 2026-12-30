package fm.mes.calculators;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** immersive({on}): clock and buttons away while a picture fills a phone held sideways; look({dark}): the page's colour. Source: app-bundles/native/ */
@CapacitorPlugin(name = "MesShell")
public class MesShellPlugin extends Plugin {
    @PluginMethod
    public void immersive(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> { ((MainActivity) getActivity()).immersive(on); call.resolve(); });
    }

    /** The phone's share sheet for a link or text: Android's web view has no navigator.share. */
    @PluginMethod
    public void share(PluginCall call) {
        String url = call.getString("url", ""), text = call.getString("text", ""), all = text.isEmpty() || url.isEmpty() || text.contains(url) ? (text.isEmpty() ? url : text) : text + "\n" + url;
        android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, all).putExtra(android.content.Intent.EXTRA_SUBJECT, call.getString("title", ""));
        getActivity().runOnUiThread(() -> { getActivity().startActivity(android.content.Intent.createChooser(i, null)); call.resolve(); });
    }

    @PluginMethod
    public void look(PluginCall call) {
        boolean d = Boolean.TRUE.equals(call.getBoolean("dark", false)), t = Boolean.TRUE.equals(call.getBoolean("tabs", false));
        getActivity().runOnUiThread(() -> { ((MainActivity) getActivity()).look(d, t); call.resolve(); });
    }
}
