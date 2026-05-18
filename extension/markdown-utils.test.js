const test = require('node:test');
const assert = require('node:assert/strict');

const { tableRowsToMarkdown } = require('./markdown-utils.js');

test('converts table rows to a Markdown table', () => {
  const markdown = tableRowsToMarkdown([
    ['Name', 'Value'],
    ['Alpha', '1'],
    ['Beta', '2']
  ]);

  assert.equal(markdown, [
    '| Name | Value |',
    '| --- | --- |',
    '| Alpha | 1 |',
    '| Beta | 2 |'
  ].join('\n'));
});

test('escapes pipes and preserves multiline cell content', () => {
  const markdown = tableRowsToMarkdown([
    ['Key', 'Notes'],
    ['A|B', 'first\nsecond']
  ]);

  assert.equal(markdown, [
    '| Key | Notes |',
    '| --- | --- |',
    '| A\\|B | first<br>second |'
  ].join('\n'));
});
