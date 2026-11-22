import 'dart:io';

import 'package:flutter/services.dart';

/// What Settings asks of the floating mic's Android side
/// (android/.../floatingmic/FloatingMicSettings.kt). Only Android has one:
/// iOS lets nothing float over other apps. A call that fails answers "off"
/// or "didn't open": none of these is worth more.
abstract final class FloatingMicSettings {
  static const _channel = MethodChannel('nota/floating_mic/settings');

  /// Whether this phone can have a floating mic.
  static bool get isSupported => Platform.isAndroid;

  /// Whether the person has turned it on in Accessibility settings.
  static Future<bool> isOn() => _ask('isOn');

  /// Accessibility settings, where only the person can turn it on.
  static Future<bool> openAccessibilitySettings() => _ask('openAccessibilitySettings');

  /// Nota's App info, for "Allow restricted settings".
  static Future<bool> openAppInfo() => _ask('openAppInfo');

  /// Turns it off, as Accessibility settings would.
  static Future<bool> turnOff() => _ask('turnOff');

  static Future<bool> _ask(String method) async {
    try {
      return await _channel.invokeMethod<bool>(method) ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }
}
