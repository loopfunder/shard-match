// End-to-end gate runs against real git repositories built in a temp folder,
// the way CI uses it: a merge commit whose first parent is base, a name-status
// listing written to a file, and the gate CLI reading the repository as data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = name => JSON.parse(readFileSync(new URL('../../../'+name,import.meta.url)));
const spec = fixture('desk/items/m002.json').spec;

const GATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'gate.mjs');
const ASSEMBLY = join(dirname(fileURLToPath(import.meta.url)), '..', 'assembly.mjs');
const FINAL = join(dirname(fileURLToPath(import.meta.url)), '..', 'final.mjs');

const hasGit = process.env.SHARD_MATCH_NO_GIT !== '1' && spawnSync('git', ['--version']).status === 0;

const project = {
  slug: 'test-project',
  check_name: 'desk-check',
  slots: [{ pattern: '^assemblies/(?<item>m[0-9]{3})\\.json$', item_id: '{item}', max_bytes: 32768 }],
  protected: ['tools/**', '.github/**', 'desk/**', 'package.json'],
};

const GOOD_ASSEMBLY = fixture('test/fixtures/m002.json');
const BASE_ASSEMBLY = fixture('test/fixtures/m001.json');
const SECOND_ITEM = { item_id: 'm002', slot_path: 'assemblies/m002.json', spec };

function makeRepo(prChange, proj = project) {
  const root = mkdtempSync(join(tmpdir(), 'desk-gate-'));
  const repo = join(root, 'repo');
  mkdirSync(repo);
  const env = {
    ...process.env,
    HOME: root,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.invalid',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.invalid',
  };
  const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  git('init', '-q', '-b', 'main', '--template=');
  mkdirSync(join(repo, 'assemblies'));
  writeFileSync(join(repo, 'assemblies', 'm001.json'), JSON.stringify(BASE_ASSEMBLY));
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'pr');
  prChange(repo, git);
  git('add', '-A');
  git('commit', '-q', '-m', 'pr');
  git('checkout', '-q', '--detach', 'main');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
  const scratch = join(root, 'scratch');
  mkdirSync(scratch);
  writeFileSync(join(scratch, 'name-status.z'), execFileSync('git', ['diff', '--name-status', '-z', '--no-renames', 'HEAD^1', 'HEAD'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] }));
  writeFileSync(join(root, 'project.json'), JSON.stringify(proj));
  return { root, repo, scratch };
}

function runGate({ root, repo, scratch }, title, facts = {}) {
  const r = spawnSync(process.execPath, [GATE, '--repo', join(repo, '.git'), '--name-status', join(scratch, 'name-status.z'), '--project', join(root, 'project.json'), '--out', scratch], {
    env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR ?? tmpdir(), HOME: root, ...(title === undefined ? {} : { PR_TITLE: title }), ...facts },
    encoding: 'utf8',
  });
  return r;
}

// The two steps after the gate, as the workflow runs them: the assembly step only
// when the gate passed, the verdict step always.
function runRest({ root, scratch }, gateStatus, { existing, specs } = {}) {
  const opts = { env: { PATH: process.env.PATH }, encoding: 'utf8' };
  const baseAssemblies = join(root, 'base-assemblies');
  const baseSpecs = join(root, 'base-specs');
  mkdirSync(baseAssemblies, { recursive: true });
  mkdirSync(baseSpecs, { recursive: true });
  for (const [name, text] of Object.entries(existing ?? { 'm001.json': JSON.stringify(BASE_ASSEMBLY) })) {
    writeFileSync(join(baseAssemblies, name), text);
  }
  for (const [name, text] of Object.entries(specs ?? { 'm001.json': JSON.stringify({ item_id: 'm001', slot_path: 'assemblies/m001.json', spec: fixture('desk/items/m001.json').spec }), 'm002.json': JSON.stringify(SECOND_ITEM) })) {
    writeFileSync(join(baseSpecs, name), text);
  }
  const assembly =
    gateStatus === 0
      ? spawnSync(process.execPath, [ASSEMBLY, '--gate', join(scratch, 'gate.json'), '--existing', baseAssemblies, '--specs', baseSpecs, '--out', scratch], opts)
      : null;
  const final = spawnSync(process.execPath, [FINAL, '--out', scratch, '--stage', 'assembly'], opts);
  return { assembly, final };
}

test('real git: a single added assembly passes gate and is extracted as data', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', 'm002.json'), '{"id":"m002"}'));
  try {
    const r = runGate(ctx, 'm002');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^GATE OK: assemblies\/m002\.json -> m002/m);
    assert.equal(readFileSync(join(ctx.scratch, 'submission.json'), 'utf8'), '{"id":"m002"}');
    const gate = JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8'));
    assert.equal(gate.item_id, 'm002');
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a symlink in the slot is rejected', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => symlinkSync('/etc/passwd', join(repo, 'assemblies', 'm002.json')));
  try {
    const r = runGate(ctx, 'm002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*regular file/m);
    assert.equal(existsSync(join(ctx.scratch, 'submission.json')), false);
    const v = JSON.parse(readFileSync(join(ctx.scratch, 'verdict.json'), 'utf8'));
    assert.equal(v.accepted, false);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: modifying an existing assembly is rejected', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', 'm001.json'), '{"id":"m001","x":1}'));
  try {
    const r = runGate(ctx, 'm001');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*must be added/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a file name with a command substitution is rejected and nothing runs', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', '$(touch PWNED).json'), '{}'));
  try {
    const r = runGate(ctx, 'm002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*path/m);
    assert.equal(existsSync(join(ctx.root, 'PWNED')), false);
    assert.equal(existsSync(join(ctx.scratch, 'PWNED')), false);
    assert.equal(r.stdout.trim().split('\n').filter((l) => l.startsWith('REJECTED')).length, 1);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: two files are rejected', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => {
    writeFileSync(join(repo, 'assemblies', 'm002.json'), '{}');
    writeFileSync(join(repo, 'package.json'), '{}');
  });
  try {
    const r = runGate(ctx, 'm002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*exactly one file/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('gate CLI fails closed when the title is missing', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', 'm002.json'), '{}'));
  try {
    const r = runGate(ctx, undefined);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: /m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

// Removals by the desk.
const DESK_BOT_ID = '363262555';
const withBot = { ...project, desk_bot_id: Number(DESK_BOT_ID) };
const deskEnv = () => ({ PR_AUTHOR_ID: DESK_BOT_ID, PR_HEAD_REPO: 'loopfunder/shard-match', PR_BASE_REPO: 'loopfunder/shard-match', PR_HEAD_REF: 'desk/remove-m001-0a1b2c3d' });
const removeFirst = (repo) => rmSync(join(repo, 'assemblies', 'm001.json'));

test('real git: a removal by the desk is accepted end to end (gate, assembly step, verdict)', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const ctx = makeRepo(removeFirst, withBot);
  try {
    const r = runGate(ctx, 'remove m001', deskEnv());
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^GATE OK: removal of assemblies\/m001\.json -> m001$/m);
    const gate = JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8'));
    assert.equal(gate.kind, 'remove');
    assert.equal(gate.path, 'assemblies/m001.json');
    assert.equal(gate.item_id, 'm001');
    assert.equal(gate.file, undefined, 'nothing is extracted for a removal');
    assert.equal(existsSync(join(ctx.scratch, 'submission.json')), false);
    const { assembly, final } = runRest(ctx, r.status);
    assert.equal(assembly.status, 0, assembly.stdout + assembly.stderr);
    assert.match(assembly.stdout, /^ACCEPTED: removal of assemblies\/m001\.json by the desk$/m);
    const v = JSON.parse(readFileSync(join(ctx.scratch, 'verdict.json'), 'utf8'));
    assert.deepEqual([v.stage, v.accepted, v.kind], ['assembly', true, 'remove']);
    assert.equal(final.status, 0, final.stdout + final.stderr);
    assert.match(final.stdout, /^ACCEPTED: m001$/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a removal fails the check when any one condition fails', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const cases = [
    ['wrong author id', withBot, { PR_AUTHOR_ID: '1' }, /author/],
    ['missing desk_bot_id', project, {}, /desk_bot_id/],
    ['a fork as head', withBot, { PR_HEAD_REPO: 'mallory/shard-match' }, /head repository/],
    ['a branch not starting with desk/remove-', withBot, { PR_HEAD_REF: 'remove-m001' }, /branch/],
    ['facts missing from env', withBot, { PR_AUTHOR_ID: undefined, PR_HEAD_REPO: undefined, PR_BASE_REPO: undefined, PR_HEAD_REF: undefined }, /author/],
    ['a malformed author id', withBot, { PR_AUTHOR_ID: `${DESK_BOT_ID}\n::error::forged` }, /author/],
    ['a malformed branch', withBot, { PR_HEAD_REF: 'desk/remove-$(touch PWNED)' }, /branch/],
  ];
  for (const [name, proj, override, reason] of cases) {
    const ctx = makeRepo(removeFirst, proj);
    try {
      const env = { ...deskEnv(), ...override };
      for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
      const r = runGate(ctx, 'm001', env);
      assert.notEqual(r.status, 0, name);
      assert.match(r.stdout, reason, name);
      assert.equal(r.stdout.trim().split('\n').filter((l) => l.startsWith('REJECTED')).length, 1, name);
      assert.ok(!/^::/m.test(r.stdout), `${name}: no workflow command can be started from the output`);
      assert.equal(existsSync(join(ctx.scratch, 'gate.json')), false, name);
      assert.equal(existsSync(join(ctx.root, 'PWNED')), false);
      const { final } = runRest(ctx, r.status);
      assert.notEqual(final.status, 0, name);
      assert.match(final.stdout, /^REJECTED: /m);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: two deleted files, a deleted non-slot file, and a delete plus an add are rejected', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const cases = [
    ['two deleted files', (repo) => (writeFileSync(join(repo, 'assemblies', 'm002.json'), '{}'), null), (repo) => (rmSync(join(repo, 'assemblies', 'm001.json')), rmSync(join(repo, 'assemblies', 'm002.json'))), /exactly one file/],
    ['a deleted file outside a slot', (repo) => writeFileSync(join(repo, 'NOTES.md'), 'x'), (repo) => rmSync(join(repo, 'NOTES.md')), /not a slot/],
    ['a delete plus an add', null, (repo) => (rmSync(join(repo, 'assemblies', 'm001.json')), writeFileSync(join(repo, 'assemblies', 'm002.json'), '{}')), /exactly one file/],
  ];
  for (const [name, extraBase, change, reason] of cases) {
    const ctx = makeRepo((repo, git) => {
      if (extraBase) {
        extraBase(repo);
        git('add', '-A');
        git('commit', '-q', '-m', 'more base');
        git('checkout', '-q', 'main');
        git('merge', '-q', '--ff-only', 'pr');
        git('checkout', '-q', 'pr');
      }
      change(repo);
    }, withBot);
    try {
      const r = runGate(ctx, 'm001', deskEnv());
      assert.notEqual(r.status, 0, name);
      assert.match(r.stdout, reason, name);
      const { final } = runRest(ctx, r.status);
      assert.notEqual(final.status, 0, name);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: an ordinary added assembly passes end to end (gate, assembly check, final)', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const text = JSON.stringify(GOOD_ASSEMBLY);
  for (const facts of [{}, deskEnv(), { PR_AUTHOR_ID: 'junk', PR_HEAD_REPO: 'mallory/fork', PR_BASE_REPO: '', PR_HEAD_REF: 'main' }]) {
    const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', 'm002.json'), text), withBot);
    try {
      const r = runGate(ctx, 'm002', facts);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /^GATE OK: assemblies\/m002\.json -> m002/m);
      assert.equal(JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8')).kind, 'add');
      const rest = runRest(ctx, r.status);
      assert.equal(rest.assembly.status, 0, rest.assembly.stdout + rest.assembly.stderr);
      assert.match(rest.assembly.stdout, /^ACCEPTED: m002 \(board=botanical-plate, shards=28\/40, joins=\d+, seam=[\d.]+mm, max_err=0mm\)$/m);
      assert.equal(rest.final.status, 0, rest.final.stdout + rest.final.stderr);
      assert.match(rest.final.stdout, /^ACCEPTED: m002$/m);
      // and the title rule still applies
      const bad = runGate(ctx, 'm003', facts);
      assert.notEqual(bad.status, 0);
      assert.match(bad.stdout, /title/);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: a relabelled copy of a merged assembly passes the gate but fails the check', { skip: !hasGit && 'Git integration disabled or Git unavailable' }, () => {
  const original = { ...GOOD_ASSEMBLY, id: 'm001' };
  const copy = { ...GOOD_ASSEMBLY, title: 'Second survey' };
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'assemblies', 'm002.json'), JSON.stringify(copy)));
  try {
    const r = runGate(ctx, 'm002');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const { assembly, final } = runRest(ctx, r.status, { existing: { 'm002.json': JSON.stringify({...original,id:'m002'}) } });
    assert.notEqual(assembly.status, 0, assembly.stdout);
    assert.match(assembly.stdout, /^REJECTED: .*assemblies\/m002\.json/m);
    assert.notEqual(final.status, 0);
    assert.match(final.stdout, /^REJECTED: .*assemblies\/m002\.json/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('the assembly step refuses a gate.json of an unknown kind', () => {
  const root = mkdtempSync(join(dirname(ASSEMBLY), '..', '..', 'scratch-test-'));
  try {
    for (const gate of [{ kind: 'weird', item_id: 'm001' }, { kind: 'remove', item_id: 'm001' }, { kind: 'remove', path: 'assemblies/m001.json' }]) {
      writeFileSync(join(root, 'gate.json'), JSON.stringify(gate));
      const r = spawnSync(process.execPath, [ASSEMBLY, '--gate', join(root, 'gate.json'), '--out', root], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
      assert.notEqual(r.status, 0, JSON.stringify(gate));
      assert.match(r.stdout, /^REJECTED: /m);
      assert.equal(JSON.parse(readFileSync(join(root, 'verdict.json'), 'utf8')).accepted, false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
