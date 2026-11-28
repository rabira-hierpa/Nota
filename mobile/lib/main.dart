import 'dart:io';

import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'package:nota/app/licenses.dart';
import 'package:nota/app/nota_app.dart';
import 'package:nota/features/notes/data/notes_repo.dart';
import 'package:nota/features/notes/state/notes_store.dart';
import 'package:nota/features/settings/settings_store.dart';
import 'package:nota/features/speech/floating_mic/floating_mic_bridge.dart';
import 'package:nota/features/speech/models/model_store.dart';
import 'package:nota/features/speech/state/speech_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Dates are written in English (en_GB) or Amharic (am), whichever the interface speaks.
  await initializeDateFormatting();
  registerLicenses();

  final settings = await SettingsStore.load();
  installErrorScreen(settings);
  final notes = await NotesStore.open(await NotesRepo.open(), settings: settings);
  final models = await ModelStore.open();
  final speech = SpeechService(models: models, notes: notes);
  // The floating mic over other apps may have started Nota (with no screen) to hear it.
  if (Platform.isAndroid) FloatingMicBridge(speech: speech, models: models, settings: settings).listen();

  runApp(NotaApp(settings: settings, notes: notes, models: models, speech: speech));
}
