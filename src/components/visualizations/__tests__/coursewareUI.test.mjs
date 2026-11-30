import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import postcss from 'postcss';

const src = fileURLToPath(new URL('../../../', import.meta.url));
const visualizations = resolve(src, 'components/visualizations');
const shared = resolve(src, 'components/courseware/DemoFrame.jsx');
const read = file => readFileSync(file, 'utf8');

// Existing MDX entry points retain their appearance until migrated. Paths are exact.
const legacy = new Set((
  'ARC221BVisualization ConjunctiveTreeVisualization ConvexHullVisualization EquivalenceDivideVisualization ' +
  'FunctionPlot GaussVisualization GiftGraphExamplesVisualization GraphAlgorithmVisualization MoAlgorithmVisualization ' +
  'MouseHoleVisualization P16433Visualization P17143Visualization RingAllocationDemo RingDifferenceDemo ' +
  'RingExchangeDemo RingSegmentDemo StirlingCycleExampleVisualization StirlingS2ExampleVisualization ' +
  'StringMatchingVisualization SubstringEquivalenceVisualization SuffixTreeVisualization T764980Visualization ' +
  'TreeAlgorithmVisualization UkkonenVisualization WaveletMatrixVisualization'
).split(' ').map(name => resolve(visualizations, name + '.jsx')));

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

function localFile(from, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('/src/')) return;
  const path = spec.startsWith('/src/') ? resolve(src, spec.slice(5)) : resolve(dirname(from), spec);
  return [path, path + '.jsx', path + '.js', resolve(path, 'index.jsx')].find(f => extname(f) && existsSync(f));
}

function* nodes(ast) {
  if (!ast || typeof ast !== 'object') return;
  if (ast.type) yield ast;
  for (const value of Object.values(ast)) yield* nodes(value);
}

function checkStyles(css, roots) {
  const issues = [];
  postcss.parse(css).walkRules(rule => {
    const chrome = rule.selectors.some(s => /(?:^|[\s>+~])(?:button|select|header|footer)(?:$|[:[\s>])|\.demo-ui-/.test(s)
      || [...roots].some(name => s.split(/[:[\s>+~]/)[0] === '.' + name && !/[\s>+~]/.test(s)));
    rule.walkDecls(d => {
      if (/^--viz-/.test(d.prop) || (chrome && /^(?:font|width|height|box-shadow|border|padding|margin|background)/.test(d.prop))) {
        issues.push(rule.selector + ' 由公共组件管理 ' + d.prop);
      } else if (/^font(?:-size|-family)?$/.test(d.prop) && (!/var\(--(?:viz-|font-)|^inherit$/.test(d.value) || /[\d.](?:px|rem|em|pt|vw)\b/.test(d.value))) {
        issues.push(rule.selector + ' 使用公共文字变量 ' + d.prop);
      }
    });
  });
  return issues;
}

function inspect(file, source = read(file)) {
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const imports = ast.program.body.filter(n => n.type === 'ImportDeclaration');
  const specs = imports.find(n => localFile(file, n.source.value) === shared)?.specifiers ?? [];
  const frame = specs.find(n => n.type === 'ImportDefaultSpecifier')?.local.name;
  const controls = specs.filter(n => n.type === 'ImportSpecifier').map(n => n.local.name);
  const roots = new Set(), issues = [];
  let usesFrame = false;
  for (const n of nodes(ast.program)) {
    if (n.type !== 'JSXOpeningElement') continue;
    const name = n.name.name;
    if (name === 'button' || name === 'select') issues.push('使用 DemoButton / DemoSelect：' + name);
    if (controls.includes(name) && n.attributes.some(a => ['style', 'className'].includes(a.name?.name))) {
      issues.push('公共控件通过 variant 选择外观');
    }
    if (name === frame && frame) {
      usesFrame = true;
      const cls = n.attributes.find(a => a.name?.name === 'className')?.value?.value;
      if (cls) cls.split(/\s+/).forEach(c => roots.add(c));
    }
    const style = n.attributes.find(a => a.name?.name === 'style')?.value?.expression;
    for (const prop of style?.properties ?? []) {
      if (/^font(?:Size|Family)?$/.test(prop.key?.name) && !String(prop.value?.value).includes('var(--')) issues.push('内联字体应使用公共文字变量');
    }
  }
  return { imports, usesFrame, roots, issues };
}

test('courseware and problem demos use shared controls, frame and typography', () => {
  const entries = new Set();
  for (const mdx of files(resolve(src, 'data'))) {
    if (!mdx.endsWith('.mdx')) continue;
    for (const match of read(mdx).matchAll(/^import\s+[^;'"]+?\s+from\s+['"]([^'"]+)['"]/gm)) {
      const file = localFile(mdx, match[1]);
      if (file?.startsWith(visualizations + sep) && !legacy.has(file)) entries.add(file);
    }
  }
  assert(entries.has(resolve(visualizations, 'CatTreeDemo.jsx')), '应发现猫树课件的真实入口');
  const issues = [], checked = new Map(), styles = new Map(), roots = new Set();
  function visit(file) {
    if (checked.has(file)) return checked.get(file);
    const data = inspect(file);
    checked.set(file, data);
    data.roots.forEach(r => roots.add(r));
    data.issues.forEach(msg => issues.push(relative(src, file) + ' ' + msg));
    for (const imp of data.imports) {
      const dep = localFile(file, imp.source.value);
      if (dep?.endsWith('.css')) styles.set(dep, read(dep));
      if (dep?.startsWith(visualizations + sep) && dep.endsWith('.jsx') && !legacy.has(dep)) visit(dep);
    }
    return data;
  }
  for (const entry of entries) {
    if (!visit(entry).usesFrame) issues.push(relative(src, entry) + ' 请用 DemoFrame 包裹演示');
  }
  for (const [file, css] of styles) checkStyles(css, roots).forEach(m => issues.push(relative(src, file) + ' ' + m));
  assert.deepEqual(issues, []);
});

test('style guard distinguishes the demo frame from diagram geometry', () => {
  const roots = new Set(['example']);
  for (const rule of ['.example { padding: 5px }', '.foo button { border-radius: 7px }', '.label { font-size: 11px }', '.label { font: bold 11px var(--font-sans) }']) {
    assert(checkStyles(rule, roots).length);
  }
  assert.deepEqual(checkStyles('.example .point { width: 24px; border-radius: 50%; font-size: var(--viz-label-size) }', roots), []);
});

test('a new demo cannot replace a shared control or override its appearance inline', () => {
  const source = "import Frame, { DemoButton as Btn } from '../courseware/DemoFrame.jsx';";
  const file = resolve(visualizations, 'Example.jsx');
  assert.equal(inspect(file, 'export default () => <div/>').usesFrame, false);
  assert(inspect(file, source + 'export default () => <Frame><select/></Frame>').issues.length);
  assert(inspect(file, source + 'export default () => <Frame><Btn style={{ padding: 2 }}/></Frame>').issues.length);
  assert.deepEqual(inspect(file, source + 'export default () => <Frame><Btn/></Frame>').issues, []);
});
