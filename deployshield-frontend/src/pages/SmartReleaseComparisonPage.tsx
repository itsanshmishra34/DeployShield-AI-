import {useState} from 'react';
import {api, type ExperimentReport} from '../lib/api';
import {useAuthWorkspace} from '../context/AuthWorkspaceContext';
import type {SystemState} from '../types';

export function SmartReleaseComparisonPage(_: {state:SystemState|null; onStateChange:(state:SystemState)=>void}) {
  const {canEditReleases} = useAuthWorkspace();
  const [report,setReport] = useState<ExperimentReport|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function run() {
    setBusy(true);setError('');
    try {setReport(await api.experiment());} catch(e) {setError(e instanceof Error ? e.message : 'Comparison failed.');}
    finally {setBusy(false);}
  }
  function download(format:'json'|'csv') {
    if (!report) return;
    const csv = ['protection,request_id,version,success,timestamp', ...report.arms.flatMap(arm=>arm.requests.map(r=>[arm.protectedRelease,r.id,r.version,r.success,r.timestamp].join(',')))].join('\n');
    const url = URL.createObjectURL(new Blob([format==='csv'?csv:JSON.stringify(report,null,2)],{type:format==='csv'?'text/csv':'application/json'}));
    const a=document.createElement('a'); a.href=url;a.download='shieldmart-comparison.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="space-y-5"><h1 className="font-display text-4xl">Live Experiment Centre</h1>
    <p>Run the same 100 checkouts against two isolated ShieldMart releases. One arm enables automatic rollback. Neither changes your workspace release.</p>
    <button className="rounded bg-[#354D36] p-3 text-white disabled:opacity-50" disabled={busy||!canEditReleases} onClick={run}>Run comparison</button>
    {error && <p role="alert">{error}</p>}
    {report && <><p>{report.methodology}</p><div className="overflow-x-auto"><table className="w-full text-left"><caption>Measured checkout outcomes</caption><thead><tr>{['Protection','Total','Passed','Failed','Candidate requests','Recovery checks'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{report.arms.map(a=><tr key={String(a.protectedRelease)}>{[a.protectedRelease?'On':'Off',a.total,a.succeeded,a.failed,a.candidateExposure,a.recoveryChecks].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
    {report.arms.filter(a=>a.protectedRelease).map(a=><p key={a.startedAt}>Detected {a.detectedAt} · Rolled back {a.rolledBackAt} · Recovered {a.recoveredAt}</p>)}
    <div className="flex gap-4 print:hidden"><button onClick={()=>download('json')}>Download JSON</button><button onClick={()=>download('csv')}>Download CSV</button><button onClick={()=>window.print()}>Print report</button></div></>}
  </section>;
}
