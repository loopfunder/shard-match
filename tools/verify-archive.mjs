import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.argv[2] || 'http://localhost:8080/';
const source = JSON.parse(readFileSync(new URL('../assemblies/index.json',import.meta.url)));
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
try {
  for (const width of [375,1440]) {
    const page = await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    let visible = structuredClone(source), live = [], events = [], offline = false, timelineReads = 0;
    const specimen = source.pieces.find(p => source.briefs.some(b => b.item_id === p.id));
    const brief = source.briefs.find(b => b.item_id === specimen.id);
    const first = source.slots[0];
    const history = {project:'shard-match',items:[
      {item_id:first.item_id,title:first.title,accepted_at:'2025-01-01',removed_at:'2025-01-02'},
      {item_id:specimen.id,title:specimen.title,accepted_at:'2025-01-03',removed_at:null}]};
    const date = new Date().toISOString();
    await page.route('**/assemblies/index.json',r => r.fulfill({json:visible}));
    await page.route('https://loopfunder.com/**',r => {
      const url = new URL(r.request().url());
      if (url.pathname === '/js/world-presence.js') return r.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},
        body:`export function join(project,opts){ window.testJoined=project; opts.onChange({count:2,visitors:[{x:1,y:1,slot:'${first.item_id}',handle:'~visitor'}]});return {move(p){window.testMove=p},leave(){window.testLeft=true}} }`});
      assert.equal(r.request().method(),'GET'); assert.equal(url.searchParams.get('project'),'shard-match');
      if (offline) return r.abort();
      if (url.searchParams.get('action') === 'timeline') { timelineReads++; return r.fulfill({json:history,headers:{'Access-Control-Allow-Origin':'*'}}); }
      const since = Number(url.searchParams.get('since') || 0);
      return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{live,events:events.filter(e => e.seq>since),cursor:String(events.at(-1)?.seq ?? 0)}});
    });
    await page.clock.install();
    await page.goto(base);
    const plate = page.locator('details[data-plate="'+first.item_id+'"]');
    await plate.locator('summary').click();
    assert.equal(await plate.locator('a.btn').getAttribute('href'),'https://loopfunder.com/help-build/shard-match?claim='+first.item_id);
    assert.equal(await page.locator('.plate-card').count(),source.pieces.length);
    await page.locator('#visitors').click();
    await page.waitForFunction(() => window.testJoined==='shard-match');
    await plate.locator('summary').focus();
    await page.waitForFunction(() => Boolean(window.testMove?.slot));
    assert.equal(await plate.locator('.visitor-marker').count(),1);
    await page.locator('#visitors').click();
    assert.equal(await page.locator('.visitor-marker').count(),0);
    const tick = async () => { await page.clock.fastForward(15010); await new Promise(r=>setTimeout(r,100)); };
    for (const state of ['claimed','submitted','checked','agreeing']) {
      live = [{item_id:first.item_id,state,handle:'~restorer',since:date}]; await tick();
      await page.waitForFunction(() => document.querySelector('#activity-list').textContent.includes('~restorer'));
      assert.match(await plate.locator('.slot-state').textContent(),state==='claimed'?/Claimed/:/Being checked/);
      assert.equal(await plate.locator('a.btn').count(),0);
      assert.equal(await plate.getAttribute('open'),'');
    }
    live=[]; events.push({kind:'released',seq:1,item_id:first.item_id,at:date}); await tick();
    await plate.locator('a.btn').waitFor();
    // The desk can withdraw before Pages. The brief keeps the exact claim available.
    events.push({kind:'removed',seq:2,item_id:specimen.id,at:date}); await tick();
    assert.equal(await page.locator('.plate-card[data-plate="'+specimen.id+'"]').count(),0);
    const reopened=page.locator('details[data-plate="'+specimen.id+'"]');
    await reopened.locator('summary').click();
    assert.match(await reopened.locator('a.btn').getAttribute('href'),new RegExp('claim='+specimen.id+'$'));
    await reopened.locator('img').evaluate(img => img.decode());
    visible={...source,pieces:source.pieces.filter(p=>p.id!==specimen.id),slots:[...source.slots,brief]};
    await tick();
    events.push({kind:'accepted',seq:3,item_id:specimen.id,handle:specimen.author,at:date}); await tick();
    assert.equal(await reopened.locator('a.btn').count(),0);
    assert.equal(await page.locator('.plate-card[data-plate="'+specimen.id+'"]').count(),0);
    visible=source; await tick();
    await page.locator('.plate-card[data-plate="'+specimen.id+'"]').waitFor();
    assert.match(await page.locator('#activity-list').textContent(),new RegExp(specimen.author));
    await page.locator('#replay-link').click();
    await page.waitForFunction(() => !document.querySelector('#scrubber').disabled);
    assert.equal(await page.locator('.plate-card').count(),0);
    assert.equal(await page.locator('.hero').isVisible(),false);
    const seek = n => page.locator('#scrubber').evaluate((e,n)=>{e.value=String(n);e.dispatchEvent(new Event('input'));},n);
    const end = Number(await page.locator('#scrubber').getAttribute('max'));
    let old = false;
    for(let step=1; step<=end; step++) { await seek(step); old ||= await page.locator('[data-outline]').count()>0; }
    assert.ok(old); assert.equal(await page.locator('.plate-card').count(),source.pieces.length);
    await page.locator('#speed').selectOption('4');
    await page.locator('#play').click();
    await page.clock.runFor(60);
    await page.locator('#play').click();
    await page.locator('#back-live').click();
    assert.ok(await page.locator('.hero').isVisible());
    assert.equal(timelineReads,1);
    await page.locator('.hero .btn.primary').click();
    await page.locator('#seam-select').selectOption('0');
    assert.match(await page.locator('#measurement').textContent(),/mm/);
    await page.locator('.spread').click();
    await page.getByRole('link',{name:'← Plate cabinet'}).click();
    await page.locator('#replay-link').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    offline=true; await page.goto(base+'?replay=1');
    await page.waitForFunction(() => !document.querySelector('#scrubber').disabled);
    assert.match(await page.locator('#replay-source').textContent(),/Published order/);
    await seek(Number(await page.locator('#scrubber').getAttribute('max')));
    assert.equal(await page.locator('.plate-card').count(),source.pieces.length);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width+'px · exact claim, four activity states, remote withdrawal and local arrival, full and offline replay, visitors, restoration microscope, no overflow');
  }
} finally { await browser.close(); }
