import UIKit
import Capacitor

/// MES Keys (source: keys-app/native/, copied in by build-www.py): office-apps/native/MainViewController.swift plus KeysPlugin.
/// Registers the app's own Capacitor plugin (AppSave) and passes on the Apple Pencil's double tap / squeeze.
class MainViewController: CAPBridgeViewController, UIPencilInteractionDelegate {
    private let save = AppSavePlugin()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(save)
        bridge?.registerPluginInstance(KeysPlugin())
        // iOS 26+ tints the clock's strip with the start colour ("scroll edge effect"): the page paints that strip itself
        if #available(iOS 26.0, *), let s = webView?.scrollView { s.topEdgeEffect.isHidden = true; s.bottomEdgeEffect.isHidden = true }
        let p = UIPencilInteraction()
        p.delegate = self
        view.addInteraction(p)
        loading = webView?.observe(\.isLoading, options: [.new]) { [weak self] _, c in if c.newValue == false { self?.takeKeys() } }
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.takeKeys() }
    }

    // A keyboard case or Bluetooth keyboard: outside text boxes the page only hears keys when the web view was made "first responder"
    // AFTER the page had loaded (earlier, or by a tap, does not do it). Also when the app comes back.
    private var loading: NSKeyValueObservation?
    private func takeKeys() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let self = self, self.presentedViewController == nil else { return }
            self.webView?.becomeFirstResponder()
        }
    }

    func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        if UIPencilInteraction.preferredTapAction == .ignore { return }
        save.notifyListeners("pencil", data: [:])
    }
}
