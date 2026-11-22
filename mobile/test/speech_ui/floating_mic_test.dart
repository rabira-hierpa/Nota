import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nota/features/notes/state/notes_store.dart';
import 'package:nota/features/settings/settings_store.dart';
import 'package:nota/features/speech/audio/wav.dart';
import 'package:nota/features/speech/floating_mic/floating_mic_bridge.dart';
import 'package:nota/features/speech/models/model_store.dart';
import 'package:nota/features/speech/state/speech_service.dart';
import 'package:nota/l10n/messages.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

import 'speech_fixtures.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('samplesOf', () {
    test('reads 16-bit little-endian PCM', () {
      final pcm = Uint8List.fromList([0x01, 0x00, 0xFF, 0xFF, 0x00, 0x80, 0xFF, 0x7F]);
      expect(samplesOf(pcm), [1, -1, -32768, 32767]);
    });

    test('drops a stray last byte', () {
      expect(samplesOf(Uint8List.fromList([0x02, 0x00, 0x07])), [2]);
    });

    test('reads bytes that start part-way into their buffer', () {
      final buffer = Uint8List.fromList([0xAA, 0x03, 0x00]);
      expect(samplesOf(Uint8List.sublistView(buffer, 1)), [3]);
    });
  });

  group('FloatingMicBridge', () {
    late Directory root;
    late NotesStore notes;
    late ModelStore models;
    late FakeLoader loader;
    late SpeechService speech;
    late FloatingMicBridge bridge;

    Future<void> setUpWith({bool ready = true, String locale = 'en'}) async {
      SharedPreferences.setMockInitialValues({'settings.locale': locale});
      notes = await notesStoreIn(Directory(p.join(root.path, 'notes')));
      models = await fakeModelStore(Directory(p.join(root.path, 'models')), ready: ready);
      loader = FakeLoader();
      speech = SpeechService(
        models: models,
        notes: notes,
        loader: loader,
        releaseAfter: const Duration(milliseconds: 30),
      );
      bridge = FloatingMicBridge(speech: speech, models: models, settings: await SettingsStore.load());
    }

    /// A second of 16 kHz PCM, as the bubble sends it.
    final second = Uint8List(sampleRate * 2);

    setUp(() async {
      root = await Directory.systemTemp.createTemp('nota_floating_mic_');
    });

    tearDown(() async {
      speech.dispose();
      notes.dispose();
      models.dispose();
      await root.delete(recursive: true);
    });

    test('loads Hohe as listening begins, and keeps it until the words are back', () async {
      await setUpWith();
      final prepared = await bridge.handle(const MethodCall('prepare')) as Map<String, Object?>;
      expect(prepared['ready'], isTrue);
      expect(prepared['words'], {'copied': Messages.en.floatingMic.copied});
      await waitFor(() => speech.isModelLoaded);
      // Longer than releaseAfter: still loaded, since the bubble holds it.
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(speech.isModelLoaded, isTrue);

      final heard = await bridge.handle(MethodCall('transcribe', second)) as Map<String, Object?>;
      expect(heard, {'text': 'ሰላም ዓለም።'}, reason: 'a whole utterance is punctuated');
      expect(loader.calls, [sampleRate]);
      await waitFor(() => !speech.isModelLoaded);
    });

    test('lets Hohe go when nothing comes after all', () async {
      await setUpWith();
      await bridge.handle(const MethodCall('prepare'));
      await waitFor(() => speech.isModelLoaded);
      await bridge.handle(const MethodCall('cancel'));
      await waitFor(() => !speech.isModelLoaded);
    });

    test('says why speech cannot run without the models, in the app’s language', () async {
      await setUpWith(ready: false, locale: 'am');
      final prepared = await bridge.handle(const MethodCall('prepare')) as Map<String, Object?>;
      expect(prepared['ready'], isFalse);
      expect(prepared['message'], Messages.am.speech.noModel);
      expect(prepared['words'], {'copied': Messages.am.floatingMic.copied});
      expect(loader.recognizerLoads, 0);
    });

    test('says when no words were heard', () async {
      await setUpWith();
      loader.reply = (_, _) => '  ';
      final heard = await bridge.handle(MethodCall('transcribe', second)) as Map<String, Object?>;
      expect(heard, {'error': Messages.en.speech.nothingHeard});
    });

    test('passes on a failure in the app’s language', () async {
      await setUpWith(locale: 'am');
      loader.failRun = true;
      final heard = await bridge.handle(MethodCall('transcribe', second)) as Map<String, Object?>;
      expect(heard, {'error': Messages.am.speech.clipFailed});
    });

    test('keeps Hohe’s words when punctuation fails', () async {
      await setUpWith();
      loader.failPunctuation = true;
      final heard = await bridge.handle(MethodCall('transcribe', second)) as Map<String, Object?>;
      expect(heard, {'text': 'ሰላም ዓለም'});
    });
  });
}
