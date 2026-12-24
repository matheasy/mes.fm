import UIKit
import Capacitor

/// Shared by the MES document apps (source: office-apps/native/, copied in by build-www.py; do not edit the copy).
/// Registers the app's own Capacitor plugin (AppSave) and passes on the Apple Pencil's double tap / squeeze.
class MainViewController: CAPBridgeViewController, UIPencilInteractionDelegate {
    private let save = AppSavePlugin()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(save)
        let p = UIPencilInteraction()
        p.delegate = self
        view.addInteraction(p)
    }

    func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        if UIPencilInteraction.preferredTapAction == .ignore { return }
        save.notifyListeners("pencil", data: [:])
    }
}
