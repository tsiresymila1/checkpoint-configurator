import {useEffect, useRef, useState} from 'react'
import {Check,FileText,LoaderCircle,Menu,Plus,Save,Settings2,ShieldCheck,Trash2,Upload,X,AlertTriangle} from 'lucide-react'
import {api,json} from './api'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Dialog, DialogContent, DialogTitle, DialogDescription} from '@/components/ui/dialog'
import AutomationConfigurator from './AutomationConfigurator'
import PalletCalculator from './PalletCalculator'
import ToolsSidebar from '@/components/tools-sidebar'
import {blank,type Document,type Project,type Requirement} from './types'
const projectKey='checkpoint.project.v1'
function mergeRequirements(items:Requirement[]){return blank().map(r=>items.find(i=>i.key===r.key)??r)}
let initialLoad:Promise<Project>|null=null
function firstProject(){
  if(initialLoad)return initialLoad
  initialLoad=(async()=>{
    const id=localStorage.getItem(projectKey)
    if(id){try{return await api<Project>('/projects/'+id)}catch(e){if(!(e instanceof Error)||e.message!=='Project not found.')throw e}}
    const p=await api<Project>('/projects',json({}))
    localStorage.setItem(projectKey,p.id)
    return api<Project>(`/projects/${p.id}/sample`,json({}))
  })().catch(e=>{initialLoad=null;throw e})
  return initialLoad
}
export default function App(){
  const [project,setProject]=useState<Project|null>(null)
  const [tab,setTab]=useState<'studio'|'documents'|'pallet'>(()=>window.location.hash==='#pallet'?'pallet':'studio')
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [modal,setModal]=useState<'settings'|'help'|null>(null)
  const [dirty,setDirty]=useState(false)
  const [menuOpen,setMenuOpen]=useState(false)
  const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>{
    const saved=localStorage.getItem('checkpoint.sidebar.collapsed')
    return saved===null?window.innerWidth<1100:saved==='true'
  })
  useEffect(()=>{localStorage.setItem('checkpoint.sidebar.collapsed',String(sidebarCollapsed))},[sidebarCollapsed])
  const fileInput=useRef<HTMLInputElement>(null)
  const operation=useRef(false)
  function adopt(p:Project){setProject({...p,requirements:mergeRequirements(p.requirements)});setDirty(false)}
  async function load(){try{adopt(await firstProject())}catch(e){setError((e as Error).message)}}
  useEffect(()=>{void load()},[])
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t)},[notice])
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler)},[dirty])
  async function run(label:string,action:()=>Promise<void>){
    if(operation.current)return
    operation.current=true;setBusy(label);setError('')
    try{await action()}catch(e){setError((e as Error).message)}finally{operation.current=false;setBusy('')}
  }
  async function save(p=project){if(!p)return;const saved=await api<Project>('/projects/'+p.id,json({name:p.name,brief:p.brief,requirements:p.requirements},'PUT'));adopt(saved);return saved}
  const sample=!!project?.requirements.some(r=>r.source==='Sample brief')
  async function upload(files:FileList|File[]|null){
    if(!files||!project)return
    const list=Array.from(files)
    if(!list.length)return
    await run('Uploading documents',async()=>{
      let latest=await save()??project
      for(const file of list){const form=new FormData();form.append('file',file);latest=await api<Project>(`/projects/${project.id}/documents`,{method:'POST',body:form});adopt(latest)}
      setNotice(`${list.length} document${list.length>1?'s':''} uploaded. Stored as project reference files.`)
    })
    if(fileInput.current)fileInput.current.value=''
  }
  async function newProject(){await run('Creating project',async()=>{await save();const p=await api<Project>('/projects',json({}));localStorage.setItem(projectKey,p.id);initialLoad=Promise.resolve(p);adopt(p);localStorage.removeItem('checkpoint.automation.v1');setTab('studio')})}
  function documentRow(d:Document){return <div className="document-row" key={d.id}><div className={`file-icon ${d.status==='cad_pending'?'cad':''}`}><FileText size={18}/></div><div className="document-info"><strong title={d.name}>{d.name}</strong><span>{d.kind} · {(d.bytes/1024).toFixed(0)} KB</span><small>{d.detail}</small></div><Button variant="ghost" className="icon-button subtle" disabled={!!busy} title={'Remove '+d.name} aria-label={'Remove '+d.name} onClick={()=>void run('Removing document',async()=>{await save();adopt(await api<Project>(`/projects/${project!.id}/documents/${d.id}`,{method:'DELETE'}))})}><Trash2 size={15}/></Button></div>}
  return <div className={`app-shell tools-layout ${sidebarCollapsed?'sidebar-collapsed':''}`}>
    <header className="app-header"><Button variant="ghost" size="icon" className="tools-menu-button" aria-label="Open tools navigation" aria-expanded={menuOpen} onClick={()=>setMenuOpen(true)}><Menu size={20}/></Button>
      <a className="brand" href="#" aria-label="Checkpoint Group home" onClick={e=>{e.preventDefault();setTab('studio')}}><img src="/brand/checkpoint-group-white.svg" alt="Checkpoint Group" width="170" height="40"/></a>
      <div className="header-actions"><Button variant="ghost" className="header-new" disabled={!!busy||!project} onClick={()=>void newProject()}><Plus size={16}/><span>New project</span></Button></div>
    </header>
    <ToolsSidebar collapsed={sidebarCollapsed} mobileOpen={menuOpen} documentsSelected={tab==='documents'} palletSelected={tab==='pallet'} onPallet={()=>setTab('pallet')} onToggle={()=>setSidebarCollapsed(v=>!v)} onMobileOpenChange={setMenuOpen} onConfigurator={()=>setTab('studio')} onDocuments={()=>setTab('documents')} onSettings={()=>setModal('settings')} onHelp={()=>setModal('help')}/>
    <main>
      {error&&tab!=='documents'&&<div className="message error" role="alert">{error}<Button variant="ghost" onClick={()=>setError('')}>Dismiss</Button></div>}
      {tab==='studio'?<AutomationConfigurator key={project?.id??'loading'}/>:tab==='pallet'?<PalletCalculator/>:<div className="main-content">
        <div className="page-heading"><div><h1>Project documents</h1><div className="project-name-row"><label className="sr-only" htmlFor="project-name">Project name</label><Input id="project-name" value={project?.name??''} placeholder="Project name" maxLength={120} disabled={!project||!!busy} onChange={e=>{if(project){setProject({...project,name:e.target.value});setDirty(true)}}}/>{sample&&<span className="sample-label">Sample</span>}</div></div><div className="heading-actions"><Button variant="outline" className="button secondary" disabled={!project||!!busy||!dirty} onClick={()=>void run('Saving project',async()=>{await save();setNotice('Project saved.')})}><Save size={15}/><span>{dirty?'Save changes':'Saved'}</span></Button></div></div>
        {error&&<div className="message error" role="alert"><AlertTriangle size={18}/><span>{error}</span>{!project&&<Button variant="ghost" onClick={()=>void load()}>Retry connection</Button>}<Button variant="ghost" className="icon-button" onClick={()=>setError('')} aria-label="Dismiss error"><X size={15}/></Button></div>}
        {notice&&<div className="message notice" role="status"><Check size={17}/><span>{notice}</span><Button variant="ghost" className="icon-button" onClick={()=>setNotice('')} aria-label="Dismiss notification"><X size={15}/></Button></div>}
        <section className="panel documents-page"><div className="panel-heading"><h2>Project files</h2><span className="document-total">{project?.documents.length??0} of 10 files</span><Button variant="outline" className="button secondary small" disabled={!!busy||!project} onClick={()=>fileInput.current?.click()}><Plus size={16}/> Add documents</Button></div><p className="panel-description">Project reference files. Documents are stored locally; CAD geometry is not imported into the configurator.</p>{project?.documents.length?project.documents.map(documentRow):<div className="empty-documents"><h3>No documents uploaded</h3><p>Add a client brief, specification or warehouse plan.</p><Button variant="outline" className="button secondary" disabled={!project||!!busy} onClick={()=>fileInput.current?.click()}><Upload size={16}/> Browse files</Button></div>}<p className="document-footnote">Files are stored on this computer. Configuration is manual; uploaded files do not change the layout.</p></section>
      </div>}
    </main>
    <input ref={fileInput} type="file" accept=".pdf,.txt,.dwg,.dxf,.ifc,.step,.stp" multiple hidden onChange={e=>void upload(e.target.files)}/>
    {busy&&<div className="operation-status" role="status"><LoaderCircle size={15} className="spin"/>{busy}…</div>}
    <Dialog open={modal!==null} onOpenChange={open=>{if(!open)setModal(null)}}><DialogContent className="modal" showCloseButton={false} aria-describedby="dialog-description"><Button variant="ghost" className="icon-button modal-close" aria-label="Close dialog" onClick={()=>setModal(null)}><X size={19}/></Button><div className="modal-icon">{modal==='settings'?<Settings2 size={23}/>:<ShieldCheck size={23}/>}</div><DialogTitle>{modal==='settings'?'Workspace settings':'Design assumptions'}</DialogTitle><DialogDescription id="dialog-description">{modal==='settings'?'Connection and usage information for this local workspace.':'Calculation assumptions and checks required before approval.'}</DialogDescription>{modal==='settings'?<><p>The configurator runs manually, without an AI service.</p><div className="settings-row"><span>Configuration storage</span><strong>This browser</strong></div><div className="settings-row"><span>Project documents</span><strong>Local server</strong></div><p>Export the configuration to keep a portable copy.</p></>:<><p>Adjust pallet capacity or racking dimensions to update the concept immediately. Inbound and outbound rates are requirements, not guaranteed performance.</p><p>Concept capacity uses illustrative storage spacing. Checkpoint must validate the selected storage system, structural loads, operating clearances, fire compliance and equipment performance.</p></>}</DialogContent></Dialog>
  </div>
}
