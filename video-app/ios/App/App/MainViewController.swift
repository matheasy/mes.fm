import UIKit
import Capacitor

/// Registers the app's own Capacitor plugin (AppSave) and passes on the Apple Pencil's double tap / squeeze.
class MainViewController: CAPBridgeViewController, UIPencilInteractionDelegate {
    private let save = AppSavePlugin()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(save)
        let p = UIPencilInteraction()
        p.delegate = self
        view.addInteraction(p)
        webView?.isOpaque = false
        webView?.backgroundColor = UIColor(red: 24 / 255, green: 29 / 255, blue: 38 / 255, alpha: 1)
    }

    // the editor is always dark, so the clock is always light
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        if UIPencilInteraction.preferredTapAction == .ignore { return }
        save.notifyListeners("pencil", data: [:])
    }
}
