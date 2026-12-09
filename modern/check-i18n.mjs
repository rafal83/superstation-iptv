import fs from 'node:fs';
import ts from 'typescript';
const english = JSON.parse(fs.readFileSync('lang/en.json', 'utf8')).text;
const missing = new Set();
const translated = new Set(['t', 'tr', 'button', 'link', 'heading', 'select', 'field', 'modal', 'confirm', 'prompt', 'notice']);
for (const file of fs.readdirSync('src').filter(file => file.endsWith('.ts'))) {
  const source = ts.createSourceFile(file, fs.readFileSync(`src/${file}`, 'utf8'), ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && translated.has(node.expression.text)) {
      const id = node.arguments[0];
      if (id && ts.isStringLiteral(id) && !english[id.text]) missing.add(`${file}: ${id.text}`);
    }
    if (ts.isPropertyAssignment(node) && ['text', 'label', 'placeholder'].includes(node.name.getText(source)) && ts.isStringLiteral(node.initializer) && !english[node.initializer.text]) missing.add(`${file}: ${node.initializer.text}`);
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const placeholders = text => [...new Set(text.match(/\{\w+\}/g) || [])].sort().join(',');
for (const file of fs.readdirSync('lang').filter(file => file.endsWith('.json'))) {
  const { text } = JSON.parse(fs.readFileSync(`lang/${file}`, 'utf8'));
  if (JSON.stringify(text).includes('\ufffd')) missing.add(`${file}: invalid replacement character`);
  for (const [id, source] of Object.entries(english)) {
    if (!text[id]) { missing.add(`${file}: ${id}`); continue; }
    const sourceText = typeof source === 'string' ? source : Object.values(source)[0];
    for (const translation of typeof text[id] === 'string' ? [text[id]] : Object.values(text[id])) {
      if (typeof translation !== 'string' || placeholders(translation) !== placeholders(sourceText)) missing.add(`${file}: ${id} (interpolation)`);
    }
  }
}
if (missing.size) { console.error([...missing].join('\n')); process.exitCode = 1; }
else console.log(`Modern i18n: ${Object.keys(english).length} message IDs verified.`);
