# Delivering the Nota beta (0.4.0-beta.1)

For the people who signed up at nota.et. The site has no download links on purpose, so
the files go to an unlisted folder on R2 and the link goes only in the email.

## What ships

`0.4.0-beta.1` is 0.3.0 plus dictation into any app (hold fn, or ⌘⇧Space) on desktop and
the floating mic on Android, on Next.js 16.4.6. It carries the corrected model `NOTICE`
and the ONNX Runtime notices that v0.3.0's files lack.

| Device | File | Built-in speech |
|---|---|---|
| Mac, Apple silicon | `Nota-0.4.0-beta.1-mac-arm64.dmg` | yes, macOS 14 or later |
| Mac, Intel | `Nota-0.4.0-beta.1-mac-x64.dmg` | no: writing only |
| Windows x64 / ARM64 | `Nota-0.4.0-beta.1-win-x64-setup.exe`, `...-win-arm64-setup.exe` | yes (never run on Windows) |
| Linux x86-64 / ARM64 | `Nota-0.4.0-beta.1-linux-x86_64.AppImage`, `...-linux-arm64.AppImage` | yes (never run on Linux) |
| Android | `Nota-0.4.0-beta.1-android-<cpu>.apk` | downloads its 841 MB of models on first use |
| iPhone | none | needs Apple's TestFlight or Xcode signing; tell testers it comes later |

Not signed by Apple or Microsoft, so the first launch warns on both; Android APKs are
signed with the debug key, so a later beta can only update them if it is built on this Mac.

## Steps

1. Build every file (`npm run package:*`-style, one platform at a time) and check sizes.
2. Upload them, with `index.html` (from `website/beta-download/`), to an unlisted folder:
   `rclone copy -L <dir> r2:nota-models/beta/<random>/` (the binaries first, the page last).
   Nobody can list the folder, but anyone with the link can download, so don't post it.
   This repository is public: never write the link or the folder name into a file here.
   The download links are `https://models.nota.et/beta/<random>/index.html`, and
   `SHA256SUMS.txt` sits beside the files for anyone who wants to check them.
3. Open the link on a device that isn't this Mac and install one build.
4. In wp-admin, **Beta testers, Email testers**: paste the text below, put the link in,
   send the test to yourself, read it, then send to *Everyone still waiting for the link*.
   The screen sends one email per tester in the language of the page they signed up on.
5. Mark the testers as having the link, and watch replies (the mail asks them to reply).

## The email

Plain text; `{name}` is the only placeholder. Replace `<LINK>` and `[your name]`.

**English**

Subject: Your Nota beta is ready, {name}

```
Hello {name},

Thank you for signing up to test Nota, offline Amharic notes you can write or speak.
The beta is ready.

Download it here. Pick the file for your device; the page shows how to install it:
<LINK>

What is new since the last public version: you can now dictate into any app. On a Mac,
hold the fn key in Mail, a browser or any other app, speak Amharic, and let go: Nota
types the words where your cursor is. On Android, a floating mic does the same.

What helps most: use it for real notes for a week, then reply to this email and tell me
what broke, what confused you and what you wished it did. A sentence is plenty.

Everything runs on your device. The beta is not signed by Apple or Microsoft yet, so a
Mac or Windows PC warns you the first time; the page shows the two clicks that get past
it. iPhone is not ready yet; I will write when it is.

Thank you,
[your name]
```

**አማርኛ** (draft: no native speaker has read it, so have someone read it before sending)

Subject: {name}፣ የNota ቤታ ዝግጁ ነው

```
ሰላም {name}፣

Nota ን ለመሞከር ስለተመዘገቡ እናመሰግናለን። ቤታው ዝግጁ ነው።

ከዚህ ያውርዱ። ለመሣሪያዎ የሚሆነውን ፋይል ይምረጡ፤ ገጹ እንዴት እንደሚጫን ያሳያል፦
<LINK>

ካለፈው ይፋዊ ስሪት ወዲህ አዲስ የሆነው፦ አሁን በማንኛውም መተግበሪያ በድምፅ መጻፍ ይችላሉ። በ Mac ላይ
በሜይል፣ በአሳሽ ወይም በሌላ መተግበሪያ ውስጥ fn ን ይዘው በአማርኛ ይናገሩ፣ ሲለቁት Nota ጽሑፉን
ጠቋሚዎ ባለበት ይጽፋል። በAndroid ላይ ተንሳፋፊ ማይክ ያንኑ ያደርጋል።

በጣም የሚረዳን፦ ለአንድ ሳምንት ያህል ለእውነተኛ ማስታወሻዎ ይጠቀሙት፤ ከዚያ ለዚህ ኢሜይል መልስ ይስጡ፦
ምን እንደተበላሸ፣ ምን እንዳደናገረዎት፣ ምን እንዲኖር እንደሚፈልጉ ይንገሩን። አንድ ዓረፍተ ነገር በቂ ነው።

ሁሉም ነገር በመሣሪያዎ ላይ ይሠራል። ቤታው ገና በApple ወይም በMicrosoft አልተፈረመም፤ ስለዚህ Mac ወይም
Windows ለመጀመሪያ ጊዜ ያስጠነቅቃል፤ ገጹ እንዴት እንደሚያልፉ ያሳያል። iPhone ገና ዝግጁ አይደለም፤
ሲሆን እንጽፍልዎታለን።

አመሰግናለሁ፣
[ስምዎ]
```

## Before and after

- v0.3.0's public GitHub files still carry the incomplete model `NOTICE`. Hohe's CC BY
  licence gives 30 days to cure, so a corrected release (or deleting those assets) is due
  by about 2026-12-07. This beta already has the corrected notices.
- A tester on an Intel Mac can write notes but not transcribe; say so if they ask.
- The page and files carry no tracking. The site counts sign-ups only.
