import Cocoa
import WebKit

final class NavLog: NSObject, WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            webView.evaluateJavaScript("(document.title||'?') + ' | ' + (document.querySelector('#home-level') ? document.querySelector('#home-level').textContent : 'no-el')") { v, e in
                let text = "OK url=" + (webView.url?.absoluteString ?? "nil") + " js=" + String(describing: v) + " err=" + String(describing: e)
                try? text.write(toFile: "/tmp/kristally_probe.txt", atomically: true, encoding: .utf8)
            }
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        try? ("FAIL " + error.localizedDescription).write(toFile: "/tmp/kristally_probe.txt", atomically: true, encoding: .utf8)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        try? ("PROVFAIL " + error.localizedDescription).write(toFile: "/tmp/kristally_probe.txt", atomically: true, encoding: .utf8)
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    let nav = NavLog()
    var window: NSWindow!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let rect = NSRect(x: 0, y: 0, width: 430, height: 900)
        window = NSWindow(contentRect: rect,
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Кристаллы"
        window.center()
        window.minSize = NSSize(width: 360, height: 640)

        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.setValue(true, forKey: "allowUniversalAccessFromFileURLs")

        let web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.navigationDelegate = nav
        web.autoresizingMask = [.width, .height]
        window.contentView!.addSubview(web)

        if let res = Bundle.main.resourceURL {
            let index = res.appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: index.path) {
                web.loadFileURL(index, allowingReadAccessTo: res)
                try? ("loading " + index.path).write(toFile: "/tmp/kristally_probe.txt", atomically: true, encoding: .utf8)
            } else {
                try? ("missing " + index.path).write(toFile: "/tmp/kristally_probe.txt", atomically: true, encoding: .utf8)
            }
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
