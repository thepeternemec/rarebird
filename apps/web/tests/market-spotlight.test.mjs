import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url),contracts=await import('@rarebird/contracts');
function load(path,stubs={}){const {outputText}=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});const m={exports:{}};new Function('require','module','exports',outputText)(n=>stubs[n]??(n.endsWith('.css')?{}:require(n)),m,m.exports);return m.exports;}
const {spotlightFixture}=load('../e2e/spotlight-fixtures.ts');
const {MarketSpotlightPanel}=load('../components/site/market-spotlight.tsx',{'@rarebird/contracts':contracts,'next/link':{default:({children,scroll,...props})=>createElement('a',props,children)},'@/lib/workspace-links':{workspaceAssetHref:id=>'/app/stocks?beat='+id},'./content':{API_BASE:'/api'}});
const now=Date.parse('2026-11-30T15:00:00Z');
test('spotlight renders both signs, exact windows, daily context and partial scope',()=>{const data=spotlightFixture();contracts.MarketSpotlightResponseSchema.parse(data);const html=renderToStaticMarkup(createElement(MarketSpotlightPanel,{data,now}));for(const s of ['Gainers','Losers','+1.50%','-1.25%','5 min','vs prior close: +2.75%','Move without scored reporting','partial','TEST ONLY market'])assert.ok(html.includes(s),s);});
test('expired or failed snapshots cannot retain active mover rows',()=>{for(const props of [{now:now+60001},{now,failed:true}]){const html=renderToStaticMarkup(createElement(MarketSpotlightPanel,{data:spotlightFixture(),...props}));assert.doesNotMatch(html,/class="ms-row"/);assert.doesNotMatch(html,/\+1\.50%/);}});
test('loading crypto retains the selected asset class before data arrives',()=>{const html=renderToStaticMarkup(createElement(MarketSpotlightPanel,{data:null,asset:'crypto',loading:true,now}));assert.match(html,/Crypto/);assert.doesNotMatch(html,/>Stocks</);});
