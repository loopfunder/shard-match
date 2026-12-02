import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveArchive, claimUrl, poll } from '../src/live.js';
import { replaySteps } from '../src/replay.js';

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
test('replay shows a historical outline, removes it, and ends at the exact published archive', () => {
  const plan=replaySteps([piece],[{id:'m004'},{id:'m016'}],[item]);
  assert.equal(plan.frame(0).count,0);
  assert.ok(plan.steps.some((_,i)=>plan.frame(i+1).outlines.includes('m004')));
  assert.deepEqual(plan.frame(plan.steps.length).pieces,[piece]);
  assert.deepEqual(plan.frame(plan.steps.length).outlines,[]);
  assert.deepEqual(replaySteps([piece],[{id:'m016'}],[]).frame(1).pieces,[piece]);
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

test('replay orders submillisecond placements before the matching removal', () => {
  const history = [
    {...item, item_id:'m005', accepted_at:'2026-01-01T00:00:00.000200Z',removed_at:null},
    {...item, accepted_at:'2026-01-01T00:00:00.000100Z',removed_at:'2026-01-01T00:00:00.000300Z'},
  ];
  const plan = replaySteps([], [{id:'m004'},{id:'m005'}],history);
  assert.deepEqual(plan.steps.slice(0,3).map(e=>e.id),['m004','m005','m004']);
  assert.deepEqual(plan.frame(2).outlines,['m004','m005']);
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
