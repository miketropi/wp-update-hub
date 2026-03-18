const { marked } = require('marked');

marked.setOptions({
  gfm: true,
  breaks: true,
});

function mdToHtml(markdown) {
  if (!markdown) return '';
  return marked.parse(markdown);
}

module.exports = { mdToHtml };
