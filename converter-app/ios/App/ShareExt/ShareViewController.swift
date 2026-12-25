import UIKit
import UniformTypeIdentifiers

/// "MES Converter" in the share sheet of Photos, Files and other apps: puts copies of all shared files into the folder the app and this extension
/// have in common (App Group), then opens the app, which takes them from there (OpenedFiles.collect). Nothing leaves the device.
class ShareViewController: UIViewController {
    private let label = UILabel(), done = UIButton(configuration: .borderedProminent()), wheel = UIActivityIndicatorView(style: .medium)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        label.font = .preferredFont(forTextStyle: .headline); label.numberOfLines = 0; label.textAlignment = .center
        done.setTitle("Done", for: .normal); done.isHidden = true
        done.addAction(UIAction { [weak self] _ in self?.extensionContext?.completeRequest(returningItems: nil) }, for: .touchUpInside)
        let s = UIStackView(arrangedSubviews: [wheel, label, done]); s.axis = .vertical; s.spacing = 18; s.alignment = .center
        s.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(s)
        NSLayoutConstraint.activate([s.centerXAnchor.constraint(equalTo: view.centerXAnchor), s.centerYAnchor.constraint(equalTo: view.centerYAnchor), s.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -48)])
        wheel.startAnimating()
        Task { await take() }
    }

    private func take() async {
        let all = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        label.text = all.count == 1 ? "Adding the file…" : "Adding \(all.count) files…"
        var n = 0
        if let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.fm.mes.converter")?.appendingPathComponent("in", isDirectory: true) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            for (i, p) in all.enumerated() where await copy(p, to: dir, number: i) { n += 1 }
        }
        wheel.stopAnimating()
        if n == 0 { label.text = "These files can't be read."; done.isHidden = false; return }
        if open() { extensionContext?.completeRequest(returningItems: nil); return }
        label.text = "\(n == 1 ? "The file is" : "\(n) files are") waiting in MES Converter. Open the app to go on."; done.isHidden = false
    }

    /// The file as it is (no picture is unpacked in memory: an extension has only little)
    private func copy(_ p: NSItemProvider, to dir: URL, number: Int) async -> Bool {
        let kind = p.registeredTypeIdentifiers.first { UTType($0)?.conforms(to: .data) ?? false } ?? UTType.data.identifier
        return await withCheckedContinuation { c in
            p.loadFileRepresentation(forTypeIdentifier: kind) { url, _ in
                guard let url else { c.resume(returning: false); return }
                let dest = dir.appendingPathComponent(String(format: "%04d%@-%@", number, String(UUID().uuidString.prefix(4)), url.lastPathComponent))
                c.resume(returning: (try? FileManager.default.copyItem(at: url, to: dest)) != nil)
            }
        }
    }

    private func open() -> Bool {
        var r: UIResponder? = self
        while let x = r { if let app = x as? UIApplication { app.open(URL(string: "mesconverter://shared")!, options: [:], completionHandler: nil); return true }; r = x.next }
        return false
    }
}
