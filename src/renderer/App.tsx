import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Box, Boxes, Check, ChevronDown, CircleHelp, Copy, Download, FilePlus2, FolderOpen, GitBranch, Grid2X2, Hand, History, Layers2, LoaderCircle, Magnet, Map as MapIcon, Moon, MousePointer2, PanelRight, PencilRuler, Plus, Redo2, Route, Ruler, Save, Settings2, ShieldCheck, SquareDashed, StickyNote, Sun, Undo2, X, Zap } from 'lucide-react'
import { Library } from './components/Library'
import { Inspector } from './components/Inspector'
import { MapCanvas } from './components/MapCanvas'
import { Dialogs } from './components/Dialogs'
import { activeData, useEditor, type Tool } from './store'
import { openProject, saveProject } from './files'
import { areaM2, machineAreaM2 } from '../core/geometry'
import { findIssues } from '../core/issues'
import { decodeProject, encodeProject, objectTypeSchema, parseProject, upgradeMachineCard } from '../core/files'
import type { Item, Project } from '../core/model'
const View3D=lazy(()=>import('./components/View3D'))
function Brand(){return <svg viewBox="0 0 28 28" width="25" height="25" fill="none" aria-hidden="true"><path d="M4 23V12l7 4V8l7 4V5h5v18H4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M8 20v-2m6 2v-2m6 2v-2" stroke="currentColor" strokeWidth="1.8"/></svg>}
export default function App(){
  const s=useEditor(),{floor,layout}=activeData(s.project,s.floorId),[recovery,setRecovery]=useState<Project|null>(null),[mobileLibrary,setMobileLibrary]=useState(false),[mobileDetails,setMobileDetails]=useState(false),recoveryRead=useRef(false),copied=useRef<Item|null>(null)
  const issues=useMemo(()=>findIssues(layout.items,s.project.types,floor),[layout.items,s.project.types,floor])
  const typeMap=new Map(s.project.types.map(t=>[t.id,t])),machines=layout.items.filter(i=>i.status!=='removing'),power=machines.reduce((sum,i)=>sum+(typeMap.get(i.typeId)?.powerKw??0),0),unrated=machines.filter(i=>typeMap.get(i.typeId)?.powerKw===undefined).length
  const occupied=machines.reduce((sum,i)=>{const t=typeMap.get(i.typeId);return sum+(t?machineAreaM2(t):0)},0),dirty=s.project!==s.savedProject
  const setTool=(tool:Tool)=>{useEditor.setState({tool,mode:tool==='sketch'?'measure':s.mode==='3d'?'plan':s.mode})}
  useEffect(()=>{document.documentElement.dataset.theme=s.theme;localStorage.setItem('factory-theme',s.theme)},[s.theme])
  useEffect(()=>{document.title=`${s.project.name} · LayoutLab`;window.desktop?.dirty(dirty)},[s.project.name,dirty])
  useEffect(()=>{
    if(recoveryRead.current)return;recoveryRead.current=true
    const init=async()=>{
      try{
        const storedCards=JSON.parse(localStorage.getItem('factory-library')??'[]') as unknown[]
        if(Array.isArray(storedCards)){
          const cards=storedCards.flatMap(v=>{try{return [upgradeMachineCard(objectTypeSchema.parse(v))]}catch{return []}})
          if(cards.length){const current=useEditor.getState().project;const project={...current,types:[...current.types.filter(t=>!cards.some(c=>c.id===t.id)),...cards]};useEditor.setState({project,savedProject:project})}
        }
        const bytes=await window.desktop?.recovery(),stored=localStorage.getItem('factory-recovery')
        const recovered=bytes?decodeProject(Uint8Array.from(bytes)):stored?parseProject(JSON.parse(stored)):null
        if(recovered){setRecovery(recovered);useEditor.setState({dialog:'recovery'})}
      }catch{useEditor.getState().notify('A saved recovery copy could not be read. Open your last .factory file to recover the plan.',true)}
    };void init()
  },[])
  useEffect(()=>{
    if(!dirty)return
    const id=setTimeout(()=>{
      try{localStorage.setItem('factory-recovery',JSON.stringify(s.project));if(window.desktop)void window.desktop.autosave(Array.from(encodeProject(s.project))).catch(()=>s.notify('Recovery could not be saved. Save the project to a file.',true))}
      catch{s.notify('Recovery storage is full. Save your project to a file.',true)}
    },1000)
    return()=>clearTimeout(id)
  },[s.project,dirty])
  useEffect(()=>{
    const persist=()=>{const current=useEditor.getState();if(current.project===current.savedProject)return;try{localStorage.setItem('factory-recovery',JSON.stringify(current.project));if(window.desktop)void window.desktop.autosave(Array.from(encodeProject(current.project))).catch(()=>current.notify('Recovery could not be saved. Save the project to a file.',true))}catch{current.notify('Recovery storage is full. Save the project to a file.',true)}}
    const interval=setInterval(persist,15000)
    window.addEventListener('beforeunload',persist)
    return()=>{clearInterval(interval);window.removeEventListener('beforeunload',persist)}
  },[])
  useEffect(()=>{
    try{const previous=JSON.parse(localStorage.getItem('factory-library')??'[]') as unknown[];const saved=Array.isArray(previous)?previous.map(v=>objectTypeSchema.safeParse(v)).filter(v=>v.success).map(v=>v.data!):[];const cards=new Map([...saved,...s.project.types.filter(t=>!t.id.startsWith('builtin-'))].map(t=>[t.id,t]));localStorage.setItem('factory-library',JSON.stringify([...cards.values()]))}catch{s.notify('Your machine library could not be saved. Save the project to keep its cards.',true)}
  },[s.project.types])
  useEffect(()=>{if(!s.toast||s.toastError)return;const timeout=setTimeout(()=>useEditor.setState({toast:''}),5000);return()=>clearTimeout(timeout)},[s.toast,s.toastError])
  useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(useEditor.getState().project!==useEditor.getState().savedProject&&!window.desktop){event.preventDefault();event.returnValue=''}};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload)},[])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(s.dialog||(e.target as HTMLElement).matches('input,textarea,select,[contenteditable="true"]'))return
      const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase(),item=layout.items.find(i=>i.id===s.selected)
      const duplicate=(source:Item)=>{const id=crypto.randomUUID();if(s.execute({type:'add-item',floorId:s.floorId,item:{...source,id,x:source.x+300,y:source.y+300,label:`${source.label} copy`,locked:false}}))useEditor.setState({selected:id})}
      if(mod){
        if(['s','o','n','z','y','d','c','v'].includes(key))e.preventDefault()
        switch(key){case's':void saveProject(e.shiftKey);break;case'o':void openProject();break;case'n':useEditor.setState({dialog:'new'});break;case'z':if(s.mode!=='3d'){if(e.shiftKey)s.redo();else s.undo()}break;case'y':if(s.mode!=='3d')s.redo();break;case'd':if(item&&s.mode==='plan')duplicate(item);break;case'c':if(item)copied.current={...item};break;case'v':if(copied.current&&s.mode==='plan')duplicate(copied.current);break}return
      }
      if(key==='escape'){useEditor.setState({selected:null,tool:'select'});return}
      if(['arrowleft','arrowright','arrowup','arrowdown'].includes(key)&&item&&s.mode==='plan'){
        e.preventDefault();const step=e.shiftKey?100:10
        s.execute({type:'update-item',floorId:s.floorId,id:item.id,patch:{x:item.x+(key==='arrowright'?step:key==='arrowleft'?-step:0),y:item.y+(key==='arrowdown'?step:key==='arrowup'?-step:0)}});return
      }
      if(key==='delete'&&item&&s.mode==='plan'){if(s.execute({type:'remove-item',floorId:s.floorId,id:item.id}))useEditor.setState({selected:null});return}
      if(key==='r'&&item&&s.mode==='plan'){s.execute({type:'update-item',floorId:s.floorId,id:item.id,patch:{angle:(item.angle+90)%360}});return}
      switch(key){case'm':useEditor.setState({mode:'measure',tool:'select'});break;case'p':useEditor.setState({mode:'plan',tool:'select'});break;case'a':useEditor.setState({dialog:'machine'});break;case'f':useEditor.setState({zoom:1,fitNonce:s.fitNonce+1});break;case'3':useEditor.setState({mode:'3d',tool:'select'});break;case'/':e.preventDefault();document.querySelector<HTMLInputElement>('[aria-label="Search machines"]')?.focus();break}
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[s,layout.items])
  const newOption=()=>{const next=String.fromCharCode(65+s.project.options.length);s.execute({type:'duplicate-option',id:crypto.randomUUID(),name:`Option ${next}`});s.notify(`Option ${next} created from the current layout.`)}
  return <div className={`app-shell ${mobileLibrary?'mobile-library-open':''} ${mobileDetails?'mobile-details-open':''}`}>
    <a className="skip-link" href="#main-editor">Skip to plan</a>
    <header className="app-header"><button className="brand" onClick={()=>useEditor.setState({dialog:'new'})} aria-label="LayoutLab, new or open project"><span className="brand-mark"><Brand/></span><span>Layout<span className="brand-light">Lab</span></span></button><div className="header-divider"/><div className="project-breadcrumb"><span className="breadcrumb-label">Projects</span><ChevronDown size={12} className="breadcrumb-chevron"/><button onClick={()=>{const name=window.prompt('Project name:',s.project.name);if(name?.trim())s.execute({type:'rename',name:name.trim()})}}>{s.project.name}<ChevronDown size={14}/></button><span className="preview-badge">Preview</span></div><span className="save-indicator">{s.saving?<LoaderCircle size={13} className="spin"/>:dirty?<span className="unsaved-dot"/>:<Check size={14}/>}<span>{s.saving?'Saving…':dirty?'Unsaved changes':'No unsaved changes'}</span></span><div className="header-actions"><details className="dropdown" onClick={e=>{if((e.target as HTMLElement).closest('button'))e.currentTarget.removeAttribute('open')}}><summary>File<ChevronDown size={13}/></summary><div className="dropdown-menu"><button onClick={()=>useEditor.setState({dialog:'new'})}><FilePlus2 size={15}/>New project<kbd>Ctrl N</kbd></button><button onClick={()=>void openProject()}><FolderOpen size={15}/>Open project<kbd>Ctrl O</kbd></button><button onClick={()=>void saveProject()}><Save size={15}/>Save project<kbd>Ctrl S</kbd></button><button onClick={()=>void saveProject(true)}><Copy size={15}/>Save a copy</button></div></details><button className="icon-button" title="Revision notes" aria-label="Revision notes" onClick={()=>useEditor.setState({dialog:'revisions'})}><History size={19}/></button><button className="outline-button save-button" disabled={s.saving} onClick={()=>void saveProject()}><Save size={16}/><span>Save project</span></button><button className="primary-button" onClick={()=>useEditor.setState({dialog:'export'})}><Download size={16}/><span>Export</span><ChevronDown size={13}/></button></div></header>
    <div className="mode-bar"><div className="mode-switch" aria-label="Editor mode">{([{id:'measure',label:'Measure',icon:Ruler},{id:'plan',label:'Plan',icon:MapIcon},{id:'3d',label:'3D view',icon:Box}] as const).map(m=><button key={m.id} className={s.mode===m.id?'active':''} aria-pressed={s.mode===m.id} onClick={()=>useEditor.setState({mode:m.id,tool:'select'})}><m.icon size={17}/>{m.label}{s.mode===m.id&&<span className="mode-active-dot"/>}</button>)}</div><span className="mode-caption">{s.mode==='measure'?'Build from real measurements':s.mode==='plan'?'Arrange your factory, with confidence':'A different perspective on your plan'}</span><div className="mode-bar-right"><span><ShieldCheck size={14}/>{window.desktop?'Offline ready':'Runs on your device'}</span><button className="icon-button" aria-label="Keyboard shortcuts" onClick={()=>useEditor.setState({dialog:'help'})}><CircleHelp size={18}/></button></div></div>
    <div className="workspace"><nav className="navigation-rail" aria-label="Workspace panels"><button className={`rail-button ${s.panel==='library'?'active':''}`} title="Object library" aria-label="Object library" onClick={()=>{useEditor.setState({panel:'library'});setMobileLibrary(!mobileLibrary);setMobileDetails(false)}}><Boxes size={21}/></button><button className={`rail-button ${s.panel==='objects'?'active':''}`} title="Objects on this floor" aria-label="Objects on this floor" onClick={()=>{useEditor.setState({panel:'objects'});setMobileLibrary(true);setMobileDetails(false)}}><Layers2 size={21}/></button><button className="rail-button" title="Measurements" aria-label="Building measurements" onClick={()=>useEditor.setState({mode:'measure',dialog:'measure'})}><PencilRuler size={21}/></button><span className="rail-separator"/><button className="rail-button" title="Export drawings" aria-label="Export drawings" onClick={()=>useEditor.setState({dialog:'export'})}><Download size={20}/></button><button className="rail-button mobile-detail-button" title="Details" aria-label="Toggle object details" onClick={()=>{setMobileDetails(!mobileDetails);setMobileLibrary(false)}}><PanelRight size={20}/></button><div className="rail-bottom"><button className="rail-button" aria-label={s.theme==='light'?'Use dark theme':'Use light theme'} title="Switch theme" onClick={()=>useEditor.setState({theme:s.theme==='light'?'dark':'light'})}>{s.theme==='light'?<Moon size={20}/>:<Sun size={20}/>}</button><button className="rail-button" title="Keyboard shortcuts" aria-label="Help" onClick={()=>useEditor.setState({dialog:'help'})}><CircleHelp size={20}/></button><span className="profile-avatar" title="Local workspace">AM</span></div></nav>
      <Library/>
      <main className="editor-main" id="main-editor" tabIndex={-1}><div className="canvas-toolbar"><div className="history-controls"><button className="icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!s.past.length||s.mode==='3d'} onClick={s.undo}><Undo2 size={17}/></button><button className="icon-button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!s.future.length||s.mode==='3d'} onClick={s.redo}><Redo2 size={17}/></button></div><span className="toolbar-divider"/><div className="drawing-tools">{([{id:'select',icon:MousePointer2,label:'Select'},{id:'pan',icon:Hand,label:'Pan'},...(s.mode==='measure'?[{id:'sketch',icon:PencilRuler,label:'Sketch'}]:[{id:'area',icon:SquareDashed,label:'Area'},{id:'walkway',icon:ArrowUpRight,label:'Walkway'},{id:'route',icon:Route,label:'Route'},{id:'note',icon:StickyNote,label:'Note'}])] as {id:Tool;icon:typeof Hand;label:string}[]).map(t=><button key={t.id} className={`tool-button ${s.tool===t.id?'active':''}`} aria-label={t.label} aria-pressed={s.tool===t.id} disabled={s.mode==='3d'} title={t.label} onClick={()=>setTool(t.id)}><t.icon size={17}/><span>{t.label}</span></button>)}{s.mode==='plan'&&<button className="tool-button flow-tool" type="button" aria-label="Material flow" title="Connect machines and areas" onClick={()=>useEditor.setState({dialog:'flow',tool:'select'})}><GitBranch size={17}/><span>Material flow</span></button>}</div><div className="canvas-toolbar-right"><button className={`icon-button ${s.grid?'active':''}`} title="Toggle grid" aria-label="Toggle grid" aria-pressed={s.grid} onClick={()=>useEditor.setState({grid:!s.grid})}><Grid2X2 size={17}/></button><button className={`icon-button ${s.snap?'active':''}`} title="Snap to 100 mm" aria-label="Toggle 100 mm snap" aria-pressed={s.snap} onClick={()=>useEditor.setState({snap:!s.snap})}><Magnet size={17}/></button><button className={`icon-button ${s.dimensions?'active':''}`} title="Toggle dimensions" aria-label="Toggle dimensions" aria-pressed={s.dimensions} onClick={()=>useEditor.setState({dimensions:!s.dimensions})}><Ruler size={17}/></button></div></div>
        {s.mode==='3d'?<Suspense fallback={<div className="view-fallback">Opening 3D view…</div>}><View3D/></Suspense>:<MapCanvas/>}
        <div className="floor-options-bar"><button className="floor-tab"><Layers2 size={14}/>{floor.name}<span className="count">1</span></button><div className="option-tabs" aria-label="Layout options">{s.project.options.map(option=><button className={option.id===s.project.activeOptionId?'active':''} key={option.id} onClick={()=>{s.execute({type:'activate-option',id:option.id});useEditor.setState({selected:null})}}>{option.name}</button>)}<button aria-label="Duplicate layout as a new option" className="add-option" title="Duplicate current option" onClick={newOption}><Plus size={14}/></button></div><span className="shared-building-note"><ShieldCheck size={12}/>{s.mode==='measure'?'Measurements shared across options':'Building locked in Plan mode'}</span></div>
        <div className="plan-summary"><div><span>Floor area</span><strong>{areaM2(floor.corners).toFixed(0)}<small>m²</small></strong></div><div><span>Objects placed</span><strong>{machines.length}<small>on this floor</small></strong></div><div><span>Machine footprints</span><strong>{occupied.toFixed(1)}<small>m²</small></strong></div><div className="power-summary"><span><Zap size={12}/>Connected power</span><strong>{+power.toFixed(2)}<small>kW</small></strong><span className="unrated-note">{unrated} without a rating</span></div><button className={`resolve-button ${issues.length?'has-issues':''}`} onClick={()=>useEditor.setState({dialog:'issues'})}><span className="resolve-dot"/><div><strong>{issues.length?`${issues.length} items to review`:'Review your measurements'}</strong><span>{issues.length?'Check overlaps and working space':`${floor.corners.filter(c=>c.square==='assumed').length} corners assumed square`}</span></div><ArrowUpRight size={16}/></button></div>
      </main><Inspector/>
    </div>
    <footer className="status-bar"><div><span className="online-dot"/>Local workspace<span className="status-divider"/><span>Measured between inside faces</span></div><div><label>Units<select aria-label="Display units" value={s.project.unit} onChange={e=>s.execute({type:'set-unit',unit:e.target.value as 'metric'|'imperial'})}><option value="metric">Metric (mm)</option><option value="imperial">Feet & inches</option></select></label><span className="status-divider"/><button onClick={()=>useEditor.setState({dialog:'help'})}><Settings2 size={12}/>Shortcuts</button><span className="version-label">v0.1 · Development</span></div></footer>
    {s.toast&&<div className={`toast ${s.toastError?'error':''}`} role={s.toastError?'alert':'status'}><span>{s.toastError?<CircleHelp size={17}/>:<Check size={17}/>}</span><p>{s.toast}</p><button className="icon-button" aria-label="Dismiss notification" onClick={()=>useEditor.setState({toast:''})}><X size={15}/></button></div>}
    <Dialogs recovery={recovery} onRecovered={()=>setRecovery(null)}/>
  </div>
}
