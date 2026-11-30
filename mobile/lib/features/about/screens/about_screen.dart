import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:nota/app/theme.dart';
import 'package:nota/app/version.dart';
import 'package:nota/features/about/logic/credits.dart';
import 'package:nota/features/about/logic/links.dart';
import 'package:nota/l10n/messages.dart';

/// About Nota: its version, who made it, feedback through GitHub issues, and
/// credit for what it is built on, each with its licence. The desktop's About
/// dialog says the same.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final messages = Messages.of(context);
    final words = messages.about;
    final text = Theme.of(context).textTheme;
    final muted = text.bodySmall;
    return Scaffold(
      appBar: AppBar(title: Text(words.title)),
      body: ListView(
        padding: MediaQuery.paddingOf(context).copyWith(top: 0) + const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Text(messages.common.appName, style: text.headlineMedium),
          Text(words.version(appVersion), style: muted),
          const SizedBox(height: 8),
          Text(words.tagline, style: text.bodyMedium),
          const SizedBox(height: 8),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(words.madeBy, style: muted),
              _LinkButton(label: words.author, url: authorUrl),
            ],
          ),
          Text(words.openSource, style: muted),
          Wrap(
            spacing: 8,
            children: [
              _LinkButton(label: words.website, url: websiteUrl),
              _LinkButton(label: words.source, url: repositoryUrl),
            ],
          ),
          _Heading(words.feedback),
          Text(words.feedbackText, style: muted),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                icon: const Icon(Icons.report_outlined),
                label: Text(words.reportProblem),
                onPressed: () => _sendFeedback(context, FeedbackKind.problem),
              ),
              OutlinedButton.icon(
                icon: const Icon(Icons.lightbulb_outline),
                label: Text(words.suggestIdea),
                onPressed: () => _sendFeedback(context, FeedbackKind.idea),
              ),
            ],
          ),
          _Heading(words.credits),
          for (final group in CreditGroup.values) ...[
            Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 4),
              child: Text(_groupTitle(words, group), style: text.titleSmall),
            ),
            if (group == CreditGroup.speech) Text(words.speechNote, style: muted),
            if (group == CreditGroup.app) Text(words.appNote, style: muted),
            for (final credit in credits[group]!) _CreditTile(credit: credit, by: words.by(credit.by)),
          ],
          const SizedBox(height: 8),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              icon: const Icon(Icons.description_outlined),
              label: Text(words.licences),
              onPressed: () => showLicensePage(
                context: context,
                applicationName: messages.common.appName,
                applicationVersion: appVersion,
              ),
            ),
          ),
          const Divider(height: 32),
          Text(words.thanks, style: muted),
        ],
      ),
    );
  }

  static String _groupTitle(AboutMessages words, CreditGroup group) => switch (group) {
    CreditGroup.speech => words.speech,
    CreditGroup.app => words.app,
    CreditGroup.fonts => words.fonts,
  };

  static void _sendFeedback(BuildContext context, FeedbackKind kind) {
    final system = systemLabel(Platform.operatingSystem, Platform.operatingSystemVersion);
    // The phone has one speech model.
    open(context, feedbackUri(kind: kind, version: appVersion, system: system, model: 'hohe'));
  }

  /// Opens [uri] in the browser; says so if nothing on the phone can.
  static void open(BuildContext context, Uri uri) {
    final messenger = ScaffoldMessenger.of(context);
    final cantOpen = Messages.of(context).about.cantOpen;
    unawaited(
      launchUrl(uri, mode: LaunchMode.externalApplication).then(
        (opened) {
          if (!opened) messenger.showSnackBar(SnackBar(content: Text(cantOpen)));
        },
        onError: (Object _) => messenger.showSnackBar(SnackBar(content: Text(cantOpen))),
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 24, bottom: 4),
    child: Semantics(header: true, child: Text(text.toUpperCase(), style: Theme.of(context).textTheme.labelSmall)),
  );
}

class _LinkButton extends StatelessWidget {
  const _LinkButton({required this.label, required this.url});

  final String label;
  final String url;

  @override
  Widget build(BuildContext context) => TextButton(
    style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 4)),
    onPressed: () => AboutScreen.open(context, Uri.parse(url)),
    child: Text(label),
  );
}

/// One credited piece: its name opens its page, its licence opens the licence.
class _CreditTile extends StatelessWidget {
  const _CreditTile({required this.credit, required this.by});

  final Credit credit;
  final String by;

  @override
  Widget build(BuildContext context) {
    final accent = NotaColors.of(context).accentInk;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(credit.name, style: TextStyle(color: accent)),
      subtitle: Text('$by · ${credit.licence.name}'),
      onTap: () => AboutScreen.open(context, Uri.parse(credit.url)),
      trailing: IconButton(
        icon: const Icon(Icons.gavel_outlined, size: 18),
        tooltip: credit.licence.name,
        onPressed: () => AboutScreen.open(context, Uri.parse(credit.licence.url)),
      ),
    );
  }
}
