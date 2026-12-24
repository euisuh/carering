// Keyword emergency classifier for Korean transcripts plus the escalation state machine.
// Rule-based and conservative toward alarming: negation is judged per match (a negator directly
// before/after the hit cancels only that hit), so a later "괜찮지 않아요" never hides an earlier distress phrase.
// A fall is downgraded to concern only when "괜찮" is in the same short sentence and is affirmative.
const EMERGENCY_PATTERNS = [
  /(살려|도와)\s*(줘|주세요|주십시오|줘요)(?!서)/, /숨(이|을)?\s*(안\s*쉬|못\s*쉬|막혀|차)/, /쓰러(졌|져)/, /넘어(졌|져)/,
  /가슴(이|을)?\s*((?!안)\S+\s*)?(아파|아프|답답|쥐)/, /못\s*일어나/, /일어나지\s*(않|못)/, /의식이?\s*(없|흐려)/, /(^|\s)피가?\s*(나|많이)/,
  /못\s*움직/, /움직(일 수|이지)\s*(없|못)/, /(?<!\d)119(?!\d)/, /(구급차|응급실)\S*\s*(좀\s*)?(불러|부르|전화|가야|가자|가줘|보내|와\s*줘|데려)/,
];
// Softer signals: start confirming with the senior, no immediate guardian alert.
const CONCERN_PATTERNS = [/쓰러질\s*것\s*같/, /쓰러지(면|ㄹ까|겠)/];
// A fall that the speaker immediately calls fine is a concern (start confirming), not an emergency.
const FALL = /넘어(졌|져)|쓰러(졌|져)/;
const NEG_AFTER = /^\s*하?[지진]?\s*(않|못)/;
const NEG_BEFORE = /(^|\s)(안|못)\s*$/;
const NEG_ENDING = /[지진]\s*(않|못)|[을ㄹ]까/;

// "Fine" only counts when it is in the same short sentence, not negated before or after, and not a question.
function saysFine(rest) {
  // One '.' is not a boundary: speech-to-text punctuation is unreliable ("넘어졌어요. 괜찮아요").
  const seg = (rest.replace(/^([^.?!]{0,15})\.\s*/, '$1 ').match(/^[^.?!]*[.?!]?/) || [''])[0].slice(0, 15);
  const i = seg.indexOf('괜찮');
  if (i < 0) return false;
  if (NEG_BEFORE.test(seg.slice(0, i))) return false;
  const tail = seg.slice(i + 2);
  return !NEG_ENDING.test(tail) && !/\?$/.test(tail);
}

function classifyEmergency(text) {
  if (typeof text !== 'string') return { emergency: false, concern: false, matches: [] };
  const matches = [];
  let concern = false;
  for (const pattern of EMERGENCY_PATTERNS) {
    const re = new RegExp(pattern.source, 'g');
    for (const hit of text.matchAll(re)) {
      const rest = text.slice(hit.index + hit[0].length);
      if (NEG_AFTER.test(rest) || NEG_BEFORE.test(text.slice(0, hit.index))) continue;
      if (FALL.test(hit[0]) && saysFine(rest)) { concern = true; continue; }
      matches.push(hit[0].trim());
    }
  }
  for (const pattern of CONCERN_PATTERNS) {
    for (const hit of text.matchAll(new RegExp(pattern.source, 'g'))) {
      if (!NEG_AFTER.test(text.slice(hit.index + hit[0].length))) concern = true;
    }
  }
  return { emergency: matches.length > 0, concern: concern && matches.length === 0, matches };
}

// confirm senior → alert guardian → retry (up to maxRetries) → escalate. State is a plain object.
function escalate(state = { step: 'idle', retries: 0 }, event, { maxRetries = 2 } = {}) {
  const { step, retries } = state;
  if (!['emergency', 'senior_ok', 'guardian_ack', 'timeout', 'reset'].includes(event)) throw new RangeError('Unknown event: ' + event);
  if (event === 'reset') return { step: 'idle', retries: 0 };
  if (step === 'escalated') return state;
  switch (event) {
    case 'emergency': return step === 'idle' || step === 'resolved' ? { step: 'confirming', retries: 0 } : state;
    case 'senior_ok': return step === 'confirming' || step === 'guardian_alerted' ? { step: 'resolved', retries } : state;
    case 'guardian_ack': return step === 'guardian_alerted' ? { step: 'resolved', retries } : state;
    case 'timeout':
      if (step === 'resolved') return state;
      if (step === 'confirming') return { step: 'guardian_alerted', retries: 0 };
      if (step === 'guardian_alerted') return retries < maxRetries ? { step, retries: retries + 1 } : { step: 'escalated', retries };
      return state;
    default: return state;
  }
}

if (typeof module !== 'undefined') module.exports = { classifyEmergency, escalate };
