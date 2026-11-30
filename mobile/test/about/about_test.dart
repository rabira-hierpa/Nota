import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nota/app/theme.dart';
import 'package:nota/app/version.dart';
import 'package:nota/features/about/logic/credits.dart';
import 'package:nota/features/about/logic/links.dart';
import 'package:nota/features/about/screens/about_screen.dart';
import 'package:nota/l10n/messages.dart';

final _ethiopic = RegExp(r'[ሀ-፿]');

void main() {
  test('the version is the one in pubspec.yaml', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final version = RegExp(r'^version: ([^+\s]+)', multiLine: true).firstMatch(pubspec)!.group(1);
    expect(appVersion, version);
  });

  test("feedback opens a new issue on Nota's repository, the version, system and model at the end", () {
    final uri = feedbackUri(kind: FeedbackKind.problem, version: '1.0.0', system: 'Android 16', model: 'hohe');
    expect('${uri.origin}${uri.path}', 'https://github.com/rabira-hierpa/Nota/issues/new');
    expect(uri.queryParameters['title'], 'Problem: ');
    final body = uri.queryParameters['body']!;
    expect(body, contains('### What happened? / ምን ሆነ?'));
    expect(body.trimRight(), endsWith('Nota 1.0.0 · Android 16 · speech model: hohe'));

    final idea = feedbackUri(kind: FeedbackKind.idea, version: '1.0.0', system: 'iOS 18.2');
    expect(idea.queryParameters['title'], 'Idea: ');
    expect(idea.queryParameters['body'], isNot(contains('speech model')));
  });

  test('the system is named as people do, on one short line', () {
    expect(systemLabel('android', '16 (SDK 36)'), 'Android 16 (SDK 36)');
    expect(systemLabel('ios', 'Version 18.2\n(Build 22C152)'), 'iOS Version 18.2 (Build 22C152)');
    expect(systemLabel('android', 'x' * 200), hasLength(80));
  });

  test('every credit links to a page over https and names its licence', () {
    for (final credit in credits.values.expand((group) => group)) {
      expect(Uri.parse(credit.url).scheme, 'https', reason: credit.name);
      expect(Uri.parse(credit.licence.url).scheme, 'https', reason: credit.name);
      expect(credit.licence.name, isNotEmpty);
    }
  });

  test('the Amharic words are in Ge\'ez', () {
    const am = AboutMessages.am;
    for (final words in [am.title, am.tagline, am.madeBy, am.feedbackText, am.reportProblem, am.credits, am.thanks]) {
      expect(words, matches(_ethiopic));
    }
  });

  for (final locale in ['en', 'am']) {
    testWidgets('About Nota shows the version, feedback and credits ($locale)', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: NotaTheme.light,
          locale: Locale(locale),
          supportedLocales: Messages.supportedLocales,
          localizationsDelegates: Messages.localizationsDelegates,
          home: const AboutScreen(),
        ),
      );
      final words = Messages.forLanguage(locale).about;
      expect(find.text(words.version(appVersion)), findsOneWidget);
      expect(find.text(words.reportProblem), findsOneWidget);
      expect(find.text('Hohe ASR Amharic'), findsOneWidget);
      await tester.scrollUntilVisible(find.text(words.thanks), 200);
      expect(find.text('Plus Jakarta Sans'), findsOneWidget);
    });
  }
}
