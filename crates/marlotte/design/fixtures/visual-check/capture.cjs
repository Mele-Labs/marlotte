// Renders each reference case in cases.json from the frozen design-system ZIP to a cropped PNG, and writes
// design/reference/rendered/manifest.json beside them.
//
// Offline and deterministic: the specimen's Tailwind config is compiled locally with Tailwind 3.4.17 instead of the
// CDN script, every request that is not a data: URL is blocked and recorded, the viewport and device scale are
// fixed, motion is reduced and animations and transitions are off, and the page waits for document.fonts.ready.
// Blocking Google Fonts means Inter and JetBrains Mono fall back to the system faces; the manifest records which.
//
// Where an approved decision supersedes a specimen, the design ledger (docs/design/design-ledger.json) records a
// correction: a markup patch applied to the specimen's HTML before the Tailwind compile, so the ZIP itself never
// changes. Each reference names the corrections cut into it, and the manifest records the ledger version.
//
// Each crop is the component alone: the elements a case's selector matches, grown by its `outset` where a ring or
// handle draws past them. Everything else is hidden and the page behind is transparent, so the crop keeps the
// component's own rounded corners and the comparator skips what lies outside them.
//
// A composition (cases.json `compositions`) is a whole workspace drawn uncropped at its own viewport. It sets layout
// and content, never a component's look, so it goes to the manifest's `compositions` and the comparator never reads
// it. One may come from a registered addendum ZIP (`zip` and `file`) instead of the frozen ZIP; the manifest records
// that archive's hash, the families its Google Fonts link asks for, and the faces each one actually drew in.
//
// Run `setup.sh` once, then `node capture.cjs`. setup.sh installs the exact tailwindcss, postcss and playwright-core
// that package.json and package-lock.json pin into target/visual-check-node, and Playwright's chromium headless
// shell. Nothing is fetched at capture time, and no browser window opens (the headless shell only).
// Optional overrides:
//   MARLOTTE_NODE_MODULES  a node_modules to load tailwindcss, postcss and playwright-core from, in place of
//                          target/visual-check-node/node_modules
//   MARLOTTE_PLAYWRIGHT    a playwright-core (or playwright) module path, in place of the one in that node_modules
//   MARLOTTE_CHROMIUM      a chromium executable, in place of Playwright's own headless shell
//
// Usage: node capture.cjs [component.state.theme | composition id ...]
//   No arguments renders every case. With arguments, only those cases are rendered and merged into the existing
//   manifest.json; every other entry is left as it is.

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const crate = path.resolve(__dirname, '../../..');
const zip = path.join(crate, 'design/reference/marlotte-design-system-v1.zip');
const rendered = path.join(crate, 'design/reference/rendered');
const ledgerPath = '../../docs/design/design-ledger.json';
const root = 'stitch_armada_midnight_design_system';
const modules = process.env.MARLOTTE_NODE_MODULES || path.join(crate, '../../target/visual-check-node/node_modules');
const playwrightPath = process.env.MARLOTTE_PLAYWRIGHT || path.join(modules, 'playwright-core');
let tailwindcss, postcss, chromium;
try {
  tailwindcss = require(path.join(modules, 'tailwindcss'));
  postcss = require(path.join(modules, 'postcss'));
  ({ chromium } = require(playwrightPath));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  console.error('capture.cjs: tailwindcss, postcss or playwright-core is not installed; run design/fixtures/visual-check/setup.sh first');
  process.exit(1);
}

const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function caseId(spec) {
  return [spec.component, spec.state, spec.theme].join('.') + (spec.character_art === false ? '.monogram' : '');
}

// The specimen's HTML with every ledger correction for it applied, in ledger order, and their ids.
function corrected(name, html, entries) {
  const applied = [];
  for (const correction of entries.filter(entry => entry.kind === 'correction' && entry.specimen === name)) {
    for (const { find, replace } of correction.markup) {
      const count = html.split(find).length - 1;
      if (count !== 1) throw new Error(`${correction.id}: ${JSON.stringify(find)} matches ${count} times in ${name}, not once`);
      html = html.replace(find, () => replace);
    }
    applied.push(correction.id);
  }
  return { html, applied };
}

// The specimen with its CDN script swapped for locally compiled CSS.
async function offline(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  const configScript = scripts.find(match => match[1].includes('tailwind.config'));
  if (!configScript) throw new Error('specimen has no inline Tailwind config');
  const sandbox = vm.createContext({});
  vm.runInContext(configScript[1], sandbox);
  const config = { ...sandbox.tailwind.config, content: [{ raw: html, extension: 'html' }] };
  const { css } = await postcss([tailwindcss(config)])
    .process('@tailwind base;\n@tailwind components;\n@tailwind utilities;', { from: undefined });
  let page = html;
  for (const match of scripts) {
    if (match[0].includes('cdn.tailwindcss.com') || match === configScript) page = page.replace(match[0], '');
  }
  return page.replace('</head>', `<style id="offline-tailwind">${css}</style><style>${FREEZE}</style></head>`);
}

// A page of the offline specimen, with every request that is not a data: URL blocked and recorded.
async function load(browser, html, viewport, deviceScaleFactor, colorScheme, blocked) {
  const context = await browser.newContext({ viewport, deviceScaleFactor, reducedMotion: 'reduce', colorScheme });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('data:') || url === 'about:blank') return route.continue();
    blocked.add(url.slice(0, url.indexOf('?') < 0 ? undefined : url.indexOf('?')));
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  return { context, page };
}

// Glyphs drawn per platform face, for the nodes the selector matches and everything inside them.
async function fontsUsed(context, page, selector, fonts) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: `${selector}, ${selector} *` });
  for (const nodeId of nodeIds) {
    const { fonts: used } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const font of used) fonts[font.familyName] = (fonts[font.familyName] || 0) + font.glyphCount;
  }
  return fonts;
}

// The families a specimen's Google Fonts stylesheet links ask for. Offline they never load.
function fontsRequested(html) {
  const families = [];
  for (const [, href] of html.matchAll(/<link\b[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]*)"/g)) {
    for (const [, family] of href.replace(/&amp;/g, '&').matchAll(/family=([^:&]+)/g)) families.push(family.replace(/\+/g, ' '));
  }
  return families;
}

// A filtered run's manifest: the existing one with this run's entries put in place of their own ids (new ids go last),
// and every other entry and the run-wide fields (renderer, offline) as they were.
function merged(manifestPath, fresh) {
  let existing;
  try {
    existing = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fresh;
    throw error;
  }
  const put = (kept, entries) => {
    const result = [...kept];
    for (const entry of entries) {
      const at = result.findIndex(other => other.id === entry.id);
      if (at < 0) result.push(entry); else result[at] = entry;
    }
    return result;
  };
  return {
    ...existing,
    references: put(existing.references, fresh.references),
    compositions: put(existing.compositions, fresh.compositions),
  };
}

async function main() {
  const cases = JSON.parse(readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
  const ledger = JSON.parse(readFileSync(path.join(crate, ledgerPath), 'utf8'));
  const only = process.argv.slice(2);
  const zipBytes = readFileSync(zip);
  const browser = await chromium.launch({ headless: true, ...(process.env.MARLOTTE_CHROMIUM ? { executablePath: process.env.MARLOTTE_CHROMIUM } : {}) });
  const blocked = new Set();
  const fonts = {};
  const references = [];
  const compositions = [];
  mkdirSync(rendered, { recursive: true });
  try {
    for (const spec of cases.cases) {
      const id = caseId(spec);
      if (only.length && !only.includes(id)) continue;
      const specimen = `${root}/${spec.specimen}/code.html`;
      const source = execFileSync('unzip', ['-p', zip, specimen], { maxBuffer: 1 << 26 }).toString('utf8');
      const { html: patched, applied } = corrected(spec.specimen, source, ledger.entries);
      const html = await offline(patched);
      const { context, page } = await load(browser, html, cases.viewport, cases.device_scale, 'dark', blocked);
      const found = await page.evaluate(async ([selector, outset]) => {
        await document.fonts.ready;
        // The component alone: every element the selector matches, and the outset its ring or handle draws past them.
        const elements = [...document.querySelectorAll(selector)];
        if (!elements.length) return null;
        const boxes = elements.map(element => element.getBoundingClientRect());
        const left = Math.floor(Math.min(...boxes.map(box => box.left)) + scrollX - outset);
        const top = Math.floor(Math.min(...boxes.map(box => box.top)) + scrollY - outset);
        const crop = {
          x: left, y: top,
          width: Math.ceil(Math.max(...boxes.map(box => box.right)) + scrollX + outset) - left,
          height: Math.ceil(Math.max(...boxes.map(box => box.bottom)) + scrollY + outset) - top,
        };
        // Where the reference sets text, relative to the crop: the comparator scores these apart.
        const text = [];
        const range = document.createRange();
        for (const element of elements) {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent.trim()) continue;
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) {
              if (rect.width && rect.height) {
                const round = value => Math.round(value * 100) / 100;
                text.push([round(rect.left + scrollX - crop.x), round(rect.top + scrollY - crop.y), round(rect.width), round(rect.height)]);
              }
            }
          }
        }
        // Nothing but the component is drawn: the specimen card around it, its neighbours and anything overlapping it
        // are hidden and the page behind it is transparent, so the comparator skips what lies outside its rounded
        // corners. A component with no fill of its own keeps the colour it sits on.
        const opaque = colour => colour !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(colour);
        const ancestors = new Set();
        for (const element of elements) {
          for (let up = element.parentElement; up; up = up.parentElement) ancestors.add(up);
        }
        if (elements.length === 1 && !opaque(getComputedStyle(elements[0]).backgroundColor)) {
          let up = elements[0].parentElement;
          while (up && !opaque(getComputedStyle(up).backgroundColor)) up = up.parentElement;
          if (up) elements[0].style.setProperty('background-color', getComputedStyle(up).backgroundColor, 'important');
        }
        for (const element of document.querySelectorAll('body *')) {
          if (ancestors.has(element) || elements.some(kept => kept.contains(element))) continue;
          element.style.setProperty('visibility', 'hidden', 'important');
        }
        for (const element of ancestors) {
          element.style.setProperty('background', 'transparent', 'important');
          element.style.setProperty('box-shadow', 'none', 'important');
        }
        return { crop, text };
      }, [spec.selector, spec.outset || 0]);
      if (!found) throw new Error(`${id}: ${spec.selector} matches nothing in ${spec.specimen}`);
      await fontsUsed(context, page, spec.selector, fonts);
      const png = `${id}.png`;
      const image = await page.screenshot({
        path: path.join(rendered, png), clip: found.crop, fullPage: true, animations: 'disabled', caret: 'hide',
        omitBackground: true,
      });
      references.push({
        id, component: spec.component, state: spec.state, theme: spec.theme,
        ...(spec.character_art === undefined ? {} : { character_art: spec.character_art }),
        specimen, selector: spec.selector, ...(spec.outset ? { outset: spec.outset } : {}), viewport: cases.viewport, device_scale: cases.device_scale,
        ...(applied.length ? { corrections: applied } : {}),
        crop: found.crop, png, png_sha256: sha256(image), text_boxes: found.text,
      });
      await context.close();
      console.log(`${id}: ${found.crop.width}x${found.crop.height} from ${spec.specimen}`);
    }
    const { viewport, device_scale: scale } = cases.compositions;
    for (const spec of cases.compositions.cases) {
      if (only.length && !only.includes(spec.id)) continue;
      const archive = spec.zip ? path.join(crate, spec.zip) : zip;
      const entry = spec.zip ? spec.file : `${root}/${spec.specimen}/code.html`;
      const source = execFileSync('unzip', ['-p', archive, entry], { maxBuffer: 1 << 26 }).toString('utf8');
      const { html: patched, applied } = corrected(spec.specimen || spec.file, source, ledger.entries);
      const scheme = spec.theme === 'fieldnotes' ? 'light' : 'dark';
      const { context, page } = await load(browser, await offline(patched), viewport, scale, scheme, blocked);
      // The whole document's size: anything past the viewport is not in the PNG.
      const document_size = await page.evaluate(async () => {
        await document.fonts.ready;
        return { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
      });
      const used = await fontsUsed(context, page, 'body', {});
      const png = `${spec.id}.png`;
      const image = await page.screenshot({ path: path.join(rendered, png), animations: 'disabled', caret: 'hide' });
      compositions.push({
        id: spec.id, theme: spec.theme, ...(spec.status ? { status: spec.status } : {}),
        ...(spec.zip ? { zip: spec.zip, zip_sha256: sha256(readFileSync(archive)) } : {}),
        specimen: entry, viewport, device_scale: scale, document: document_size,
        ...(applied.length ? { corrections: applied } : {}),
        fonts_requested: fontsRequested(source),
        fonts_used: Object.fromEntries(Object.entries(used).sort()),
        png, png_sha256: sha256(image),
      });
      await context.close();
      console.log(`${spec.id}: ${viewport.width}x${viewport.height} from ${entry}`);
    }
  } finally {
    await browser.close();
  }
  const manifest = {
    version: 1,
    zip: path.relative(crate, zip),
    zip_sha256: sha256(zipBytes),
    renderer: {
      browser: `chromium ${browser.version()}`,
      playwright: require(path.join(path.dirname(require.resolve(playwrightPath)), 'package.json')).version,
      tailwind: require(path.join(modules, 'tailwindcss/package.json')).version,
      script: 'design/fixtures/visual-check/capture.cjs',
      ledger: { path: ledgerPath, version: ledger.version },
    },
    offline: {
      network: 'blocked: only data: URLs load',
      blocked: [...blocked].sort(),
      fonts_requested: ['Inter', 'JetBrains Mono'],
      fonts_used: Object.fromEntries(Object.entries(fonts).sort()),
    },
    references,
    compositions,
  };
  const manifestPath = path.join(rendered, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(only.length ? merged(manifestPath, manifest) : manifest, null, 2) + '\n');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
