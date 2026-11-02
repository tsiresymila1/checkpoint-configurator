import {useEffect,useMemo,useRef,useState} from 'react';
import {Download,Maximize2,RotateCcw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Select} from '@/components/ui/select';
import {newStudy,buildingResult,layout,type Study,type Building} from './warehouse-study';
import WarehouseStudyView,{productColors,type View} from './WarehouseStudyView';
import './warehouse-study.css';

const fmt=(n:number)=>n.toLocaleString('en-CA',{maximumFractionDigits:2});
export function StudyNumber({label,value,min=0,max=1000,step=.5,unit='',onChange}:{label:string;value:number;min?:number;max?:number;step?:number;unit?:string;onChange:(v:number)=>void}){
  const [draft,setDraft]=useState(String(value));useEffect(()=>setDraft(String(value)),[value]);
  const n=Number(draft),valid=draft.trim()!==''&&Number.isFinite(n)&&n>=min&&n<=max&&(step!==1||Number.isInteger(n));
  return <label className="study-field"><span>{label}{unit&&<small>{unit}</small>}</span><Input type="number" min={min} max={max} step={step} value={draft} aria-invalid={!valid} onChange={e=>{setDraft(e.target.value);const v=Number(e.target.value);if(e.target.value.trim()&&Number.isFinite(v)&&v>=min&&v<=max&&(step!==1||Number.isInteger(v)))onChange(v);}}/>{!valid&&<small role="alert">Enter {min}–{max}{step===1?' (whole number)':''}. Last valid value is retained.</small>}</label>;
}
export default function WarehouseStudy({initialSettings,name,onChange}:{initialSettings?:Study;name:string;onChange:(s:Study)=>void}){
  const [study,setStudy]=useState<Study>(()=>initialSettings?.version===1?initialSettings:newStudy());
  const [step,setStep]=useState(0),[plan,setPlan]=useState(false),[view,setView]=useState<View>('Isometric'),[reset,setReset]=useState(0),[showPallets,setShowPallets]=useState(true),[showClearances,setShowClearances]=useState(true),[error,setError]=useState('');
  const viewer=useRef<HTMLDivElement>(null),b=study.building,g=useMemo(()=>buildingResult(b),[b]),result=useMemo(()=>layout(study),[study]);
  const onChangeRef=useRef(onChange);onChangeRef.current=onChange;
  useEffect(()=>{onChangeRef.current(study);},[study]);
  function building(key:keyof Building,value:number){setStudy(s=>({...s,building:{...s.building,[key]:value}}));}
  const steps=['Building'];
  function field(key:keyof Building,label:string,min:number,max:number){return <StudyNumber key={key} label={label} value={b[key]} min={min} max={max} unit="ft" onChange={v=>building(key,v)}/>;}
  return <div className="warehouse-study">
    <header className="study-heading"><div><h1>Warehouse study</h1><p>{name} · Concept layout · ft / in</p></div></header>
    <nav className="study-steps" aria-label="Warehouse study steps">{steps.map((label,i)=><button key={label} aria-current={step===i?'step':undefined} onClick={()=>setStep(i)}>{label}</button>)}</nav>
    <div className="study-workspace"><section className="study-visual"><div className="study-viewer" ref={viewer}>
      <div className="study-toolbar"><div><button aria-pressed={!plan} onClick={()=>setPlan(false)}>3D</button><button aria-pressed={plan} onClick={()=>setPlan(true)}>Plan</button></div><div><Select aria-label="Camera view" value={view} onValueChange={v=>{setPlan(false);setView(v as View);}} options={['Isometric','Top','Front','Side'].map(v=>({value:v,label:v}))}/><Button variant="ghost" size="icon" aria-label="Reset camera" onClick={()=>setReset(v=>v+1)}><RotateCcw size={16}/></Button><Button variant="ghost" size="icon" aria-label="Fullscreen view" onClick={()=>{const action=document.fullscreenElement?document.exitFullscreen():viewer.current?.requestFullscreen();action?.catch(()=>setError('Fullscreen is unavailable.'));}}><Maximize2 size={16}/></Button></div></div>
      <div className="study-canvas"><WarehouseStudyView {...{study,plan,view,reset,showPallets,showClearances}}/></div>
      <div className="study-view-options"><label><input type="checkbox" checked={showPallets} onChange={e=>setShowPallets(e.target.checked)}/> Pallets</label><label><input type="checkbox" checked={showClearances} onChange={e=>setShowClearances(e.target.checked)}/> Clearances</label><span>{fmt(b.width)} × {fmt(b.length)} × {fmt(b.height)} ft</span></div>
    </div><div className="study-metrics" aria-live="polite"><div><span>Demand</span><strong>{fmt(result.demand)}</strong></div><div><span>Physical capacity</span><strong>{fmt(result.capacity)}</strong></div><div><span>Allocated</span><strong>{fmt(result.allocated)}</strong></div><div data-warning={result.deficit>0}><span>Missing positions</span><strong>{fmt(result.deficit)}</strong></div></div>
    <div className="study-legend">{study.products.map((p,i)=><span key={p.id}><i style={{background:productColors[i%4]}}/>{p.name}</span>)}<span><i style={{background:'#78878d'}}/>Columns</span></div>
    <details className="study-warnings" open={result.warnings.length>0}><summary>{result.warnings.length?`${result.warnings.length} points to review`:'Concept assumptions'}</summary><ul>{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul><p>Candidate height and rack allowances require engineering approval. Loads, doors, fire routes and sprinklers are not checked.</p></details></section>
    <aside className="study-panel" aria-label="Study inputs"><h2>{steps[step]}</h2><p>Describe the building before placing racks. Changes update the view and are saved in this workspace.</p>
      <section><h3>Building envelope</h3><div className="study-fields">{field('length','Length',Math.max(50,b.spacingX),1000)}{field('width','Width',Math.max(50,b.spacingY),1000)}{field('height','Clear height',10,80)}</div><dl className="study-facts"><dt>Floor area</dt><dd>{fmt(g.area)} sqft</dd><dt>Volume</dt><dd>{fmt(g.volume)} ft³</dd><dt>Usable floor</dt><dd>{fmt(Math.max(0,g.usableLength))} × {fmt(Math.max(0,g.usableWidth))} ft</dd></dl></section>
      <section><h3>Column grid</h3><div className="study-fields">{field('spacingX','Requested X spacing',10,b.length)}{field('spacingY','Requested Y spacing',10,b.width)}{field('columnWidth','Column width',.5,20)}{field('columnDepth','Column depth',.5,20)}{field('columnGap','Column clearance',0,50)}</div><dl className="study-facts"><dt>Grid lines X × Y</dt><dd>{g.baysX+1} × {g.baysY+1}</dd><dt>Actual spacing</dt><dd>{fmt(g.spacingX)} × {fmt(g.spacingY)} ft</dd><dt>All / interior columns</dt><dd>{g.columns.length} / {g.interior}</dd></dl><div className="study-grid-actions">{(['X','Y'] as const).map(axis=>{const key=axis==='X'?'length':'width',spacing=axis==='X'?b.spacingX:b.spacingY;return <div key={axis}><Button variant="outline" disabled={b[key]-spacing<Math.max(50,spacing)} onClick={()=>building(key,b[key]-spacing)}>− {axis}</Button><Button variant="outline" disabled={b[key]+spacing>1000} onClick={()=>building(key,b[key]+spacing)}>Add {axis}</Button></div>;})}</div></section>
      <section><h3>Wall clearances</h3><div className="study-fields">{field('front','Front',0,1000)}{field('back','Back',0,1000)}{field('left','Left',0,1000)}{field('right','Right',0,1000)}</div>{(g.usableLength<=0||g.usableWidth<=0)&&<p role="alert">Clearances leave no usable floor. Reduce them to generate racks.</p>}</section>
    </aside></div>{error&&<p role="alert">{error}</p>}
  </div>;
}
