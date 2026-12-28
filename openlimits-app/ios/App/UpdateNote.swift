import SwiftUI

/// "A new version is ready", with Update (opens the app's page in the App Store) and Later (not for 3 days). Asks Apple's public lookup (itunes.apple.com) for the newest version, at most every 6 hours;
/// nothing about the person is sent. The same file is in dimvolume-app and openlimits-app. Test in a debug build: launch argument -updtest
final class UpdateNote: ObservableObject {
    @Published var version: String?
    private var page: URL?
    private let store = UserDefaults.standard
    static let later: TimeInterval = 3 * 24 * 3600

    static func newer(_ a: String, than b: String) -> Bool { a.compare(b, options: .numeric) == .orderedDescending }
    static func due(_ v: String, put: String?, at: Date?, now: Date = Date()) -> Bool { v != put || abs(now.timeIntervalSince(at ?? .distantPast)) > later }

    func check() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-updtest") { got("99.0", "https://apps.apple.com/app/id6835241493"); return }
        #endif
        if let v = store.string(forKey: "updSeen"), let u = store.string(forKey: "updPage"), let at = store.object(forKey: "updAt") as? Date, abs(at.timeIntervalSinceNow) < 6 * 3600 { got(v, u); return }
        guard let id = Bundle.main.bundleIdentifier, let url = URL(string: "https://itunes.apple.com/lookup?bundleId=\(id)&t=\(Int(Date().timeIntervalSince1970))") else { return }
        URLSession(configuration: .ephemeral).dataTask(with: url) { d, _, _ in
            guard let d, let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let r = (j["results"] as? [[String: Any]])?.first,
                  let v = r["version"] as? String, let n = r["trackId"] as? Int else { return }
            DispatchQueue.main.async {
                self.store.set(v, forKey: "updSeen"); self.store.set("https://apps.apple.com/app/id\(n)", forKey: "updPage"); self.store.set(Date(), forKey: "updAt")
                self.got(v, "https://apps.apple.com/app/id\(n)")
            }
        }.resume()
    }
    private func got(_ v: String, _ u: String) {
        let own = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
        page = URL(string: u)
        version = Self.newer(v, than: own) && Self.due(v, put: store.string(forKey: "updLater"), at: store.object(forKey: "updLaterAt") as? Date) ? v : nil
    }
    func open() { if let page { UIApplication.shared.open(page) } }
    func putOff() { store.set(version, forKey: "updLater"); store.set(Date(), forKey: "updLaterAt"); version = nil }
}

struct UpdateCard: View {
    @StateObject private var note = UpdateNote()
    @Environment(\.scenePhase) private var phase
    var body: some View {
        VStack(spacing: 0) {   // not a Group: an empty Group never "appears"
            if let v = note.version {
                HStack(spacing: 8) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Version \(v) is ready").font(.headline)
                        Text("Fixes and new features.").font(.footnote).foregroundColor(.secondary)
                    }
                    Spacer(minLength: 4)
                    Button("Update") { note.open() }.buttonStyle(.borderedProminent)
                    Button("Later") { note.putOff() }.buttonStyle(.borderless).padding(.vertical, 8)
                }
                .padding(12).background(RoundedRectangle(cornerRadius: 14).fill(Color.accentColor.opacity(0.14)))
            }
        }
        .onAppear { note.check() }
        .onChange(of: phase) { if $0 == .active { note.check() } }
    }
}
