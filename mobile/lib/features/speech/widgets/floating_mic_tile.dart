import 'dart:async';

import 'package:flutter/material.dart';

import 'package:nota/l10n/messages.dart';
import 'package:nota/features/speech/audio/recorder.dart';
import 'package:nota/features/speech/floating_mic/floating_mic_settings.dart';

/// Settings' floating mic switch (Android). Android lets only the person turn
/// an accessibility service on, so switching on explains what Nota does with
/// it and opens Accessibility settings; switching off turns it off at once.
/// Asked again whenever Nota comes back, since that is where the person went.
class FloatingMicTile extends StatefulWidget {
  const FloatingMicTile({super.key, this.askMicrophone});

  /// Asks for the microphone; the real one unless a test gives its own.
  final Future<bool> Function()? askMicrophone;

  @override
  State<FloatingMicTile> createState() => _FloatingMicTileState();
}

class _FloatingMicTileState extends State<FloatingMicTile> {
  late final AppLifecycleListener _lifecycle;
  bool _on = false;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: () => unawaited(_refresh()));
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final on = await FloatingMicSettings.isOn();
    if (mounted && on != _on) setState(() => _on = on);
  }

  @override
  Widget build(BuildContext context) {
    final words = Messages.of(context).floatingMic;
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SwitchListTile(
          secondary: const Icon(Icons.mic_none),
          title: Text(words.title),
          subtitle: Text(_on ? words.on : words.off),
          isThreeLine: true,
          value: _on,
          onChanged: (on) => unawaited(on ? _turnOn() : _turnOff()),
        ),
        if (!_on)
          Padding(
            padding: const EdgeInsets.fromLTRB(72, 0, 16, 0),
            child: Text(words.restricted, style: theme.textTheme.bodySmall),
          ),
        if (!_on)
          Padding(
            padding: const EdgeInsets.only(left: 64),
            child: TextButton(
              onPressed: () => unawaited(FloatingMicSettings.openAppInfo()),
              child: Text(words.appInfo),
            ),
          ),
      ],
    );
  }

  Future<void> _turnOn() async {
    final messages = Messages.of(context);
    final words = messages.floatingMic;
    final go = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(words.askTitle),
        content: SingleChildScrollView(child: Text(words.ask)),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(messages.common.cancel)),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text(words.openSettings)),
        ],
      ),
    );
    if (!(go ?? false) || !mounted) return;
    if (!await (widget.askMicrophone ?? _askMicrophone)()) {
      if (mounted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(words.needsMicrophone)));
      }
      return;
    }
    await FloatingMicSettings.openAccessibilitySettings();
  }

  Future<void> _turnOff() async {
    setState(() => _on = false);
    await FloatingMicSettings.turnOff();
    // Android takes a moment to note it.
    await Future<void>.delayed(const Duration(milliseconds: 300));
    await _refresh();
  }

  static Future<bool> _askMicrophone() async {
    final recorder = Recorder();
    try {
      return await recorder.hasPermission();
    } finally {
      await recorder.dispose();
    }
  }
}
