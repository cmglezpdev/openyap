import CoreGraphics

let modifierMask: CGEventFlags = [.maskControl, .maskAlternate, .maskShift, .maskCommand]

enum Shortcut: Equatable {
    case chord(keyCode: Int64, flags: CGEventFlags)
    case modifier(keyCode: Int64)
}

struct ShortcutConfig: Decodable {
    let kind: String
    let keyCode: Int64
    let modifiers: [String]?

    func shortcut(allowBareKey: Bool = false) -> Shortcut? {
        switch kind {
        case "modifier":
            return allowBareKey || modifierFlag[keyCode] == nil ? nil : .modifier(keyCode: keyCode)
        case "chord":
            var flags: CGEventFlags = []
            for name in modifiers ?? [] {
                guard let flag = ["control": CGEventFlags.maskControl, "option": .maskAlternate, "shift": .maskShift, "command": .maskCommand][name] else { return nil }
                flags.insert(flag)
            }
            return (!allowBareKey && flags.isEmpty) || modifierFlag[keyCode] != nil ? nil : .chord(keyCode: keyCode, flags: flags)
        default:
            return nil
        }
    }
}

struct HotkeyConfig: Decodable {
    let toggle: ShortcutConfig?
    let hold: ShortcutConfig?
    let cancel: ShortcutConfig?
    let pasteLast: ShortcutConfig?
    let openHistory: ShortcutConfig?
    let openAnalytics: ShortcutConfig?
    let openDictionary: ShortcutConfig?
    let openSettings: ShortcutConfig?

    func bindings() -> [Binding]? {
        var result: [Binding] = []
        for (action, config) in [("toggle", toggle), ("hold", hold), ("cancel", cancel), ("pasteLast", pasteLast), ("openHistory", openHistory), ("openAnalytics", openAnalytics), ("openDictionary", openDictionary), ("openSettings", openSettings)] {
            guard let config else { continue }
            guard let shortcut = config.shortcut(allowBareKey: action == "cancel") else { return nil }
            if action != "toggle" && action != "hold", case .modifier = shortcut { return nil }
            result.append(Binding(action: action, shortcut: shortcut))
        }
        return result
    }
}

// Side-specific modifier keys. The sibling bit is the device bit of the same modifier on the other side.
let modifierFlag: [Int64: CGEventFlags] = [
    59: .maskControl, 62: .maskControl, 56: .maskShift, 60: .maskShift,
    55: .maskCommand, 54: .maskCommand, 58: .maskAlternate, 61: .maskAlternate,
]
let siblingBit: [Int64: UInt64] = [59: 0x2000, 62: 0x1, 56: 0x4, 60: 0x2, 55: 0x10, 54: 0x8, 58: 0x40, 61: 0x20]

struct Binding: Equatable {
    let action: String
    let shortcut: Shortcut
    var active = false
    var swallowing = false
}

// One tap thread owns a Matcher and nothing else touches it. Each call is a comparison and at most a few emits.
struct Matcher {
    var bindings: [Binding] = []
    // Keys whose down was swallowed by a binding that a new config removed. Their repeats and up stay swallowed.
    var orphanKeys: Set<Int64> = []

    mutating func configure(_ next: [Binding], emit: (String, String) -> Void) {
        for binding in bindings where !next.contains(where: { $0.action == binding.action && $0.shortcut == binding.shortcut }) {
            if binding.active { emit(binding.action, "cancel") }
            if binding.swallowing, case .chord(let key, _) = binding.shortcut { orphanKeys.insert(key) }
        }
        bindings = next.map { binding in
            bindings.first(where: { $0.action == binding.action && $0.shortcut == binding.shortcut }) ?? binding
        }
    }

    // Returns true when the event must be swallowed.
    mutating func handle(_ type: CGEventType, keyCode: Int64, flags: CGEventFlags, isRepeat: Bool = false, emit: (String, String) -> Void) -> Bool {
        let held = flags.intersection(modifierMask)
        var swallow = false
        switch type {
        case .keyDown:
            if isRepeat && orphanKeys.contains(keyCode) { swallow = true }
            for index in bindings.indices {
                guard case .modifier = bindings[index].shortcut, bindings[index].active else { continue }
                bindings[index].active = false
                emit(bindings[index].action, "cancel")
            }
            for index in bindings.indices {
                guard case .chord(let key, let required) = bindings[index].shortcut, key == keyCode else { continue }
                if bindings[index].swallowing {
                    swallow = true
                } else if held == required && !isRepeat {
                    bindings[index].swallowing = true
                    bindings[index].active = true
                    swallow = true
                    emit(bindings[index].action, "down")
                }
            }
        case .keyUp:
            if orphanKeys.remove(keyCode) != nil { swallow = true }
            for index in bindings.indices {
                guard case .chord(let key, _) = bindings[index].shortcut, key == keyCode, bindings[index].swallowing else { continue }
                bindings[index].swallowing = false
                swallow = true
                if bindings[index].active {
                    bindings[index].active = false
                    emit(bindings[index].action, "up")
                }
            }
        case .flagsChanged:
            for index in bindings.indices {
                switch bindings[index].shortcut {
                case .chord(_, let required):
                    if bindings[index].active && !held.isSuperset(of: required) {
                        bindings[index].active = false
                        emit(bindings[index].action, "up")
                    }
                case .modifier(let key):
                    if key != keyCode {
                        if bindings[index].active {
                            bindings[index].active = false
                            emit(bindings[index].action, "cancel")
                        }
                    } else if bindings[index].active {
                        bindings[index].active = false
                        // A lone modifier toggles only on a clean release, so Command+C never toggles a Command binding.
                        if bindings[index].action == "toggle" { emit("toggle", "down") }
                        emit(bindings[index].action, "up")
                    } else if held == modifierFlag[key], flags.rawValue & (siblingBit[key] ?? 0) == 0 {
                        bindings[index].active = true
                        if bindings[index].action != "toggle" { emit(bindings[index].action, "down") }
                    }
                }
            }
        default:
            break
        }
        return swallow
    }
}
