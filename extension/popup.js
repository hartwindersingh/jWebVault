'use strict';
const $=id=>document.getElementById(id);
let outputHTML='',cancelled=false,report=[],resourceCount=0,frameCount=1,totalResourceBytes=0;
const say=(message,kind='')=>{$('status').textContent=message;$('status').className='status '+kind};
const note=message=>{report.push(message);$('log').textContent=report.join('\n');$('log').scrollTop=$('log').scrollHeight};
const progress=(value)=>{$('bar').style.width=Math.max(0,Math.min(100,value))+'%'};
const bytes=text=>new Blob([text]).size;
const toDataURL=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
const textDataURL=text=>toDataURL(new Blob([text],{type:'text/html;charset=utf-8'}));
const isData=value=>/^(data:|blob:|javascript:|#)/i.test(value||'');
const absolute=(value,base)=>{try{return new URL(value,base).href}catch{return null}};
async function request(url){if(cancelled)throw Error('Capture cancelled');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch(url,{credentials:'include',redirect:'follow',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);return response}finally{clearTimeout(timer)}}
async function fetchBlob(url,kind='resource'){const response=await request(url),blob=await response.blob();if(blob.size>12*1024*1024)throw Error('resource exceeds 12 MB safety limit');if(totalResourceBytes+blob.size>80*1024*1024)throw Error('capture reached the 80 MB total resource limit');totalResourceBytes+=blob.size;resourceCount++;return {data:await toDataURL(blob),blob,url:response.url||url,kind};}
async function fetchText(url,kind='text'){const response=await request(url),text=await response.text(),size=bytes(text);if(size>12*1024*1024)throw Error('resource exceeds 12 MB safety limit');if(totalResourceBytes+size>80*1024*1024)throw Error('capture reached the 80 MB total resource limit');totalResourceBytes+=size;resourceCount++;return {text,url:response.url||url,kind};}
async function inlineCSS(css,base,depth=0,seen=new Set()){
 if(depth>4)return css;
 const importPattern=/@import\s+(?:url\(\s*)?(['"])(.*?)\1\s*\)?\s*([^;]*);/gi;
 let match,imports=[];while((match=importPattern.exec(css))!==null)imports.push({full:match[0],url:match[2],media:match[3]});
 for(const item of imports){const target=absolute(item.url,base);if(!target||seen.has(target))continue;seen.add(target);try{const response=await fetchText(target,'css-import');const nested=await inlineCSS(response.text,response.url||target,depth+1,seen);css=css.replace(item.full,item.media?'@media '+item.media+'{'+nested+'}':nested);}catch(error){note('CSS import unavailable: '+target+' ('+error.message+')')}}
 const urlPattern=/url\(\s*(['"]?)(.*?)\1\s*\)/gi;let output='',last=0;const matches=[...css.matchAll(urlPattern)];
 for(const m of matches){output+=css.slice(last,m.index);const raw=m[2].trim();if(isData(raw)){output+=m[0];last=m.index+m[0].length;continue}const target=absolute(raw,base);if(!target){output+=m[0];last=m.index+m[0].length;continue}try{const result=await fetchBlob(target,'css-asset');output+='url("'+result.data+'")';}catch(error){note('CSS asset unavailable: '+target+' ('+error.message+')');output+=m[0]}last=m.index+m[0].length;}
 return output+css.slice(last);
}
async function embedSrcset(element,base){const value=element.getAttribute('srcset');if(!value)return;if(value.includes('data:')){note('Existing data-URL srcset left unchanged.');return}const candidates=value.split(',').map(s=>s.trim()).filter(Boolean);const rebuilt=[];for(const candidate of candidates){const parts=candidate.split(/\s+/),url=parts.shift(),target=absolute(url,base);if(!target||isData(url)){rebuilt.push(candidate);continue}try{const result=await fetchBlob(target,'srcset');rebuilt.push(result.data+(parts.length?' '+parts.join(' '):''));}catch(error){note('srcset item unavailable: '+target)} }element.setAttribute('srcset',rebuilt.join(', '));}
async function processDocument(html,base,label){
 const doc=new DOMParser().parseFromString(html,'text/html');
 let baseEl=doc.querySelector('base');if(!baseEl){baseEl=doc.createElement('base');doc.head.prepend(baseEl)}baseEl.href=base;
 // Embed CSS files and inline CSS url() references.
 if($('styles').checked){
  for(const link of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]){
   const target=absolute(link.getAttribute('href'),base);if(!target)continue;
   try{const response=await fetchText(target,'stylesheet');const css=await inlineCSS(response.text,response.url||target);const style=doc.createElement('style');style.textContent=css;link.replaceWith(style);}
   catch(error){note('Stylesheet unavailable: '+target+' ('+error.message+')')}
  }
  for(const style of doc.querySelectorAll('style'))style.textContent=await inlineCSS(style.textContent,base);
  for(const el of doc.querySelectorAll('[style]'))el.setAttribute('style',await inlineCSS(el.getAttribute('style'),base));
 }
 // Common resource-bearing attributes. Keep navigation links untouched.
 if($('styles').checked){
  const pairs=[['img','src'],['source','src'],['video','src'],['video','poster'],['audio','src'],['track','src'],['input[type="image"]','src'],['embed','src'],['object','data'],['link[rel~="icon"]','href']];
  for(const [selector,attribute] of pairs){for(const el of [...doc.querySelectorAll(selector+'['+attribute+']')]){const value=el.getAttribute(attribute);if(!value||isData(value))continue;const target=absolute(value,base);if(!target)continue;try{const result=await fetchBlob(target);el.setAttribute(attribute,result.data)}catch(error){note('Resource unavailable: '+target+' ('+error.message+')')}}
  }
  for(const el of doc.querySelectorAll('img[srcset],source[srcset]'))await embedSrcset(el,base);
 }
 // Embed classic scripts; module graphs remain external and are explicitly reported.
 if($('scripts').checked){
  for(const script of [...doc.querySelectorAll('script[src]')]){
   const source=script.getAttribute('src');if(script.type==='module'){note('ES module left external; module graph rewriting is not yet supported: '+source);continue}
   const target=absolute(source,base);if(!target)continue;
   try{const response=await fetchText(target,'script');const code=response.text;const embedded=doc.createElement('script');for(const attr of [...script.attributes])if(attr.name!=='src'&&attr.name!=='integrity'&&attr.name!=='crossorigin')embedded.setAttribute(attr.name,attr.value);if(script.async||script.defer||script.noModule){embedded.src=await toDataURL(new Blob([code],{type:'text/javascript'}));note('Scheduled classic script embedded as a data URL: '+target)}else{embedded.textContent=code.replace(/<\/script/gi,'<\\/script')}script.replaceWith(embedded);}
   catch(error){note('Script unavailable: '+target+' ('+error.message+')')}
  }
 }else if(doc.querySelector('script[src]'))note('External scripts were not embedded (option disabled).');
 // Report advanced constructs that cannot be guaranteed offline.
 if(doc.querySelector('meta[http-equiv="Content-Security-Policy" i]'))note('Content Security Policy meta tag detected; it may block embedded scripts or data URLs offline.');
 if(doc.querySelector('script[type="importmap"],link[rel="modulepreload"]'))note('Import maps/modulepreload found: verify module dependencies manually.');
 if(doc.querySelector('script[src*="service-worker"],link[rel="manifest"]'))note('Service worker/web app manifest reference found; offline registration and cache behavior are not reproduced.');
 if(doc.querySelector('script[type="module"]'))note('ES modules found: static/dynamic imports are not rewritten in this build.');
 const scriptText=[...doc.scripts].map(x=>x.textContent||'').join('\\n');
 if(/\bimport\s*\(/.test(scriptText))note('Dynamic import() detected in inline scripts; downloaded chunks may be missing offline.');
 if(/navigator\.serviceWorker|new\s+WebSocket|EventSource\s*\(|fetch\s*\(|XMLHttpRequest/.test(scriptText))note('Runtime network/API or service-worker code detected; backend-dependent behavior may fail offline.');
 if(doc.querySelector('[src^="blob:"], [href^="blob:"]'))note('Blob URLs found: runtime-created resources may not survive export.');
 if(doc.querySelector('iframe[srcdoc]'))note('Inline srcdoc frames detected; check their scripts and resources in preview.');
 return '<!doctype html>\n'+doc.documentElement.outerHTML;
}
function auditHTML(html,base){
 const doc=new DOMParser().parseFromString(html,'text/html');let remote=0;const seen=new Set();
 const selectors=[['img[src]','src'],['script[src]','src'],['iframe[src]','src'],['source[src]','src'],['video[poster]','poster'],['audio[src]','src'],['track[src]','src'],['link[rel~="stylesheet"][href]','href'],['link[rel~="preload"][href]','href'],['object[data]','data'],['embed[src]','src']];
 for(const [selector,attr] of selectors)for(const el of doc.querySelectorAll(selector)){const value=el.getAttribute(attr);if(!value||isData(value))continue;const target=absolute(value,base);if(target&&/^https?:/i.test(target)&&!seen.has(target)){seen.add(target);remote++;note('External dependency remains: '+target)}}
 const cssText=[...doc.querySelectorAll('style')].map(x=>x.textContent).join('\n')+'\n'+[...doc.querySelectorAll('[style]')].map(x=>x.getAttribute('style')).join('\n');
 for(const match of cssText.matchAll(/url\(\s*['"]?(https?:[^)'"]+)/gi)){if(!seen.has(match[1])){seen.add(match[1]);remote++;note('External CSS dependency remains: '+match[1])}}
 if(remote===0)note('Static resource audit: no unresolved HTTP(S) resource URLs found.');
 else note('Static resource audit: '+remote+' external resource reference(s) remain.');
 note('Runtime-generated fetches, WebSocket/API calls and dynamically imported code cannot be fully proven by static inspection.');
 return remote;
}
async function setDynamicHighlight(enabled){
 const tab=await getActiveTab();
 await chrome.scripting.executeScript({target:{tabId:tab.id},args:[enabled],func:(active)=>{
  const styleId='__jwv_mutation_style',markClass='__jwv_mutation_mark';
  if(window.__jwvMutationObserver){window.__jwvMutationObserver.disconnect();window.__jwvMutationObserver=null}
  document.getElementById(styleId)?.remove();
  document.querySelectorAll('.'+markClass).forEach(el=>el.classList.remove(markClass));
  if(!active)return;
  const style=document.createElement('style');style.id=styleId;style.textContent='.'+markClass+'{outline:2px solid #ffb84d!important;outline-offset:2px!important;background-color:rgba(255,184,77,.08)!important;transition:outline-color .2s}';document.documentElement.append(style);
  const mark=node=>{if(node?.nodeType===1&&!node.closest('#'+styleId)){node.classList.add(markClass);setTimeout(()=>node.classList.remove(markClass),1300)}};
  const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='attributes'&&record.attributeName==='class')continue;if(record.type==='childList'){record.addedNodes.forEach(mark);mark(record.target)}else if(record.type==='characterData')mark(record.target.parentElement);else mark(record.target)}});
  observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:['class','style','hidden','aria-expanded','aria-hidden','src','value']});
  window.__jwvMutationObserver=observer;
 }});
 say(enabled?'Live DOM-change highlighting is active on the page.':'Live DOM-change highlighting stopped.','good');
}
function collectPage(){
 const root=document.documentElement.cloneNode(true);root.classList.remove('__jwv_mutation_mark');root.querySelectorAll('#__jwv_mutation_style, .__jwv_mutation_mark').forEach(el=>{if(el.id==='__jwv_mutation_style')el.remove();else el.classList.remove('__jwv_mutation_mark')});let formState=0,canvasCount=0,shadowCount=0;
 const original=[...document.querySelectorAll('*')],cloned=[...root.querySelectorAll('*')];
 for(let i=0;i<original.length;i++){const a=original[i],b=cloned[i];if(!b)continue;
  if(a instanceof HTMLInputElement){b.setAttribute('value',a.value);if(a.checked)b.setAttribute('checked','');else b.removeAttribute('checked');formState++}
  if(a instanceof HTMLTextAreaElement){b.textContent=a.value;formState++}
  if(a instanceof HTMLSelectElement){[...b.options].forEach((o,n)=>{if(a.options[n]?.selected)o.setAttribute('selected','');else o.removeAttribute('selected')});formState++}
  if(a instanceof HTMLCanvasElement){try{const img=document.createElement('img');img.src=a.toDataURL('image/png');img.setAttribute('alt','Captured canvas');b.replaceWith(img);canvasCount++}catch{}}
  if(a.shadowRoot){const template=document.createElement('template');template.setAttribute('shadowrootmode','open');template.innerHTML=a.shadowRoot.innerHTML;b.append(template);shadowCount++}
 }
 return {html:'<!doctype html>\n'+root.outerHTML,url:location.href,title:document.title,dynamic:{formState,canvasCount,shadowCount}};
}
async function getActiveTab(){const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(!tabs[0]?.id)throw Error('No active tab found');return tabs[0]}
async function injectSingleFileCore(tabId){
 const url=chrome.runtime.getURL('../vendor/singlefile/single-file.js');
 // web_accessible_resources are served from the extension root; inject by file path in MAIN world.
 await chrome.scripting.executeScript({target:{tabId},world:'MAIN',files:['../vendor/singlefile/single-file.js']});
}
async function installSingleFileBridge(tabId){
 await chrome.scripting.executeScript({
  target:{tabId},world:'MAIN',
  func:()=>{
   if(globalThis.__jwvSingleFileBridgeInstalled)return;
   const fetchReferrer=Boolean(window.wrappedJSObject);
   const maxChunk=8*1024*1024;
   let nextId=1;
   const pending=new Map();
   const originalFetch=window.fetch.bind(window);
   const adapter=async(url,options={},allowExtensionBridge=true)=>{
    const target=String(url);
    try{
     const response=await originalFetch(target,{cache:options.cache||'force-cache',headers:options.headers,referrerPolicy:options.referrerPolicy||'strict-origin-when-cross-origin'});
     if([401,403,404].includes(response.status)&&!options.referrer){
      return originalFetch(target,{cache:options.cache||'force-cache',headers:options.headers,referrerPolicy:'no-referrer'});
     }
     return response;
    }catch(error){
     if(!allowExtensionBridge)throw error;
     const requestId=nextId++;
     const promise=new Promise((resolve,reject)=>pending.set(requestId,{resolve,reject,chunks:[],status:0,headers:[]}));
     const listener=event=>{
      let data=event.detail;try{if(typeof data==='string')data=JSON.parse(data)}catch{}
      if(!data||data.requestId!==requestId)return;
      document.removeEventListener('single-file-response-fetch',listener,false);
      const responseEvent=new CustomEvent('single-file-request-fetch',{detail:JSON.stringify({url:target,options})});
      document.dispatchEvent(responseEvent);
     };
     // Use SingleFile's page hooks event channel to reach the content-script fetch bridge.
     document.addEventListener('single-file-response-fetch',listener,false);
     document.dispatchEvent(new CustomEvent('single-file-request-fetch',{detail:JSON.stringify({url:target,options})}));
     const result=await promise;
     return new Response(new Uint8Array(result.bytes),{status:result.status||200,headers:result.headers});
    }
   };
   const frameFetch=async(url,options={})=>{
    const response=await adapter(url,options,true);
    return response;
   };
   globalThis.__jwvSingleFileBridgeInstalled=true;
   globalThis.__jwvSingleFileFetch={fetch:adapter,frameFetch};
  }
 });
}
async function singleFileCapture(tab){
 const corePath='vendor/singlefile/single-file.js';
 await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:[corePath]});
 const config={
  removeHiddenElements:false,
  removeUnusedStyles:false,
  removeUnusedFonts:false,
  removeUnusedGlyphs:false,
  compressHTML:false,
  compressCSS:false,
  compressContent:false,
  removeAlternativeImages:false,
  removeFrames:!$('frames').checked,
  loadDeferredContent:true,
  loadDeferredContentMaxIdleTime:1500,
  loadDeferredContentBeforeFrames:false,
  saveRawPage:false,
  blockScripts:false,
  backgroundSave:false,
  insertCanonicalLink:true,
  removeAudioSrc:false,
  removeVideoSrc:false,
  removeUnusedCSSRules:false,
  removeUnusedFonts:false,
  saveOriginalURLs:false,
  selfExtractingArchive:false,
  maxResourceSize:12,
  maxResourceSizeEnabled:true,
  networkTimeout:20000,
  onprogress:progressEvent=>{
   if(cancelled)throw new Error('Capture cancelled');
   if(progressEvent?.type==='stage-started')note('SingleFile stage: '+(progressEvent.detail?.action||progressEvent.detail?.name||'processing'));
   if(progressEvent?.type==='resource-loaded')resourceCount++;
  }
 };
 const result=await chrome.scripting.executeScript({
  target:{tabId:tab.id},world:'MAIN',args:[config],
  func:async(options)=>{
   if(!globalThis.singlefile||typeof globalThis.singlefile.getPageData!=='function')throw new Error('SingleFile core did not initialize.');
   return await globalThis.singlefile.getPageData(options);
  }
 });
 const pageData=result?.[0]?.result;
 if(!pageData)throw new Error('SingleFile returned no page data.');
 if(pageData.content==null)throw new Error('SingleFile returned no HTML content.');
 return pageData;
}
async function capture(){
 cancelled=false;report=[];resourceCount=0;frameCount=1;totalResourceBytes=0;outputHTML='';$('log').textContent='';$('capture').disabled=true;$('cancel').disabled=false;$('save').disabled=true;$('preview').disabled=true;progress(3);
 try{
  const tab=await getActiveTab();$('pageTitle').textContent=tab.title||'Untitled page';$('pageUrl').textContent=tab.url||'';
  if(!/^https?:/.test(tab.url||''))throw Error('This page cannot be captured (browser internal pages and extension pages are restricted).');
  say('Initializing SingleFile capture engine…');
  note('Engine: SingleFile-MV3 upstream core');
  note('Page: '+tab.url);
  const data=await singleFileCapture(tab);
  if(cancelled)throw Error('Capture cancelled');
  outputHTML=typeof data.content==='string'?data.content:new TextDecoder().decode(new Uint8Array(data.content));
  const audit=auditHTML(outputHTML,tab.url);
  const manifest=data.manifest||{};
  if(manifest.timings)note('SingleFile manifest metadata included.');
  if(data.resources)note('Core reported '+Object.keys(data.resources).length+' resources.');
  if(resourceCount===0)resourceCount=Number(data.resources?.length||0);
  frameCount=(outputHTML.match(/<iframe\b|<frame\b/gi)||[]).length+1;
  const size=bytes(outputHTML);$('statResources').textContent=resourceCount+' resources';$('statSize').textContent=(size/1024).toFixed(0)+' KB';$('statFrames').textContent=frameCount+' frames detected';
  progress(100);say('SingleFile capture complete. Review diagnostics before saving.','good');
  if(audit===0)note('No unresolved static HTTP(S) references detected; this is not proof of full application functionality.');
  $('save').disabled=false;$('preview').disabled=false;
 }catch(error){
  say('SingleFile capture failed: '+(error?.message||error),'warn');note('ERROR: '+(error?.stack||error));progress(0);
 }finally{$('capture').disabled=false;$('cancel').disabled=true}
}
$('capture').addEventListener('click',capture);
$('highlight').addEventListener('change',event=>setDynamicHighlight(event.target.checked).catch(error=>{event.target.checked=false;say('Highlighting unavailable: '+error.message,'warn')}));
$('cancel').addEventListener('click',()=>{cancelled=true;say('Cancelling after the current resource…','warn')});
$('clearLog').addEventListener('click',()=>{report=[];$('log').textContent='Report cleared.'});
$('save').addEventListener('click',async()=>{if(!outputHTML)return;const tab=await getActiveTab();const blob=new Blob([outputHTML],{type:'text/html;charset=utf-8'});const url=URL.createObjectURL(blob);const safe=(tab.title||'page').replace(/[\\/:*?"<>|]+/g,'_').trim().slice(0,90)||'page';try{await chrome.downloads.download({url,filename:'jWebVault/'+safe+'.html',saveAs:true});say('Download started.','good')}catch(error){say('Download failed: '+error.message,'warn')}setTimeout(()=>URL.revokeObjectURL(url),60000)});
$('preview').addEventListener('click',async()=>{if(!outputHTML)return;const restricted=outputHTML.replace(/<head([^>]*)>/i,'<head$1><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; media-src data: blob:; style-src \'unsafe-inline\' data:; font-src data:; script-src \'unsafe-inline\' data: blob:; frame-src data: blob:; connect-src \'none\'; object-src \'none\'; base-uri https:; form-action \'none\'">');const escaped=restricted.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');const wrapper='<!doctype html><meta charset="utf-8"><title>jWebVault offline preview</title><style>html,body{margin:0;height:100%;background:#111827}iframe{width:100%;height:100%;border:0;background:white}</style><iframe sandbox="allow-scripts allow-forms" srcdoc="'+escaped+'"></iframe>';const url=URL.createObjectURL(new Blob([wrapper],{type:'text/html'}));await chrome.tabs.create({url});});
(async()=>{try{const tab=await getActiveTab();$('pageTitle').textContent=tab.title||'Untitled page';$('pageUrl').textContent=tab.url||''}catch(error){$('pageTitle').textContent='No capturable tab';$('pageUrl').textContent=error.message}})();