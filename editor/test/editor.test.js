import { tableEditing, addRowAfter, addColumnAfter, deleteColumn, deleteRow } from 'prosemirror-tables';
import { markdownTableEditing } from '../js/tables.js';
import { insertTable, exitTable, alignTableColumns } from '../js/md-svenps-ui.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, TextSelection, AllSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { schema, markdownParser, markdownSerializer, transformBlocks, safeUrl, internalPageLinks } from '../js/md-svenps-ui.js';

function stateFor(markdown, first = 0, last = first, backwards = false) {
    const doc = markdownParser.parse(markdown), blocks = [];
    doc.descendants((node, pos) => { if (node.isTextblock) blocks.push({ node, pos }); });
    const from = blocks[first].pos + 1, to = blocks[last].pos + 1 + blocks[last].node.content.size;
    return EditorState.create({ schema, doc, selection: TextSelection.create(doc, backwards ? to : from, backwards ? from : to), plugins: [history()] });
}
function convert(state, format) {
    let next;
    assert.equal(transformBlocks(format)(state, tr => { next = state.apply(tr); }), true);
    next.doc.check();
    return next;
}
const md = state => markdownSerializer.serialize(state.doc);

test('supported Markdown round trips with inline marks, images, headings and nested lists', () => {
    const source = '# One\n\n## Two\n\n### Three\n\n**bold** *italic* [link](/page) ![alt](/image.png)\n\n3. item\n   * nested\n4. next';
    const doc = markdownParser.parse(source);
    assert.deepEqual(markdownParser.parse(markdownSerializer.serialize(doc)).toJSON(), doc.toJSON());
});
test('multi-block heading conversion preserves marks and backwards selection', () => {
    const state = stateFor('**One**\n\nTwo\n\nThree', 0, 1, true);
    const result = convert(state, 'h2');
    assert.equal(md(result), '## **One**\n\n## Two\n\nThree');
    assert.ok(result.selection.anchor > result.selection.head);
});
test('heading and paragraph selection becomes one list', () => {
    assert.equal(md(convert(stateFor('# One\n\nTwo', 0, 1), 'bullet_list')), '* One\n* Two');
});
test('middle list item becomes heading while preserving surrounding items', () => {
    assert.equal(md(convert(stateFor('* One\n* Two\n* Three', 1), 'h3')), '* One\n\n### Two\n\n* Three');
});
test('partial list switch splits the original list', () => {
    assert.equal(md(convert(stateFor('* One\n* Two\n* Three', 1), 'ordered_list')), '* One\n\n1. Two\n\n* Three');
});
test('switching the middle list back merges both neighbors', () => {
    assert.equal(md(convert(stateFor('* One\n\n1. Two\n\n* Three', 1), 'bullet_list')), '* One\n* Two\n* Three');
});
test('matching list toolbar action toggles selected items to paragraphs', () => {
    assert.equal(md(convert(stateFor('* One\n* Two\n* Three', 0, 1), 'bullet_list')), 'One\n\nTwo\n\n* Three');
});
test('mixed lists and paragraphs convert together', () => {
    assert.equal(md(convert(stateFor('* One\n* Two\n\nMiddle\n\n1. Three\n2. Four', 1, 3), 'bullet_list')), '* One\n* Two\n* Middle\n* Three\n\n2. Four');
});
test('caret changes only its block', () => {
    let state = stateFor('One\n\nTwo');
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2)));
    assert.equal(md(convert(state, 'h1')), '# One\n\nTwo');
});
test('range ending at next paragraph start excludes it', () => {
    let state = stateFor('One\n\nTwo');
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1, 6)));
    assert.equal(md(convert(state, 'h1')), '# One\n\nTwo');
});
test('a list transform is a single undo action', () => {
    const state = stateFor('* One\n* Two\n* Three', 0, 2);
    let result = convert(state, 'ordered_list');
    assert.equal(undo(result, tr => { result = result.apply(tr); }), true);
    assert.deepEqual(result.doc.toJSON(), state.doc.toJSON());
});
test('nested list selection can be lifted to heading', () => {
    const result = convert(stateFor('* Parent\n  * Child\n  * Sibling\n* Last', 1), 'h2');
    assert.ok(md(result).includes('## Child'));
    assert.equal(result.doc.textContent, 'ParentChildSiblingLast');
});
test('whole-document selection converts empty document', () => {
    let state = stateFor('');
    state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
    assert.equal(md(convert(state, 'h1')), '# ');
});
test('URL handling permits Laravel paths and rejects executable schemes', () => {
    assert.equal(safeUrl('/storage/image.png', true), '/storage/image.png');
    for (const url of ['javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,test', 'vbscript:foo']) assert.equal(safeUrl(url), null);
});
test('unsupported syntax remains text and H4-H6 normalize to H3', () => {
    const doc = markdownParser.parse('> quote\n\n`code`\n\n#### heading');
    doc.check();
    assert.ok(doc.textContent.includes('> quote'));
    assert.equal(doc.lastChild.attrs.level, 3);
});
test('Markdown hard and soft line breaks normalize to spaces', () => {
    assert.equal(markdownParser.parse('One  \nTwo\\\nThree\nFour').textContent, 'One Two Three Four');
});

test('internal page links accept local paths and reject unsafe or external candidates', () => {
    const valid = { title: '<Contact>', url: '/zomerkamp/kostprijs' };
    assert.deepEqual(internalPageLinks([
        valid,
        { title: 'Extern', url: 'https://example.test' },
        { title: 'Extern', url: '//example.test' },
        { title: 'Extern', url: '/' + String.fromCharCode(92) + 'example.test' },
        { title: 'Script', url: 'javascript:alert(1)' },
        { title: 'Control', url: '/page\nother' },
        { title: '', url: '/leeg' },
        null,
    ]), [valid]);
    assert.deepEqual(internalPageLinks(null), []);
});

test('GFM tables preserve alignment, empty cells, escaped pipes and inline formatting', () => {
    const source = 'Vooraf\n\n| Links | Midden | Rechts |\n| :--- | :---: | ---: |\n| **Vet** | a \\| b | [Link](/pagina) |\n| | *Cursief* | ![Alt](/beeld.png) |\n\nDaarna';
    const doc = markdownParser.parse(source); doc.check();
    assert.equal(doc.child(1).type.name, 'table');
    assert.equal(doc.child(1).childCount, 3);
    assert.deepEqual(markdownParser.parse(markdownSerializer.serialize(doc)).toJSON(), doc.toJSON());
});

test('multiple and single-column tables round trip without losing surrounding blocks', () => {
    const source = '| A |\n| --- |\n| Cel |\n\nTekst **tussenin**\n\n| B | C |\n| --- | --- |\n| | E |';
    const doc = markdownParser.parse(source);
    assert.deepEqual(markdownParser.parse(markdownSerializer.serialize(doc)).toJSON(), doc.toJSON());
});

function tableState() {
    const doc = markdownParser.parse('| A | B |\n| --- | --- |\n| C | D |');
    return EditorState.create({ schema, doc, selection: TextSelection.create(doc, 4), plugins: [history(), tableEditing(), markdownTableEditing()] });
}
function commandResult(state, command) {
    let result;
    assert.equal(command(state, tr => { result = state.applyTransaction(tr).state; }), true);
    result.doc.check(); return result;
}

test('adding and deleting rows and columns keeps a rectangular Markdown table', () => {
    let state = tableState();
    state = commandResult(state, addRowAfter); state = commandResult(state, addColumnAfter);
    assert.equal(state.doc.firstChild.childCount, 3);
    assert.equal(state.doc.firstChild.firstChild.childCount, 3);
    assert.deepEqual(markdownParser.parse(md(state)).toJSON(), state.doc.toJSON());
    state = commandResult(state, deleteColumn); state = commandResult(state, deleteRow);
    assert.equal(state.doc.firstChild.childCount, 2);
    assert.equal(state.doc.firstChild.firstChild.childCount, 2);
    assert.deepEqual(markdownParser.parse(md(state)).toJSON(), state.doc.toJSON());
});

test('column alignment applies to the whole column and survives Markdown serialization', () => {
    const state = commandResult(tableState(), alignTableColumns('center'));
    state.doc.firstChild.forEach(row => assert.equal(row.firstChild.attrs.align, 'center'));
    assert.match(md(state), /:---:/);
    assert.deepEqual(markdownParser.parse(md(state)).toJSON(), state.doc.toJSON());
});

test('insert table validates dimensions and permits continuing below the table', () => {
    let state = EditorState.create({ schema, plugins: [tableEditing(), markdownTableEditing()] });
    assert.equal(insertTable(0, 2)(state), false);
    assert.equal(insertTable(3, 21)(state), false);
    state = commandResult(state, insertTable(3, 2));
    assert.equal(state.doc.firstChild.type.name, 'table');
    state = commandResult(state, exitTable);
    state = state.apply(state.tr.insertText('Verder'));
    assert.equal(state.doc.lastChild.textContent, 'Verder');
    assert.deepEqual(markdownParser.parse(md(state)).toJSON(), state.doc.toJSON());
});

test('row insertion can be undone without changing the existing table', () => {
    const original = tableState(); let state = commandResult(original, addRowAfter);
    assert.equal(undo(state, tr => { state = state.applyTransaction(tr).state; }), true);
    assert.deepEqual(state.doc.toJSON(), original.doc.toJSON());
});

test('editing text outside a table retains every table cell and mark', () => {
    const doc = markdownParser.parse('Vooraf\n\n| Naam | Uitleg |\n| --- | --- |\n| Starter | **Met hulp** |\n\nAchteraf');
    let state = EditorState.create({ schema, doc });
    state = state.apply(state.tr.insertText('Nieuwe ', 1));
    const result = markdownParser.parse(md(state));
    assert.deepEqual(result.child(1).toJSON(), doc.child(1).toJSON());
});
