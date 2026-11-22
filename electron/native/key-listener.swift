// Nota's key listener, for macOS. Electron's global shortcuts see neither the
// fn key nor a key being let go, so this small helper watches one key for
// hold-to-talk dictation. It prints a line when that key goes down ("down")
// and comes back up ("up"), and "other" the first time another key is
// pressed while it is held: the user meant a combination (fn+←), not
// dictation. It never says which other key; Nota has no use for what anyone
// types.
//
// Usage: nota-key-listener <key code> <flag mask>, the mask being the bit the
// key sets in an event's flags: fn 63 8388608 (kCGEventFlagMaskSecondaryFn),
// right ⌘ 54 16, right ⌥ 61 64, right ⌃ 62 8192, right ⇧ 60 4 (the
// NX_DEVICER…KEYMASK bits). Nota passes them (electron/lib/hold-key.ts).
//
// It prints "needs-permission" until Nota may watch the keyboard (the
// Accessibility access pasting needs, or Input Monitoring), then "ready".
// It exits when its standard input closes, so it never outlives Nota.
//
// Built by scripts/build-key-listener.mjs into dist-native/.
import ApplicationServices
import Foundation

/** What the event tap reads and keeps; statics, since a C callback can't capture anything. */
enum Watch {
    nonisolated(unsafe) static var key: Int64 = 0
    nonisolated(unsafe) static var mask: UInt64 = 0
    nonisolated(unsafe) static var held = false
    nonisolated(unsafe) static var interrupted = false
    nonisolated(unsafe) static var tap: CFMachPort?

    static let events: CGEventMask = (1 << CGEventType.flagsChanged.rawValue) | (1 << CGEventType.keyDown.rawValue)
    /** How often to look again for the permission while it is missing. */
    static let permissionPollSeconds = 1.5

    /** One line to Nota; FileHandle writes at once, with no buffer to flush. */
    static func say(_ line: String) {
        FileHandle.standardOutput.write(Data("\(line)\n".utf8))
    }
}

guard CommandLine.arguments.count == 3,
      let key = Int64(CommandLine.arguments[1]),
      let mask = UInt64(CommandLine.arguments[2]),
      mask != 0
else {
    FileHandle.standardError.write(Data("usage: nota-key-listener <key code> <flag mask>\n".utf8))
    exit(64)
}
Watch.key = key
Watch.mask = mask

let onEvent: CGEventTapCallBack = { _, type, event, _ in
    switch type {
    case .tapDisabledByTimeout, .tapDisabledByUserInput:
        // The system switches off a tap it thinks is slow: switch it back on.
        if let tap = Watch.tap { CGEvent.tapEnable(tap: tap, enable: true) }
    case .flagsChanged where event.getIntegerValueField(.keyboardEventKeycode) == Watch.key:
        let down = event.flags.rawValue & Watch.mask != 0
        if down != Watch.held {
            Watch.held = down
            Watch.interrupted = false
            Watch.say(down ? "down" : "up")
        }
    case .flagsChanged, .keyDown:
        if Watch.held && !Watch.interrupted {
            Watch.interrupted = true
            Watch.say("other")
        }
    default:
        break
    }
    return Unmanaged.passUnretained(event)
}

/** Listens, if Nota may: Accessibility covers it, as does Input Monitoring. Asks for nothing itself. */
func startListening() -> Bool {
    guard AXIsProcessTrusted() || CGPreflightListenEventAccess(),
          let created = CGEvent.tapCreate(
              tap: .cgSessionEventTap,
              place: .headInsertEventTap,
              options: .listenOnly,
              eventsOfInterest: Watch.events,
              callback: onEvent,
              userInfo: nil
          )
    else { return false }
    Watch.tap = created
    CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(kCFAllocatorDefault, created, 0), .commonModes)
    CGEvent.tapEnable(tap: created, enable: true)
    Watch.say("ready")
    return true
}

if !startListening() {
    Watch.say("needs-permission")
    Timer.scheduledTimer(withTimeInterval: Watch.permissionPollSeconds, repeats: true) { timer in
        if startListening() { timer.invalidate() }
    }
}

// Nota closes this pipe when it quits, or when it dies.
FileHandle.standardInput.readabilityHandler = { handle in
    if handle.availableData.isEmpty { exit(0) }
}

CFRunLoopRun()
