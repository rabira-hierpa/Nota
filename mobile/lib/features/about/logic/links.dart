/// Where Nota's source and issues live (as on the desktop: shared/links.ts).
const repositoryUrl = 'https://github.com/rabira-hierpa/Nota';
const websiteUrl = 'https://nota.et';

/// The maker's own site.
const authorUrl = 'https://rz-codes.com';

/// What a piece of feedback is: a bug report, or an idea.
enum FeedbackKind { problem, idea }

const _templates = {
  FeedbackKind.problem: (
    title: 'Problem: ',
    body:
        '### What happened? / ምን ሆነ?\n\n\n'
        '### What did you expect? / ምን ይጠብቁ ነበር?\n\n\n'
        '### How can we make it happen again? / እንዴት እንደገና ይከሰታል?\n1. ',
  ),
  FeedbackKind.idea: (
    title: 'Idea: ',
    body:
        '### What would you like Nota to do? / Nota ምን እንዲያደርግ ይፈልጋሉ?\n\n\n'
        '### Why would it help you? / እንዴት ይረዳዎታል?\n',
  ),
};

/// A new GitHub issue for Nota, with headings in English and Amharic and,
/// at the end, the version, system and speech model. Nothing from the
/// person's notes goes in; they see it all on GitHub before sending. The
/// desktop builds the same (electron/lib/feedback.ts).
Uri feedbackUri({required FeedbackKind kind, required String version, required String system, String? model}) {
  final template = _templates[kind]!;
  final facts = ['Nota $version', system, if (model != null) 'speech model: $model'].join(' · ');
  return Uri.parse('$repositoryUrl/issues/new').replace(
    queryParameters: {'title': template.title, 'body': '${template.body}\n\n---\n$facts\n'},
  );
}

/// The system as a person would write it: "android 16 (SDK 36)" comes from
/// the platform; this keeps it to one short line.
String systemLabel(String operatingSystem, String version) {
  final name = switch (operatingSystem) {
    'android' => 'Android',
    'ios' => 'iOS',
    _ => operatingSystem,
  };
  final line = '$name $version'.replaceAll(RegExp(r'\s+'), ' ').trim();
  return line.length > 80 ? line.substring(0, 80) : line;
}
