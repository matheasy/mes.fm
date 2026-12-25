import Foundation

/// The widget's sums: the same as weather-app/brief.js (tests/brief.mjs compares them). `rows` = the rows of mes.fm/api/weather.
struct WxHour { let t: String; let sym: String; let temp: String }
struct WxGlance { let temp: String; let c: Double; let sym: String; let text: String; let hi: String; let lo: String; let rain: String; let hours: [WxHour] }

enum WxBrief {
    static let hr = 3_600_000.0
    struct Step { let t: Double; let hrs: Double; let temp: Double; let sym: String?; let rate: Double }

    static func deg(_ c: Double, _ unit: String) -> String {
        let v = Int(((unit == "f" ? c * 9 / 5 + 32 : c) + 0.5).rounded(.down))
        return String(v).replacingOccurrences(of: "-", with: "\u{2212}") + "\u{00b0}"
    }
    static func clock(_ ms: Double, _ tz: TimeZone, _ h24: Bool) -> String {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = tz
        let h = cal.component(.hour, from: Date(timeIntervalSince1970: ms / 1000))
        return h24 ? String(format: "%02d:00", h) : "\(h % 12 == 0 ? 12 : h % 12) \(h < 12 ? "am" : "pm")"
    }
    static func kind(_ s: String?) -> String { let s = s ?? ""; return s.contains("snow") ? "Snow" : s.contains("sleet") ? "Sleet" : "Rain" }
    static func text(_ s: String?) -> String {
        var c = s ?? "", night = false
        for e in ["_day", "_polartwilight"] where c.hasSuffix(e) { c.removeLast(e.count) }
        if c.hasSuffix("_night") { night = true; c.removeLast(6) }
        switch c {
        case "clearsky": return night ? "Clear" : "Sunny"
        case "fair": return night ? "Mostly clear" : "Mostly sunny"
        case "partlycloudy": return "Partly cloudy"
        case "cloudy": return "Cloudy"
        case "fog": return "Fog"
        default: break
        }
        guard c.contains("rain") || c.contains("sleet") || c.contains("snow") else { return "Cloudy" }
        if c.hasSuffix("andthunder") { return "Thunder" }
        let t = kind(c).lowercased() + (c.contains("showers") ? " showers" : "")
        return c.hasPrefix("light") ? "Light " + t : c.hasPrefix("heavy") ? "Heavy " + t : t.prefix(1).uppercased() + t.dropFirst()
    }
    static func steps(_ rows: [[Any]]) -> [Step] {
        func n(_ r: [Any], _ i: Int) -> Double? { i < r.count ? (r[i] as? NSNumber)?.doubleValue : nil }
        func s(_ r: [Any], _ i: Int) -> String? { i < r.count ? r[i] as? String : nil }
        return rows.enumerated().compactMap { i, r in
            guard let t = n(r, 0), let temp = n(r, 1) else { return nil }
            let gap = i + 1 < rows.count ? (n(rows[i + 1], 0) ?? t) - t : 0, r1 = n(r, 13), r6 = n(r, 16)
            let hrs = gap > 0 ? gap : r1 != nil ? 1 : r6 != nil ? 6 : 0, one = r1 != nil && hrs <= 1
            let mm = one ? r1 : r6 != nil ? r6! * min(1, hrs / 6) : r1
            return Step(t: t * hr, hrs: hrs, temp: temp, sym: one ? s(r, 12) : r6 != nil ? s(r, 15) ?? s(r, 12) : s(r, 12) ?? s(r, 15), rate: mm == nil || hrs == 0 ? 0 : mm! / hrs)
        }
    }
    static func brief(_ rows: [[Any]], now: Double, tz: TimeZone, unit: String, h24: Bool) -> WxGlance? {
        let st = steps(rows); if st.isEmpty { return nil }
        let i = st.lastIndex { $0.t <= now } ?? 0, a = st[i]
        if now >= a.t + max(1, a.hrs) * hr { return nil }
        var temp = a.temp
        if i + 1 < st.count, now >= a.t { let b = st[i + 1]; temp = a.temp + (b.temp - a.temp) * (now - a.t) / (b.t - a.t) }
        let day = Array(st[i...].filter { $0.t < now + 24 * hr })
        var hi = temp, lo = temp
        for x in day where x.t >= now { hi = max(hi, x.temp); lo = min(lo, x.temp) }
        func wet(_ x: Step) -> Bool { x.rate >= 0.1 }
        func stop(_ from: Int) -> Step? {
            var k = from
            while k < day.count { if !wet(day[k]) && (day[k].hrs > 1 || k + 1 >= day.count || !wet(day[k + 1])) { return day[k] }; k += 1 }
            return nil
        }
        let k = day.firstIndex(where: wet), rain: String
        if k == 0 { let e = stop(0); rain = kind(day[0].sym) + (e == nil ? " on and off" : " until " + clock(e!.t, tz, h24)) }
        else if let k = k { rain = kind(day[k].sym) + " from " + clock(day[k].t, tz, h24) }
        else { rain = "Dry for 24 hours" }
        let hours = st.dropFirst(i + 1).prefix(6).map { WxHour(t: clock($0.t, tz, h24), sym: $0.sym ?? "cloudy", temp: deg($0.temp, unit)) }
        return WxGlance(temp: deg(temp, unit), c: (temp * 100).rounded() / 100, sym: a.sym ?? "cloudy", text: text(a.sym), hi: deg(hi, unit), lo: deg(lo, unit), rain: rain, hours: Array(hours))
    }
    /// the picture's name in WeatherWidget/Assets.xcassets: "rain_day", "clearsky_night"
    static func picture(_ sym: String) -> String {
        for e in ["_day", "_night"] where sym.hasSuffix(e) { return "wx_" + sym }
        return "wx_" + sym.replacingOccurrences(of: "_polartwilight", with: "") + "_day"
    }
}
