import AppKit
import ApplicationServices

struct Request: Decodable {
    let id: Int
    let command: String
    let action: String?
    let text: String?
    let hotkeys: HotkeyConfig?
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
    nonisolated(unsafe) var read = false
    nonisolated(unsafe) var changeCount = 0
    nonisolated(unsafe) var postedAt = Date()
    init(_ text: String) { self.text = text }
    // AppKit calls this on the main thread, the only thread that touches these fields.
    func pasteboard(_ pasteboard: NSPasteboard?, item: NSPasteboardItem, provideDataForType type: NSPasteboard.PasteboardType) {
        item.setString(text, forType: type)
        read = true
        onRead?()
        onRead = nil
    }
}
// The pasteboard item holds its provider weakly.
nonisolated(unsafe) var provider: LazyText?
let readCap: TimeInterval = 1.0
// How long after its keystroke an unread paste holds the next clipboard write back.
let unreadHold: TimeInterval = 5.0
// The target is still inside its read when the provider is called. Same margin as the deliverer's restore.
let readMargin: TimeInterval = 0.080

typealias MediaSend = @convention(c) (UInt32, CFDictionary?) -> Bool
let mediaFramework = dlopen("/System/Library/PrivateFrameworks/MediaRemote.framework/MediaRemote", RTLD_NOW)
let mediaSend: MediaSend? = mediaFramework.flatMap { handle in
    dlsym(handle, "MRMediaRemoteSendCommand").map { unsafeBitCast($0, to: MediaSend.self) }
}
let mediaQueue = DispatchQueue(label: "openyap.media")
let requestsQueue = DispatchQueue(label: "openyap.requests")
let hotkeysQueue = DispatchQueue(label: "openyap.hotkeys")
nonisolated(unsafe) var lastMediaCommand = Date.distantPast

func finish() {
    let remaining = max(0, lastMediaCommand.addingTimeInterval(0.150).timeIntervalSinceNow)
    Thread.sleep(forTimeInterval: remaining)
    output.flush()
    exit(0)
}

func dispatchMedia(_ request: Request) {
    func reply(_ value: [String: Any]) { send(value) }
    guard let action = request.action, action == "pause" || action == "play" else {
        return reply(failure(request.id, "bad-request", "Media needs pause or play"))
    }
    guard let send = mediaSend else {
        return reply(failure(request.id, "media-unavailable", "MediaRemote is unavailable"))
    }
    // Commands 1 and 0 are discrete pause and play. The play key is a toggle, and the CoreAudio flag stays on 5-10 s after a pause, so together they restart media the user paused.
    let ok = send(action == "pause" ? 1 : 0, nil)
    lastMediaCommand = Date()
    guard ok else { return reply(failure(request.id, "media-failed", "MediaRemote rejected the command")) }
    reply(["id": request.id, "ok": true])
}

func dispatchHotkeys(_ request: Request) {
    var bindings: [Binding]?
    if let config = request.hotkeys {
        guard let parsed = config.bindings() else { return send(failure(request.id, "bad-request", "Invalid hotkeys")) }
        bindings = parsed
    }
    tap.configure(bindings)
    send(["id": request.id, "ok": true])
}

@MainActor func dispatch(_ request: Request, reply: @escaping ([String: Any]) -> Void) {
    switch request.command {
    case "notches":
        let notches: [[String: Any]] = NSScreen.screens.compactMap { screen in
            guard screen.safeAreaInsets.top > 0,
                  let left = screen.auxiliaryTopLeftArea,
                  let right = screen.auxiliaryTopRightArea,
                  let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return nil }
            return ["displayId": id.intValue,
                    "left": left.maxX - screen.frame.minX,
                    "width": right.minX - left.maxX,
                    "height": screen.safeAreaInsets.top]
        }
        reply(["id": request.id, "ok": true, "notches": notches])
    case "settle":
        // A busy target may still hold the Command+V of an unread paste. A clipboard write now would make that keystroke paste the new text.
        let remaining = provider.map { $0.postedAt.addingTimeInterval(unreadHold).timeIntervalSinceNow } ?? 0
        guard let previous = provider, !previous.read, NSPasteboard.general.changeCount == previous.changeCount, remaining > 0 else {
            return reply(["id": request.id, "ok": true])
        }
        var replied = false
        func finish(after delay: TimeInterval) {
            if replied { return }
            replied = true
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { reply(["id": request.id, "ok": true]) }
        }
        previous.onRead = { finish(after: readMargin) }
        DispatchQueue.main.asyncAfter(deadline: .now() + remaining) { finish(after: 0) }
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
        lazy.changeCount = NSPasteboard.general.changeCount
        let (down, up) = pasteEvents()
        down.flags = .maskCommand
        up.flags = .maskCommand
        // Posted at the HID tap: one try at the session tap did not paste.
        down.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.020)
        up.post(tap: .cghidEventTap)
        lazy.postedAt = Date()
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
        DispatchQueue.main.asyncAfter(deadline: .now() + readCap) { finish(read: false) }
    default:
        reply(failure(request.id, "unknown-command", "Unknown command: \(request.command)"))
    }
}

let output = Output()
let tap = HotkeyTap(output: output)

func send(_ reply: [String: Any]) { output.json(reply) }

// The first use of each of these costs about 20 ms. Paying it at launch keeps the first paste as fast as the rest.
if AXIsProcessTrusted() { _ = focusedTarget() }
_ = pasteEvents()

signal(SIGPIPE, SIG_IGN)
signal(SIGTERM, SIG_IGN)
let terminate = DispatchSource.makeSignalSource(signal: SIGTERM, queue: mediaQueue)
terminate.setEventHandler { @Sendable in finish() }
terminate.resume()

// Media and hotkeys requests never wait for the others, which run one at a time on the main thread. A paste or a
// settle can hold that queue for seconds, and Cancel must arm as soon as a recording starts.
// Its run loop also serves pasteboard reads, including reads after a reply.
// Closing stdin means the parent is gone. Exiting drops the tap, so no key stays swallowed.
Thread.detachNewThread {
    while let line = readLine() {
        guard let data = line.data(using: .utf8), let request = try? JSONDecoder().decode(Request.self, from: data) else {
            requestsQueue.async { send(failure(nil, "bad-request", "Expected an integer id and command string")) }
            continue
        }
        if request.command == "media" {
            mediaQueue.async { dispatchMedia(request) }
        } else if request.command == "hotkeys" {
            hotkeysQueue.async { dispatchHotkeys(request) }
        } else {
            requestsQueue.async {
                let done = DispatchSemaphore(value: 0)
                DispatchQueue.main.async { MainActor.assumeIsolated {
                    dispatch(request) { send($0); done.signal() }
                } }
                done.wait()
            }
        }
    }
    requestsQueue.async { hotkeysQueue.async { mediaQueue.async { finish() } } }
}
RunLoop.main.run()
