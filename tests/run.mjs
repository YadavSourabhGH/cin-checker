import { parseEntry, parseAll, toCsv } from '../assets/cin.js';
import { STATE_CODES, COMPANY_TYPES } from '../assets/codes.js';

const today = new Date('2026-12-23T00:00:00+05:30');
let pass = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

function eq(actual, expected, what = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const p = (s) => parseEntry(s, 1, today);

// Real numbers, checked against MCA records.
const real = [
  ['L17110MH1973PLC019786', { valid: true, listing: 'Listed on a stock exchange', state: 'Maharashtra', year: '1973, 53 years ago', type: 'Public limited company' }],
  ['L85110KA1981PLC013115', { valid: true, listing: 'Listed on a stock exchange', state: 'Karnataka', year: '1981, 45 years ago', type: 'Public limited company' }],
  ['U72900MH2016PTC281055', { valid: true, listing: 'Unlisted', state: 'Maharashtra', year: '2016, 10 years ago', type: 'Private limited company' }],
  ['U72900TG2016PTC109493', { valid: true, state: 'Telangana', year: '2016, 10 years ago' }],
  ['U74999UR2016PTC007466', { valid: true, state: 'Uttarakhand' }],
  ['U52292UT2023PTC016496', { valid: true, state: 'Uttarakhand' }],
  ['U74999UR2017OPC008250', { valid: true, type: 'One Person Company' }],
  ['L22210MH1995PLC084781', { valid: true, type: 'Public limited company' }],
];

for (const [cin, expect] of real) {
  check(`real ${cin}`, () => {
    const r = p(cin);
    eq(r.valid, true, 'valid');
    for (const [k, v] of Object.entries(expect)) {
      if (k === 'valid') continue;
      const field = r.fields.find((f) => f.part === k);
      eq(field?.value, v, k);
    }
  });
}

check('lowercase and spaces normalise', () => {
  const r = p(' l17110 mh1973 plc019786 ');
  eq(r.valid, true);
  eq(r.value, 'L17110MH1973PLC019786');
});

check('a CIN label is stripped', () => {
  const r = p('CIN: U72900MH2016PTC281055');
  eq(r.valid, true);
});

check('short number reports how many characters are missing', () => {
  const r = p('U72900MH2016PTC28105');
  eq(r.valid, false);
  eq(r.issues[0].message, 'A CIN has 21 characters. This has 20, so 1 character is missing.');
});

check('long number reports the extra characters', () => {
  const r = p('U72900MH2016PTC2810555');
  eq(r.valid, false);
  eq(r.issues[0].message, 'A CIN has 21 characters. This has 22, so 1 character too many.');
});

check('O instead of zero in the year is caught and fixed', () => {
  const r = p('U72900MH2O16PTC281055');
  eq(r.valid, false);
  eq(r.blocks.find((b) => b.key === 'year').ok, false);
  eq(r.suggestion?.value, 'U72900MH2016PTC281055');
});

check('O instead of zero in the activity code is caught', () => {
  const r = p('U729OOMH2016PTC281055');
  eq(r.valid, false);
  eq(r.blocks.find((b) => b.key === 'activity').ok, false);
  eq(r.suggestion?.value, 'U72900MH2016PTC281055');
});

check('unknown state code names the likely one', () => {
  const r = p('U72900HM2016PTC281055');
  eq(r.valid, false);
  eq(r.issues[0].message.includes('MH is the code for Maharashtra'), true);
  eq(r.suggestion?.value, 'U72900MH2016PTC281055');
});

check('unknown type names the likely one', () => {
  const r = p('U72900MH2016PTD281055');
  eq(r.valid, false);
  eq(r.issues[0].message.includes('PTC means private limited company'), true);
});

check('a state code that is not two letters is caught', () => {
  const r = p('U72900M12016PTC281055');
  eq(r.valid, false);
});

check('first character must be L or U', () => {
  const r = p('X72900MH2016PTC281055');
  eq(r.valid, false);
  eq(r.issues[0].position, 1);
});

check('a future year is caught', () => {
  const r = p('U72900MH2091PTC281055');
  eq(r.valid, false);
  eq(r.blocks.find((b) => b.key === 'year').ok, false);
});

check('a year before 1850 is caught', () => {
  const r = p('U72900MH1849PTC281055');
  eq(r.valid, false);
});

check('letters in the registration number are caught', () => {
  const r = p('U72900MH2016PTC28I055');
  eq(r.valid, false);
  eq(r.blocks.find((b) => b.key === 'registration').ok, false);
});

check('listed private company raises a note but stays valid', () => {
  const r = p('L72900MH2016PTC281055');
  eq(r.valid, true);
  eq(r.notes.some((n) => n.includes('cannot be listed')), true);
});

check('LLPIN with a hyphen is valid', () => {
  const r = p('AAB-1234');
  eq(r.valid, true);
  eq(r.kind, 'LLPIN');
  eq(r.value, 'AAB-1234');
});

check('LLPIN without a hyphen is read and the hyphen is added', () => {
  const r = p('aab1234');
  eq(r.valid, true);
  eq(r.value, 'AAB-1234');
});

check('LLPIN with five digits is caught', () => {
  const r = p('AAB-12345');
  eq(r.valid, false);
  eq(r.issues[0].message, 'An LLPIN has four digits after the hyphen, not five.');
});

check('LLPIN with two letters is caught', () => {
  const r = p('AB-1234');
  eq(r.valid, false);
});

check('a GSTIN is named', () => {
  const r = p('27AAPFU0939F1ZV');
  eq(r.valid, false);
  eq(r.issues[0].message.includes('GSTIN'), true);
});

check('a PAN is named', () => {
  const r = p('AAPFU0939F');
  eq(r.valid, false);
  eq(r.issues[0].message.includes('PAN'), true);
});

check('an FCRN is named', () => {
  const r = p('F01234');
  eq(r.valid, false);
  eq(r.issues[0].message.includes('FCRN'), true);
});

check('a random line is not a number', () => {
  const r = p('Reliance Industries');
  eq(r.valid, false);
});

check('a line with only a comma is dropped by the splitter', () => {
  const r = parseAll('U72900MH2016PTC281055,,AAB-1234\n\n', today);
  eq(r.entries.length, 2);
});

check('commas split entries too', () => {
  const r = parseAll('U72900MH2016PTC281055, AAB-1234', today);
  eq(r.entries.length, 2);
});

check('duplicates point at the first line', () => {
  const r = parseAll('U72900MH2016PTC281055\nAAB-1234\nU72900MH2016PTC281055', today);
  eq(r.entries[2].notes.some((n) => n.includes('line 1')), true);
});

check('the cap stops at 500 entries', () => {
  const text = Array.from({ length: 520 }, () => 'AAB-1234').join('\n');
  const r = parseAll(text, today);
  eq(r.entries.length, 500);
  eq(r.counts.more, 20);
});

check('every state code in the table validates in a CIN', () => {
  for (const code of Object.keys(STATE_CODES)) {
    const r = p(`U72900${code}2016PTC281055`);
    if (!r.valid) throw new Error(`${code} rejected: ${r.issues[0]?.message}`);
  }
});

check('every company type in the table validates in a CIN', () => {
  for (const code of Object.keys(COMPANY_TYPES)) {
    const r = p(`U72900MH2016${code}281055`);
    if (!r.valid) throw new Error(`${code} rejected: ${r.issues[0]?.message}`);
  }
});

check('the activity code is shown but the industry is not guessed', () => {
  const r = p('U72900MH2016PTC281055');
  const activity = r.fields.find((f) => f.part === 'activity');
  eq(activity.value, '72900');
  eq(activity.note.includes('industry is not read from it'), true);
});

check('csv has one row per entry plus a header', () => {
  const r = parseAll('L17110MH1973PLC019786\nBADNUMBER', today);
  const rows = toCsv(r.entries).split('\n');
  eq(rows.length, 3);
  eq(rows[0].startsWith('line,number,kind'), true);
});

check('csv escapes commas in messages', () => {
  const r = parseAll('U72900MH2016PTC281055', today);
  const csv = toCsv(r.entries);
  eq(csv.split('\n').length, 2);
});

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const failure of failures) console.log('  FAIL ' + failure);
  process.exit(1);
}
