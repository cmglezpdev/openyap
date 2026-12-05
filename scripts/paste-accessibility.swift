import AppKit
import ApplicationServices
import Darwin

func value(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }
    return result
}
func text(_ element: AXUIElement, editor: String? = nil, depth: Int = 0) -> [String] {
    if depth > 40 { return [] }
    let role = value(element, kAXRoleAttribute) as? String
    let matchesEditor = editor == nil || value(element, kAXDescriptionAttribute) as? String == editor
    if role == kAXTextAreaRole, matchesEditor, let content = value(element, kAXValueAttribute) as? String { return [content] }
    let children = value(element, kAXChildrenAttribute) as? [AXUIElement] ?? []
    return children.flatMap { text($0, editor: editor, depth: depth + 1) }
}
func editorElement(_ element: AXUIElement, name: String?, depth: Int = 0) -> AXUIElement? {
    if depth > 40 { return nil }
    if value(element, kAXRoleAttribute) as? String == kAXTextAreaRole,
       name == nil || value(element, kAXDescriptionAttribute) as? String == name { return element }
    for child in value(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        if let found = editorElement(child, name: name, depth: depth + 1) { return found }
    }
    return nil
}
func tree(_ element: AXUIElement, depth: Int = 0) -> [[String: Any]] {
    if depth > 35 { return [] }
    let role = value(element, kAXRoleAttribute) as? String ?? ""
    let record: [String: Any] = ["depth": depth, "role": role,
        "title": value(element, kAXTitleAttribute) as? String ?? "",
        "description": value(element, kAXDescriptionAttribute) as? String ?? "",
        "value": String((value(element, kAXValueAttribute) as? String ?? "").prefix(500))]
    return [record] + (value(element, kAXChildrenAttribute) as? [AXUIElement] ?? []).flatMap { tree($0, depth: depth + 1) }
}
func emit(_ object: Any) {
    let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    print(String(data: data, encoding: .utf8)!)
}
let args = CommandLine.arguments
if args.count < 2 { fatalError("Expected trust, windows, focus, read, key, or post") }
if args[1] == "trust" {
    emit(["accessibility": AXIsProcessTrusted(), "postEvents": CGPreflightPostEventAccess()])
    exit(AXIsProcessTrusted() ? 0 : 1)
}
if args[1] == "key" {
    guard args.count == 3, let key = UInt16(args[2]) else { fatalError("Expected virtual key code") }
    let down = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: true)!
    let up = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: false)!
    down.flags = .maskCommand
    up.flags = .maskCommand
    down.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.020)
    up.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.100)
    exit(0)
}
if args[1] == "post" {
    // Steps: d, u, r or f (down, up, auto-repeat, flagsChanged) as kind:keyCode:flags, flags from c o s m or - for none, and w:milliseconds.
    let source = CGEventSource(stateID: .hidSystemState)
    let masks: [Character: CGEventFlags] = ["c": .maskControl, "o": .maskAlternate, "s": .maskShift, "m": .maskCommand]
    for step in args.dropFirst(2) {
        let parts = step.split(separator: ":").map(String.init)
        if parts[0] == "w" { Thread.sleep(forTimeInterval: Double(parts[1])! / 1000); continue }
        guard parts.count == 3, let key = UInt16(parts[1]) else { fatalError("Bad step \(step)") }
        let event = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: parts[0] != "u")!
        if parts[0] == "f" { event.type = .flagsChanged }
        event.flags = parts[2].reduce(into: CGEventFlags()) { flags, letter in if let mask = masks[letter] { flags.insert(mask) } }
        if parts[0] == "r" { event.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }
        event.timestamp = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
        event.post(tap: .cghidEventTap)
    }
    Thread.sleep(forTimeInterval: 0.100)
    exit(0)
}
let bundleId = args.count > 2 ? args[2] : ""
let matching = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId)
if args[1] == "windows" {
    var records: [[String: Any]] = []
    for app in matching {
        let element = AXUIElementCreateApplication(app.processIdentifier)
        for window in value(element, kAXWindowsAttribute) as? [AXUIElement] ?? [] {
            records.append(["pid": app.processIdentifier, "bundleId": bundleId,
                "title": value(window, kAXTitleAttribute) as? String ?? "",
                "documentUrl": value(window, kAXDocumentAttribute) as? String ?? ""])
        }
    }
    emit(records)
    exit(0)
}
guard args.count >= 4, let pid = Int32(args[3]), let app = matching.first(where: { $0.processIdentifier == pid }) else { fatalError("Missing target pid") }
let element = AXUIElementCreateApplication(pid)
if args[1] == "stop" {
    kill(pid, SIGTERM)
    for _ in 0..<50 {
        if kill(pid, 0) != 0 { emit(["stopped": pid]); exit(0) }
        Thread.sleep(forTimeInterval: 0.100)
    }
    fatalError("Isolated application did not exit")
}
if args[1] == "focus" {
    app.activate()
    AXUIElementSetAttributeValue(element, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
    let windows = value(element, kAXWindowsAttribute) as? [AXUIElement] ?? []
    let window = args.count > 4 ? windows.first(where: { value($0, kAXTitleAttribute) as? String == args[4] }) : windows.first
    guard let window else { fatalError("Target window missing") }
    AXUIElementSetAttributeValue(element, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
    AXUIElementSetAttributeValue(window, kAXMainAttribute as CFString, kCFBooleanTrue)
    AXUIElementSetAttributeValue(window, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    AXUIElementPerformAction(window, kAXRaiseAction as CFString)
    for _ in 0..<20 {
        RunLoop.current.run(until: Date().addingTimeInterval(0.050))
        if NSWorkspace.shared.frontmostApplication?.processIdentifier == pid { break }
    }
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
        fatalError("Target did not become frontmost; actual: \(NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "none")")
    }
    if bundleId == "com.apple.TextEdit" || bundleId == "com.todesktop.230313mzl4w4u92" {
        let document = value(window, kAXDocumentAttribute) as? String
        let name = bundleId == "com.todesktop.230313mzl4w4u92" ? document.flatMap { URL(string: $0)?.lastPathComponent } : nil
        guard let editor = editorElement(window, name: name) else { fatalError("Document editor missing") }
        AXUIElementSetAttributeValue(editor, kAXFocusedAttribute as CFString, kCFBooleanTrue)
        let content = value(editor, kAXValueAttribute) as? String ?? ""
        var range = CFRange(location: content.utf16.count, length: 0)
        if let selection = AXValueCreate(.cfRange, &range) { AXUIElementSetAttributeValue(editor, kAXSelectedTextRangeAttribute as CFString, selection) }
        Thread.sleep(forTimeInterval: 0.100)
        guard let focused = value(element, kAXFocusedUIElementAttribute), CFGetTypeID(focused) == AXUIElementGetTypeID() else { fatalError("No focused control") }
        let role = value(unsafeDowncast(focused, to: AXUIElement.self), kAXRoleAttribute) as? String ?? ""
        guard role == kAXTextAreaRole else { fatalError("Document editor did not receive focus: \(role)") }
        emit(["focused": pid, "control": role])
    } else { emit(["focused": pid]) }
} else if args[1] == "read" || args[1] == "tree" {
    guard let raw = value(element, kAXFocusedWindowAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID() else { fatalError("No focused window") }
    let window = unsafeDowncast(raw, to: AXUIElement.self)
    if args[1] == "tree" { emit(tree(window)); exit(0) }
    let document = value(window, kAXDocumentAttribute) as? String
    let editor = bundleId == "com.todesktop.230313mzl4w4u92" ? document.flatMap { URL(string: $0)?.lastPathComponent } : nil
    if bundleId == "com.todesktop.230313mzl4w4u92" && editor == nil { fatalError("Cursor has no document URL") }
    emit(["title": value(window, kAXTitleAttribute) as? String ?? "", "text": text(window, editor: editor).filter { !$0.isEmpty }.joined(separator: "\n")])
} else { fatalError("Unknown command") }
