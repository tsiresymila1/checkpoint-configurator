import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react'
import {Canvas,useFrame,useThree} from '@react-three/fiber'
import {OrbitControls,Line} from '@react-three/drei'
import * as THREE from 'three'
import {Download,Maximize2,RotateCcw} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {choose,useActiveToolInteraction} from '@/features/chat/tool-interaction'
import {Input} from '@/components/ui/input'
import {defaults,geometry,conveyorLayout,laneCenter,rackUprights,limits,normalize,resizeForCapacity,FEET_PER_METER,type Configuration} from './automation-model'
import {frameWarehouse} from './warehouse-camera'
import {warehouseAppearance} from './warehouse-appearance'
import {shuttlePosition,liftPosition} from './warehouse-motion'
const Appearance=createContext<ReturnType<typeof warehouseAppearance>|null>(null)


const fmt=(n:number)=>n.toLocaleString('en-CA')
const toFeet=(meters:number)=>Math.round(meters*FEET_PER_METER*100)/100
// Follows the app theme (data-theme on <html>) so the 3D floor and 2D plan match dark mode.
function useDarkTheme(){
  const read=()=>document.documentElement.dataset.theme==='dark'
  const [dark,setDark]=useState(read)
  useEffect(()=>{const o=new MutationObserver(()=>setDark(read()));o.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>o.disconnect()},[])
  return dark
}
function NumberControl({value,min,max,onChange,id}:{value:number;min:number;max:number;onChange:(n:number)=>void;id:string}){
  const [draft,setDraft]=useState(String(value))
  useEffect(()=>setDraft(String(value)),[value])
  function commit(){const n=Number(draft);if(draft.trim()&&Number.isFinite(n)){const next=Math.max(min,Math.min(max,Math.round(n)));onChange(next);setDraft(String(next))}else setDraft(String(value))}
  return <Input id={id} type="number" min={min} max={max} value={draft} onChange={e=>{setDraft(e.target.value);const n=Number(e.target.value);if(e.target.value!==''&&Number.isInteger(n)&&n>=min&&n<=max)onChange(n)}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setDraft(String(value));e.currentTarget.blur()}}}/>
}
function FlowPallet({rate,outbound,x,z}:{rate:number;outbound:boolean;x:number;z:number}){
  const appearance=useContext(Appearance)
  const pallet=useRef<THREE.Group>(null),elapsed=useRef(0),invalidate=useThree(s=>s.invalidate)
  // Accelerated preview (one displayed second represents one operating minute), not a throughput simulation.
  useFrame((_,delta)=>{elapsed.current+=Math.min(delta,.1);const phase=(elapsed.current*rate/60)%1;if(pallet.current){pallet.current.position.z=z+(outbound?phase:1-phase)*7-3.5}invalidate()})
  return <group ref={pallet} position={[x,0,z]}>
    <mesh position={[0,.23,0]} geometry={appearance?.pallet} material={appearance?.wood} castShadow/>
    <mesh position={[0,.975,0]} material={appearance?.carton} castShadow><boxGeometry args={[.88,1.35,1.12]}/></mesh>
  </group>
}
function Conveyor({x,z,outbound}:{x:number;z:number;outbound:boolean}){
  const rollers=useMemo(()=>{
    const geometry=new THREE.CylinderGeometry(.055,.055,1.04,10)
    geometry.rotateZ(Math.PI/2)
    const material=new THREE.MeshStandardMaterial({color:'#b7c1c5',metalness:.75,roughness:.32})
    return {geometry,material,positions:Array.from({length:44},(_,i)=>[0,.105,-3.9+i*7.8/43] as [number,number,number])}
  },[])
  useEffect(()=>()=>{rollers.geometry.dispose();rollers.material.dispose()},[rollers])
  const metal=(position:[number,number,number],size:[number,number,number],color='#71838c')=><mesh position={position} castShadow receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} metalness={.6} roughness={.4}/></mesh>
  return <group position={[x,0,z]}>
    <Parts positions={rollers.positions} size={[1,1,1]} color="#b7c1c5" geometry={rollers.geometry} material={rollers.material}/>
    {[-.57,.57].map(edge=><group key={edge}>
      {metal([edge,.10,0],[.07,.16,8])}
      {metal([edge,.205,0],[.045,.05,8],outbound?'#003144':'#258e86')}
      {[-3.5,0,3.5].map(offset=><group key={offset}>
        {metal([edge,.035,offset],[.1,.07,.15])}
        {metal([edge,.012,offset],[.19,.024,.25],'#495c65')}
      </group>)}
    </group>)}
    {[-3.5,0,3.5].map(offset=><group key={offset}>{metal([0,.035,offset],[1.12,.06,.08])}</group>)}
    <mesh position={[.72,.13,3.35]} rotation={[0,0,Math.PI/2]} castShadow><cylinderGeometry args={[.095,.095,.23,12]}/><meshStandardMaterial color="#53656f" metalness={.45} roughness={.45}/></mesh>
    {metal([.83,.13,3.35],[.05,.19,.19],'#003144')}
  </group>
}
function InternalTransfer({width,height,z,index,rate}:{width:number;height:number;z:number;index:number;rate:number}){
  const appearance=useContext(Appearance)
  const vehicles=useRef<(THREE.Group|null)[]>([]),lift=useRef<THREE.Group>(null),elapsed=useRef(0)
  const levels=Math.floor(height/2),speed=.35+rate/1200
  useFrame((_,delta)=>{
    elapsed.current+=Math.min(delta,.1)*speed
    vehicles.current.forEach((vehicle,i)=>{if(vehicle)vehicle.position.x=shuttlePosition(elapsed.current+i*2.7+index,width)})
    if(lift.current)lift.current.position.y=liftPosition(elapsed.current+index*3,levels)
  })
  return <group>
    {Array.from({length:levels},(_,level)=><group key={level}>
      {[-.46,.46].map(offset=><mesh key={offset} position={[0,level*2+.12,z+offset]}><boxGeometry args={[width,.06,.05]}/><meshStandardMaterial color="#71858e"/></mesh>)}
      <group ref={node=>{vehicles.current[level]=node}} position={[0,level*2+.24,z]}>
        <mesh castShadow><boxGeometry args={[1.02,.18,.9]}/><meshStandardMaterial color="#168078" metalness={.45} roughness={.4}/></mesh>
        <mesh position={[0,.105,0]}><boxGeometry args={[.94,.03,.82]}/><meshStandardMaterial color="#96a5ad" metalness={.7} roughness={.3}/></mesh>
        {[-.38,.38].flatMap(x=>[-.46,.46].map(edge=><mesh key={`${x}-${edge}`} position={[x,-.06,edge]} rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.075,.075,.065,12]}/><meshStandardMaterial color="#37464e" metalness={.65} roughness={.4}/></mesh>))}
        {(level+index)%3!==0&&<><mesh position={[0,.2,0]} geometry={appearance?.pallet} material={appearance?.wood} castShadow/><mesh position={[0,.745,0]} material={appearance?.carton} castShadow><boxGeometry args={[.8,.95,.9]}/></mesh></>}
      </group>
    </group>)}
    {[-.55,.55].map(offset=><mesh key={offset} position={[width/2+1.1,height/2,z+offset]}><boxGeometry args={[.1,height,.1]}/><meshStandardMaterial color="#536b77"/></mesh>)}
    <group ref={lift} position={[width/2+1.1,.24,z]}><mesh castShadow><boxGeometry args={[1.1,.18,1.1]}/><meshStandardMaterial color="#168078" metalness={.45} roughness={.4}/></mesh><mesh position={[0,.16,0]} geometry={appearance?.pallet} material={appearance?.wood} castShadow/><mesh position={[0,.78,0]} material={appearance?.carton} castShadow><boxGeometry args={[.8,1.1,.9]}/></mesh></group>
  </group>
}
function Parts({positions,size,color,material,geometry}:{positions:[number,number,number][];size:[number,number,number];color:string;material?:THREE.Material|THREE.Material[];geometry?:THREE.BufferGeometry}){
  const ref=useRef<THREE.InstancedMesh>(null)
  useEffect(()=>{if(!ref.current)return;const m=new THREE.Matrix4();positions.forEach((p,i)=>{m.makeTranslation(...p);ref.current!.setMatrixAt(i,m)});ref.current.instanceMatrix.needsUpdate=true;ref.current.computeBoundingSphere()},[positions])
  return <instancedMesh key={positions.length} ref={ref} args={[geometry,material,positions.length]} castShadow={!geometry} receiveShadow>{!geometry&&<boxGeometry args={size}/ >}{!material&&<meshStandardMaterial color={color} roughness={.5} metalness={.45}/>}</instancedMesh>
}
function RackWorld({config,reset}:{config:Configuration;reset:number}){
  const dark=useDarkTheme()
  const [detailed,setDetailed]=useState(false)
  const appearance=useMemo(()=>warehouseAppearance(),[])
  useEffect(()=>()=>appearance.dispose(),[appearance])
  const {camera,size,invalidate}=useThree(),controls=useRef<any>(null),g=geometry(config),ports=conveyorLayout(config)
  const parts=useMemo(()=>{
    const boxes:[number,number,number][]=[],bases:[number,number,number][]=[],posts=rackUprights(config),rails:[number,number,number][]=[],braces:number[]=[]
    for(let lane=0;lane<g.lanes;lane++){
      const x=laneCenter(lane,g.lanes)
      for(let level=0;level<g.levels;level++)for(let bay=0;bay<g.bays;bay++){
        if(g.aisleBays.includes(bay))continue
        const z=(bay+.5)*1.35-g.rackLength/2
        // Leave the actual entry cells open; occupancy gaps reveal the interior structure.
        if(!(level===0&&bay>=g.bays-2&&ports.some(p=>p.lane===lane))&&((lane*17+bay*7+level*13)%19>1)){
          boxes.push([x,level*2+.975,z]);bases.push([x,level*2+.23,z])
        }
        for(const edge of [-.48,.48])rails.push([x+edge,level*2+.12,z])
      }
      for(let bay=0;bay<g.bays-1;bay+=4){
        if(g.aisleBays.some(a=>a>=bay&&a<=bay+2))continue
        const z=bay*1.35-g.rackLength/2
        for(let level=0;level<g.levels-1;level++)for(const edge of [-.6,.6])braces.push(x+edge,level*2,z,x+edge,(level+1)*2,z+2.7)
      }
    }
    return {boxes,bases,posts,rails,braces:new Float32Array(braces)}
  },[config.length,config.width,config.height,config.inbound,config.outbound])
  useEffect(()=>{if(camera instanceof THREE.PerspectiveCamera){const target=frameWarehouse(camera,config.width+10,config.length+20,config.height,size.width/Math.max(1,size.height));controls.current?.target.copy(target);controls.current?.update();invalidate()}},[camera,size.width,size.height,config.length,config.width,config.height,reset,invalidate])
  return <>
    <hemisphereLight args={['#eaf3ff','#9b8870',1.15]}/><ambientLight intensity={.45}/><directionalLight position={[40,90,30]} intensity={2.5} castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-130} shadow-camera-right={130} shadow-camera-top={130} shadow-camera-bottom={-130} shadow-camera-far={400} shadow-bias={-.0003} shadow-normalBias={.08}/>
    <Appearance.Provider value={appearance}><group position={[0,-2,0]}>
      <mesh position={[0,-.25,0]} receiveShadow><boxGeometry args={[config.width+10,.5,config.length+20]}/><meshStandardMaterial color={dark?'#2f3e49':'#dce2e4'}/></mesh>
      <Parts positions={parts.boxes} size={[.92,1.35,1.08]} color="#d3b887" material={appearance.carton}/>
      <Parts positions={parts.bases} size={[1.02,.12,1.18]} color="#a58e69" material={appearance.wood} geometry={detailed?appearance.pallet:undefined}/>
      <Parts positions={parts.rails} size={[.045,.09,1.35]} color="#71858e"/>
      <lineSegments><bufferGeometry><bufferAttribute attach="attributes-position" args={[parts.braces,3]}/></bufferGeometry><lineBasicMaterial color="#89979e"/></lineSegments>
      <Parts positions={parts.posts} size={[.09,config.height,.09]} color="#003144"/>
      {g.aisleBays.map((bay,i)=><InternalTransfer key={bay} width={g.rackWidth} height={config.height} z={(bay+.5)*1.35-g.rackLength/2} index={i} rate={config.inbound+config.outbound}/>)}
      {ports.map(port=><group key={`${port.outbound}-${port.lane}`}>
        <Conveyor x={port.x} z={g.rackLength/2+3} outbound={port.outbound}/>
        <group position={[port.x,.025,g.rackLength/2+8.3]} rotation={[0,port.outbound?0:Math.PI,0]}>
          <Line points={[[0,0,-.8],[0,0,.8]]} color={port.outbound?'#003144':'#168078'} lineWidth={3}/>
          <Line points={[[-.5,0,.2],[0,0,.8],[.5,0,.2]]} color={port.outbound?'#003144':'#168078'} lineWidth={3}/>
        </group>
        <FlowPallet rate={port.rate} outbound={port.outbound} x={port.x} z={g.rackLength/2+3}/>
      </group>)}
      <Line points={[[-config.width/2,0,config.length/2+5],[config.width/2,0,config.length/2+5]]} color="#84979f"/>
    </group></Appearance.Provider>
    <OrbitControls ref={controls} onChange={()=>{if(controls.current)setDetailed(camera.position.distanceTo(controls.current.target)<Math.max(config.width,config.length)*1.15)}} makeDefault minDistance={8} maxDistance={1200} maxPolarAngle={Math.PI/2.05}/>
  </>
}
export default function AutomationConfigurator({storageKey="checkpoint.automation.v1",initialSettings,onSettingsChange}:{storageKey?:string;initialSettings?:any;onSettingsChange?:(value:any)=>void}){
  const [config,setConfig]=useState<Configuration>(()=>{try{return normalize(initialSettings??JSON.parse(localStorage.getItem(storageKey)||'null')??defaults)}catch{return defaults}})
  const dark=useDarkTheme(),floor=dark?'#2f3e49':'#dce2e4'
  const [reset,setReset]=useState(0),[plan,setPlan]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(true)
  const viewer=useRef<HTMLDivElement>(null),g=geometry(config),ports=conveyorLayout(config)
  useActiveToolInteraction(action=>{
    switch(action.action){
      case 'inspect':return {view:plan?'plan':'3d',views:['3d','plan'],actions:['set_view','reset_camera','calculate'],note:'Changes to saved dimensions and rates use update_active_tool with approval.'}
      case 'set_view':{const value=choose(action.value,['3d','plan']);setPlan(value==='plan');return {view:value}}
      case 'reset_camera':setReset(v=>v+1);return {camera_reset:true}
      case 'calculate':return {configuration:{...config,length:toFeet(config.length),width:toFeet(config.width),height:toFeet(config.height)},geometry:{...g,rackLength:toFeet(g.rackLength),rackWidth:toFeet(g.rackWidth)},ports:ports.map(p=>({...p,x:toFeet(p.x)})),units:'All dimensions in feet; inbound/outbound in pallets/hour.'}
      default:throw new Error('This interface action is not supported by Automation concept. Use inspect first.')
    }
  })
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(config));setSaved(true)}catch{setSaved(false)};onSettingsChange?.(config)},[config])
  function change(key:keyof Configuration,value:number){setConfig(c=>normalize({...c,[key]:value}))}
  function control(key:keyof Configuration,label:string,unit:string){const dimension=key==='length'||key==='width'||key==='height',min=dimension?toFeet(limits[key][0]):limits[key][0],max=key==='inbound'||key==='outbound'?conveyorLayout({...config,inbound:2000,outbound:2000}).filter(p=>p.outbound===(key==='outbound')).length*40:dimension?toFeet(limits[key][1]):limits[key][1],value=dimension?toFeet(config[key]):config[key],update=(n:number)=>change(key,dimension?n/FEET_PER_METER:n);return <div className="automation-control" key={key}><label htmlFor={'auto-'+key}>{label}</label><div className="automation-value"><NumberControl id={'auto-'+key} min={min} max={max} value={value} onChange={update}/><span>{unit}</span></div><input aria-label={label+' slider'} type="range" min={min} max={max} value={value} onChange={e=>update(Number(e.target.value))}/></div>}
  function exportConfig(){const blob=new Blob([JSON.stringify({configuration:{...config,length:toFeet(config.length),width:toFeet(config.width),height:toFeet(config.height)},concept:{...g,rackLength:toFeet(g.rackLength),rackWidth:toFeet(g.rackWidth)},units:'ft',classification:'Illustrative automation concept; capacity uses unvalidated geometry assumptions; throughput values are targets, not calculated performance.'},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='checkpoint-automation-concept.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  return <div className="automation-page"><div className="page-heading"><div><h1>ASRS Simulator</h1><p>Automated pallet storage · Concept study</p></div><Button variant="outline" onClick={exportConfig}><Download size={15}/> Export</Button></div>
    <div className="automation-workspace">
      <div className="automation-viewer" ref={viewer}>
        <div className="automation-toolbar"><div className="view-toggle"><Button variant="ghost" className={!plan?'selected':''} aria-pressed={!plan} onClick={()=>setPlan(false)}>3D view</Button><Button variant="ghost" className={plan?'selected':''} aria-pressed={plan} onClick={()=>setPlan(true)}>2D plan</Button></div><div><Button variant="ghost" size="icon" aria-label="Reset camera" onClick={()=>setReset(r=>r+1)}><RotateCcw size={17}/></Button><Button variant="ghost" size="icon" aria-label="Toggle fullscreen" onClick={()=>{const result=document.fullscreenElement?document.exitFullscreen():viewer.current?.requestFullscreen();result?.catch(()=>setError('Fullscreen is unavailable in this browser.'))}}><Maximize2 size={17}/></Button></div></div>
        {plan?<svg className="automation-plan" viewBox={`${-config.width/2-10} ${-config.length/2-10} ${config.width+20} ${config.length+24}`} role="img" aria-label="Top view of automated racking"><rect x={-config.width/2-5} y={-config.length/2-6} width={config.width+10} height={config.length+20} fill={floor}/>{Array.from({length:g.lanes},(_,i)=><rect key={i} x={laneCenter(i,g.lanes)-.5} y={-g.rackLength/2} width="1" height={g.rackLength} fill="#d3b887" stroke="#347d87" strokeWidth=".08"/>)}{g.aisleBays.map(bay=><g key={bay}><rect x={-g.rackWidth/2} y={bay*1.35-g.rackLength/2} width={g.rackWidth} height="1.35" fill={floor}/><path d={`M${-g.rackWidth/2},${(bay+.5)*1.35-g.rackLength/2} h${g.rackWidth}`} stroke="#71858e" strokeWidth=".12"/></g>)}{ports.map(p=><g key={p.lane}><rect x={p.x-.56} y={g.rackLength/2-1} width="1.12" height="8" fill={p.outbound?"#003144":"#34bab0"}/><g transform={`translate(${p.x} ${g.rackLength/2+8.3}) rotate(${p.outbound?0:180})`} fill="none" stroke={p.outbound?'#003144':'#168078'} strokeWidth=".18" strokeLinecap="round" strokeLinejoin="round"><path d="M0,-.8 V.8 M-.5,.2 L0,.8 L.5,.2"/></g></g>)}<text x="0" y={config.length/2+11} textAnchor="middle" fontSize="3" fill="#003144">{fmt(toFeet(config.width))} × {fmt(toFeet(config.length))} ft</text></svg>:<Canvas shadows frameloop="demand" camera={{fov:38,near:.1,far:3000}} dpr={[1,1.5]}><RackWorld config={config} reset={reset}/></Canvas>}
        <div className="automation-flow-status" aria-live="polite"><span>In <strong>{config.inbound}</strong> pallets/h</span><span>Out <strong>{config.outbound}</strong> pallets/h</span><small>{ports.filter(p=>!p.outbound).length} in / {ports.filter(p=>p.outbound).length} out conveyors · Preview 60×</small></div>
        <div className="automation-view-caption"><span>{fmt(toFeet(config.length))} × {fmt(toFeet(config.width))} × {fmt(toFeet(config.height))} ft</span><span>Drag to orbit · Scroll to zoom · Right drag to pan</span></div>
      </div>
      <aside className="automation-panel" aria-label="Storage configuration">
        <div className="automation-capacity"><label htmlFor="auto-capacity">Pallet capacity <span>Concept estimate · max 80,000</span></label><div><strong>{fmt(g.capacity)}</strong><span>positions</span></div><input id="auto-capacity" aria-label="Pallet capacity slider" type="range" min="0" max="80000" step="1000" value={Math.max(0,Math.min(80000,g.capacity))} onChange={e=>setConfig(c=>resizeForCapacity(c,Number(e.target.value)))}/></div>
        <section><h2>Throughput targets</h2>{control('inbound','Pallets in','/ hour')}{control('outbound','Pallets out','/ hour')}<p className="automation-note">Conveyor quantity adapts to the target (concept allowance: 40 pallets/h per conveyor). Transfers align with the first storage level. Equipment sizing requires validation.</p></section>
        <section><h2>Racking dimensions</h2>{control('length','Length','ft')}{control('width','Width','ft')}{control('height','Height','ft')}</section>
        <details className="automation-assumptions"><summary>Concept assumptions</summary><p>All displayed dimensions use feet. Continuous storage grid with internal shuttle transfer lanes. Illustrative spacing: 3.94 ft lanes, 4.43 ft pallet pitch, 6.56 ft levels and regularly spaced shuttle transfer lanes. Capacity counts the resulting conceptual positions. Conveyor openings are deducted from capacity. Equipment selection, loading, clearances and fire compliance require Checkpoint approval.</p></details>
        <Button variant="ghost" className="automation-reset" onClick={()=>setConfig({...defaults})}><RotateCcw size={14}/> Reset configuration</Button>{!onSettingsChange&&<p className="automation-note">{saved?'Saved on this browser':'Browser storage unavailable - export to keep this configuration.'}</p>}
      </aside>
    </div><p className="automation-disclaimer">Illustrative layout only. Dimensions describe the racking, not the building. This is not an engineered design or a quotation.</p>{error&&<p role="alert">{error}</p>}
  </div>
}
