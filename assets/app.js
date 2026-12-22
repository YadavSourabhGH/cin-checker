import { parseAll, toCsv, MAX_ENTRIES } from './cin.js?v=5';

const input = document.getElementById('numbers');
const form = document.getElementById('form');
const results = document.getElementById('results');
const count = document.getElementById('count');
const clearButton = document.getElementById('clear');
const themeButton = document.getElementById('theme');

const EXAMPLES = {
  listed: 'L17110MH1973PLC019786',
  private: 'U72900MH2016PTC281055',
  opc: 'U74999UR2017OPC008250',
  llp: 'AAB-1234',
  typo: 'U72900MH2O16PTC281055',
  mixed: [
    'L17110MH1973PLC019786',
    'U72900MH2016PTC281055',
    'U72900MH2O16PTC281055',
    'U74999UR2017OPC008250',
    'AAB-1234',
    '27AAPFU0939F1ZV',
    'U72900HM2016PTC281055',
    'U52292UT2023PTC016496',
  ].join('\n'),
};

let last = { entries: [], counts: { total: 0, valid: 0, invalid: 0, llp: 0, more: 0 } };

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function groupLabel(value) {
  if (value.length !== 21) return value;
  return `${value.slice(0, 1)} ${value.slice(1, 6)} ${value.slice(6, 8)} ${value.slice(8, 12)} ${value.slice(12, 15)} ${value.slice(15)}`;
}

function segments(entry) {
  if (!entry.blocks.length) {
    return `<p class="num num--plain">${entry.value}</p>`;
  }
  const parts = entry.blocks
    .map((block) => {
      const bad = block.ok ? '' : ' is-bad';
      return `<span class="num__seg${bad}" data-part="${block.key}">${block.text}</span>`;
    })
    .join('');
  return `<p class="num" aria-label="${groupLabel(entry.value)}">${parts}</p>`;
}

function pill(entry) {
  if (!entry.valid) return '<span class="pill pill--bad">Check this</span>';
  if (entry.kind === 'LLPIN') return '<span class="pill pill--ok">Valid LLPIN</span>';
  return '<span class="pill pill--ok">Valid CIN</span>';
}

function facts(entry) {
  if (!entry.fields.length) return '';
  const rows = entry.fields
    .map(
      (field) => `<div class="fact${field.wide ? ' fact--wide' : ''}" data-part="${field.part}">
        <dt>${field.label}</dt>
        <dd>${field.value}${field.note ? `<span class="fact__note">${field.note}</span>` : ''}</dd>
      </div>`,
    )
    .join('');
  return `<dl class="facts">${rows}</dl>`;
}

function issues(entry) {
  if (!entry.issues.length) return '';
  const items = entry.issues
    .map((issue) => {
      const where = issue.position ? `<span class="where">pos ${issue.position}</span>` : '<span class="where">length</span>';
      return `<li>${where}<span>${issue.message}</span></li>`;
    })
    .join('');
  return `<ul class="issues">${items}</ul>`;
}

function notes(entry) {
  if (!entry.notes.length) return '';
  return `<ul class="notes">${entry.notes.map((note) => `<li>${note}</li>`).join('')}</ul>`;
}

function fix(entry) {
  if (!entry.suggestion) return '';
  return `<button class="fix" type="button" data-fix="${entry.suggestion.value}" data-raw="${encodeURIComponent(entry.raw)}">Use <span>${entry.suggestion.value}</span></button>`;
}

function entryMarkup(entry) {
  const classes = ['entry'];
  if (entry.valid) classes.push('entry--ok');
  if (!entry.valid) classes.push('entry--bad');
  return `<article class="${classes.join(' ')}">
    <header class="entry__head">
      <span class="entry__index">${String(entry.line).padStart(2, '0')}</span>
      ${pill(entry)}
    </header>
    ${segments(entry)}
    ${entry.reading ? `<p class="reading">${entry.reading}</p>` : ''}
    ${issues(entry)}
    ${facts(entry)}
    ${notes(entry)}
    ${fix(entry)}
  </article>`;
}

function summary(counts) {
  const bits = [`<strong>${plural(counts.total, 'number')}</strong>`];
  if (counts.valid) bits.push(`<span><i class="dot dot--ok"></i>${counts.valid} valid</span>`);
  if (counts.invalid) bits.push(`<span><i class="dot dot--bad"></i>${counts.invalid} to fix</span>`);
  if (counts.llp) bits.push(`<span>${counts.llp} LLPIN${counts.llp === 1 ? '' : 's'}</span>`);
  return `<div class="summary">
    <p class="summary__counts">${bits.join('')}</p>
    <div class="summary__actions">
      <button class="btn btn--quiet" type="button" id="csv">Copy as CSV</button>
      <button class="btn btn--quiet" type="button" id="print">Print</button>
    </div>
  </div>`;
}

function render() {
  const text = input.value;
  const trimmed = text.trim();

  if (!trimmed) {
    results.innerHTML = '';
    last = { entries: [], counts: { total: 0, valid: 0, invalid: 0, llp: 0, more: 0 } };
    return;
  }

  const parsed = parseAll(text);
  last = parsed;

  if (!parsed.entries.length) {
    results.innerHTML = '<p class="notice">Nothing to check there. Paste one number per line.</p>';
    return;
  }

  let html = summary(parsed.counts);
  if (parsed.counts.more > 0) {
    html += `<p class="notice notice--warn">Checked the first ${MAX_ENTRIES}. ${parsed.counts.more} more ${parsed.counts.more === 1 ? 'was' : 'were'} left out; paste those separately.</p>`;
  }
  html += parsed.entries.map(entryMarkup).join('');
  results.innerHTML = html;
}

function grow() {
  input.style.height = 'auto';
  const max = Math.round(window.innerHeight * 0.46);
  input.style.height = `${Math.min(Math.max(input.scrollHeight, 150), Math.max(max, 150))}px`;
}

function updateCount() {
  const lines = input.value.split(/[\n\r,;\t]+/).filter((line) => line.trim()).length;
  count.textContent = String(lines);
  const word = document.getElementById('count-word');
  if (word) word.textContent = lines === 1 ? 'number' : 'numbers';
}

let timer = null;
input.addEventListener('input', () => {
  grow();
  updateCount();
  clearTimeout(timer);
  timer = setTimeout(render, 220);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(timer);
  render();
});

clearButton.addEventListener('click', () => {
  input.value = '';
  grow();
  updateCount();
  render();
  input.focus();
});

input.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    clearTimeout(timer);
    render();
  }
});

document.querySelector('.examples').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-example]');
  if (!chip) return;
  input.value = EXAMPLES[chip.dataset.example] ?? '';
  grow();
  updateCount();
  render();
  input.focus({ preventScroll: true });
  input.scrollTop = 0;
});

results.addEventListener('click', async (event) => {
  const fixButton = event.target.closest('[data-fix]');
  if (fixButton) {
    const raw = decodeURIComponent(fixButton.dataset.raw);
    input.value = input.value.replace(raw, fixButton.dataset.fix);
    updateCount();
    render();
    return;
  }

  if (event.target.closest('#csv')) {
    const button = event.target.closest('#csv');
    const csv = toCsv(last.entries);
    try {
      await navigator.clipboard.writeText(csv);
      button.textContent = 'Copied';
    } catch (error) {
      const area = document.createElement('textarea');
      area.value = csv;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      button.textContent = 'Copied';
    }
    setTimeout(() => {
      button.textContent = 'Copy as CSV';
    }, 1800);
    return;
  }

  if (event.target.closest('#print')) window.print();
});

// Hovering one block of the number lights up the line that explains it.
results.addEventListener('mouseover', (event) => {
  const seg = event.target.closest('.num__seg[data-part]');
  if (!seg) return;
  const card = seg.closest('.entry');
  card.querySelectorAll('.fact').forEach((fact) => {
    fact.classList.toggle('is-lit', fact.dataset.part === seg.dataset.part);
  });
});
results.addEventListener('mouseout', (event) => {
  const seg = event.target.closest('.num__seg[data-part]');
  if (!seg) return;
  seg.closest('.entry').querySelectorAll('.fact').forEach((fact) => fact.classList.remove('is-lit'));
});

// Theme
function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
themeButton.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('cin-theme', next);
  } catch (error) {}
});

updateCount();
