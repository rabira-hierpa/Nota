/// The floating mic (Android): its entry in Settings, what Android asks
/// before turning it on, and the words the bubble shows over other apps.
class FloatingMicMessages {
  const FloatingMicMessages({
    required this.title,
    required this.on,
    required this.off,
    required this.askTitle,
    required this.ask,
    required this.openSettings,
    required this.restricted,
    required this.appInfo,
    required this.needsMicrophone,
    required this.copied,
  });

  static const en = FloatingMicMessages(
    title: 'Floating mic',
    on: 'On. A mic appears over other apps while you type: tap it to start and stop, or hold it while you speak.',
    off: 'Speak Amharic into any app. A mic appears beside the text box you are typing in, and your words go there.',
    askTitle: 'Turn on the floating mic?',
    ask:
        'Android asks you to turn on Nota in Accessibility settings: choose Nota floating mic, then turn it on.\n\n'
        'Nota uses this access only to see when a text box is in use, to show the mic beside it, and to type '
        'your words into it. It reads nothing else on the screen. Your speech is turned into text on this '
        'phone, and nothing leaves it.',
    openSettings: 'Open settings',
    restricted:
        'If Android says the setting is restricted (it does for apps not from an app store), open App info, '
        'tap ⋮, choose Allow restricted settings, then try again.',
    appInfo: 'App info',
    needsMicrophone: 'Nota needs the microphone for this. Allow it, then try again.',
    copied: 'Copied. Paste it where you were typing.',
  );

  static const am = FloatingMicMessages(
    title: 'ተንሳፋፊ ማይክ',
    on: 'በርቷል። በሌሎች መተግበሪያዎች ሲጽፉ ማይክ ይታያል፦ ለመጀመር እና ለማቆም ይንኩት፣ ወይም እየተናገሩ ተጭነው ይያዙት።',
    off: 'በማንኛውም መተግበሪያ ውስጥ በአማርኛ ይናገሩ። በሚጽፉበት የጽሑፍ ሳጥን አጠገብ ማይክ ይታያል፣ ቃላትዎም እዚያ ይገባሉ።',
    askTitle: 'ተንሳፋፊውን ማይክ ላብራ?',
    ask:
        'Android በተደራሽነት (Accessibility) ቅንብሮች ውስጥ Nota ን እንዲያበሩ ይጠይቃል፦ «የNota ተንሳፋፊ ማይክ»ን ይምረጡ፣ '
        'ከዚያ ያብሩት።\n\n'
        'Nota ይህን ፈቃድ የሚጠቀመው የጽሑፍ ሳጥን ሲከፈት ለማወቅ፣ ማይኩን አጠገቡ ለማሳየት እና ቃላትዎን በውስጡ ለመጻፍ ብቻ ነው። '
        'በስክሪኑ ላይ ሌላ ምንም አያነብም። ንግግርዎ ወደ ጽሑፍ የሚቀየረው በዚህ ስልክ ላይ ነው፣ ምንም ነገርም ከስልኩ አይወጣም።',
    openSettings: 'ቅንብሮችን ክፈት',
    restricted:
        'Android ቅንብሩ የተገደበ ነው ካለ (ከመተግበሪያ መደብር ላልመጡ መተግበሪያዎች ይላል)፣ የመተግበሪያ መረጃን ይክፈቱ፣ ⋮ ን ይንኩ፣ '
        '«የተገደቡ ቅንብሮችን ፍቀድ»ን ይምረጡ፣ ከዚያ እንደገና ይሞክሩ።',
    appInfo: 'የመተግበሪያ መረጃ',
    needsMicrophone: 'ለዚህ Nota ማይክሮፎኑን ይፈልጋል። ይፍቀዱ፣ ከዚያ እንደገና ይሞክሩ።',
    copied: 'ተቀድቷል። ይጽፉበት በነበረው ቦታ ይለጥፉት።',
  );

  final String title;

  /// Under the switch, on and off.
  final String on;
  final String off;

  /// What Nota says before sending the person to Accessibility settings.
  final String askTitle;
  final String ask;
  final String openSettings;

  /// Android 13 and later block accessibility for apps installed from a file until allowed.
  final String restricted;
  final String appInfo;
  final String needsMicrophone;

  /// Over another app, when the text box wouldn't take the words.
  final String copied;
}
