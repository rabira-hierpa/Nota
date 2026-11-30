/// Everything the phone app is built on that deserves a name in About Nota,
/// with its licence. The speech models follow their notice
/// (assets/licenses/MODELS-NOTICE.txt), which CC BY asks for; the desktop's
/// list is src/features/notes/lib/credits.ts. Names are not translated. The
/// licence page lists every Dart package as well.
enum CreditGroup { speech, app, fonts }

typedef Licence = ({String name, String url});

const _ccBy = (name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/');
const _mit = (name: 'MIT', url: 'https://opensource.org/license/mit');
const _apache = (name: 'Apache 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0');
const _bsd = (name: 'BSD 3-Clause', url: 'https://opensource.org/license/bsd-3-clause');
const _ofl = (name: 'SIL OFL 1.1', url: 'https://openfontlicense.org');

typedef Credit = ({String name, String by, String url, Licence licence});

const credits = <CreditGroup, List<Credit>>{
  CreditGroup.speech: [
    (
      name: 'Hohe ASR Amharic',
      by: 'Chapi and the Dataset.ET contributors (Snapwre)',
      url: 'https://huggingface.co/snapwre/hohe-asr-amharic',
      licence: _ccBy,
    ),
    (
      name: 'Ethio-ASR multilingual 600M',
      by: 'the Ethio-ASR Team (Abdullah, Azime, Tonja et al.)',
      url: 'https://huggingface.co/badrex/Ethio-ASR-multilingual-600M',
      licence: _ccBy,
    ),
    (name: 'w2v-BERT 2.0', by: 'Meta', url: 'https://huggingface.co/facebook/w2v-bert-2.0', licence: _mit),
    (
      name: 'xlm-roberta_punctuation_fullstop_truecase',
      by: '1-800-BAD-CODE',
      url: 'https://huggingface.co/1-800-BAD-CODE/xlm-roberta_punctuation_fullstop_truecase',
      licence: _apache,
    ),
    (
      name: 'XLM-RoBERTa',
      by: 'Facebook AI',
      url: 'https://github.com/facebookresearch/fairseq/tree/main/examples/xlmr',
      licence: _mit,
    ),
    (name: 'ONNX Runtime', by: 'Microsoft', url: 'https://github.com/microsoft/onnxruntime', licence: _mit),
    (
      name: 'flutter_onnxruntime',
      by: 'MASIC AI',
      url: 'https://pub.dev/packages/flutter_onnxruntime',
      licence: _mit,
    ),
  ],
  CreditGroup.app: [
    (name: 'Flutter', by: 'Google and the Flutter authors', url: 'https://flutter.dev', licence: _bsd),
  ],
  CreditGroup.fonts: [
    (
      name: 'Noto Sans Ethiopic',
      by: 'the Noto Project Authors (Google)',
      url: 'https://fonts.google.com/noto/specimen/Noto+Sans+Ethiopic',
      licence: _ofl,
    ),
    (
      name: 'Plus Jakarta Sans',
      by: 'Tokotype',
      url: 'https://fonts.google.com/specimen/Plus+Jakarta+Sans',
      licence: _ofl,
    ),
  ],
};
