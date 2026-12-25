import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { launchBrowser } from "./browser-engine.mjs";
const base = new URL('../plugins/tmdb/', import.meta.url).pathname;
const {default:slot,routes}=await import(pathToFileURL(base+'index.js'));
slot.configure({apiKey:'fixture'});
await slot.init({template:'<div class="tmdb-result">{{content}}</div>',apiBase:'/api/plugin/store-tmdb',readFile:f=>readFile(base+f,'utf8'),fetch:async address=>{
 const u=new URL(address); const p=u.pathname;
 if (/\/person\/1$/.test(p))return Response.json({id:1,name:'Beispiel Schauspieler',known_for_department:'Acting',birthday:'1980-01-01',biography:'Eine Biografie.'});
 if(p.endsWith('/combined_credits'))return Response.json({cast:[{id:10,media_type:'movie',title:'Beispielfilm',release_date:'2024-01-01'},{id:20,media_type:'tv',name:'Beispielserie'}]});
 if (/\/movie\/10$/.test(p))return Response.json({id:10,title:'Beispielfilm',overview:'Ein Film.',runtime:150,release_date:'2024-01-01'});
 if (/\/tv\/20$/.test(p))return Response.json({id:20,name:'Beispielserie',overview:'Eine Serie.',seasons:[]});
 if(p.endsWith('/credits'))return Response.json({cast:[{id:1,name:'Beispiel Schauspieler'}],crew:[]});
 return Response.json({results:[],profiles:[],posters:[],backdrops:[]});
}});
async function panel(type,id){const r=await routes.find(r=>r.path===type).handler(new Request(`https://local.test/api/plugin/store-tmdb/${type}?id=${id}&lang=de-DE`));return await r.json();}
const initial=await panel('movie',10);
const browser=await launchBrowser();
try {
const page=await browser.newPage({viewport:{width:1200,height:900}});
let failures=false, calls=0;
await page.route('https://local.test/**',async route=>{
 const u=new URL(route.request().url());
 if(u.pathname==='/'){return route.fulfill({contentType:'text/html',body:`<html lang="de-DE"><style>:root{--bg:#fff;--bg-light:#f6f6f6;--text-primary:#222;--text-secondary:#555;--border:#ddd;--text-link:#1a73e8}body{margin:20px}${await readFile(base+'style.css','utf8')}</style><div class="tmdb-result">${initial.html}</div></html>`});}
 if(!["movie","tv","person"].includes(u.pathname.split("/").at(-1)))return route.fulfill({status:204,body:""});
 assert.equal(u.searchParams.get("lang"), "de-DE");
 calls++;
 await new Promise(r=>setTimeout(r,80));
 if(failures)return route.fulfill({status:503,body:'offline'});
 const data=await panel(u.pathname.split('/').at(-1),u.searchParams.get('id'));
 return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
await page.goto('https://local.test/');
await page.addScriptTag({content:(await readFile(base+'card.js','utf8')).replaceAll('__PLUGIN_ID__',JSON.stringify('store-tmdb'))});
await page.locator('[data-tmdb-nav="person"]').focus();await page.keyboard.press('Enter');
await page.waitForSelector('.tmdb-panel--person');
await page.getByRole('tab',{name:'Film & Fernsehen'}).click();
await page.locator('[data-tmdb-nav="movie"]').focus();
await page.keyboard.press('Space');
await page.waitForSelector('.tmdb-panel:not(.tmdb-panel--person)');
await page.locator('[data-tmdb-back]').click();
await page.waitForSelector('.tmdb-panel--person');
const before=calls;
// A film that was opened before comes back without another request.
await page.locator('[data-tmdb-nav="movie"]').dblclick();
await page.waitForSelector('.tmdb-panel:not(.tmdb-panel--person)');assert.equal(calls,before);
await page.locator('[data-tmdb-back]').click();await page.waitForSelector('.tmdb-panel--person');
assert.ok(await page.locator('[data-tmdb-nav="tv"]').isVisible());
failures=true;await page.locator('[data-tmdb-nav="tv"]').click();await page.waitForSelector('.tmdb-navigation-error');
assert.equal(await page.locator('.tmdb-panel--person').count(),1);
assert.match(await page.locator('.tmdb-navigation-error').textContent(),/erneut versuchen/i);
failures=false;const failed=calls;
await page.locator('.tmdb-navigation-error button').evaluate(el=>{el.click();el.click();});
await page.waitForSelector('.tmdb-panel--tv');assert.equal(calls,failed+1);
await page.locator('[data-tmdb-back]').click();await page.waitForSelector('.tmdb-panel--person');
await page.locator('[data-tmdb-back]').click();assert.equal(await page.locator('[data-tmdb-back]').count(),0);
await page.setViewportSize({width:390,height:844});
await page.locator('[data-tmdb-nav="person"]').click();await page.waitForSelector('.tmdb-panel--person');
await page.getByRole('tab',{name:'Film & Fernsehen'}).click();
await page.screenshot({path:'/tmp/tmdb-mobile-films.png',fullPage:true});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
// The short card's scores are one clipped line: a pill showing its focus ring has
// to stay whole, and a second line has to stay hidden. Hover may only change
// colours, because a score hops inside a pill that moves.
const pills=['tmdb','imdb','rt','jellyfin','seerr'].map(k=>`<a href="#${k}" class="tmdb-rating-item tmdb-rating-item--link tmdb-rating-item--${k}"><span class="tmdb-rating-score">8.4</span></a>`).join('');
const spot=()=>page.evaluate(()=>['.tmdb-rating-item','.tmdb-rating-score'].map(s=>{const {x,y}=document.querySelector(s).getBoundingClientRect();return [x,y];}));
await page.setContent(`<style>${await readFile(base+'style.css','utf8')} .tmdb-rating-item{transition:none!important}</style><div class="tmdb-result"><div class="tmdb-panel" style="width:150px"><div class="tmdb-short"><div class="tmdb-short-copy"><div class="tmdb-ratings">${pills}</div><p class="tmdb-short-plot">Text</p></div></div></div></div>`);
const room=()=>page.evaluate(()=>{
 const row=document.querySelector('.tmdb-ratings'),r=row.getBoundingClientRect(),all=[...row.children],top=all[0].offsetTop;
 const lit=all.find(el=>el.matches(':hover,:focus')),b=lit.getBoundingClientRect(),cs=getComputedStyle(lit);
 const ring=lit.matches(':focus')?parseFloat(cs.outlineWidth)+parseFloat(cs.outlineOffset):0;
 return {cut:Math.max(r.top-(b.top-ring),b.bottom+ring-r.bottom,r.left-(b.left-ring)),second:all.filter(el=>el.offsetTop>top).map(el=>el.getBoundingClientRect().top-r.bottom),plot:document.querySelector('.tmdb-short-plot').getBoundingClientRect().top-all[0].offsetHeight-r.top-parseFloat(getComputedStyle(row).paddingTop)};
});
const still=await spot();
for(const act of ['hover','focus']){
 if(act==='focus'){await page.mouse.move(0,600);await page.keyboard.press('Tab');await page.locator('.tmdb-rating-item').first().focus();} // Safari's Tab skips links
 else await page.locator('.tmdb-rating-item').first().hover();
 assert.deepEqual(await spot(),still,`${act}: the score pill moves`);
 const {cut,second,plot}=await room();
 assert.ok(cut<=0,`${act}: ${cut}px of the score pill is cut off`);
 assert.ok(second.length&&second.every(gap=>gap>=0),`${act}: the second line of scores shows`);
 assert.equal(Math.round(plot),8,`${act}: the text keeps its distance`);
 if(process.env.TMDB_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.TMDB_SCREENSHOT_DIR}/pills-${act}.png`,clip:{x:0,y:0,width:260,height:100}});
}
// Episode rows keep the same space around the picture and the text at every
// width, whatever shape the still has and whether or not there is a description.
const stillSvg=(w,h)=>`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`)}`;
const episode=(title,still,plot)=>`<div class="tmdb-episode"><div class="tmdb-episode-flow"><a href="#e" class="tmdb-episode-thumb tmdb-episode-thumb--link">${still?`<img alt="" class="tmdb-episode-still" src="${still}">`:''}</a><div class="tmdb-episode-copy"><a href="#e" class="tmdb-episode-head"><div class="tmdb-episode-header"><span class="tmdb-episode-num">E1</span><span class="tmdb-episode-title">${title}</span></div><div class="tmdb-episode-meta">Oct 2, 2001 · 23min</div></a>${plot?`<p class="tmdb-episode-overview">${plot}</p>`:''}</div></div></div>`;
const plot='Each intern looks after patients with various illnesses, and one of them will not get better. '.repeat(3);
const list=[episode('Pilot',stillSvg(300,169),plot),episode('Tall still',stillSvg(200,600),plot),episode('A long episode title that needs more than one line of the row',stillSvg(300,169),plot),episode('No still','',plot),episode('No description',stillSvg(300,169),'')].join('');
await page.setContent(`<style>*{box-sizing:border-box}${await readFile(base+'style.css','utf8')}</style>${[264,338,720].map(w=>`<div style="width:${w}px"><div class="tmdb-result"><div class="tmdb-tv-rail"><div class="tmdb-episodes"><div class="tmdb-episodes-list" style="max-height:none">${list}</div></div></div></div></div>`).join('')}`);
const rows=await page.evaluate(()=>[...document.querySelectorAll('.tmdb-episodes-list')].map(l=>[...l.children].map(row=>{
 const r=row.getBoundingClientRect(),t=row.querySelector('.tmdb-episode-thumb').getBoundingClientRect(),c=row.querySelector('.tmdb-episode-copy').getBoundingClientRect();
 return {height:r.height,gaps:[t.top-r.top,r.bottom-t.bottom,t.left-r.left,r.right-c.right,c.top-r.top].map(Math.round),below:Math.round(r.bottom-c.bottom),beside:c.left>t.right};
})));
for(const column of rows){
 for(const row of column){assert.deepEqual(row.gaps,[8,8,8,8,8]);assert.ok(row.below>=8&&row.beside,'the text stays inside its row, beside the picture');}
 assert.equal(column[1].height,column[0].height,'a tall still does not stretch its row');
}
assert.deepEqual(errors,[]);
console.log('PASS: keyboard, movie/person/TV, back stack, overlapping clicks, error/retry, mobile width, short scores, episode rows.');

} finally { await browser.close(); }
