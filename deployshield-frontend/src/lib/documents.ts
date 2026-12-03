import {provider} from './identity';
type Data = Record<string,unknown>;
type Ref = {path:string, listing:boolean, filters:Data, sort?:string, descending?:boolean};
type Row = {path:string,body:Data};
type Operation = {kind:string,path:string,data?:Data};
export function doc(_db:unknown,...parts:string[]):Ref { return {path:parts.join('/'),listing:false,filters:{}}; }
export function collection(db:unknown,...parts:string[]):Ref { return {...doc(db,...parts),listing:true}; }
export const serverTimestamp = () => new Date().toISOString();
export const where = (field:string,_op:'==',value:unknown) => ({filters:{[field]:value}});
export const orderBy = (field:string,direction:string) => ({sort:field,descending:direction==='desc'});
export function query(ref:Ref,...parts:Partial<Ref>[]) { return Object.assign({},ref,...parts) as Ref; }
async function read(ref:Ref) {
  const {data,error}=await provider().rpc('ds_read',{target:ref.path, listing:ref.listing, filters:ref.filters});
  if(error) throw new Error(error.message);
  const rows=(data||[]) as Row[];
  if(ref.sort) { const field=ref.sort; rows.sort((a,b)=>String(a.body[field]).localeCompare(String(b.body[field]))*(ref.descending?-1:1)); }
  const docs=rows.map(row=>({id:row.path.split('/').pop()!,data:()=>row.body,ref:doc(null,row.path)}));
  return {docs,id:ref.path.split('/').pop()!,exists:()=>docs.length>0,data:()=>docs[0]?.data()||{}};
}
export const getDoc=read, getDocs=read;
const changes=new EventTarget();
async function write(operations:Operation[]) {
  const {error}=await provider().rpc('ds_write',{operations}); if(error) throw new Error(error.message);
  changes.dispatchEvent(new Event('commit'));
}
export function writeBatch(_db:unknown) {
  const operations:Operation[]=[];
  return {
    set:(r:Ref,data:Data)=>operations.push({kind:'set',path:r.path,data}),
    update:(r:Ref,data:Data)=>operations.push({kind:'update',path:r.path,data}),
    delete:(r:Ref)=>operations.push({kind:'delete',path:r.path}), commit:()=>write(operations),
  };
}
export const setDoc=(r:Ref,data:Data)=>write([{kind:'set',path:r.path,data}]);
export const updateDoc=(r:Ref,data:Data)=>write([{kind:'update',path:r.path,data}]);
export const deleteDoc=(r:Ref)=>write([{kind:'delete',path:r.path}]);
export function onSnapshot(ref:Ref,notify:(snap:Awaited<ReturnType<typeof read>>)=>void,fail:(e:Error)=>void) {
  let alive=true, sequence=0, last:string|undefined;
  async function refresh() {
    const id=++sequence;
    try { const snap=await read(ref); const json=JSON.stringify(snap.docs.map(d=>[d.id,d.data()]));
      if(alive && sequence===id && json!==last){ last=json; notify(snap); }
    } catch(e) { if(alive && sequence===id) fail(e instanceof Error?e:new Error('Read failed')); }
  }
  void refresh(); const timer=setInterval(refresh,5000); changes.addEventListener('commit',refresh);
  return ()=>{alive=false;clearInterval(timer);changes.removeEventListener('commit',refresh);};
}
