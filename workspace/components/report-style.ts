// Trusted interior of the isolated report. Keep colours paired with design/theme.css.
// The host supplies the preview-only notice as text and pins the exact style bytes.
export const reportStyle = `
:root {
  color-scheme: light dark;
  --paper: #f7f3ea;
  --ink: #1f2421;
  --secondary: #4c544f;
  --accent: #2e5a44;
  --focus: #586fd5;
  --line: #d6cec0;
  --inset: #ede6d8;
  --display: 'New York', ui-serif, 'Newsreader', Georgia, serif;
  font: 14px/1.55 -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'Helvetica Neue', sans-serif;
  background: var(--paper);
  color: var(--ink);
  accent-color: var(--accent);
}
@media (prefers-color-scheme: dark) {
  :root {
    --paper: #101923;
    --ink: #e3e9ee;
    --secondary: #a4b6c4;
    --accent: #86cbbb;
    --focus: #8fa2f7;
    --line: #293847;
    --inset: #141f2b;
    --display: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', 'Helvetica Neue', sans-serif;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0 auto;
  max-width: 76ch;
  padding: clamp(12px, 3vw, 24px);
  overflow-wrap: anywhere;
}
h1,h2,h3,h4,h5,h6 { font: 600 1.08em/1.3 var(--display); margin: 1.2em 0 .4em; }
h1 { font-size: clamp(1.25rem, 4vw, 1.55rem); }
h2 { font-size: 1.2rem; }
p,ul,ol,blockquote,pre,table,figure { margin: .75em 0; }
section + section, article + article { margin-top: 1.4em; }
ul,ol { padding-inline-start: 1.7em; }
li + li { margin-top: .35em; }
blockquote { color: var(--secondary); border-inline-start: 2px solid var(--secondary); padding-inline-start: .85em; }
hr { border: 0; border-top: 1px solid var(--line); margin-block: 1em; }
code,pre { font: .93rem/1.5 ui-monospace, 'SF Mono', Menlo, monospace; background: var(--inset); }
pre { padding: .75em; border-radius: 4px; white-space: pre-wrap; tab-size: 2; }
code { padding: .1em .25em; }
pre code { padding: 0; }
table { display: block; overflow-x: auto; border-collapse: collapse; }
th,td { min-width: 7em; padding: .45em .6em; text-align: start; vertical-align: top; border-bottom: 1px solid var(--line); }
th { background: var(--inset); }
caption,figcaption,.preview-note { color: var(--secondary); font-size: .93em; text-align: start; }
.preview-note { margin-block: 0 .75em; }
details { border-top: 1px solid var(--line); }
details[open] { padding-bottom: .75em; }
details:last-child { padding-bottom: 0; }
summary { cursor: pointer; padding-block: .65em; color: var(--accent); font-weight: 600; }
summary:hover { text-decoration: underline; text-underline-offset: .18em; }
summary + * { margin-top: 0; }
label:has(input[type=checkbox]) {
  display: flex;
  align-items: start;
  gap: .6em;
  padding-block: .45em;
  cursor: pointer;
}
li:has(> label > input[type=checkbox]) { list-style: none; }
input[type=checkbox] { flex: none; margin: .18em 0 0; width: 1.2em; height: 1.2em; cursor: pointer; }
.chart { margin-block: 1.25em; }
.chart figcaption { margin-bottom: .5em; font: 600 1.15em/1.35 var(--display); color: var(--ink); }
.chart p { color: var(--secondary); font-size: .93em; }
.chart ul { padding: 0; margin-bottom: .25em; list-style: none; }
.chart li {
  display: grid;
  grid-template-columns: minmax(0,1fr) fit-content(48%);
  align-items: baseline;
  gap: .3em .6em;
}
.chart li + li { margin-top: .8em; }
.chart strong { grid-area: 1/2; font-variant-numeric: tabular-nums; text-align: end; }
.chart meter { grid-column: 1/-1; width: 100%; height: .85em; }
@media (forced-colors: none) {
  .chart meter { appearance: none; background: var(--line); border-radius: .2em; }
  .chart meter::-webkit-meter-bar { background: transparent; border: none; }
  .chart meter::-webkit-meter-optimum-value { background: var(--accent); border-radius: .2em; }
}
img,audio,video { display: block; max-width: 100%; margin-block: .75em; }
audio,video { width: 100%; }
img,video { height: auto; }
video { max-height: min(22rem, 65vh); object-fit: contain; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
:where(summary,input,audio,video,table) { scroll-margin-block: 8px; }
:is(body,main,article,section,figure,blockquote) > :first-child { margin-top: 0; }
:is(body,main,article,section,figure,blockquote,details) > :last-child { margin-bottom: 0; }
`

export const reportHash = 'wUGW3VtpZ6xSqR7r1Aco9luqWwjsKgC+LaaI7XH7+OQ='
