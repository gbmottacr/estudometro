import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8');
test('Cache e manifest preservam o escopo e incluem os recursos locais',()=>{
 const manifest=JSON.parse(read('manifest.json'));
 const scope=new URL('https://example.org/estudometro/');
 for(const field of ['scope','id','start_url'])assert.equal(new URL(manifest[field],scope).href,scope.href);
 const assets=JSON.parse(read('sw.js').match(/const assets = (\[[\s\S]*?\]);/)[1]);
 for(const dir of ['src','icons','vendor','styles','audio']){
   for(const file of readdirSync(new URL(dir+'/',root)).filter(f=>!f.startsWith('.')))assert.ok(assets.includes(dir+'/'+file),file);
 }
 for(const path of assets){assert.ok(new URL(path,scope).href.startsWith(scope.href));assert.ok(readFileSync(new URL(path,root)).length>0);}
 for(const match of read('index.html').matchAll(/(?:src|href)="([^"]+)"/g))assert.ok(assets.includes(match[1].replace(/^\.\//,'')),match[1]);
 for(const size of [192,512])for(const purpose of ['any','maskable']){
   const icon=manifest.icons.find(i=>i.purpose===purpose&&i.sizes===size+'x'+size);
   const bytes=readFileSync(new URL(icon.src,root));assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);
 }
});