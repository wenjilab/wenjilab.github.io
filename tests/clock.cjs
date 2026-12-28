// After python3 build.py, run node tests/clock.cjs in any local timezone.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run,ctx,get,document,window}=makeHarness();
run(readScripts());
const read=ms=>run('homeClock.read('+ms+')');
assert.match(get('app').innerHTML,/id="homeClock"/);
for(const page of ['evalHome','cases']){
 run("goto('"+page+"')");
 assert.doesNotMatch(get('app').innerHTML,/id="homeClock"/);
}
run("goto('home')");
assert.match(get('app').innerHTML,/id="homeClock"/);
// Hong Kong Observatory 2026, local minute. Check the minute boundary of
// every term, including the prior year's winter solstice before Minor Cold.
const almanac=[
 '01-05 16:23 小寒','01-20 09:45 大寒','02-04 04:02 立春','02-18 23:52 雨水',
 '03-05 21:59 惊蛰','03-20 22:46 春分','04-05 02:40 清明','04-20 09:39 谷雨',
 '05-05 19:49 立夏','05-21 08:37 小满','06-05 23:48 芒种','06-21 16:25 夏至',
 '07-07 09:57 小暑','07-23 03:13 大暑','08-07 19:43 立秋','08-23 10:19 处暑',
 '09-07 22:41 白露','09-23 08:05 秋分','10-08 14:29 寒露','10-23 17:38 霜降',
 '11-07 17:52 立冬','11-22 15:23 小雪','12-07 10:53 大雪','12-22 04:50 冬至'
];
let previous='冬至';
for(const row of almanac){
 const [day,minute,term]=row.split(' ');
 const at=Date.parse('2026-'+day+'T'+minute+':00+08:00');
 assert.equal(read(at-1).term,previous);
 assert.equal(read(at).term,term);
 previous=term;
}
assert.equal(read(Date.parse('2026-12-27T16:00:00Z')).date,'2026年12月28日　星期一');
assert.equal(read(Date.parse('2026-12-31T16:00:00Z')).term,'冬至');
assert.equal(read(Date.parse('2027-01-05T14:10:00Z')).term,'小寒');
assert.equal(read(Date.parse('2028-02-29T15:59:59Z')).iso,'2028-02-29T23:59:59+08:00');
assert.equal(read(Date.parse('2036-12-21T07:13:00Z')).term,'冬至');
assert.equal(read(Date.parse('2036-12-31T16:00:00Z')).term,'');
// A paused or restored tab recomputes from wall time. Leaving home stops the timer.
const root=get('homeClock'),time={},date={},season={parentElement:{}};
root.querySelector=selector=>({time,'.beijing-date':date,'.beijing-term':season})[selector];
root.isConnected=true;
let now=Date.parse('2026-12-21T20:49:59.800Z'),tick,delay;
ctx.setTimeout=(fn,ms)=>{tick=fn;delay=ms;return 71};
ctx.clearTimeout=id=>{if(id===71)tick=null};
ctx.wallTime=()=>now;
run('Date.now=wallTime');
const dispatch=(target,name)=>target.on[name].forEach(fn=>fn({}));
dispatch(window,'pageshow');
assert.equal(time.textContent,'04:49:59');
assert.equal(season.textContent,'大雪');
assert.equal(delay,200);
now+=200;
tick();
assert.equal(time.dateTime,'2026-12-22T04:50:00+08:00');
assert.equal(season.textContent,'冬至');
document.hidden=true;
dispatch(document,'visibilitychange');
assert.equal(tick,null);
now=Date.parse('2026-12-31T16:00:00Z');
document.hidden=false;
dispatch(document,'visibilitychange');
assert.equal(time.textContent,'00:00:00');
assert.equal(date.textContent,'2027年1月1日　星期五');
root.isConnected=false;
tick();
assert.equal(tick,null);
console.log('Home clock OK. 24 solar terms, UTC+8, rollover, pause and resume, route scope.');
