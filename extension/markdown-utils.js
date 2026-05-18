(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChatDropMarkdownUtils = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function normalizeCellText(value) {
    return String(value || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('<br>')
      .replace(/\|/g, '\\|');
  }

  function tableRowsToMarkdown(rows) {
    const normalizedRows = rows
      .map((row) => row.map(normalizeCellText))
      .filter((row) => row.some(Boolean));

    if (normalizedRows.length === 0) return '';

    const columnCount = Math.max(...normalizedRows.map((row) => row.length));
    const paddedRows = normalizedRows.map((row) => {
      const padded = row.slice();
      while (padded.length < columnCount) padded.push('');
      return padded;
    });

    const [header, ...body] = paddedRows;
    const separator = Array(columnCount).fill('---');
    const formatRow = (row) => `| ${row.join(' | ')} |`;

    return [formatRow(header), formatRow(separator), ...body.map(formatRow)].join('\n');
  }

  function tableElementToMarkdown(table) {
    if (!table || !table.querySelectorAll) return '';
    const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.querySelectorAll('th,td')).map((cell) => cell.innerText || cell.textContent || '')
    );
    return tableRowsToMarkdown(rows);
  }

  function elementToMarkdownText(element) {
    if (!element) return '';
    if (!element.querySelector || !element.querySelector('table')) {
      return (element.innerText || element.textContent || '').trim();
    }

    const convertNode = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.trim();
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return '';
      }
      if (node.tagName && node.tagName.toLowerCase() === 'table') {
        return tableElementToMarkdown(node);
      }
      if (!node.querySelector || !node.querySelector('table')) {
        return (node.innerText || node.textContent || '').trim();
      }
      return Array.from(node.childNodes).map(convertNode).filter(Boolean).join('\n\n');
    };

    return Array.from(element.childNodes)
      .map(convertNode)
      .filter(Boolean)
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return {
    tableRowsToMarkdown,
    tableElementToMarkdown,
    elementToMarkdownText
  };
});
