'use strict';
// Local metadata only. Never read env files, uploads, exports or runtime data.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const posix = path.posix;
const [mode = 'map', ...args] = process.argv.slice(2);
const local = path.resolve(__dirname, '..');
const peer = require('../package.json').name==='onito'?'onito-tools':'onito';
const root = mode==='peer-sync' ? path.resolve(local,'..',peer) : local;
const aiDir = path.join(root,'.ai');
const name = JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).name;
if(mode==='peer-sync' && (peer!==name || !fs.existsSync(path.join(aiDir,'index.cjs'))))throw Error('Missing sibling setup');
const tools = name === 'onito-tools';
const topics = {
  authentication: 'auth login profile account user roles rbac ورود حساب',
  catalog: 'catalog products product inventory categories publishers publisher shop search discovery محصول کالا ناشر جستجو',
  orders: 'order orders cart checkout shipping shipment customers سفارش سبد ارسال',
  payments: 'payment payments installment installments digipay torob settlements cashback پرداخت اقساط',
  community: 'community creator creators comment comments following studio channel content moderation سازنده جامعه استودیو نظر',
  games: 'games game edition editions ratings reviews bgg gamecard gamecard بازی نسخه امتیازدهی',
  shelf: 'shelf saved collector bookmark savebutton شلف کلکسیون ذخیره',
  tables: 'tables table room rooms session sessions scores scoring timer dice coin random workbench tools میز تاس تایمر امتیازشمار ابزار',
  music: 'music audio tracks playlist player موسیقی صدا',
  rewards: 'rewards reward medals campaigns coupons discounts جایزه جوایز مدال تخفیف',
  journal: 'journal articles article blog seo sitemap مجله مقاله',
  interface: 'layout globals interaction theme shell navigation homepage home mobile styles ظاهر خانه موبایل رنگ منو',
};
const labels = Object.entries(topics).map(([k, words]) => [k, words.split(' ')]);
const keywords = { شلف:'shelf', کلکسیون:'shelf', تاس:'dice', تایمر:'timer', بازی:'game', میز:'table',
  امتیازشمار:'scores', موسیقی:'music', پرداخت:'payment', سفارش:'order', ناشر:'publisher', محصول:'product',
  ورود:'auth', حساب:'account', سازنده:'creator', نظر:'comment', جامعه:'community', جوایز:'reward',
  نسخه:'edition', مقاله:'article', مجله:'journal', جستجو:'search', خانه:'home', سکه:'coin', تخفیف:'coupon' };
const roots = ['app','apps','src','packages','tests','scripts','docs','integrations','prisma','pages','components','lib','styles','test','docker'];
const ignored = new Set(['node_modules','dist','build','coverage','out','tmp','output','vendor','generated']);
const ext = /\.(?:[cm]?[tj]sx?|css|scss|prisma|sql|md)$/i;
const cacheFile = path.join(aiDir,'graph/cache.json');
const read = f => fs.readFileSync(f,'utf8');
const json = x => JSON.stringify(x);
const version = require('node:crypto').createHash('sha256').update(read(__filename)).digest('hex');
const unique = a => [...new Set(a)];
const words = s => s.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);
const norm = s => s.toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک');
function write(rel, data) {
  const f = path.join(aiDir, rel);
  if (fs.existsSync(f) && read(f) === data) return;
  fs.mkdirSync(path.dirname(f),{recursive:true});
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, f);
}
function list(dir='', out=[]) {
  for (const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})) {
    if (e.isSymbolicLink() || e.name.startsWith('.') || ignored.has(e.name)) continue;
    const f = posix.join(dir,e.name);
    if (f==='apps/backend/uploads' || /^integrations\/(?!onito-community\/)[^/]+\/(files|[^/]*\.prisma)$/.test(f)) continue;
    if (e.isDirectory()) {
      if (dir || roots.includes(e.name)) list(f,out);
    } else if (e.isFile() && (ext.test(f) || /(^|\/)(package|tsconfig)\.json$/.test(f))
        && !/next-env\.d\.ts$|\.min\.|(^|\/)(CLAUDE|AGENTS)\.md$/.test(f)) {
      const st = fs.statSync(path.join(root,f));
      out.push([f,[st.size,st.mtimeMs,st.ctimeMs].join(':')]);
    }
  }
  return out.sort(([a],[b])=>a.localeCompare(b,'en'));
}
const mirror = 'integrations/onito-community/files/';
function parse(f) {
  const text = read(path.join(root,f));
  const result = { imports:[], symbols:[], routes:[], models:[], calls:[] };
  const page = f.match(/^((?:apps\/[^/]+\/)?(?:src\/)?)app\/((?:.*\/)?)?(page|route)\.[jt]sx?$/);
  if (page) {
    const prefix = f.startsWith('apps/community/') ? '/community' : tools && !page[1] ? '/tools' : '';
    const route = (page[2]||'').split('/').filter(p=>p && !/^(\(|@)/.test(p)).join('/');
    result.routes.push([page[1] || '.',page[3], (prefix+'/'+route).replace(/\/$/,'') || '/',1]);
  }
  if (f.endsWith('.prisma')) {
    for (const m of text.matchAll(/^model\s+(\w+)\s*\{([^}]+)\}/gm)) {
      result.models.push([m[1],m[2].match(/@@map\("([^"]+)"\)/)?.[1] || m[1],
        text.slice(0,m.index).split('\n').length, [...m[2].matchAll(/^\s*\w+\s+([A-Z]\w*)/gm)].map(x=>x[1])]);
    }
  }
  if (/\.s?css$/.test(f)) result.imports = [...text.matchAll(/@import\s+['"]([^'"]+)/g)].map(m=>m[1]);
  if (!/\.[cm]?[tj]sx?$/.test(f)) return result;
  const ts = require('typescript');
  const source = ts.createSourceFile(f,text,ts.ScriptTarget.Latest,false);
  const line = n => source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;
  const decorators = n => (ts.getDecorators(n)||[]).map(d=>d.expression).filter(ts.isCallExpression);
  const value = n => n.arguments[0]?.text || '';
  function visit(n) {
    if ((ts.isImportDeclaration(n)||ts.isExportDeclaration(n)) && n.moduleSpecifier)
      result.imports.push(n.moduleSpecifier.text);
    if (ts.isCallExpression(n) && (n.expression.kind===ts.SyntaxKind.ImportKeyword || n.expression.text==='require') && value(n))
      result.imports.push(value(n));
    if (ts.isClassDeclaration(n)) {
      const base = decorators(n).find(d=>d.expression.text==='Controller');
      if (base) for (const member of n.members) {
        for (const d of decorators(member)) {
          const method = d.expression.text;
          if (/^(Get|Post|Patch|Put|Delete|Head|Options|All)$/.test(method))
            result.routes.push(['backend',method.toUpperCase(),posix.join('/api',value(base),value(d)).replace(/\/$/,''),line(member)]);
        }
      }
    }
    if ((ts.isFunctionDeclaration(n)||ts.isClassDeclaration(n)||ts.isMethodDeclaration(n)||
         ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n)||
         (ts.isVariableDeclaration(n) && n.initializer && (ts.isArrowFunction(n.initializer)||ts.isFunctionExpression(n.initializer))))
         && n.name?.text) result.symbols.push([n.name.text,line(n)]);
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      const match = n.text.match(/^(?:\/api\/v1\/|\/?v1\/)?((?:community|tools|music|catalog|reviews|rewards|auth)\/[a-zA-Z0-9_/-]+)/);
      if (match) result.calls.push('/api/v1/'+match[1]);
    }
    ts.forEachChild(n,visit);
  }
  visit(source);
  result.calls = unique(result.calls);
  return result;
}
function resolve(f,s,files) {
  const prefix = f.startsWith(mirror) ? mirror : '';
  const app = f.match(/^apps\/[^/]+\//)?.[0];
  let p;
  if (s.startsWith('.')) p = posix.join(posix.dirname(f),s);
  else if (s.startsWith('@/')) p = (app ? app+'src/' : tools ? 'src/' : '')+s.slice(2);
  else if (s.startsWith('@onito/')) {
    const [,pkg,...sub] = s.split('/');
    p = prefix+'packages/'+pkg+'/src/'+(sub.join('/')||'index');
  } else return;
  if (files.has(p)) return p;
  p = p.replace(/\.js$/,'');
  for (const suffix of ['.ts','.tsx','.js','.jsx','.mjs','.mts','.cjs','.css','/index.ts','/index.tsx','/index.js'])
    if (files.has(p+suffix)) return p+suffix;
}
function refresh(force=false) {
  let prev;
  try { prev = JSON.parse(read(cacheFile)); } catch {}
  const entries = list();
  const valid = !force && prev?.version===version;
  const records = {};
  let changed = 0;
  for (const [f,stamp] of entries) {
    const old = valid && prev.records[f];
    if (old?.stamp===stamp) records[f]=old;
    else { records[f]={stamp,...parse(f)}; changed++; }
  }
  const files = Object.keys(records);
  if (valid && !changed && files.length===Object.keys(prev.records).length &&
      prev.outputs.every(p=>fs.existsSync(path.join(aiDir,p)))) return records;
  const set = new Set(files);
  const edges = {}, routes = [], models = [], modules = {};
  const out = (p,data) => { outputs.push(p); write(p,data); };
  const outputs = [];
  for (const [f,r] of Object.entries(records)) {
    edges[f]=unique(r.imports.map(s=>resolve(f,s,set)).filter(Boolean));
    for (const [app,method,url,line] of r.routes) routes.push({app,method,url,file:f,line});
    for (const [model,table,line,types] of r.models) models.push({model,table,line,file:f,types});
    const tokens = new Set(words([f,...r.symbols.map(x=>x[0])].join(' ')));
    r.topics = labels.filter(([,terms])=>terms.some(t=>tokens.has(t))).map(([k])=>k);
    if (!r.topics.length) r.topics.push('other');
    for (const m of r.topics) (modules[m]??=[]).push(f);
  }
  const names = new Set(models.map(m=>m.model));
  for (const m of models) m.types=unique(m.types.filter(t=>names.has(t)));
  out('graph/dependencies.json',json(edges));
  out('graph/routes.json',json(routes));
  out('graph/models.json',json(models));
  out('graph/symbols.json',json(Object.fromEntries(files.filter(f=>records[f].symbols.length).map(f=>[f,records[f].symbols]))));
  const md = lines=>lines.join('\n')+'\n';
  out('API_MAP.md',md(['# Routes by application (static paths)',...routes.map(x=>x.app+' '+x.method+' '+x.url+' '+x.file+':'+x.line)]));
  out('DATABASE.md',md(['# Models / tables / relations',...models.map(x=>x.model+' / '+x.table+' → '+x.types.join(', ')+' '+x.file+':'+x.line)]));
  const summary=[];
  const links=[];
  for(const [f,r] of Object.entries(records)){
    if(f.startsWith('integrations/'))continue;
    for(const call of r.calls)links.push([f,call]);
  }
  out('graph/calls.json',json(links));
  const contracts=routes.filter(r=>r.app==='backend');
  const bridges=links.flatMap(([caller,url])=>contracts.filter(r=>r.url===url)
    .map(r=>({caller,url,method:r.method,controller:r.file,line:r.line})));
  out('graph/contracts.json',json(bridges));
  out('CHANGES.md',md(['# Last local refresh (paths only)',...files.filter(f=>!prev?.records?.[f]).map(f=>'+ '+f),
    ...Object.keys(prev?.records||{}).filter(f=>!set.has(f)).map(f=>'- '+f),
    ...files.filter(f=>prev?.records?.[f] && prev.records[f].stamp!==records[f].stamp).map(f=>'~ '+f)]));
  for (const m of [...Object.keys(topics),'other']) {
    const paths = modules[m]||[];
    summary.push(m+' '+paths.length);
    out('modules/'+m+'.md',md(['# '+m+' in '+name,'Generated from path and symbol matches. Search before opening.',...paths.map(f=>f+' '+records[f].symbols.slice(0,5).map(([n,l])=>n+':'+l).join(' '))]));
  }
  out('PROJECT_MAP.md',md(['# '+name+' | '+files.length+' files, '+routes.length+' routes, '+models.length+' models',
    tools?'app → src/components → src/lib. apps/community is the panel. integrations/onito-community/files is staging. Live API → ../onito/apps/backend.':
      'app + src = shop. apps/backend/src = Nest API. apps/backend/prisma = DB. apps/*-panel = admin/publisher. packages = shared. Tools UI → ../onito-tools.',
    'node .ai/index.cjs find <topic or path> [--both] [--limit=6]','node .ai/index.cjs file <path> | api <keyword> | db <model> | tests <topic>',
    'Modules (overlap): '+summary.join(', '),'Use graph JSON only through queries. ARCHITECTURE.md and DEVELOPMENT.md cover conventions.']));
  write('graph/cache.json',json({version,records,outputs}));
  if (mode==='map'||mode==='watch') console.log(name+': '+changed+' parsed / '+files.length+' files, '+routes.length+' routes, '+models.length+' models');
  return records;
}
function query(data, project, term, limit) {
  const tokens = words(term);
  const related = labels.filter(([k,v])=>k===term||tokens.some(t=>v.includes(t))).map(([k])=>k);
  const rank = (f,extra='')=>{
    const file = norm(f);
    const base = posix.basename(file);
    const text = norm(extra);
    const tag = data[f]?.topics.some(k=>related.includes(k)) ? 5 : 0;
    const synonyms = related.flatMap(k=>topics[k].split(' '));
    const semantic = synonyms.some(t=>words(base).includes(t)) ? 5 :
      synonyms.some(t=>words(text).includes(t)) ? 3 : 0;
    const match = tokens.reduce((n,t)=>n+(base.includes(t)?12:file.includes(t)?8:text.includes(t)?6:0),0);
    if (!match && !tag && !semantic) return 0;
    return match+tag+semantic+(file===term?100:file.includes(term)?12:0)+(text.includes(term)?9:0)
      +(/^(page|route)\./.test(base)?4:0) - (f.startsWith(mirror)?4:0);
  };
  const rows = [];
  if(mode==='api'||mode==='db') {
    for(const [f,r] of Object.entries(data)) {
      if(mode==='api'&&!f.startsWith('integrations/')) {
        for(const call of r.calls)if(norm(call).includes(term))rows.push([f.startsWith('tests/')?18:48,'caller '+call+' '+f]);
      }
      for(const row of mode==='api'?r.routes:r.models) {
        const [a,b,c,d]=row;
        const label=mode==='api'?a+' '+b+' '+c:a+' / '+b;
        const score=rank(f,label)+(mode==='api' && a==='backend' && !f.startsWith(mirror)?3:0);
        if(!norm(label).includes(term) && !tokens.some(t=>norm(label).includes(t)) && !related.some(k=>topics[k].split(' ').some(t=>words(label).includes(t))))continue;
        if(score) rows.push([score+(norm(label).includes(term)?30:0),label+' '+f+':'+(mode==='api'?d:c)]);
      }
    }
  } else if(mode==='file') {
    const f=Object.keys(data).find(x=>norm(x)===term);
    if(!f)return [];
    const edges=JSON.parse(read(path.join(project,'.ai/graph/dependencies.json')));
    const reverse=Object.keys(edges).filter(k=>edges[k].includes(f));
    return [[100,f],[99,'defines '+data[f].symbols.slice(0,12).map(s=>s.join(':')).join(', ')],
      [98,'imports '+edges[f].slice(0,limit).join(', ')],[97,'used by '+reverse.slice(0,limit).join(', ')],
      [96,'API hints '+data[f].calls.slice(0,limit).join(', ')]].filter(x=>!x[1].endsWith(' '));
  } else {
    for(const [f,r] of Object.entries(data)) {
      const test=/(^|\/)(tests?\/|test[-.]|[^/]*\.(spec|test)\.)/.test(f);
      if(mode==='tests'&&!test)continue;
      const symbol=r.symbols.find(s=>norm(s[0]).includes(term));
      const score=rank(f,[...r.symbols.map(x=>x[0]),...r.calls,...r.routes.map(x=>x[2])].join(' '));
      if(score>0)rows.push([score-(test&&mode!=='tests'?4:0),f+(symbol?' → '+symbol.join(':'):r.symbols.length?' → '+r.symbols[0].join(':'):'')]);
    }
  }
  return rows.sort((a,b)=>b[0]-a[0]||a[1].length-b[1].length).slice(0,limit);
}
function install() {
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  if(git('config','--default','','--get','core.hooksPath')) throw Error('Custom hooksPath configured. Keep current hooks and run node .ai/index.cjs sync from them.');
  const folder=path.resolve(root,git('rev-parse','--git-path','hooks'));
  fs.mkdirSync(folder,{recursive:true});
  for(const event of ['post-merge','post-checkout','post-commit','post-rewrite']) {
    const file=path.join(folder,event);
    const script='#!/bin/sh\n# onito local map\n[ ! -f .ai/index.cjs ] || node .ai/index.cjs sync || echo "Refresh AI map with npm run ai:map" >&2\nexit 0\n';
    if(fs.existsSync(file)) {
      if(read(file)!==script) console.warn('Preserved existing '+event);
    } else fs.writeFileSync(file,script,{flag:'wx',mode:0o755});
  }
}
function watch() {
  let timer;
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{
    try { refresh(); } catch(e) { console.error(e.message); }
  },800);};
  fs.watch(root,{recursive:true},(_,file)=>{
    if(!file)return schedule();
    const parts=file.split(/[\\/]/);
    if(parts.some(p=>p.startsWith('.')||ignored.has(p))||parts.length>1&&!roots.includes(parts[0]))return;
    if(ext.test(file)||file.endsWith('package.json')||file.endsWith('tsconfig.json')||!parts.at(-1).includes('.'))schedule();
  });
  setInterval(schedule,60000).unref();
  console.log('Watching '+name);
}
function main() {
  if(mode==='install')install();
  const data=refresh(args.includes('--full'));
  if(mode==='peer-sync')return;
  if(mode==='watch')return watch();
  if(['install','sync','map'].includes(mode)) {
    if(mode!=='sync')console.log('Ready: .ai/PROJECT_MAP.md');
    return;
  }
  if(!['find','tests','api','db','file'].includes(mode))throw Error('Use find, api, db, tests, file, map, watch or install');
  const raw=norm(args.filter(a=>!a.startsWith('--')).join(' ').replaceAll('\\','/').replace(/^\.\//,''));
  const models = { میز:'gameroom', شلف:'toolsrecord', کلکسیون:'toolsrecord', نظر:'communitygamecomment',
    بازی:'communitydocument', نسخه:'communityedition', سازنده:'communitycreator' };
  const term=mode==='file'?raw:raw.split(/\s+/).map(w=>mode==='db' && Object.hasOwn(models,w)
    ? models[w] : Object.hasOwn(keywords,w)?keywords[w]:w).join(' ');
  if(!term)throw Error('Supply a topic, symbol, route or path');
  const limit=Math.min(20,Math.max(1,parseInt(args.find(a=>a.startsWith('--limit='))?.slice(8))||6));
  const results=query(data,root,term,limit).map(([score,row])=>[score,name,row]);
  if(args.includes('--both')){
    const sibling=path.resolve(root,'..',peer);
    const cache=path.join(sibling,'.ai/graph/cache.json');
    const siblingScript=path.join(sibling,'.ai/index.cjs');
    if(fs.existsSync(siblingScript) && read(siblingScript)===read(__filename)){
      try { execFileSync(process.execPath,[__filename,'peer-sync'],{stdio:'pipe',timeout:20000}); }
      catch {console.warn('Sibling refresh failed. Check cached matches against source.');}
    }
    if(fs.existsSync(cache)){
      const other=JSON.parse(read(cache)).records;
      const rows=query(other,sibling,term,limit);
      results.push(...rows.map(([score,row])=>[score,path.basename(sibling),row]));
      // Suppress transport duplicates when the live backend is in the result.
      for(let i=results.length-1;i>=0;i--){
        const row=results[i][2];
        if(row.includes(mirror) && results.some(([,repo,line])=>repo==='onito' &&
          line.split(':')[0].endsWith(row.split(mirror)[1].split(':')[0])))results.splice(i,1);
      }
      results.sort((a,b)=>b[0]-a[0]);
      if(limit>1 && rows.length && results.some(r=>r[1]===name)) {
        const top=results[0][1];
        const second=results.findIndex(r=>r[1]!==top);
        if(second>=limit)results.splice(limit-1,0,...results.splice(second,1));
      }
    } else console.warn('Sibling map missing; run ai:map there.');
  }
  let remaining=1800;
  for(const [,project,row] of results.slice(0,limit)){
    const line=(args.includes('--both')?project+' | ':'')+row;
    if(remaining<=0)break;
    console.log(line.slice(0,remaining));
    remaining-=line.length+1;
  }
  if(!results.length)console.log('No matches. Try a shorter keyword or targeted rg.');
}
main();
