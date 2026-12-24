import Capacitor
import UIKit
import UserNotifications

/// Pressed notifications, the Snooze button and opened links. Set up in AppDelegate, because a pressed button can start the app without a window.
/// Source: calendar-app/native/, copied in by build-www.py; do not edit the copy.
class ReminderCenter: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ReminderCenter()
    static let category = "mes-reminder"
    var waiting: [String: String] = [:]
    weak var plugin: ReminderPlugin?

    func start() {
        let c = UNUserNotificationCenter.current()
        c.delegate = self
        c.setNotificationCategories([UNNotificationCategory(identifier: Self.category, actions: [UNNotificationAction(identifier: "snooze", title: "Snooze 10 min", options: [])], intentIdentifiers: [], options: [])])
    }

    func open(_ kind: String, _ value: String) { waiting = [kind: value]; plugin?.notifyListeners("opened", data: [:]) }

    func link(_ url: URL?) { if let u = url, u.scheme == "https" { open("link", u.absoluteString) } }

    // also while the app is open
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list, .sound]) }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let r = response.notification.request
        if response.actionIdentifier == "snooze", let c = r.content.mutableCopy() as? UNMutableNotificationContent {
            c.body = "Snoozed for 10 minutes"
            center.add(UNNotificationRequest(identifier: "snooze." + r.identifier, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 600, repeats: false))) { _ in DispatchQueue.main.async(execute: done) }
            return
        }
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier, let id = r.content.userInfo["item"] as? String, !id.isEmpty { open("item", id) }
        done()
    }
}

/// What calendar-app/phone.js can ask the iPhone for.
@objc(ReminderPlugin)
public class ReminderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReminderPlugin"
    public let jsName = "Reminder"
    public let pluginMethods: [CAPPluginMethod] = ["state", "ask", "plan", "keep", "kept", "takeOpened", "settings", "share"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private let center = UNUserNotificationCenter.current()

    override public func load() { ReminderCenter.shared.plugin = self }

    private func answer(_ call: CAPPluginCall) {
        center.getNotificationSettings { s in
            let on = s.authorizationStatus == .authorized || s.authorizationStatus == .provisional || s.authorizationStatus == .ephemeral
            let f = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? ""
            call.resolve(["notes": on ? "yes" : s.authorizationStatus == .notDetermined ? "ask" : "no", "exact": true, "max": 60, "h24": !f.contains("a")])
        }
    }

    @objc func state(_ call: CAPPluginCall) { answer(call) }
    @objc func ask(_ call: CAPPluginCall) { center.requestAuthorization(options: [.alert, .sound]) { _, _ in self.answer(call) } }
    @objc func takeOpened(_ call: CAPPluginCall) { DispatchQueue.main.async { call.resolve(ReminderCenter.shared.waiting); ReminderCenter.shared.waiting = [:] } }
    @objc func keep(_ call: CAPPluginCall) { UserDefaults.standard.set(call.getString("data") ?? "", forKey: "mes-reminders"); call.resolve() }
    @objc func kept(_ call: CAPPluginCall) { call.resolve(["data": UserDefaults.standard.string(forKey: "mes-reminders") ?? ""]) }
    @objc func settings(_ call: CAPPluginCall) { DispatchQueue.main.async { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }; call.resolve() } }

    @objc func share(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return call.resolve() }
            let a = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            a.popoverPresentationController?.sourceView = vc.view
            a.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
            a.popoverPresentationController?.permittedArrowDirections = []
            vc.present(a, animated: true) { call.resolve() }
        }
    }

    /// a new plan: entries of the old one that are gone are taken out, the others are written over
    @objc func plan(_ call: CAPPluginCall) {
        let list = (call.getArray("list") ?? []).compactMap { $0 as? [String: Any] }, ids = Set(list.map { "r." + (($0["id"] as? String) ?? "") })
        center.getPendingNotificationRequests { old in
            self.center.removePendingNotificationRequests(withIdentifiers: old.map { $0.identifier }.filter { $0.hasPrefix("r.") && !ids.contains($0) })
            let g = DispatchGroup()
            var failed = 0
            for x in list {
                guard let id = x["id"] as? String, let t = ReminderTime.trigger(x) else { failed += 1; continue }
                let c = UNMutableNotificationContent()
                c.title = (x["title"] as? String) ?? "Reminder"; c.body = (x["body"] as? String) ?? ""; c.sound = .default
                c.userInfo = ["item": (x["item"] as? String) ?? ""]
                if (x["item"] as? String)?.isEmpty == false { c.categoryIdentifier = ReminderCenter.category }
                g.enter()
                self.center.add(UNNotificationRequest(identifier: "r." + id, content: c, trigger: t)) { e in DispatchQueue.main.async { if e != nil { failed += 1 }; g.leave() } }
            }
            g.notify(queue: .main) { call.resolve(["set": list.count - failed, "failed": failed]) }
        }
    }
}
