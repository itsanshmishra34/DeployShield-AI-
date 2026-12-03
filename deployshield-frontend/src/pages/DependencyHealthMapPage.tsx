import {useEffect,useState} from 'react';
import {api} from '../lib/api';
import type {IntegrationsReport,SystemState} from '../types';

export function DependencyHealthMapPage(_: {state:SystemState|null; onStateChange:(state:SystemState)=>void}) {
  const [report,setReport] = useState<IntegrationsReport|null>(null);
  const [error,setError] = useState('');
  const [revision,refresh] = useState(0);
  useEffect(()=>{let current=true; setError('');
    api.getIntegrations().then(r=>{if(current)setReport(r);}).catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[revision]);
  return <section className="space-y-4"><h1 className="font-display text-4xl">Dependency health</h1><button className="underline" onClick={()=>refresh(v=>v+1)}>Refresh checks</button>
    {error && <p role="alert">{error}</p>}{!report && !error && <p role="status">Loading checks…</p>}
    <div className="grid gap-3 md:grid-cols-2">{report?.items.map(item=><article key={item.id} className="rounded border p-4"><h2 className="font-bold">{item.name}</h2><p>{item.status.replaceAll('_',' ')}</p><p className="text-sm">{item.evidence}</p></article>)}</div></section>;
}
