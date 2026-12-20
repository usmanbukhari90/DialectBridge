// Rewrites Punjabi from Gurmukhi (or Devanagari) into Urdu script by letter rules. Used when Gemini does not answer.
const CONSONANTS = {
  'ਸ': 'س', 'ਹ': 'ہ', 'ਕ': 'ک', 'ਖ': 'کھ', 'ਗ': 'گ', 'ਘ': 'گھ', 'ਙ': 'ن', 'ਚ': 'چ', 'ਛ': 'چھ', 'ਜ': 'ج', 'ਝ': 'جھ', 'ਞ': 'ن',
  'ਟ': 'ٹ', 'ਠ': 'ٹھ', 'ਡ': 'ڈ', 'ਢ': 'ڈھ', 'ਣ': 'ن', 'ਤ': 'ت', 'ਥ': 'تھ', 'ਦ': 'د', 'ਧ': 'دھ', 'ਨ': 'ن', 'ਪ': 'پ', 'ਫ': 'پھ',
  'ਬ': 'ب', 'ਭ': 'بھ', 'ਮ': 'م', 'ਯ': 'ی', 'ਰ': 'ر', 'ਲ': 'ل', 'ਵ': 'و', 'ੜ': 'ڑ',
};
const DOTTED = { 'ਸ': 'ش', 'ਖ': 'خ', 'ਗ': 'غ', 'ਜ': 'ز', 'ਫ': 'ف', 'ਲ': 'ل', 'ਡ': 'ڑ', 'ਢ': 'ڑھ', 'ਕ': 'ق' };
// Vowel letters at the start of a word, and after another vowel
const FIRST = { 'ਅ': 'ا', 'ਆ': 'آ', 'ਇ': 'ا', 'ਈ': 'ای', 'ਉ': 'ا', 'ਊ': 'او', 'ਏ': 'ای', 'ਐ': 'ای', 'ਓ': 'او', 'ਔ': 'او' };
const LATER = { 'ਅ': '', 'ਆ': 'ا', 'ਇ': 'ئ', 'ਈ': 'ئی', 'ਉ': 'ؤ', 'ਊ': 'ؤ', 'ਏ': 'ئی', 'ਐ': 'ئی', 'ਓ': 'ؤ', 'ਔ': 'ؤ' };
const SIGNS = { 'ਾ': 'ا', 'ੀ': 'ی', 'ੂ': 'و', 'ੇ': 'ی', 'ੈ': 'ی', 'ੋ': 'و', 'ੌ': 'و' };
// Common short words whose usual spelling does not follow the rules
const WORDS = { 'ਅਤੇ': 'تے', 'ਤੇ': 'تے', 'ਇੱਕ': 'اک', 'ਉਹ': 'اوہ', 'ਇਹ': 'ایہ', 'ਹੈ': 'اے', 'ਕਿ': 'کہ', 'ਨਾ': 'نہ', 'ਤਰ੍ਹਾਂ': 'طرح', 'ਬਾਅਦ': 'بعد' };

function convertWord(word) {
  if (WORDS[word]) return WORDS[word];
  let out = '';
  const s = word.replace(/^ਉਸ/, 'ਓਸ').replace(/^ਇਸ/, 'ਏਸ').replace(/੍ਹ/g, 'ھ').replace(/[ੱ੍ੑੵਃ]/g, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i], next = s[i + 1], last = i === s.length - 1;
    if (CONSONANTS[c]) {
      if (next === '਼') { out += DOTTED[c] || CONSONANTS[c]; i++; } else out += CONSONANTS[c];
    } else if ((c === 'ਿ' || c === 'ਇ') && i > 0 && /[ਆਓਏਉਊ]/.test(next || ' ')) {
      // ਗਿਆ -> گیا, ਬੁਲਾਇਆ -> بلایا
      if (next === 'ਏ') { out += i + 2 === s.length ? 'ئے' : 'ئی'; } else out += 'ی' + (next === 'ਆ' ? 'ا' : 'و');
      i++;
    } else if (FIRST[c]) {
      out += i ? LATER[c] : FIRST[c];
      if (last && (c === 'ਏ' || c === 'ਐ')) out = out.slice(0, -1) + 'ے';
    } else if (SIGNS[c]) {
      out += last && (c === 'ੇ' || c === 'ੈ') ? 'ے' : SIGNS[c];
    } else if (c === 'ੰ' || c === 'ਂ' || c === 'ਁ') {
      out += last ? 'ں' : 'ن';
    } else if (c === 'ھ') out += c;
    // The short vowels ਿ and ੁ are not written
  }
  return out;
}

export function toShahmukhi(text) {
  return text.normalize('NFD')
    .replace(/ष/g, 'श').replace(/ृ/g, '्रि')
    // Devanagari and Gurmukhi letters sit in the same order in Unicode
    .replace(/श/g, 'ਸ਼')
    .replace(/[\u0901-\u0963\u0966-\u096F]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x100))
    .replace(/[\u0A66-\u0A6F]/g, (c) => String(c.charCodeAt(0) - 0x0A66))
    .replace(/['’](?=ਤੇ|ਚ)/g, '')
    .replace(/[\u0A01-\u0A75]+/g, convertWord)
    .replace(/[।॥.]+(?=\s|$)/g, '۔').replace(/,/g, '،').replace(/\?/g, '؟').replace(/;/g, '؛')
    .replace(/[\u0900-\u097F\u0A00-\u0A7F]/g, '');
}
