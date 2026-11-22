import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/services.dart';

import 'package:nota/core/result.dart';
import 'package:nota/l10n/messages.dart';
import 'package:nota/features/settings/settings_store.dart';
import 'package:nota/features/speech/models/model_store.dart';
import 'package:nota/features/speech/state/speech_service.dart';

/// The Dart half of the floating mic (Android). The bubble over other apps
/// (android/.../floatingmic/FloatingMicService.kt) records, then asks here,
/// in Nota's one engine, for the words: Hohe and the punctuation model turn
/// the whole recording into text, as the desktop's dictation pill does.
///
/// Native calls, over [channelName]:
/// - `prepare`: listening has begun; Hohe loads meanwhile and stays loaded.
///   Answers whether speech can run (and why not), and the bubble's words in
///   the app's language.
/// - `transcribe` (16 kHz mono 16-bit PCM): `{text}`, or `{error}` to show.
/// - `cancel`: nothing is coming after all.
class FloatingMicBridge {
  FloatingMicBridge({
    required this._speech,
    required this._models,
    required this._settings,
    this._channel = const MethodChannel(channelName),
  });

  static const channelName = 'nota/floating_mic';

  final SpeechService _speech;
  final ModelStore _models;
  final SettingsStore _settings;
  final MethodChannel _channel;

  /// Answers the bubble from now on.
  void listen() => _channel.setMethodCallHandler(handle);

  /// One call from the bubble; public for tests.
  Future<Object?> handle(MethodCall call) async => switch (call.method) {
    'prepare' => _prepare(),
    'transcribe' => _transcribe(call.arguments),
    'cancel' => _cancel(),
    _ => throw MissingPluginException('No floating mic method ${call.method}'),
  };

  Messages get _messages => Messages.forLanguage(_settings.locale);

  Map<String, Object?> _prepare() {
    final messages = _messages;
    final words = {'copied': messages.floatingMic.copied};
    if (!_models.status.isReady) return {'ready': false, 'message': messages.speech.noModel, 'words': words};
    _speech
      ..holdModels(this, true)
      ..prepare();
    return {'ready': true, 'words': words};
  }

  Future<Map<String, Object?>> _transcribe(Object? audio) async {
    final messages = _messages;
    try {
      if (audio is! Uint8List) return {'error': messages.common.generic};
      final result = await _speech.transcribeClip(samplesOf(audio), punctuate: true);
      return switch (result) {
        Ok(:final value) when value.trim().isNotEmpty => {'text': value.trim()},
        Ok() => {'error': messages.speech.nothingHeard},
        Err(:final message) => {'error': messages.translate(message)},
      };
    } finally {
      _speech.holdModels(this, false);
    }
  }

  Null _cancel() {
    _speech.holdModels(this, false);
    return null;
  }
}

/// 16-bit little-endian PCM as samples; a stray last byte is dropped.
Int16List samplesOf(Uint8List pcm) {
  final bytes = ByteData.sublistView(pcm);
  final samples = Int16List(pcm.length ~/ 2);
  for (var index = 0; index < samples.length; index++) {
    samples[index] = bytes.getInt16(index * 2, Endian.little);
  }
  return samples;
}
