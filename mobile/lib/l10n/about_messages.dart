/// About Nota: its version, feedback through GitHub, and the credits. The
/// desktop says the same (src/lib/i18n, `about`).
class AboutMessages {
  const AboutMessages({
    required this.title,
    required this.version,
    required this.tagline,
    required this.madeBy,
    required this.author,
    required this.openSource,
    required this.website,
    required this.source,
    required this.feedback,
    required this.feedbackText,
    required this.reportProblem,
    required this.suggestIdea,
    required this.credits,
    required this.speech,
    required this.app,
    required this.fonts,
    required this.speechNote,
    required this.appNote,
    required this.by,
    required this.licences,
    required this.thanks,
    required this.cantOpen,
  });

  static const en = AboutMessages(
    title: 'About Nota',
    version: _versionEn,
    tagline: 'Amharic notes you can write or speak. Speech turns into text on this phone, and nothing leaves it.',
    madeBy: 'Made by',
    author: 'Rabira Hierpa',
    openSource: 'Free and open source, under the MIT License.',
    website: 'nota.et',
    source: 'Source code',
    feedback: 'Feedback',
    feedbackText:
        "Opens a new issue on GitHub in your browser, with Nota's version and your system filled in. "
        'You need a free GitHub account, and nothing is sent until you submit it there, so leave out anything private.',
    reportProblem: 'Report a problem',
    suggestIdea: 'Suggest an idea',
    credits: 'Credits',
    speech: 'Speech',
    app: 'Built with',
    fonts: 'Fonts',
    speechNote: 'Hohe and the punctuation model run on this phone, exported to ONNX and stored in 8 bits.',
    appNote: 'Every package the app uses is listed with its licence under Licences.',
    by: _byEn,
    licences: 'Licences',
    thanks: 'Thank you to everyone who tested the beta and told us what to fix.',
    cantOpen: "The page couldn't be opened. Is there a browser on this phone?",
  );

  static const am = AboutMessages(
    title: 'ስለ Nota',
    version: _versionAm,
    tagline: 'በመጻፍም በመናገርም የሚሠራ የአማርኛ ማስታወሻ። ንግግር በዚሁ ስልክ ላይ ወደ ጽሑፍ ይቀየራል፤ ምንም ነገር ከስልኩ አይወጣም።',
    madeBy: 'ሠሪ፦',
    author: 'ራብራ ሂርጳ',
    openSource: 'ነፃ እና ክፍት ምንጭ ነው፤ ፈቃዱ የMIT ፈቃድ ነው።',
    website: 'nota.et',
    source: 'የምንጭ ኮድ',
    feedback: 'አስተያየት',
    feedbackText:
        'በአሳሽዎ GitHub ላይ አዲስ ጉዳይ (issue) ይከፍታል፤ የNota ስሪት እና ስርዓትዎ ተሞልተው ይመጣሉ። '
        'ነፃ የGitHub አካውንት ያስፈልግዎታል። እዚያ እስኪልኩት ድረስ ምንም ነገር አይላክም፤ ስለዚህ የግል መረጃ አያስገቡ።',
    reportProblem: 'ችግር ሪፖርት ያድርጉ',
    suggestIdea: 'ሐሳብ ያቅርቡ',
    credits: 'ምስጋና',
    speech: 'ንግግር',
    app: 'የተገነባበት',
    fonts: 'ፊደላት',
    speechNote: 'Hohe እና የሥርዓተ ነጥብ ሞዴሉ በዚሁ ስልክ ላይ ይሠራሉ፤ ወደ ONNX ተቀይረው በ8 ቢት ተቀምጠዋል።',
    appNote: 'መተግበሪያው የሚጠቀምባቸው ጥቅሎች በሙሉ ከፈቃዳቸው ጋር በ«ፈቃዶች» ውስጥ ተዘርዝረዋል።',
    by: _byAm,
    licences: 'ፈቃዶች',
    thanks: 'ቤታውን ሞክረው ምን መስተካከል እንዳለበት ለነገሩን ሁሉ እናመሰግናለን።',
    cantOpen: 'ገጹ ሊከፈት አልቻለም። በዚህ ስልክ ላይ አሳሽ አለ?',
  );

  final String title;
  final String Function(String version) version;
  final String tagline;
  final String madeBy;

  /// The maker's name, a link to their site.
  final String author;
  final String openSource;

  /// The site's address; the same in both languages.
  final String website;
  final String source;
  final String feedback;
  final String feedbackText;
  final String reportProblem;
  final String suggestIdea;
  final String credits;

  /// The credits' group headings.
  final String speech;
  final String app;
  final String fonts;
  final String speechNote;
  final String appNote;

  /// Who made a credited piece ("by Meta").
  final String Function(String name) by;
  final String licences;
  final String thanks;
  final String cantOpen;
}

String _versionEn(String version) => 'Version $version';

String _versionAm(String version) => 'ስሪት $version';

String _byEn(String name) => 'by $name';

String _byAm(String name) => 'ሠሪ፦ $name';
