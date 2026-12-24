import UIKit
import Capacitor

/// Registers the app's own Capacitor plugins (source: calendar-app/native/, copied in by build-www.py; do not edit the copy).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppSavePlugin())
        bridge?.registerPluginInstance(ReminderPlugin())
    }
}
