import CoreGraphics
import Foundation

private let tapCallback: CGEventTapCallBack = { _, type, event, info in
    guard let info else { return Unmanaged.passUnretained(event) }
    let tap = Unmanaged<HotkeyTap>.fromOpaque(info).takeUnretainedValue()
    return tap.handle(type, event) ? nil : Unmanaged.passUnretained(event)
}

// The tap lives on its own thread with its own run loop. That thread is the only owner of the matcher, so a new
// config arrives as a block on the run loop instead of a shared variable.
final class HotkeyTap: @unchecked Sendable {
    private let output: Output
    private var runLoop: CFRunLoop?
    private var port: CFMachPort?
    private var matcher = Matcher()
    private var wanted = false

    init(output: Output) {
        self.output = output
        let ready = DispatchSemaphore(value: 0)
        let thread = Thread { [self] in
            runLoop = CFRunLoopGetCurrent()
            // The tap cannot exist without Accessibility. Retrying here means granting it later needs no restart.
            let retry = CFRunLoopTimerCreateWithHandler(nil, CFAbsoluteTimeGetCurrent() + 1, 1, 0, 0) { [self] _ in
                if wanted && port == nil { createTap() }
            }
            CFRunLoopAddTimer(runLoop, retry, .commonModes)
            ready.signal()
            CFRunLoopRun()
        }
        thread.name = "openyap.tap"
        thread.qualityOfService = .userInteractive
        thread.start()
        ready.wait()
    }

    // Returns once the tap thread applied the config, so events after the reply follow it.
    func configure(_ bindings: [Binding]?) {
        guard let runLoop else { return }
        let done = DispatchSemaphore(value: 0)
        CFRunLoopPerformBlock(runLoop, CFRunLoopMode.commonModes.rawValue) { [self] in
            let next = bindings ?? []
            if !matcher.sameConfig(as: next) {
                for binding in matcher.bindings where binding.active { emit(binding.action, "cancel", at: nil) }
                matcher = Matcher(bindings: next)
            }
            wanted = bindings != nil
            if wanted {
                if let port { CGEvent.tapEnable(tap: port, enable: true) } else { createTap() }
            } else if let port {
                CGEvent.tapEnable(tap: port, enable: false)
            }
            done.signal()
        }
        CFRunLoopWakeUp(runLoop)
        done.wait()
    }

    private func createTap() {
        let mask = (1 << CGEventType.keyDown.rawValue) | (1 << CGEventType.keyUp.rawValue) | (1 << CGEventType.flagsChanged.rawValue)
        guard let created = CGEvent.tapCreate(
            tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap, eventsOfInterest: CGEventMask(mask),
            callback: tapCallback, userInfo: Unmanaged.passUnretained(self).toOpaque()
        ) else { return }
        port = created
        CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nil, created, 0), .commonModes)
        CGEvent.tapEnable(tap: created, enable: true)
    }

    fileprivate func handle(_ type: CGEventType, _ event: CGEvent) -> Bool {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if wanted, let port { CGEvent.tapEnable(tap: port, enable: true) }
            return false
        }
        // The helper's own Command+V must not cancel a hold that is recording the next dictation.
        if event.getIntegerValueField(.eventSourceUnixProcessID) == Int64(getpid()) { return false }
        let at: UInt64? = event.timestamp == 0 ? nil : event.timestamp
        return matcher.handle(
            type, keyCode: event.getIntegerValueField(.keyboardEventKeycode), flags: event.flags,
            isRepeat: event.getIntegerValueField(.keyboardEventAutorepeat) != 0
        ) { action, phase in
            emit(action, phase, at: at)
        }
    }

    // CGEvent timestamps count from boot without sleep. Node's process.hrtime counts with sleep, so the offset
    // between the two clocks moves the timestamp onto the clock the parent reads.
    private func emit(_ action: String, _ phase: String, at: UInt64?) {
        let uptime = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
        let offset = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) &- uptime
        let when = Double((at ?? uptime) &+ offset) / 1e6
        output.line("{\"event\":\"hotkey\",\"action\":\"\(action)\",\"phase\":\"\(phase)\",\"at\":\(when)}")
    }
}
