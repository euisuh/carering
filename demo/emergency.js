// Keyword emergency classifier for Korean transcripts plus the escalation state machine.
// Rule-based and conservative: a negation in the same clause cancels a match.
const EMERGENCY_PATTERNS = [
  /살려/, /도와\s*(주|줘)/, /숨(이|을)?\s*(안\s*쉬|못\s*쉬|막혀|차)/, /쓰러(졌|지|져)/, /넘어(졌|져)/,
  /가슴(이|을)?\s*((?!안)\S+\s*)?(아파|아프|답답|쥐)/, /못\s*일어나/, /의식이?\s*(없|흐려)/, /피(가)?\s*(나|많이)/,
];
const NEGATION = /않|괜찮|아니(에요|야|다)/;

function classifyEmergency(text) {
  if (typeof text !== 'string') return { emergency: false, matches: [] };
  const matches = [];
  for (const clause of text.split(/[.!?,\n]|그런데|근데|지만/)) {
    if (NEGATION.test(clause)) continue;
    for (const pattern of EMERGENCY_PATTERNS) {
      const hit = clause.match(pattern);
      if (hit) matches.push(hit[0]);
    }
  }
  return { emergency: matches.length > 0, matches };
}

// confirm senior → alert guardian → retry (up to maxRetries) → escalate. State is a plain object.
function escalate(state = { step: 'idle', retries: 0 }, event, { maxRetries = 2 } = {}) {
  const { step, retries } = state;
  if (step === 'resolved' || step === 'escalated') return state;
  switch (event) {
    case 'emergency': return step === 'idle' ? { step: 'confirming', retries: 0 } : state;
    case 'senior_ok': return step === 'confirming' ? { step: 'resolved', retries } : state;
    case 'guardian_ack': return step === 'guardian_alerted' ? { step: 'resolved', retries } : state;
    case 'timeout':
      if (step === 'confirming') return { step: 'guardian_alerted', retries: 0 };
      if (step === 'guardian_alerted') return retries < maxRetries ? { step, retries: retries + 1 } : { step: 'escalated', retries };
      return state;
    default: throw new RangeError('Unknown event: ' + event);
  }
}

if (typeof module !== 'undefined') module.exports = { classifyEmergency, escalate };
