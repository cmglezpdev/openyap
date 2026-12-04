import CoreGraphics
import Foundation

let hold = Binding(action: "hold", shortcut: .chord(keyCode: 2, flags: .maskAlternate))
let cancel = Binding(action: "cancel", shortcut: .chord(keyCode: 53, flags: []))
let optionCancel = Binding(action: "cancel", shortcut: .chord(keyCode: 53, flags: .maskAlternate))
var matcher = Matcher(bindings: [hold])
var events: [String] = []
func emit(_ action: String, _ phase: String) { events.append("\(action):\(phase)") }

precondition(matcher.handle(.keyDown, keyCode: 2, flags: .maskAlternate, emit: emit))
matcher.configure([hold, cancel], emit: emit)
precondition(events == ["hold:down"], "Arming Cancel must preserve the active Hold")
precondition(matcher.handle(.keyDown, keyCode: 2, flags: .maskAlternate, isRepeat: true, emit: emit))
precondition(events == ["hold:down"], "A held key must not restart after reconfiguration")
precondition(matcher.handle(.keyUp, keyCode: 2, flags: .maskAlternate, emit: emit))
precondition(events == ["hold:down", "hold:up"], "Hold release must remain swallowed and stop recording")

// Releasing the modifier first stops Hold, but the chord keyup must still be swallowed.
events = []
precondition(matcher.handle(.keyDown, keyCode: 2, flags: .maskAlternate, emit: emit))
_ = matcher.handle(.flagsChanged, keyCode: 58, flags: [], emit: emit)
matcher.configure([hold], emit: emit)
precondition(matcher.handle(.keyUp, keyCode: 2, flags: [], emit: emit))
precondition(events == ["hold:down", "hold:up"], "Disarming Cancel must preserve pending chord swallowing")

let modifierHold = Binding(action: "hold", shortcut: .modifier(keyCode: 61))
events = []
matcher.configure([modifierHold], emit: emit)
_ = matcher.handle(.flagsChanged, keyCode: 61, flags: .maskAlternate, emit: emit)
matcher.configure([modifierHold, cancel], emit: emit)
precondition(events == ["hold:down"], "Arming Cancel must preserve lone-modifier Hold too")
_ = matcher.handle(.flagsChanged, keyCode: 61, flags: [], emit: emit)
precondition(events == ["hold:down", "hold:up"])

// Only changed or removed active bindings are cancelled.
events = []
matcher.configure([hold, cancel], emit: emit)
precondition(matcher.handle(.keyDown, keyCode: 2, flags: .maskAlternate, emit: emit))
matcher.configure([hold, optionCancel], emit: emit)
precondition(events == ["hold:down"])
let changedHold = Binding(action: "hold", shortcut: .chord(keyCode: 40, flags: .maskAlternate))
matcher.configure([changedHold, optionCancel], emit: emit)
precondition(events == ["hold:down", "hold:cancel"])
precondition(matcher.handle(.keyDown, keyCode: 40, flags: .maskAlternate, emit: emit))
matcher.configure([], emit: emit)
precondition(events == ["hold:down", "hold:cancel", "hold:down", "hold:cancel"])

for binding in [cancel, optionCancel] {
    events = []
    matcher.configure([binding], emit: emit)
    let flags: CGEventFlags = binding == cancel ? [] : .maskAlternate
    let wrongFlags: CGEventFlags = binding == cancel ? .maskAlternate : []
    precondition(!matcher.handle(.keyDown, keyCode: 53, flags: wrongFlags, emit: emit))
    precondition(matcher.handle(.keyDown, keyCode: 53, flags: flags, emit: emit))
    precondition(matcher.handle(.keyUp, keyCode: 53, flags: flags, emit: emit))
    precondition(events == ["cancel:down", "cancel:up"], "Cancel must match modifiers exactly")
}
matcher.configure([], emit: emit)
precondition(!matcher.handle(.keyDown, keyCode: 53, flags: [], emit: emit), "Idle Escape must pass through")

// Cancel disarms while its key is still down. The repeats and the release of that press stay swallowed.
events = []
matcher.configure([cancel], emit: emit)
precondition(matcher.handle(.keyDown, keyCode: 53, flags: [], emit: emit))
matcher.configure([], emit: emit)
precondition(events == ["cancel:down", "cancel:cancel"])
precondition(matcher.handle(.keyDown, keyCode: 53, flags: [], isRepeat: true, emit: emit), "A repeat of the disarmed press must stay swallowed")
precondition(matcher.handle(.keyUp, keyCode: 53, flags: [], emit: emit), "The release of the disarmed press must stay swallowed")
precondition(!matcher.handle(.keyDown, keyCode: 53, flags: [], emit: emit), "The next Escape must pass through")
precondition(!matcher.handle(.keyUp, keyCode: 53, flags: [], emit: emit))

func decode(_ json: String) throws -> [Binding]? {
    try JSONDecoder().decode(HotkeyConfig.self, from: Data(json.utf8)).bindings()
}
let legacy = try decode(#"{"toggle":null,"hold":null}"#)
precondition(legacy == [])
let bareCancel = try decode(#"{"cancel":{"kind":"chord","keyCode":53,"modifiers":[]}}"#)
precondition(bareCancel == [cancel])
let loneCancel = try decode(#"{"cancel":{"kind":"modifier","keyCode":61}}"#)
precondition(loneCancel == nil)
let bareToggle = try decode(#"{"toggle":{"kind":"chord","keyCode":53,"modifiers":[]}}"#)
precondition(bareToggle == nil)
print("Matcher reconfiguration and Cancel checks passed")
