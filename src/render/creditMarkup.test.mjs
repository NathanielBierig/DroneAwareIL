import assert from 'node:assert/strict';
import test from 'node:test';
import { creditFromMarkup, creditParts } from './creditMarkup.js';

test('text, the links and the first logo are read from markup', () => {
  assert.deepEqual(
    creditFromMarkup(
      'Map data <a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap</a> (<a href="https://opendatacommons.org/">ODbL</a>)',
    ),
    {
      text: 'Map data © OpenStreetMap (ODbL)',
      href: 'https://www.openstreetmap.org/copyright',
      linkText: '© OpenStreetMap',
      links: [
        {
          text: '© OpenStreetMap',
          href: 'https://www.openstreetmap.org/copyright',
        },
        { text: 'ODbL', href: 'https://opendatacommons.org/' },
      ],
    },
  );
  assert.deepEqual(
    creditFromMarkup(
      '<a href=\'https://cesium.com/\'><img src="/ion.png" title="Cesium ion"/></a>',
    ),
    { text: 'Cesium ion', href: 'https://cesium.com/', logoUrl: '/ion.png' },
  );
  assert.deepEqual(creditFromMarkup('<img src=x.png alt="Logo">'), {
    text: 'Logo',
    logoUrl: 'x.png',
  });
});

test('character references decode; tags, comments and scripts drop', () => {
  assert.deepEqual(
    creditFromMarkup(
      '  A&nbsp;&amp;&#39;B&#x2014;&unknown; <!-- c --><script>x</script>\n  <b>C</b>',
    ),
    { text: "A &'B—&unknown; C" },
  );
  assert.deepEqual(creditFromMarkup('<a data-href="no" href="yes">x</a>'), {
    text: 'x',
    href: 'yes',
  });
  assert.deepEqual(
    creditFromMarkup(
      '<a title="A > B" href="https://example.com/?q=>">Provider</a>',
    ),
    { text: 'Provider', href: 'https://example.com/?q=>' },
  );
  assert.deepEqual(
    creditFromMarkup(
      '<a href="javascript:alert(1)"><img src="javascript:x" alt="L"></a>',
    ),
    { text: 'L' },
  );
  assert.deepEqual(creditFromMarkup('<img src="data:text/html,x" alt="L">'), {
    text: 'L',
  });
  assert.deepEqual(creditFromMarkup(''), { text: '' });
  assert.deepEqual(creditFromMarkup(undefined), { text: '' });
});

test('a link around some of the words keeps those words as the linked ones', () => {
  const credit = creditFromMarkup(
    'Street Level: imagery © <a href="https://www.mapillary.com" target="_blank" rel="noopener">Mapillary</a> contributors, CC BY-SA 4.0',
  );
  assert.equal(
    credit.text,
    'Street Level: imagery © Mapillary contributors, CC BY-SA 4.0',
  );
  assert.equal(credit.linkText, 'Mapillary');
  assert.deepEqual(creditParts(credit), [
    { text: 'Street Level: imagery © ' },
    { text: 'Mapillary', href: 'https://www.mapillary.com' },
    { text: ' contributors, CC BY-SA 4.0' },
  ]);
});

test('a link around all of the words needs no linked words', () => {
  const credit = creditFromMarkup('<a href="https://example.com/">Example</a>');
  assert.equal(credit.linkText, undefined);
  assert.deepEqual(creditParts(credit), [
    { text: 'Example', href: 'https://example.com/' },
  ]);
});

test('a credit with several links is cut at each one, and keeps every word', () => {
  const credit = creditFromMarkup(
    'Zones: <a href="https://a.example/">A &amp; B</a> (<a href="https://b.example/">CC BY-NC 4.0</a>), modified. <a href="javascript:alert(1)">Bad</a>',
  );
  assert.equal(credit.text, 'Zones: A & B (CC BY-NC 4.0), modified. Bad');
  const parts = creditParts(credit);
  assert.deepEqual(parts, [
    { text: 'Zones: ' },
    { text: 'A & B', href: 'https://a.example/' },
    { text: ' (' },
    { text: 'CC BY-NC 4.0', href: 'https://b.example/' },
    { text: '), modified. Bad' },
  ]);
  assert.equal(parts.map((part) => part.text).join(''), credit.text);
});
