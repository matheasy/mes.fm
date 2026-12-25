import WidgetKit
import SwiftUI

/// The weather at the place chosen in the app, on the home screen and the lock screen.
/// One forecast gives an entry for every hour of the next day, so the widget moves on by itself; a new one is asked for when the server says that one is due.
struct WxEntry: TimelineEntry { let date: Date; let name: String; let g: WxGlance?; let old: String?; let hint: String }

struct WxProvider: TimelineProvider {
    func placeholder(in context: Context) -> WxEntry { Self.sample }
    static let sample = WxEntry(date: Date(), name: "Vancouver", g: WxGlance(temp: "12°", c: 12, sym: "partlycloudy_day", text: "Partly cloudy", hi: "14°", lo: "7°", rain: "Rain from 6 pm",
        hours: [("1 pm", "partlycloudy_day", "13°"), ("2 pm", "fair_day", "14°"), ("3 pm", "partlycloudy_day", "14°"), ("4 pm", "cloudy", "12°"), ("5 pm", "cloudy", "11°"), ("6 pm", "lightrain", "10°")].map { WxHour(t: $0.0, sym: $0.1, temp: $0.2) }), old: nil, hint: "")

    func getSnapshot(in context: Context, completion: @escaping (WxEntry) -> Void) {
        if context.isPreview, WxStore.load() == nil { completion(Self.sample); return }
        completion(entries(WxStore.load()).first ?? Self.sample)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WxEntry>) -> Void) {
        let o = WxStore.load(), now = Date().timeIntervalSince1970 * 1000
        func finish(_ o: [String: Any]?) {
            let next = (o?["next"] as? NSNumber)?.doubleValue ?? 0
            // never before the next forecast is due, and not more than about once an hour; after a failure try again in half an hour
            completion(Timeline(entries: entries(o), policy: o == nil ? .never : .after(Date(timeIntervalSince1970: max(next / 1000 + 60, now / 1000 + (next < now ? 1800 : 3600))))))
        }
        guard var p = o, let lat = p["lat"] as? NSNumber, let lon = p["lon"] as? NSNumber, now >= (p["next"] as? NSNumber)?.doubleValue ?? 0,
              let url = URL(string: "https://mes.fm/api/weather?lat=\(lat)&lon=\(lon)") else { finish(o); return }
        var rq = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15); rq.httpShouldHandleCookies = false
        URLSession.shared.dataTask(with: rq) { d, r, _ in
            if (r as? HTTPURLResponse)?.statusCode == 200, let d = d, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
               let rows = (j["d"] as? [String: Any])?["rows"] as? [[Any]] {
                p["rows"] = Array(rows.prefix(64)); p["t"] = j["t"]; p["next"] = j["next"]
                let same = WxStore.load().map { ($0["lat"] as? NSNumber) == lat && ($0["lon"] as? NSNumber) == lon } ?? false   // another place was chosen meanwhile?
                if same, let t = try? JSONSerialization.data(withJSONObject: p), let s = String(data: t, encoding: .utf8) { WxStore.save(s) }
            }
            finish(p)
        }.resume()
    }

    func entries(_ o: [String: Any]?) -> [WxEntry] {
        guard let o = o, let rows = o["rows"] as? [[Any]] else { return [WxEntry(date: Date(), name: "MES Weather", g: nil, old: nil, hint: "Open the app and choose a place")] }
        let name = o["n"] as? String ?? "", unit = o["temp"] as? String ?? "c", h24 = o["h24"] as? Bool ?? false, tz = TimeZone(identifier: o["tz"] as? String ?? "") ?? .current
        let made = (o["t"] as? NSNumber)?.doubleValue ?? 0, now = Date().timeIntervalSince1970 * 1000, hour = (now / WxBrief.hr).rounded(.down) * WxBrief.hr
        return ([now] + (1...24).map { hour + Double($0) * WxBrief.hr }).map { ms in
            let g = WxBrief.brief(rows, now: ms, tz: tz, unit: unit, h24: h24)
            return WxEntry(date: Date(timeIntervalSince1970: ms / 1000), name: name, g: g, old: ms - made > 4 * WxBrief.hr ? "Forecast from " + WxBrief.clock(made, tz, h24) : nil, hint: "No new forecast: open the app")
        }
    }
}

extension View {
    @ViewBuilder func wxBack(_ c: [Color]) -> some View {
        let g = LinearGradient(colors: c, startPoint: .topLeading, endPoint: .bottomTrailing)
        if #available(iOS 17.0, *) { containerBackground(for: .widget) { g } } else { padding(14).background(g) }
    }
}

struct WxView: View {
    @Environment(\.widgetFamily) var family
    let e: WxEntry
    var back: [Color] {   // the page's own colours
        let s = e.g?.sym ?? "", c = { (a: UInt, b: UInt) in [a, b].map { Color(red: Double($0 >> 16 & 255) / 255, green: Double($0 >> 8 & 255) / 255, blue: Double($0 & 255) / 255) } }
        if s.contains("snow") { return c(0x456079, 0x56728e) }; if s.contains("rain") || s.contains("sleet") { return c(0x2f4358, 0x46607a) }
        if s == "fog" { return c(0x55616f, 0x66727f) }; if s.hasSuffix("_night") { return c(0x131b33, 0x2a3763) }; return s == "cloudy" ? c(0x46566a, 0x586a80) : c(0x17609f, 0x2b74b8)
    }
    func pic(_ s: String, _ n: CGFloat) -> some View { Image(WxBrief.picture(s)).resizable().scaledToFit().frame(width: n, height: n).accessibilityHidden(true) }

    var body: some View {
        switch family {
        case .accessoryInline: Text(e.g == nil ? "MES Weather" : "\(e.g!.temp) \(e.old ?? e.g!.rain)").wxBack([.clear])
        case .accessoryCircular: ZStack { AccessoryWidgetBackground(); VStack(spacing: 0) { Text(e.g?.temp ?? "–").font(.system(size: 22, weight: .semibold)); if let g = e.g { Text("\(g.lo) \(g.hi)").font(.system(size: 10)) } } }.wxBack([.clear])
        case .accessoryRectangular: VStack(alignment: .leading, spacing: 1) { Text(e.name).font(.headline).lineLimit(1); if let g = e.g { Text("\(g.temp) \(g.text)").lineLimit(1); Text(e.old ?? g.rain).lineLimit(1).foregroundStyle(.secondary) } else { Text(e.hint).font(.caption) } }.frame(maxWidth: .infinity, alignment: .leading).wxBack([.clear])
        default: home.foregroundColor(.white).wxBack(back)
        }
    }
    var now: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(e.name).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
            if let g = e.g {
                HStack(spacing: 4) { Text(g.temp).font(.system(size: 40, weight: .light)).lineLimit(1).minimumScaleFactor(0.6); Spacer(minLength: 0); pic(g.sym, 46) }
                Spacer(minLength: 0)
                Text(g.text).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                Text("High \(g.hi), low \(g.lo)").font(.caption).lineLimit(1).minimumScaleFactor(0.8)
                Text(e.old ?? g.rain).font(.caption).lineLimit(1).minimumScaleFactor(0.75)
            } else { Spacer(minLength: 0); Text(e.hint).font(.footnote); Spacer(minLength: 0) }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
    @ViewBuilder var home: some View {
        if family == .systemMedium, let g = e.g {
            HStack(spacing: 12) {
                now.frame(maxWidth: 134)
                HStack(spacing: 0) { ForEach(Array(g.hours.prefix(4).enumerated()), id: \.offset) { _, h in VStack(spacing: 6) { Text(h.t).font(.caption2).lineLimit(1).minimumScaleFactor(0.7); pic(h.sym, 32); Text(h.temp).font(.callout.weight(.semibold)).lineLimit(1) }.frame(maxWidth: .infinity) } }
            }
        } else { now }
    }
}

@main struct WeatherWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "fm.mes.weather.now", provider: WxProvider()) { WxView(e: $0) }
            .configurationDisplayName("Weather now").description("Temperature, the next hours and when it rains, at the place chosen in the app.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}
