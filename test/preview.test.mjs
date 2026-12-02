import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the board preview is a JPEG included in the Pages release', () => {
  const config = JSON.parse(readFileSync(new URL('../desk/kit.json', import.meta.url)));
  assert.ok(config.pages.includes('src'));
  const workflow = readFileSync(new URL('../.github/workflows/main.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes('cp -R ' + config.pages.join(' ') + ' _site/'));
  for (const filename of ['world.jpg', 'world-mobile.jpg']) {
    assert.ok(workflow.includes('mv _site/src/' + filename + ' _site/shots/' + filename), 'publish ' + filename);
    const picture = readFileSync(new URL('../src/' + filename, import.meta.url));
    assert.equal(picture.subarray(0, 3).toString('hex'), 'ffd8ff');
    assert.equal(picture.subarray(-2).toString('hex'), 'ffd9');
  }
});
