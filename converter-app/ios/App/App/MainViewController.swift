import UIKit
import Capacitor

/// Registers the app's own Capacitor plugin (source: converter-app/native/, copied in by build-www.py; do not edit the copy).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppSavePlugin())
    }
}
