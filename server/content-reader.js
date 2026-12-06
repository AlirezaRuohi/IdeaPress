import {z} from 'zod';
import {digest} from './crypto.js';

const forbidden=new Set(['__proto__','prototype','constructor','_ideapress']);
export const contentFields=z.array(z.string().max(120).regex(/^[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*$/).refine(s=>s.split('.').every(k=>!forbidden.has(k)),'Unsafe field name')).min(1).max(25);
const shared=['id','type','slug','status','date','modified','link','title','author'];
const summary={
 posts:[...shared,'excerpt.raw','featured_media','categories','tags'],
 pages:[...shared,'excerpt.raw','featured_media','parent','menu_order'],
 media:[...shared,'alt_text','media_type','mime_type','source_url'],
 categories:['id','count','name','slug','taxonomy','description','parent','link'],
 tags:['id','count','name','slug','taxonomy','description','link'],
 comments:['id','post','parent','author','author_name','date','status','type','content']
};
const editable={
 posts:[...shared.filter(k=>k!=='title'),'title.raw','content.raw','excerpt.raw','date_gmt','modified_gmt','featured_media','categories','tags','comment_status','ping_status'],
 pages:[...shared.filter(k=>k!=='title'),'title.raw','content.raw','excerpt.raw','date_gmt','modified_gmt','featured_media','parent','menu_order','comment_status','ping_status'],
 media:[...shared.filter(k=>k!=='title'),'title.raw','alt_text','caption.raw','description.raw','media_type','mime_type','source_url'],
 categories:summary.categories,tags:summary.tags,
 comments:['id','post','parent','author','author_name','date','status','type','link','content.raw','content.rendered']
};
function selectFields(value,fields){
 const out={};
 for(const field of fields){const path=field.split('.');let source=value,target=out;for(let i=0;i<path.length;i++){const key=path[i];if(!source||typeof source!=='object'||!Object.hasOwn(source,key))break;if(i===path.length-1){target[key]=source[key];break;}if(!target[key]||typeof target[key]!=='object')target[key]={};target=target[key];source=source[key];}}
 return out;
}
// Text windows are explicit. A partial page must never be mistaken for the
// complete editable body. Offsets refer to UTF-16 code units, matching JS slices.
function windowText(item,{limit,offset=0}){
 const windows=[];let nodes=0;
 function visit(value,path='',depth=0){
  if(++nodes>2000||depth>10)throw Error('Selected fields contain a deeply nested or oversized structure; request narrower fields.');
  if(typeof value==='string'){
   const body=/^(content|excerpt|caption|description)(\.(raw|rendered))?$/.test(path),start=body?offset:0;
   if(value.length<=limit&&start===0)return value;
   const part=value.slice(start,start+limit);windows.push({field:path,offset:start,total_characters:value.length,returned_characters:part.length,next_offset:start+part.length<value.length?start+part.length:null,sha256:digest(value)});return part;
  }
  if(Array.isArray(value)){if(value.length>100)throw Error('Selected field has too many values; request a narrower field.');return value.map((v,i)=>visit(v,path+'.'+i,depth+1));}
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,visit(v,path?path+'.'+k:k,depth+1)]));
  return value;
 }
 const result=visit(item);
 if(windows.length)result._ideapress={partial:true,offset_unit:'UTF-16 code units',text_windows:windows,warning:'This is a partial view. Read all text windows before proposing a complete content replacement.'};
 return result;
}
export function createContentReader(onSite){
 const fieldsFor=(a,list)=>[...new Set(['id',...(a.fields||(list?summary[a.resource]:editable[a.resource]))])];
 const query=(fields,extra={})=>new URLSearchParams({context:'edit',_fields:fields.join(','),...extra}).toString().replace(/\+/g,'%20');
 return {
  async list(a){
   const fields=fieldsFor(a,true),status=['posts','pages'].includes(a.resource)?{status:'publish,draft,pending,private,future'}:a.resource==='comments'?{status:'all'}:{};
   const values=await onSite(a,`/wp/v2/${a.resource}?${query(fields,{per_page:String(a.per_page),page:String(a.page),search:a.search,...status})}`);
   if(!Array.isArray(values))throw Object.assign(Error('WordPress returned an invalid content collection; inspect REST permissions or cache/firewall responses.'),{status:502});
   return values.map(value=>{if(!value||!Number.isInteger(value.id))throw Object.assign(Error('WordPress content list contains an invalid item.'),{status:502});return windowText(selectFields(value,fields),{limit:500});});
  },
  async get(a){
   const fields=fieldsFor(a,false),route=`/wp/v2/${a.resource}/${a.id}`,params=query(fields);
   let value=await onSite(a,route+'?'+params);
   if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===0){
    // One same-user internal REST read can bypass a broken outer REST response
    // cache. The bridge retains WordPress's permission callbacks; never read DB
    // directly or silently turn a failed lookup into a successful empty object.
    const fallback=await onSite(a,'/ideapress/v1/rest?'+new URLSearchParams({route,params:JSON.stringify(Object.fromEntries(new URLSearchParams(params)))}).toString().replace(/\+/g,'%20'));
    if(fallback?.status===200)value=fallback.data;
   }
   if(!value||Array.isArray(value)||value.id!==a.id)throw Object.assign(Error('WordPress returned an empty or mismatched item. Verify the resource type, item ID and WordPress REST permissions; no editable content was returned.'),{status:502});
   for(const field of ['title.raw','content.raw'])if(['posts','pages'].includes(a.resource)&&fields.includes(field)){const [parent,key]=field.split('.');if(!value[parent]||typeof value[parent][key]!=='string')throw Object.assign(Error('WordPress did not return the requested editable raw field '+field+'. Check permissions or request a rendered field explicitly.'),{status:502});}
   return windowText(selectFields(value,fields),{limit:a.max_characters,offset:a.offset});
  }
 };
}
