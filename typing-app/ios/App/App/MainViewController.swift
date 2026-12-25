import UIKit
import Capacitor

/// Shared by the MES bundle apps (source: app-bundles/native/, copied in by app-bundles/phone.py; do not edit the copy).
/// The pages of a bundle fill the web view edge to edge (position: fixed; 0), so the web view itself stays inside the safe area:
/// ShellViewController paints the strip under the clock in the app's bar colour and the strip under the home line in the page's colour.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppSavePlugin())
        bridge?.registerPluginInstance(MesShellPlugin())
        bridge?.registerPluginInstance(MesSpeechPlugin())
    }
}

class ShellViewController: UIViewController {
    static weak var current: ShellViewController?
    private let web = MainViewController()
    private let top = UIView()
    private var tabs = false
    private var bottom: NSLayoutConstraint!, bottomFull: NSLayoutConstraint!
    private var immersive = false
    private var page = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 22 / 255, green: 25 / 255, blue: 29 / 255, alpha: 1) : .white }

    override func viewDidLoad() {
        super.viewDidLoad()
        ShellViewController.current = self
        top.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 11 / 255, green: 58 / 255, blue: 86 / 255, alpha: 1) : UIColor(red: 7 / 255, green: 89 / 255, blue: 133 / 255, alpha: 1) }
        view.backgroundColor = page
        addChild(web)
        for v in [top, web.view!] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        let s = view.safeAreaLayoutGuide
        bottom = web.view.bottomAnchor.constraint(equalTo: s.bottomAnchor)
        bottomFull = web.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        NSLayoutConstraint.activate([
            top.topAnchor.constraint(equalTo: view.topAnchor), top.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            top.trailingAnchor.constraint(equalTo: view.trailingAnchor), top.bottomAnchor.constraint(equalTo: s.topAnchor),
            web.view.topAnchor.constraint(equalTo: s.topAnchor), web.view.leadingAnchor.constraint(equalTo: s.leadingAnchor),
            web.view.trailingAnchor.constraint(equalTo: s.trailingAnchor), bottom
        ])
        web.didMove(toParent: self)
    }

    func set(immersive on: Bool, dark: Bool?, tabs t: Bool? = nil) {
        if let t = t { tabs = t }
        if let d = dark { top.backgroundColor = d ? UIColor(red: 11 / 255, green: 58 / 255, blue: 86 / 255, alpha: 1) : UIColor(red: 7 / 255, green: 89 / 255, blue: 133 / 255, alpha: 1); page = d ? UIColor(red: 22 / 255, green: 25 / 255, blue: 29 / 255, alpha: 1) : .white }
        immersive = on
        view.backgroundColor = on ? UIColor(red: 5 / 255, green: 7 / 255, blue: 13 / 255, alpha: 1) : tabs ? top.backgroundColor : page   /* a tab bar at the bottom goes on under the home line */
        bottom.isActive = false; bottomFull.isActive = false
        (on ? bottomFull : bottom).isActive = true
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersStatusBarHidden: Bool { immersive }
    override var prefersHomeIndicatorAutoHidden: Bool { immersive }
}

/// immersive({on}): the picture fills a phone held sideways, so clock and home line go away; look({dark, tabs}): the page's colour, tab bar at the bottom.
@objc(MesShellPlugin)
class MesShellPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "MesShellPlugin"
    let jsName = "MesShell"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "immersive", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "look", returnType: CAPPluginReturnPromise)
    ]
    private static var on = false

    @objc func immersive(_ call: CAPPluginCall) {
        let v = call.getBool("on") ?? false
        DispatchQueue.main.async { MesShellPlugin.on = v; ShellViewController.current?.set(immersive: v, dark: nil); call.resolve() }
    }

    @objc func look(_ call: CAPPluginCall) {
        let d = call.getBool("dark") ?? false, t = call.getBool("tabs") ?? false
        DispatchQueue.main.async { ShellViewController.current?.set(immersive: MesShellPlugin.on, dark: d, tabs: t); call.resolve() }
    }
}
