const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {filterCatalog}=require('../src/lib/catalog-filter.ts');
const base={titleEn:'',titleFa:'کاتان',categories:['خانوادگی'],mechanisms:['Drafting'],vendorId:'v1',priceToman:100000,inStock:true,installmentSupported:true,minPlayers:2,maxPlayers:4,minPlaytime:30,rating:8,yearPublished:2020,bggRank:10};
const games=[{...base,id:'a'},{...base,id:'b',priceToman:200000,inStock:false,vendorId:'v2',yearPublished:2024,bggRank:1}];
const find=q=>filterCatalog(games,new URLSearchParams(q)).map(g=>g.id);
assert.deepEqual(find('q=كاتان'),['b','a']);assert.deepEqual(find('available=1'),['a']);assert.deepEqual(find('max=۱۵۰۰۰۰'),['a']);assert.deepEqual(find('min=۱۵۰۰۰۰'),['b']);assert.deepEqual(find('players=5'),[]);assert.deepEqual(find('publisher=v1'),['a']);assert.deepEqual(find('mechanism=Unknown'),[]);assert.deepEqual(find('sort=priceAsc'),['a','b']);assert.deepEqual(find('sort=newest'),['b','a']);assert.deepEqual(find('category=خانوادگی&players=4&minutes=30'),['b','a']);assert.deepEqual(find('minutes=15'),[]);assert.deepEqual(find('q=ناشناخته'),[]);
console.log('PASS: 12 catalog filter assertions, Persian numbers and Arabic text normalization, combinations and sort.');
