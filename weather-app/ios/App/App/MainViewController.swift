import UIKit
import Capacitor

/// Registers the app's own Capacitor plugins (source: weather-app/native/, copied in by build-www.py; do not edit the copy).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppSavePlugin())
        bridge?.registerPluginInstance(WidgetPlugin())
        if #available(iOS 26.0, *), let s = webView?.scrollView { s.topEdgeEffect.isHidden = true; s.bottomEdgeEffect.isHidden = true }
    }
}
