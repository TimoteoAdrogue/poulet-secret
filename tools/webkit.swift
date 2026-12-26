// Safari's engine (WebKit) at an iPhone's size, off screen: pictures at given scroll points, or frame times of a steady scroll.
// swiftc -O tools/webkit.swift -o /tmp/ps-wk
// /tmp/ps-wk shot URL 390 664 out-prefix v1 v2 …      (v = screens scrolled; "js:<code>" runs code and prints its result)
// /tmp/ps-wk perf URL 390 664 from to seconds [code to run first]
import WebKit
import AppKit
// ZOOM=1.5 draws the same layout at an iPhone's 3x on a 2x Mac
let a = CommandLine.arguments, Z = Double(ProcessInfo.processInfo.environment["ZOOM"] ?? "1")!, W = Double(a[3])! * Z, H = Double(a[4])! * Z
let UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
final class D: NSObject, WKNavigationDelegate { var done: (() -> Void)?; func webView(_ w: WKWebView, didFinish n: WKNavigation!) { done?(); done = nil } }
NSApplication.shared.setActivationPolicy(.prohibited)
let conf = WKWebViewConfiguration(); conf.websiteDataStore = .nonPersistent()
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: W, height: H), configuration: conf); web.customUserAgent = UA; web.pageZoom = Z
// (a page only animates in a window: this one is transparent, far outside the screen, and never takes the focus)
let win = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: W, height: H), styleMask: .borderless, backing: .buffered, defer: false)
win.contentView = web; win.alphaValue = 0.01; win.ignoresMouseEvents = true
let occ = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
if web.responds(to: occ) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(web.method(for: occ), to: F.self)(web, occ, false) }
win.orderBack(nil)
let d = D(); web.navigationDelegate = d
@MainActor func js(_ s: String) async -> Any? { do { return try await web.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page) } catch { return "ERR \(error)" } }
@MainActor func run() async {
  await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in d.done = { c.resume() }; web.load(URLRequest(url: URL(string: a[2])!)) }
  try? await Task.sleep(nanoseconds: 2_600_000_000)
  if a[1] == "perf" {
    if a.count > 8 { _ = await js(a[8]); try? await Task.sleep(nanoseconds: 400_000_000) }
    let r = await js("""
      return await new Promise(done => { const H = innerHeight, from = \(a[5]) * H, to = \(a[6]) * H, dur = \(a[7]) * 1000, t0 = performance.now(), d = []; let last = t0;
        (function f() { const t = performance.now(); d.push([t - last, scrollY / H]); last = t; const k = Math.min(1, (t - t0) / dur); scrollTo(0, from + (to - from) * k); k < 1 ? requestAnimationFrame(f) : done(d); })(); }).then(d => {
        const f = d.slice(2).map(x => x[0]).sort((a, b) => a - b), q = k => f[Math.floor(k * (f.length - 1))].toFixed(0);
        return `frames ${f.length} | median ${q(.5)} p95 ${q(.95)} worst ${q(1)} ms | late (>25 ms): ${f.filter(x => x > 25).length} | holds (>50 ms) at: ` + d.slice(2).filter(x => x[0] > 50).map(x => x[1].toFixed(2) + ':' + x[0].toFixed(0)).join(' '); });
      """)
    print(r ?? "nil")
  } else {
    for v in a.dropFirst(6) {
      if v.hasPrefix("js:") { print(await js(String(v.dropFirst(3))) ?? "nil"); continue }
      _ = await js("const y = \(v) * innerHeight; window.lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y); window.ScrollTrigger && ScrollTrigger.update(); return 1")
      try? await Task.sleep(nanoseconds: 800_000_000)
      let c = WKSnapshotConfiguration(); c.afterScreenUpdates = true
      if let i = try? await web.takeSnapshot(configuration: c), let t = i.tiffRepresentation, let b = NSBitmapImageRep(data: t), let j = b.representation(using: .jpeg, properties: [.compressionFactor: 0.85]) { try? j.write(to: URL(fileURLWithPath: "\(a[5])-\(v).jpg")) }
    }
  }
  exit(0)
}
Task { @MainActor in await run() }
DispatchQueue.main.asyncAfter(deadline: .now() + 70) { print("timeout"); exit(1) }
NSApplication.shared.run()
