import Foundation
import Capacitor
import WidgetKit

/// The page (host.js) gives the widget its place, units and the forecast on the screen.
@objc(WidgetPlugin)
class WidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WidgetPlugin"
    let jsName = "MESWidget"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)]

    @objc func set(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), WxStore.save(json) else { call.reject("not kept"); return }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
