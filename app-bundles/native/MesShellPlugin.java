package {{PKG}};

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

    @PluginMethod
    public void look(PluginCall call) {
        boolean d = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> { ((MainActivity) getActivity()).look(d); call.resolve(); });
    }
}
