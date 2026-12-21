import UIKit
import Capacitor

/// Registers the app's own Capacitor plugin (MesMedia).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MesMediaPlugin())
    }
}
