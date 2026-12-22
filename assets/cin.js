// Reading and checking a CIN or an LLPIN. No lookups: everything here comes
// from the format itself and the tables in codes.js.

import { STATE_CODES, COMPANY_TYPES } from './codes.js';

export const MAX_ENTRIES = 500;

export const BLOCKS = [
  { key: 'listing', label: 'Listing', start: 0, len: 1 },
  { key: 'activity', label: 'Activity', start: 1, len: 5 },
  { key: 'state', label: 'State', start: 6, len: 2 },
  { key: 'year', label: 'Incorporated', start: 8, len: 4 },
  { key: 'type', label: 'Type', start: 12, len: 3 },
  { key: 'registration', label: 'Registration', start: 15, len: 6 },
];

// Characters people confuse when a number is copied off a scan or retyped.
const IN_NUMBERS = { O: '0', Q: '0', D: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6', T: '7' };
const IN_LETTERS = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z', '6': 'G' };

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const FCRN = /^F\d{3,}$/;
const DIN = /^\d{8}$/;

export function splitEntries(text) {
  return String(text)
    .split(/[\n\r,;\t]+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

// Strip a label like "CIN:" or "LLPIN -" that gets copied along with the number,
// then drop the spaces and full stops people paste in from a document.
function normalise(raw) {
  return String(raw)
    .trim()
    .replace(/^(?:cin|llpin|llp|corporate identity number|corporate identification number)\s*[:\-\u2013]?\s*/i, '')
    .toUpperCase()
    .replace(/[\s.\u00a0\u2013\u2014]/g, '');
}

function distanceOne(a, b) {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) diff += 1;
    if (diff <= 1) return true;
    // transposition, e.g. HM for MH
    for (let i = 0; i < a.length - 1; i += 1) {
      const swapped = a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2);
      if (swapped === b) return true;
    }
  }
  return false;
}

function nearest(code, table) {
  const keys = Object.keys(table);
  // A swapped pair of letters (HM for MH) is the most common copy error, so it wins.
  const swapped = keys.filter((key) => {
    if (key.length !== code.length) return false;
    for (let i = 0; i < code.length - 1; i += 1) {
      if (code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2) === key) return true;
    }
    return false;
  });
  if (swapped.length === 1) return swapped[0];
  const hits = keys.filter((key) => distanceOne(code, key));
  return hits.length === 1 ? hits[0] : null;
}

function replaceLookalikes(text, map) {
  return text
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}

function ageInYears(year, today) {
  return today.getFullYear() - year;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function cinResult(value, raw, line, today) {
  const issues = [];
  const notes = [];
  const currentYear = today.getFullYear();

  if (value.replace(/-/g, '').length !== 21) {
    const length = value.replace(/-/g, '').length;
    const lead =
      length < 21
        ? `A CIN has 21 characters. This has ${length}, so ${plural(21 - length, 'character')} ${21 - length === 1 ? 'is' : 'are'} missing.`
        : `A CIN has 21 characters. This has ${length}, so ${plural(length - 21, 'character')} too many.`;
    return {
      line,
      raw,
      value,
      kind: 'CIN',
      valid: false,
      blocks: [],
      fields: [],
      reading: '',
      issues: [{ position: null, message: lead }],
      notes,
      suggestion: null,
    };
  }

  const blocks = BLOCKS.map((block) => {
    const text = value.slice(block.start, block.start + block.len);
    return { ...block, text, ok: true, issue: null };
  });
  const block = Object.fromEntries(blocks.map((b) => [b.key, b]));
  const position = (start) => start + 1;

  // 1. Listing status
  const listing = block.listing.text;
  if (!/^[LU]$/.test(listing)) {
    block.listing.ok = false;
    block.listing.issue = `The first character is L for a listed company or U for an unlisted one, not "${listing}".`;
    issues.push({ position: 1, message: block.listing.issue, block: 'listing' });
  }

  // 2. Activity code
  const activity = block.activity.text;
  if (!/^\d{5}$/.test(activity)) {
    block.activity.ok = false;
    const fixed = replaceLookalikes(activity, IN_NUMBERS);
    const bad = [...activity].map((ch, i) => (/\d/.test(ch) ? null : position(1 + i))).filter(Boolean);
    const where = bad.length === 1 ? `position ${bad[0]}` : `positions ${bad.slice(0, -1).join(', ')} and ${bad[bad.length - 1]}`;
    block.activity.issue = /^\d{5}$/.test(fixed)
      ? `The activity code is five digits. "${activity}" has letters in it, at ${where}. Reading them as digits gives ${fixed}.`
      : `The activity code is five digits. "${activity}" has letters in it, at ${where}.`;
    issues.push({ position: bad[0] ?? null, message: block.activity.issue, block: 'activity' });
  }

  // 3. State / ROC code
  const state = block.state.text;
  if (!/^[A-Z]{2}$/.test(state)) {
    block.state.ok = false;
    block.state.issue = `The state code is two letters. "${state}" is not.`;
    issues.push({ position: 7, message: block.state.issue, block: 'state' });
  } else if (!STATE_CODES[state]) {
    block.state.ok = false;
    const hint = nearest(state, STATE_CODES);
    block.state.issue = hint
      ? `"${state}" is not a code MCA uses for a state or an ROC. ${hint} is the code for ${STATE_CODES[hint].name}.`
      : `"${state}" is not a code MCA uses for a state or an ROC.`;
    issues.push({ position: 7, message: block.state.issue, block: 'state' });
  }

  // 4. Year of incorporation
  const year = block.year.text;
  if (!/^\d{4}$/.test(year)) {
    block.year.ok = false;
    const fixed = replaceLookalikes(year, IN_NUMBERS);
    const bad = [...year].map((ch, i) => (/\d/.test(ch) ? null : position(9 + i))).filter(Boolean);
    block.year.issue = /^\d{4}$/.test(fixed)
      ? `The year is four digits. "${year}" has a letter at position ${bad[0]}. Reading it as a digit gives ${fixed}.`
      : `The year is four digits. "${year}" is not.`;
    issues.push({ position: bad[0] ?? 9, message: block.year.issue, block: 'year' });
  } else {
    const y = Number(year);
    if (y > currentYear) {
      block.year.ok = false;
      block.year.issue = `${year} is in the future, and a CIN records a year that has already happened.`;
      issues.push({ position: 9, message: block.year.issue, block: 'year' });
    } else if (y < 1850) {
      block.year.ok = false;
      block.year.issue = `${year} is before 1850, when company registration began in India.`;
      issues.push({ position: 9, message: block.year.issue, block: 'year' });
    }
  }

  // 5. Company type
  const type = block.type.text;
  if (!/^[A-Z]{3}$/.test(type)) {
    block.type.ok = false;
    block.type.issue = `The company type is three letters. "${type}" is not.`;
    issues.push({ position: 13, message: block.type.issue, block: 'type' });
  } else if (!COMPANY_TYPES[type]) {
    block.type.ok = false;
    const hint = nearest(type, COMPANY_TYPES);
    block.type.issue = hint
      ? `"${type}" is not a company type. ${hint} means ${COMPANY_TYPES[hint].label.toLowerCase()}.`
      : `"${type}" is not a company type. The common ones are PTC, PLC, OPC, NPL, FTC, GOI and SGC.`;
    issues.push({ position: 13, message: block.type.issue, block: 'type' });
  }

  // 6. Registration number
  const registration = block.registration.text;
  if (!/^\d{6}$/.test(registration)) {
    block.registration.ok = false;
    const fixed = replaceLookalikes(registration, IN_NUMBERS);
    const bad = [...registration].map((ch, i) => (/\d/.test(ch) ? null : position(16 + i))).filter(Boolean);
    block.registration.issue = /^\d{6}$/.test(fixed)
      ? `The registration number is six digits. "${registration}" has a letter at position ${bad[0]}. Reading it as a digit gives ${fixed}.`
      : `The registration number is six digits. "${registration}" is not.`;
    issues.push({ position: bad[0] ?? 16, message: block.registration.issue, block: 'registration' });
  }

  const valid = issues.length === 0;

  if (valid) {
    if (listing === 'L' && ['PTC', 'OPC', 'NPL', 'GAT', 'ULT', 'FTC'].includes(type)) {
      notes.push(
        `${COMPANY_TYPES[type].label.replace(/^./, (c) => c.toUpperCase())} cannot be listed, so L with ${type} is unusual. Check the first character.`,
      );
    }
    if (activity === '00000') {
      notes.push('The activity code is all zeros, which MCA does not issue.');
    }
    if (registration === '000000') {
      notes.push('The registration number is all zeros, which no Registrar allots.');
    }
    if (COMPANY_TYPES[type]?.note) notes.push(COMPANY_TYPES[type].note);
    if (STATE_CODES[state]?.note) notes.push(STATE_CODES[state].note);
  }

  const fields = [];

  if (valid) {
    fields.push({ label: 'Kind', value: 'Company', part: 'kind' });
    fields.push({ label: 'Listing', value: listing === 'L' ? 'Listed on a stock exchange' : 'Unlisted', part: 'listing' });
    fields.push({
      label: 'Company type',
      value: COMPANY_TYPES[type].label,
      part: 'type',
    });
    fields.push({
      label: 'State',
      value: STATE_CODES[state].name,
      part: 'state',
    });
    fields.push({
      label: 'Incorporated',
      value: `${year}, ${plural(ageInYears(Number(year), today), 'year')} ago`,
      part: 'year',
    });
    fields.push({
      label: 'Activity code',
      value: activity,
      note: 'The NIC code recorded at incorporation. This page does not name the industry: MCA has used more than one edition of the NIC tables, and the same digits mean different things in each.',
      part: 'activity',
    });
    fields.push({ label: 'Registration number', value: registration, part: 'registration' });
  }

  const reading = valid
    ? `${listing === 'L' ? 'Listed' : 'Unlisted'} ${COMPANY_TYPES[type].label.toLowerCase()}, registered in ${STATE_CODES[state].name} and incorporated in ${year}.`
    : '';

  // Offer a corrected number when a single, mechanical fix would make it valid.
  let suggestion = null;
  if (!valid) {
    const fixed = value
      .slice(0, 1) +
      replaceLookalikes(value.slice(1, 6), IN_NUMBERS) +
      replaceLookalikes(value.slice(6, 8), IN_LETTERS) +
      replaceLookalikes(value.slice(8, 12), IN_NUMBERS) +
      replaceLookalikes(value.slice(12, 15), IN_LETTERS) +
      replaceLookalikes(value.slice(15, 21), IN_NUMBERS);
    let candidate = fixed;
    if (!STATE_CODES[candidate.slice(6, 8)]) {
      const hint = nearest(candidate.slice(6, 8), STATE_CODES);
      if (hint) candidate = candidate.slice(0, 6) + hint + candidate.slice(8);
    }
    if (!COMPANY_TYPES[candidate.slice(12, 15)]) {
      const hint = nearest(candidate.slice(12, 15), COMPANY_TYPES);
      if (hint) candidate = candidate.slice(0, 12) + hint + candidate.slice(15);
    }
    if (candidate !== value) {
      const recheck = cinResult(candidate, raw, line, today);
      if (recheck.valid) suggestion = { value: candidate, reason: 'Reading the letters that look like digits, and the digits that look like letters.' };
    }
  }

  return { line, raw, value, kind: 'CIN', valid, blocks, fields, reading, issues, notes, suggestion };
}

function llpinResult(value, raw, line) {
  const issues = [];
  const notes = [];
  const withHyphen = value.includes('-') ? value : `${value.slice(0, 3)}-${value.slice(3)}`;
  const match = /^([A-Z]{3})-(\d{4})$/.exec(withHyphen);

  if (!match) {
    const letters = withHyphen.replace(/[^A-Z]/g, '').length;
    const digits = withHyphen.replace(/[^0-9]/g, '').length;
    let message = `An LLPIN is three letters, a hyphen and four digits, like AAB-1234. This has ${plural(letters, 'letter')} and ${plural(digits, 'digit')}.`;
    if (letters === 3 && digits === 5) message = 'An LLPIN has four digits after the hyphen, not five.';
    if (letters === 2) message = 'An LLPIN starts with three letters, not two.';
    return {
      line,
      raw,
      value: withHyphen,
      kind: 'LLPIN',
      valid: false,
      blocks: [],
      fields: [],
      reading: '',
      issues: [{ position: null, message }],
      notes,
      suggestion: null,
    };
  }

  if (!value.includes('-')) notes.push('LLPINs are printed with a hyphen: ' + withHyphen + '.');
  notes.push('An LLPIN carries no state, year or class. MCA master data holds those.');

  const fields = [
    { label: 'Kind', value: 'Limited liability partnership', part: 'kind' },
    { label: 'Series', value: match[1], part: 'series' },
    { label: 'Serial', value: match[2], part: 'serial' },
  ];

  return {
    line,
    raw,
    value: withHyphen,
    kind: 'LLPIN',
    valid: true,
    blocks: [
      { key: 'series', label: 'Series', start: 0, len: 3, text: match[1], ok: true },
      { key: 'serial', label: 'Serial', start: 4, len: 4, text: match[2], ok: true },
    ],
    fields,
    reading: 'Limited liability partnership. The LLPIN does not record where or when it was registered.',
    issues,
    notes,
    suggestion: null,
  };
}

function otherResult(value, raw, line) {
  let message = 'Not a CIN or an LLPIN.';
  if (GSTIN.test(value)) message = 'This is a GSTIN, the 15-character tax registration. A CIN has 21 characters and sits on the certificate of incorporation.';
  else if (PAN.test(value)) message = 'This looks like a PAN, the 10-character tax number. A CIN has 21 characters.';
  else if (FCRN.test(value)) message = 'This looks like an FCRN, the number for a foreign company with a place of business in India. This checker reads CINs and LLPINs.';
  else if (DIN.test(value)) message = 'Eight digits is the shape of a director identification number. A CIN has 21 characters.';
  else {
    const length = value.replace(/-/g, '').length;
    message = `A CIN has 21 characters and an LLPIN has 3 letters, a hyphen and 4 digits. This has ${length}.`;
  }
  return {
    line,
    raw,
    value,
    kind: 'OTHER',
    valid: false,
    blocks: [],
    fields: [],
    reading: '',
    issues: [{ position: null, message }],
    notes: [],
    suggestion: null,
  };
}

export function parseEntry(raw, line = 1, today = new Date()) {
  const value = normalise(raw);
  if (!value) return null;
  const alnum = value.replace(/-/g, '');

  if (GSTIN.test(value) || PAN.test(value) || FCRN.test(value)) return otherResult(value, raw, line);

  const digits = (value.match(/\d/g) || []).length;
  // A number with a hyphen and room for an LLPIN is read as one, so the message
  // can be about the LLPIN rules rather than about length alone.
  if (value.includes('-') && alnum.length >= 6 && alnum.length <= 10) return llpinResult(value, raw, line);
  if (!value.includes('-') && /^[A-Z]{3}\d{4}$/.test(value)) return llpinResult(value, raw, line);
  // Anything with plenty of digits is read as a CIN attempt, which lets the
  // message say how many characters are missing instead of just "not a CIN".
  if (digits >= 8 || (alnum.length === 21 && /^[A-Z0-9]+$/.test(alnum))) {
    return cinResult(value, raw, line, today);
  }
  return otherResult(value, raw, line);
}

export function parseAll(text, today = new Date()) {
  const lines = splitEntries(text);
  const entries = [];
  const seen = new Map();
  for (let i = 0; i < lines.length && i < MAX_ENTRIES; i += 1) {
    const entry = parseEntry(lines[i], i + 1, today);
    if (!entry) continue;
    const key = entry.value.replace(/-/g, '');
    if (seen.has(key)) entry.notes = [...entry.notes, `Same number as line ${seen.get(key)}.`];
    else seen.set(key, entry.line);
    entries.push(entry);
  }
  const counts = {
    total: entries.length,
    valid: entries.filter((e) => e.valid).length,
    invalid: entries.filter((e) => !e.valid).length,
    llp: entries.filter((e) => e.valid && e.kind === 'LLPIN').length,
    more: Math.max(0, lines.length - MAX_ENTRIES),
  };
  return { entries, counts, totalLines: lines.length };
}

export function toCsv(entries) {
  const head = ['line', 'number', 'kind', 'valid', 'listing', 'company_type', 'state', 'year', 'registration', 'activity', 'problem'];
  const rows = entries.map((entry) => {
    const get = (part) => entry.fields.find((f) => f.part === part)?.value ?? '';
    return [
      entry.line,
      entry.value,
      entry.kind === 'LLPIN' ? 'LLP' : entry.kind === 'CIN' ? 'Company' : 'Unrecognised',
      entry.valid ? 'yes' : 'no',
      get('listing'),
      get('type'),
      get('state'),
      get('year'),
      get('registration'),
      get('activity'),
      entry.issues.map((i) => i.message).join(' '),
    ]
      .map((cell) => {
        const text = String(cell).replace(/"/g, '""');
        return /[",\n]/.test(text) ? `"${text}"` : text;
      })
      .join(',');
  });
  return [head.join(','), ...rows].join('\n');
}
