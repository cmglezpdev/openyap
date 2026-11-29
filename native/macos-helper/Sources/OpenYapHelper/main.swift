import AppKit
import ApplicationServices

struct Request: Decodable {
    let id: Int
    let command: String
}

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
    return value
}

func failure(_ id: Int?, _ code: String, _ message: String) -> [String: Any] {
    ["id": id.map { $0 as Any } ?? NSNull(), "ok": false, "error": ["code": code, "message": message]]
}

func dispatch(_ request: Request) -> [String: Any] {
    switch request.command {
    case "paste":
        guard AXIsProcessTrusted() else {
            return failure(request.id, "accessibility-denied", "Allow OpenYap in Accessibility settings")
        }
        guard let app = NSWorkspace.shared.frontmostApplication, let bundleId = app.bundleIdentifier else {
            return failure(request.id, "no-focused-app", "No focused application")
        }
        let element = AXUIElementCreateApplication(app.processIdentifier)
        var title: String?
        var document: String?
        if let value = attribute(element, kAXFocusedWindowAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() {
            let window = unsafeDowncast(value, to: AXUIElement.self)
            title = attribute(window, kAXTitleAttribute) as? String
            document = attribute(window, kAXDocumentAttribute) as? String
        }
        let down = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: true)!
        let up = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: false)!
        down.flags = .maskCommand
        up.flags = .maskCommand
        down.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.020)
        up.post(tap: .cghidEventTap)
        return ["id": request.id, "ok": true, "result": [
            "bundleId": bundleId, "appName": app.localizedName ?? bundleId,
            "windowTitle": title.map { $0 as Any } ?? NSNull(),
            "documentUrl": document.map { $0 as Any } ?? NSNull()
        ]]
    default:
        return failure(request.id, "unknown-command", "Unknown command: \(request.command)")
    }
}

while let line = readLine() {
    let reply: [String: Any]
    if let data = line.data(using: .utf8), let request = try? JSONDecoder().decode(Request.self, from: data) {
        reply = dispatch(request)
    } else {
        reply = failure(nil, "bad-request", "Expected an integer id and command string")
    }
    if let data = try? JSONSerialization.data(withJSONObject: reply) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([10]))
    }
}
