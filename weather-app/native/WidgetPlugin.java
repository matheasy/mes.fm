package fm.mes.weather;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The page (host.js) gives the widget its place, units and the forecast on the screen. */
@CapacitorPlugin(name = "MESWidget")
public class WidgetPlugin extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        String json = call.getString("json"); if (json == null) { call.reject("nothing"); return; }
        WeatherWidget.store(getContext(), json); WeatherWidget.paintAll(getContext()); call.resolve();
    }
}
