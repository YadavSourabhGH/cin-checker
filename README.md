# CIN checker

A page that takes a list of Indian company numbers, one per line, and tells you
what each one means: listed or unlisted, state, year of incorporation, company
type, and exactly what is wrong when one of them fails.

Live: https://yadavsourabhgh.github.io/cin-checker/

Built for the FileSure take-home project. No framework, no build step, no
dependencies: three files and a stylesheet, served as they are.

## What it checks

A CIN is 21 characters in six blocks. Each block is checked on its own, so the
message can point at the part that failed rather than the whole number.

| Characters | Block | Rule |
| --- | --- | --- |
| 1 | Listing | `L` or `U` |
| 2 to 6 | Activity | five digits |
| 7 and 8 | State / ROC | a code MCA issues |
| 9 to 12 | Year | four digits, not in the future, not before 1850 |
| 13 to 15 | Type | a class of company MCA issues |
| 16 to 21 | Registration | six digits |

An LLPIN is checked against its own shape: three letters, a hyphen, four
digits. It carries no state, year or class, and the page says so rather than
inventing them.

Beyond the shape, the page:

- names the character position that is wrong, and which block it belongs to;
- spots letters typed for digits and digits typed for letters (`O` for `0`,
  `I` for `1`, `S` for `5`), and offers the corrected number as one click;
- suggests the intended code when a state or type code is one letter out, or
  two letters swapped (`HM` for `MH`);
- says how many characters are missing, or extra, when the length is wrong;
- recognises a GSTIN, a PAN and an FCRN pasted by mistake, and says so;
- flags a listing letter that contradicts the company type, and all-zero
  activity or registration blocks, without failing the number;
- points out a number that repeats earlier in the same list;
- copies the whole result as CSV, and prints.

## What it deliberately does not do

It does not query MCA, so it cannot say whether the company exists, is active,
who its directors are, or whether it has filed. A well-formed CIN can belong to
a company that was struck off years ago.

It also does not name the industry from the five-digit activity code. MCA has
used more than one edition of the National Industrial Classification, and the
same five digits mean different things in each: `72900` is software in NIC 2004
and research and development in NIC 2008. Two live CINs registered years apart
both carry `72900`, so guessing from the year would be wrong on real records.
The code is shown; the industry is left to the register.

## Files

```
index.html          the page
assets/app.css      all styling, light and dark
assets/app.js       the browser logic: render, copy, fix, theme
assets/cin.js       the checker: parsing, validation, CSV
assets/codes.js     state and ROC codes, company types
tests/run.mjs       tests, no dependencies
```

Run the tests with `node tests/run.mjs`.

## Where the codes come from

MCA has not published a formal specification of the CIN. The blocks, the state
and ROC codes and the company type codes here were assembled from what CINs in
the register actually carry, and cross-checked between these sources:

- Falcon Ebiz, "CIN number: meaning, format and state codes", updated 22
  November 2026, which lists the ROC codes introduced in February 2026 (DC, MR,
  ME, UW, WR) and the newer state codes (OD, TS, UT).
- CS Pratik K Shah, "State codes and CIN format guide", for the six-block
  layout and the company type list.
- Ofin Legal and DailyTools CIN decoders, for the type codes, including the
  ones they mark as unconfirmed.
- Real CINs used as test cases, including Infosys (`L85110KA1981PLC013115`),
  Reliance (`L17110MH1973PLC019786`), and recent Telangana and Uttarakhand
  incorporations.

Where two sources disagree, the page says so instead of picking one. `FLC` is
the clearest case: some references give it as a public subsidiary of a foreign
company, others as a financial lease company. The note under the result carries
that disagreement to the reader.

Some codes are transitional, and both forms are accepted: Odisha moved from OR
to OD, Telangana from TG to TS, Uttarakhand from UR to UT. Pune (PN),
Coimbatore (TZ) and the five 2026 ROC codes sit outside their state's code
because the code identifies the Registrar, not the state.

## Notes on the build

- The checks run in the browser. Nothing is sent anywhere, and there is no
  backend to fall over.
- The input is capped at 500 numbers per paste. The page says what it left out.
- Every result can be copied as CSV, which is what a CA actually needs when the
  list came out of a spreadsheet.
- Light and dark are both hand-set, not an inverted filter. The theme follows
  the system until you pick one.
