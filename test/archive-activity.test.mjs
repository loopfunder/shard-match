import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveArchive, claimUrl, poll } from '../src/live.js';
import { replaySteps } from '../src/replay.js';
import { readFileSync } from 'node:fs';

const piece = {id:'m016', title:'Restoration', author:'~builder'};
const slot = {item_id:'m004', title:'Open tray'};
const item = {item_id:'m004', title:'Earlier restoration', handle:'~old', accepted_at:'2026-01-01', removed_at:'2026-01-02'};
const page = (live, events, cursor) => ({live, events, cursor});
test('a plate claim, check, publication, withdrawal and reopening follow the two sources', () => {
  const world = new LiveArchive();
  world.publish({pieces:[piece], slots:[slot]});
  assert.equal(claimUrl('m004'),'https://loopfunder.com/help-build/shard-match?claim=m004');
  for (const state of ['claimed','submitted','checked','agreeing']) {
    world.activity(page([{item_id:'m004',state,handle:'~new'}],[],state));
    assert.equal(world.marker('m004').state,state);
  }
  world.activity(page([],[], 'released'));
  assert.equal(world.marker('m004'),undefined);
  const arrived = {id:'m004',title:'New restoration',author:'~new'};
  world.activity(page([],[{item_id:'m004',kind:'accepted',seq:1,handle:'~new'}],'accepted'));
  assert.equal(world.pieces().length,1);
  world.publish({pieces:[piece,arrived],slots:[]});
  assert.deepEqual(world.pieces(),[piece,arrived]);
  world.activity(page([],[{item_id:'m004',kind:'removed',seq:2}],'withdrawn'));
  assert.deepEqual(world.pieces(),[piece]);
  world.publish({pieces:[piece],slots:[slot]});
  assert.equal(world.marker('m004'),undefined);
});
test('replay leaves a removed piece out entirely and ends at the exact published archive', () => {
  const plan=replaySteps([piece],[{id:'m004'},{id:'m016'}],[item]);
  assert.equal(plan.frame(0).count,0);
  assert.ok(plan.steps.every(step => step.id !== 'm004'));
  assert.ok(plan.steps.every((_,i)=>!plan.frame(i+1).outlines.includes('m004')));
  assert.deepEqual(plan.frame(plan.steps.length).pieces,[piece]);
  assert.deepEqual(plan.frame(plan.steps.length).outlines,[]);
  assert.deepEqual(replaySteps([piece],[{id:'m016'}],[]).frame(1).pieces,[piece]);
});

test('a refill arrives as a normal placement after its slot was removed', () => {
  const refill = {id:'m004', title:'Refill', author:'~new'};
  const history = [item, {item_id:'m004', title:'Refill', handle:'~new', accepted_at:'2026-01-03'}];
  const plan = replaySteps([piece, refill], [{id:'m004'},{id:'m016'}], history);
  assert.deepEqual(plan.steps.map(s => [s.id, s.date]), [['m016', null], ['m004', '2026-01-03']]);
  assert.ok(plan.steps.every(step => !('remove' in step)));
  assert.deepEqual(plan.frame(2).pieces, [piece, refill]);
  assert.match(readFileSync(new URL('../src/replay.js', import.meta.url), 'utf8'), /' placed'/);
  assert.doesNotMatch(readFileSync(new URL('../src/replay.js', import.meta.url), 'utf8'), /' removed'/);
});

test('the public feed lists arrivals only: removed incarnations leave no line', () => {
  const world = new LiveArchive();
  world.publish({pieces:[piece], slots:[slot]});
  world.activity(page([],[
    {item_id:'m004',kind:'accepted',seq:1,handle:'~old',at:'2026-01-01T00:00:00Z'},
    {item_id:'m004',kind:'removed',seq:2,handle:'~old',at:'2026-01-02T00:00:00Z'},
    {item_id:'m016',kind:'accepted',seq:3,handle:'~builder',at:'2026-01-02T12:00:00Z'},
  ],'c1'));
  assert.deepEqual(world.arrivals().map(r => r.p.id), ['m016']);
  const refill = {id:'m004',title:'Refill',author:'~new'};
  world.activity(page([],[{item_id:'m004',kind:'accepted',seq:4,handle:'~new',at:'2026-01-03T00:00:00Z'}],'c2'));
  world.publish({pieces:[piece, refill], slots:[]});
  assert.deepEqual(world.arrivals().map(r => [r.p.id, r.at]), [['m004','2026-01-03T00:00:00Z'], ['m016','2026-01-02T12:00:00Z']]);
});

test('the local archive continues to show published pieces without the desk', () => {
  const archive = new LiveArchive();
  archive.publish({pieces:[piece],slots:[slot]});
  const arrived = {id:'m004',title:'Finished tray',author:'~second'};
  archive.publish({pieces:[piece,arrived],slots:[]},1000);
  assert.deepEqual(archive.pieces(),[piece,arrived]);
  assert.equal(archive.observed.get('m004'),1000);
  archive.publish({pieces:[piece],slots:[slot]},2000);
  assert.deepEqual(archive.pieces(),[piece]);
  assert.equal(archive.observed.has('m004'),false);
});

test('replay orders submillisecond placements', () => {
  const history = [
    {...item, item_id:'m005', accepted_at:'2026-01-01T00:00:00.000200Z',removed_at:null},
    {...item, item_id:'m006', accepted_at:'2026-01-01T00:00:00.000100Z',removed_at:null},
  ];
  const plan = replaySteps([], [{id:'m005'},{id:'m006'}],history);
  assert.deepEqual(plan.steps.slice(0,2).map(e=>e.id),['m006','m005']);
  assert.deepEqual(plan.frame(2).outlines,['m006','m005']);
  assert.deepEqual(plan.frame(plan.steps.length).outlines,[]);
});

test('a hidden page cancels polling; desk failures back off and a good read restores the interval', async () => {
  let timer, failures = 0, reads = 0;
  const watch = poll(async () => {
    reads++;
    if (reads === 1) throw Error('desk unavailable');
  }, () => { failures++; }, (fn,delay) => { timer={fn,delay}; return timer; }, () => { timer = null; });
  watch(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(failures,1);
  assert.equal(timer.delay,30000);
  await timer.fn();
  assert.equal(timer.delay,15000);
  watch(false);
  assert.equal(timer,null);
  watch(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads,3);
  watch(false);
});
