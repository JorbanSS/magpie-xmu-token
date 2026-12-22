import AppKit
import WebKit

// Only the platform's one-time code crosses the pipe to Magpie.
func callbackResult(_ url: URL?) -> String? {
    guard let url, url.scheme == "https", url.host == "token.xmu.edu.cn",
          (url.port ?? 443) == 443, url.path == "/login/sso" else { return nil }
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    let codes = items.filter { $0.name == "code" }
    guard !items.contains(where: { $0.name == "error" }), codes.count == 1,
          let code = codes.first?.value, !code.isEmpty,
          !code.contains(where: { $0.isWhitespace || $0.isNewline }) else { return "" }
    return code
}

@MainActor
final class Login: NSObject, WKNavigationDelegate, NSWindowDelegate {
    let silent = CommandLine.arguments.contains("--silent")
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 980, height: 720),
                          styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)

    func start() {
        let config = WKWebViewConfiguration()
        guard #available(macOS 14.0, *), CommandLine.arguments.count >= 2,
              let identifier = UUID(uuidString: CommandLine.arguments[1]) else { exit(1) }
        config.websiteDataStore = WKWebsiteDataStore(forIdentifier: identifier)
        let view = WKWebView(frame: window.contentView!.bounds, configuration: config)
        view.navigationDelegate = self
        window.contentView = view
        window.delegate = self
        window.title = "厦门大学统一身份认证"
        window.center()
        if !silent {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        view.load(URLRequest(url: URL(string: "https://token.xmu.edu.cn/api/auth/sso/cas/login")!))
    }

    // Check the final response as well as the request. The CAS server can
    // redirect directly to the callback without a new navigation action.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard action.targetFrame?.isMainFrame == true else { return decisionHandler(.allow) }
        let url = action.request.url
        if let code = callbackResult(url) {
            decisionHandler(.cancel)
            finish(code)
        }
        guard url?.scheme == "https", let host = url?.host, host.hasSuffix(".xmu.edu.cn") else {
            return decisionHandler(.cancel)
        }
        window.title = "厦门大学统一身份认证 · \(host)"
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let code = callbackResult(response.response.url) {
            decisionHandler(.cancel)
            finish(code)
        }
        if response.isForMainFrame {
            guard let url = response.response.url, url.scheme == "https",
                  let host = url.host, host.hasSuffix(".xmu.edu.cn") else {
                decisionHandler(.cancel)
                exit(4)
            }
            window.title = "厦门大学统一身份认证 · \(host)"
        }
        decisionHandler(.allow)
    }

    func finish(_ code: String) -> Never {
        if code.isEmpty { exit(3) }
        FileHandle.standardOutput.write(Data(code.utf8))
        exit(0)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // A completed login page requires user interaction. Never submit it silently.
        if silent && webView.url?.host == "ids.xmu.edu.cn" { exit(3) }
    }

    func windowWillClose(_ notification: Notification) { exit(2) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { exit(4) }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { exit(4) }
    }
}

let app = NSApplication.shared
let weekly = CommandLine.arguments.contains("--weekly")
if weekly || CommandLine.arguments.contains("--bind") {
    app.setActivationPolicy(.regular)
    app.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.messageText = weekly ? "设置每周额度" : "绑定厦大 Token API Key"
    alert.informativeText = weekly ? "请输入每周额度（元），默认 30 元。仅影响本机显示。" : "请粘贴当前校园账号的密钥。验证成功后，Magpie 会保存它用于模型调用。"
    let frame = NSRect(x: 0, y: 0, width: 350, height: 26)
    let field = weekly ? NSTextField(frame: frame) : NSSecureTextField(frame: frame)
    field.placeholderString = weekly ? "30.00" : "sk-…"
    alert.accessoryView = field
    alert.window.initialFirstResponder = field
    alert.addButton(withTitle: weekly ? "保存" : "绑定")
    alert.addButton(withTitle: "取消")
    let menu = NSMenu()
    let edit = menu.addItem(withTitle: "编辑", action: nil, keyEquivalent: "")
    let commands = NSMenu(title: "编辑")
    commands.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    commands.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    edit.submenu = commands
    app.mainMenu = menu
    guard alert.runModal() == .alertFirstButtonReturn else { exit(2) }
    FileHandle.standardOutput.write(Data(field.stringValue.utf8))
    exit(0)
}
let login = Login()
app.setActivationPolicy(login.silent ? .prohibited : .regular)
login.start()
app.run()
