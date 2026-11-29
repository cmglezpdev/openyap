import AppKit
import ApplicationServices

struct Request: Decodable {
    let id: Int
    let command: String
    let text: String?
}

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
    return value
}

func failure(_ id: Int?, _ code: String, _ message: String) -> [String: Any] {
    ["id": id.map { $0 as Any } ?? NSNull(), "ok": false, "error": ["code": code, "message": message]]
}

struct Target {
    let bundleId: String
    let appName: String
    let windowTitle: String?
    let documentUrl: String?
}

func focusedTarget() -> Target? {
    // NSWorkspace only refreshes the frontmost app when the run loop turns. Turn it once so a switch just before this request counts.
    RunLoop.current.run(until: Date())
    guard let app = NSWorkspace.shared.frontmostApplication, let bundleId = app.bundleIdentifier else { return nil }
    var title: String?
    var document: String?
    let element = AXUIElementCreateApplication(app.processIdentifier)
    if let value = attribute(element, kAXFocusedWindowAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() {
        let window = unsafeDowncast(value, to: AXUIElement.self)
        title = attribute(window, kAXTitleAttribute) as? String
        document = attribute(window, kAXDocumentAttribute) as? String
    }
    return Target(bundleId: bundleId, appName: app.localizedName ?? bundleId, windowTitle: title, documentUrl: document)
}

func pasteEvents() -> (down: CGEvent, up: CGEvent) {
    (CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: true)!, CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: false)!)
}

// Hands the text out only when a reader asks, so the reply can follow the target's read instead of a guessed delay.
final class LazyText: NSObject, NSPasteboardItemDataProvider {
    let text: String
    nonisolated(unsafe) var onRead: (() -> Void)?
    init(_ text: String) { self.text = text }
    // AppKit calls this on the main thread, the only thread that touches onRead.
    func pasteboard(_ pasteboard: NSPasteboard?, item: NSPasteboardItem, provideDataForType type: NSPasteboard.PasteboardType) {
        item.setString(text, forType: type)
        onRead?()
        onRead = nil
    }
}
// The pasteboard item holds its provider weakly.
nonisolated(unsafe) var provider: LazyText?

@MainActor func dispatch(_ request: Request, reply: @escaping ([String: Any]) -> Void) {
    switch request.command {
    case "paste":
        guard let text = request.text else {
            return reply(failure(request.id, "bad-request", "Paste needs text"))
        }
        guard AXIsProcessTrusted() else {
            return reply(failure(request.id, "accessibility-denied", "Allow OpenYap in Accessibility settings"))
        }
        guard let target = focusedTarget() else {
            return reply(failure(request.id, "no-focused-app", "No focused application"))
        }
        let lazy = LazyText(text)
        provider = lazy
        let item = NSPasteboardItem()
        item.setDataProvider(lazy, forTypes: [.string])
        // Clipboard managers that follow nspasteboard.org skip transient items instead of reading them early.
        item.setData(Data(), forType: NSPasteboard.PasteboardType("org.nspasteboard.TransientType"))
        NSPasteboard.general.clearContents()
        NSPasteboard.general.writeObjects([item])
        let (down, up) = pasteEvents()
        down.flags = .maskCommand
        up.flags = .maskCommand
        down.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.020)
        up.post(tap: .cghidEventTap)
        var replied = false
        func finish(read: Bool) {
            if replied { return }
            replied = true
            reply(["id": request.id, "ok": true, "read": read, "result": [
                "bundleId": target.bundleId, "appName": target.appName,
                "windowTitle": target.windowTitle.map { $0 as Any } ?? NSNull(),
                "documentUrl": target.documentUrl.map { $0 as Any } ?? NSNull()
            ]])
        }
        lazy.onRead = { finish(read: true) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { finish(read: false) }
    default:
        reply(failure(request.id, "unknown-command", "Unknown command: \(request.command)"))
    }
}

func send(_ reply: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: reply) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([10]))
    }
}

// The first use of each of these costs about 20 ms. Paying it at launch keeps the first paste as fast as the rest.
if AXIsProcessTrusted() { _ = focusedTarget() }
_ = pasteEvents()

// Requests run one at a time on the main thread. Its run loop also serves pasteboard reads, including reads after a reply.
Thread.detachNewThread {
    let done = DispatchSemaphore(value: 0)
    while let line = readLine() {
        DispatchQueue.main.async { MainActor.assumeIsolated {
            if let data = line.data(using: .utf8), let request = try? JSONDecoder().decode(Request.self, from: data) {
                dispatch(request) { send($0); done.signal() }
            } else {
                send(failure(nil, "bad-request", "Expected an integer id and command string"))
                done.signal()
            }
        } }
        done.wait()
    }
    exit(0)
}
RunLoop.main.run()
