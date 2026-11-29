import Foundation

// Every line on stdout goes through this one serial queue, so replies and hotkey events never interleave.
final class Output: @unchecked Sendable {
    private let queue = DispatchQueue(label: "openyap.stdout")

    func line(_ text: String) {
        queue.async { try? FileHandle.standardOutput.write(contentsOf: Data((text + "\n").utf8)) }
    }

    func json(_ object: [String: Any]) {
        if let data = try? JSONSerialization.data(withJSONObject: object), let text = String(data: data, encoding: .utf8) { line(text) }
    }

    func flush() { queue.sync {} }
}
