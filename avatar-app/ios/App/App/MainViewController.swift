import UIKit
import Capacitor

/// Registers the app's own Capacitor plugin (files, share sheet, speech).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AvatarNativePlugin())
    }
}
