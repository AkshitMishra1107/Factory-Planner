import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Box, Check, Download, FilePlus2, FileUp, FolderOpen, Info, LoaderCircle, Plus, Ruler, X } from 'lucide-react'
import { activeData, placeMachine, useEditor } from '../store'
import { createProject, productionLineProject, sampleProject } from '../../../data/sample'
import { categoryOf } from '../../../data/library'
import { parseLength } from '../../core/units'
import { distance } from '../../core/geometry'
import { findIssues } from '../../core/issues'
import type { Floor, Measurement, ObjectType, Point, Project } from '../../core/model'
import { footprintPath } from '../footprintPath'
import { FlowEditor, MarkAreaEditor } from './FlowEditor'
import { FloorImportEditor } from './FloorImportEditor'
import { appearanceOptions, inferAppearance, type Appearance } from '../../core/appearance'
import { DXF_UNITS, parseDxfFootprint, type DxfUnit } from '../../core/dxf-import'
import type { SolveResult } from '../../core/solver'
import { download, openProject } from '../files'
import { mapStage } from './MapCanvas'
import { exportCsv, exportDxf, exportDrawing } from '../../print/exports'

function Modal({ title,description,children,wide=false,className='' }: {title:string;description?:string;children:ReactNode;wide?:boolean;className?:string}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} className={`modal ${wide?'wide':''} ${className}`} aria-labelledby="modal-title" onCancel={()=>useEditor.setState({dialog:null})} onClick={e=>{if(e.target===e.currentTarget)useEditor.setState({dialog:null})}}>
    <header className="modal-heading"><div><h2 id="modal-title">{title}</h2>{description&&<p>{description}</p>}</div><button className="icon-button" aria-label="Close dialog" onClick={()=>useEditor.setState({dialog:null})}><X size={20}/></button></header>{children}
  </dialog>
}
function NewProjectDialog() {
  const s=useEditor(),[error,setError]=useState('')
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();const data=new FormData(e.currentTarget)
    try {
      if(!String(data.get('name')).trim())throw new Error('Enter a factory name.')
      const width=parseLength(String(data.get('width'))),depth=parseLength(String(data.get('depth'))),height=parseLength(String(data.get('height')))
      if(width<1000||depth<1000||height<100)throw new Error('Use a floor at least 1 m wide and deep, with a positive height.')
      if(s.project!==s.savedProject&&!window.confirm('Create a new project? Save your current project first to keep its changes.'))return
      const project=createProject(String(data.get('name')).trim(),width,depth);project.buildings[0].floors[0].height=height;project.buildings[0].floors[0].walls.forEach(w=>w.height=height);project.buildings[0].roof.eaves=height;project.buildings[0].roof.ridge=height+1500
      s.load(project);useEditor.setState({savedProject:s.project});s.notify('New factory created. Add your measurements, then place machines.')
    }catch(e){setError(e instanceof Error?e.message:'Check the project details.')}
  }
  return <Modal title="Start a factory plan" description="From the measurements you have, to a plan you can use."><form onSubmit={submit} className="modal-form">
    <label className="field"><span>Factory name</span><input name="name" required maxLength={100} autoFocus placeholder="e.g. Mishra Engineering Works"/></label>
    <div className="two-fields"><label className="field"><span>Inside length</span><input name="width" required defaultValue="24m"/></label><label className="field"><span>Inside width</span><input name="depth" required defaultValue="16m"/></label></div>
    <label className="field"><span>Floor height</span><input name="height" required defaultValue="4000 mm"/></label><p className="field-hint">Each field accepts mm, cm, m, ft and in. Wall thickness starts at 230 mm.</p>
    {error&&<p className="inline-error" role="alert">{error}</p>}
    <div className="modal-footer"><button type="button" className="outline-button" onClick={()=>void openProject()}><FolderOpen size={16}/>Open project</button><button className="primary-button" type="submit"><FilePlus2 size={16}/>Create project</button></div>
    <button type="button" className="outline-button" onClick={()=>useEditor.setState({dialog:'import-floor'})}><FileUp size={17}/>Import floor plan</button>
    <button type="button" className="sample-link" onClick={()=>{if(s.project!==s.savedProject&&!window.confirm('Replace your unsaved project with the sample?'))return;s.load(sampleProject())}}>Explore the sample factory <ArrowRight size={14}/></button>
    <button type="button" className="sample-link" onClick={()=>{if(s.project!==s.savedProject&&!window.confirm('Replace your unsaved project with the production line sample?'))return;s.load(productionLineProject())}}>Explore the production line <ArrowRight size={14}/></button>
  </form></Modal>
}
type ImportedMachine = { length: number; width: number; height?: number; outline?: Point[]; footprint?: ObjectType['footprint']; cadMesh?: ObjectType['cadMesh']; summary: string }

function FootprintPreview({ machine, fromCad }: {machine: ImportedMachine; fromCad: boolean}) {
  const points = machine.outline ?? [{x:0,y:0},{x:machine.length,y:0},{x:machine.length,y:machine.width},{x:0,y:machine.width}]
  const margin = Math.max(machine.length,machine.width)*.14
  return <div className="cad-preview"><svg role="img" aria-label={fromCad?'Imported plan footprint':'Entered plan footprint'} viewBox={`${-margin} ${-margin} ${machine.length+2*margin} ${machine.width+2*margin}`}>
    <path d={footprintPath(machine.footprint??[{outer:points,holes:[]}])} fillRule="evenodd" fill="var(--blue-soft)" stroke="var(--blue)" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
  </svg><dl><div><dt>Length</dt><dd>{machine.length.toLocaleString()} mm</dd></div><div><dt>Width</dt><dd>{machine.width.toLocaleString()} mm</dd></div><div><dt>Height</dt><dd>{machine.height ? `${machine.height.toLocaleString()} mm` : 'Unspecified'}</dd></div></dl><p>{machine.summary}</p></div>
}

function MachineDialog() {
  const s=useEditor(),[error,setError]=useState(''),[working,setWorking]=useState(false)
  const [appearance,setAppearance]=useState<Appearance|'auto'>('auto'),[description,setDescription]=useState(''),[name,setName]=useState('')
  const [file,setFile]=useState<File|null>(null),[unit,setUnit]=useState<DxfUnit|''>(''),[imported,setImported]=useState<ImportedMachine|null>(null),[importBusy,setImportBusy]=useState(false)
  const [manual,setManual]=useState({length:'',width:'',height:''}),[dragging,setDragging]=useState(false)
  const dxf=file?.name.toLowerCase().endsWith('.dxf')
  const selectFile=(next:File|null)=>{
    setDragging(false)
    if(next&&!/\.(dxf|glb|step|stp)$/i.test(next.name)){setError('Choose a DXF, STEP or GLB file.');return}
    if(next===file)return
    setImported(null);setImportBusy(!!next);setFile(next);setUnit('');setError('')
    if(next&&!name.trim())setName(next.name.replace(/\.[^.]+$/,'').slice(0,100))
  }
  const changeUnit=(value:DxfUnit|'')=>{
    if(value===unit)return
    setImported(null);setImportBusy(true);setUnit(value)
  }
  const suggested=appearanceOptions[appearance==='auto'?inferAppearance(name,description):appearance]
  let preview=imported
  try {
    const length=imported?.length??parseLength(manual.length),width=imported?.width??parseLength(manual.width)
    const height=imported?.height??(manual.height.trim()?parseLength(manual.height):undefined)
    if(length&&width&&(!file||imported))preview={...imported,length,width,height,summary:imported?.summary??`3D appearance: ${suggested}.`}
  }catch { /* Keep showing imported dimensions if manual dimensions are incomplete. */ }
  useEffect(()=>{
    setImported(null)
    if(!file){setImportBusy(false);return}
    let current=true
    setImportBusy(true);setError('')
    const read=async()=>{
      try {
        if(dxf){
          if(file.size>8*1024*1024)throw new Error('Choose an ASCII DXF under 8 MB.')
          const result=parseDxfFootprint(await file.text(),unit||undefined)
          if(current)setImported({length:result.length,width:result.width,outline:result.points,summary:`DXF footprint · ${result.unit} ${result.unitSource==='header'?'from file':'selected'}. Enter height to extrude it in 3D.`})
        }else{
          const {importCadModel}=await import('../cad-model')
          const model=await importCadModel(file)
          if(current)setImported({length:model.length,width:model.width,height:model.height,cadMesh:model.mesh,footprint:model.footprint,summary:'Top projection of the imported 3D geometry.'})
        }
      }catch(e){if(current)setError(e instanceof Error?e.message:'The CAD file could not be read.')}
      finally{if(current)setImportBusy(false)}
    }
    void read()
    return()=>{current=false}
  },[file,unit,dxf])
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();const data=new FormData(e.currentTarget),id=`custom-${crypto.randomUUID()}`
    try {
      if(!String(data.get('name')).trim())throw new Error('Enter a machine name.')
      if(file&&!imported)throw new Error('Resolve the CAD import error or remove the file before saving.')
      const length=imported?.length??parseLength(String(data.get('length'))),width=imported?.width??parseLength(String(data.get('width'))),height=imported?.height??parseLength(String(data.get('height')||'0'))
      if(!length||!width)throw new Error('Length and width must be greater than zero.')
      const powerText=String(data.get('power')||''),power=powerText?Number(powerText):undefined
      const weightText=String(data.get('weight')||''),weight=weightText?Number(weightText):undefined
      if((power!==undefined&&(!Number.isFinite(power)||power<0))||(weight!==undefined&&(!Number.isFinite(weight)||weight<0)))throw new Error('Power and weight must be positive numbers or blank.')
      const ok=s.execute({type:'put-type',object:{id,name:name.trim(),length,width,height:height||undefined,appearance:appearance==='auto'?inferAppearance(name,description):appearance,outline:imported?.outline,footprint:imported?.footprint,cadMesh:imported?.cadMesh,powerKw:power,weightKg:weight,space:{front:parseLength(String(data.get('front'))),back:parseLength(String(data.get('back'))),left:parseLength(String(data.get('left'))),right:parseLength(String(data.get('right')))},mount:'floor',points:[],attachmentIds:[],note:description.trim()}})
      if(ok){useEditor.setState({dialog:null});if(data.get('place'))placeMachine(id);else s.notify('Machine card saved to your library.')}
    }catch(e){setError(e instanceof Error?e.message:'Check the machine card.')}
  }
  return <Modal title="Create a machine card" description="Enter dimensions or import a CAD file, then review the footprint." wide className="machine-dialog"><form onSubmit={submit} className="modal-form" aria-busy={importBusy}>
    <div className="machine-dialog-body"><div className="machine-fields machine-geometry-fields">
    <label className="field"><span>Machine name</span><input name="name" value={name} onChange={e=>setName(e.target.value)} required autoFocus maxLength={100} placeholder="e.g. CNC turning centre"/></label>
    <details className="cad-import"><summary><FileUp size={18} aria-hidden="true"/>Import CAD geometry</summary><label className={`cad-dropzone ${dragging?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(e.dataTransfer.files.length!==1){setError('Drop one CAD file at a time.');return}selectFile(e.dataTransfer.files[0])}}>
      <FileUp size={22} aria-hidden="true"/><span><strong>{file?'Choose another file':'Choose or drop a CAD file'}</strong><small>DXF, STEP, GLB</small></span><input aria-label="Machine CAD file" type="file" accept=".dxf,.glb,.step,.stp" onChange={e=>{const next=e.target.files?.[0];if(next)selectFile(next);e.target.value=''}}/>
    </label>
      {file&&<div className="cad-file-row"><span>{file.name}</span><button type="button" className="text-button" onClick={()=>selectFile(null)}>Remove file</button></div>}
      {dxf&&<label className="field"><span>DXF drawing units</span><select value={unit} onChange={e=>changeUnit(e.target.value as DxfUnit|'')}><option value="">Use file units</option>{DXF_UNITS.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>}
      <p className="field-hint">Use a closed, straight DXF outline for a 2D footprint. STEP and self-contained GLB provide 3D geometry.</p>
    </details>
    <div className="three-fields"><label className="field"><span>Length</span><input name="length" value={imported?.length??manual.length} onChange={e=>setManual({...manual,length:e.target.value})} readOnly={!!imported} required placeholder="2500 mm"/></label><label className="field"><span>Width</span><input name="width" value={imported?.width??manual.width} onChange={e=>setManual({...manual,width:e.target.value})} readOnly={!!imported} required placeholder="1000 mm"/></label><label className="field"><span>Height (optional)</span><input name="height" value={imported?.height??manual.height} onChange={e=>setManual({...manual,height:e.target.value})} readOnly={imported?.height!==undefined} placeholder="1400 mm"/></label></div>
    {error&&<p className="inline-error" role="alert">{error}</p>}
    </div><aside className="machine-preview" aria-labelledby="machine-preview-title"><h3 id="machine-preview-title">Plan footprint</h3>
      {importBusy?<div className="machine-preview-empty" role="status"><LoaderCircle size={24} className="spin"/>Reading CAD geometry…</div>:preview?<FootprintPreview machine={preview} fromCad={!!imported}/>:<div className="machine-preview-empty"><Box size={23} aria-hidden="true"/><p>{file?'Check the file or drawing units to preview the footprint.':'Enter a length and width to preview the footprint.'}</p></div>}
      {preview&&!preview.height&&<p className="field-hint">The 3D view uses a 1,200 mm display height until you enter one.</p>}
    </aside><div className="machine-fields machine-extra-fields">
    <div className="two-fields"><label className="field"><span>Power (kW, optional)</span><input name="power" inputMode="decimal" placeholder="7.5"/></label><label className="field"><span>Weight (kg, optional)</span><input name="weight" inputMode="decimal" placeholder="1200"/></label></div>
    <button type="button" className="expand-button" aria-expanded={working} aria-controls="machine-working-space" onClick={()=>setWorking(!working)}><Plus size={15}/>Working space</button>
    <div id="machine-working-space" className={`working-fields ${working?'':'visually-collapsed'}`}><div className="two-fields">{[['front','600'],['back','300'],['left','300'],['right','300']].map(([name,value])=><label className="field" key={name}><span>{name[0].toUpperCase()+name.slice(1)}</span><input name={name} defaultValue={value+' mm'}/></label>)}</div></div>
    <label className="field"><span>Description (optional)</span><textarea name="note" rows={2} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="e.g. Open frame hydraulic press with a steel work table"/></label>
    {!file&&<label className="field"><span>3D appearance</span><select value={appearance} onChange={e=>setAppearance(e.target.value as Appearance|'auto')}><option value="auto">Suggested: {appearanceOptions[inferAppearance(name,description)]}</option>{Object.entries(appearanceOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><small className="muted">The preview model follows your dimensions.</small></label>}
    </div></div>
    <div className="modal-footer"><label className="check-label"><input type="checkbox" name="place" defaultChecked/>Place on the current plan</label><button className="primary-button" type="submit" disabled={importBusy||!!file&&!imported}>Save machine card</button></div>
  </form></Modal>
}
function MeasurementsDialog() {
  const s=useEditor(),{floor}=activeData(s.project,s.floorId),[values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(floor.measurements.map(m=>[m.id,String(m.parts.reduce((a,b)=>a+b,0))]))),[corners,setCorners]=useState(floor.corners),[diagonals,setDiagonals]=useState<Measurement[]>(floor.measurements.filter(m=>!floor.walls.some(w=>(w.a===m.from&&w.b===m.to)||(w.a===m.to&&w.b===m.from)))),[error,setError]=useState(''),[result,setResult]=useState<SolveResult|null>(null),[busy,setBusy]=useState(false),[diagonalFrom,setDiagonalFrom]=useState(floor.corners[0].id),[diagonalTo,setDiagonalTo]=useState(floor.corners[2]?.id??floor.corners[0].id)
  const workerRef=useRef<Worker|null>(null),version=useRef(0)
  useEffect(()=>()=>{workerRef.current?.terminate();version.current++},[])
  const rows=floor.walls.map(w=>{
    const measurement=floor.measurements.find(m=>(m.from===w.a&&m.to===w.b)||(m.from===w.b&&m.to===w.a))
    return {id:measurement?.id??`measure-${w.id}`,from:w.a,to:w.b,parts:measurement?.parts??[]}
  })
  const apply=(e:FormEvent)=>{
    e.preventDefault();setError('')
    let measurements:Measurement[]
    try{measurements=[...rows,...diagonals].filter(m=>values[m.id]?.trim()).map(m=>({...m,parts:[parseLength(values[m.id])]}));if(!measurements.length)throw new Error('Enter at least one measured wall length.')}catch(e){setError(e instanceof Error?e.message:'Check these values.');return}
    workerRef.current?.terminate();const worker=new Worker(new URL('../solver.worker.ts',import.meta.url),{type:'module'});workerRef.current=worker;const token=++version.current;setBusy(true)
    worker.onmessage=(event:MessageEvent<{result?:SolveResult;error?:string}>)=>{
      if(token!==version.current)return
      setBusy(false);worker.terminate()
      if(event.data.error){setError(event.data.error);return}
      const solved=event.data.result!;setResult(solved.ok?null:solved)
      if(!solved.ok){setError(solved.conflicts.length?'Some values cannot all be true. Check the red measurements. The last good map is kept.':solved.notes.join(' '));return}
      const a=corners[0],b=corners[1],axis=Math.atan2(b.y-a.y,b.x-a.x),cos=Math.cos(axis),sin=Math.sin(axis)
      // The solver uses corner A and the first edge as its origin. Keep the map and its CAD reference in the original frame.
      const positioned=solved.corners.map(c=>({...c,x:Math.round(a.x+c.x*cos-c.y*sin),y:Math.round(a.y+c.x*sin+c.y*cos)}))
      const next:Floor={...floor,corners:positioned,measurements}
      if(s.execute({type:'set-floor',floor:next})){setResult(solved);useEditor.setState({fitNonce:useEditor.getState().fitNonce+1});s.notify('Building measurements applied.')}else setError('The measurements would invalidate a placed machine or opening. Move the affected objects or correct their sizes first. Your previous building is kept.')
    }
    worker.onerror=()=>{if(token===version.current){setBusy(false);setError('The measurement calculation could not finish. Your previous map is kept.')}worker.terminate()}
    worker.postMessage({corners,measurements})
  }
  const measureRow=(m:Measurement,kind:string)=>{
    const a=corners.find(c=>c.id===m.from)!,b=corners.find(c=>c.id===m.to)!,conflict=result?.conflicts.includes(m.id)
    return <label className={`measurement-row ${conflict?'invalid':''}`} key={m.id}><span className="measurement-letter">{m.from}–{m.to}</span><span><strong>{kind}</strong><small>Sketch: {Math.round(distance(a,b)).toLocaleString()} mm</small></span><div className="input-unit"><input data-measure-input disabled={busy} aria-label={`${kind} ${m.from} to ${m.to}`} aria-invalid={!!conflict} placeholder="Not measured" value={values[m.id]??''} onChange={e=>{setValues({...values,[m.id]:e.target.value});setResult(null)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const inputs=Array.from(e.currentTarget.form!.querySelectorAll<HTMLInputElement>('[data-measure-input]')),index=inputs.indexOf(e.currentTarget);inputs[(index+1)%inputs.length].focus()}}}/><span>mm</span></div></label>
  }
  return <Modal title="Building measurements" description="Measure the inside faces. Leave values blank until measured." wide><form className="modal-form" onSubmit={apply} aria-busy={busy}>
    <div className="measurement-columns"><div><h3>Wall lengths</h3>{rows.map(m=>measureRow(m,'Wall'))}<h3 className="sub-heading">Diagonals</h3>{diagonals.map(m=>measureRow(m,'Diagonal'))}<div className="add-diagonal"><select disabled={busy} aria-label="Diagonal start" value={diagonalFrom} onChange={e=>setDiagonalFrom(e.target.value)}>{corners.map(c=><option key={c.id}>{c.id}</option>)}</select><span>to</span><select disabled={busy} aria-label="Diagonal end" value={diagonalTo} onChange={e=>setDiagonalTo(e.target.value)}>{corners.map(c=><option key={c.id}>{c.id}</option>)}</select><button className="outline-button" disabled={busy} type="button" onClick={()=>{if(diagonalFrom===diagonalTo||rows.some(m=>(m.from===diagonalFrom&&m.to===diagonalTo)||(m.to===diagonalFrom&&m.from===diagonalTo))||diagonals.some(m=>(m.from===diagonalFrom&&m.to===diagonalTo)||(m.to===diagonalFrom&&m.from===diagonalTo))){setError('Choose two non-adjacent corners without an existing diagonal.');return}setDiagonals([...diagonals,{id:crypto.randomUUID(),from:diagonalFrom,to:diagonalTo,parts:[]}])}}><Plus size={14}/>Add</button></div></div>
    <div><h3>Corner angles</h3><p className="muted readable">A square corner is an assumption until you confirm it.</p>{corners.map((c,i)=><label className="corner-row" key={c.id}><span>Corner {c.id}</span><select disabled={busy} aria-label={`Corner ${c.id} angle`} value={c.square} onChange={e=>setCorners(corners.map((p,j)=>j===i?{...p,square:e.target.value as typeof p.square}:p))}><option value="assumed">Assumed square</option><option value="yes">Confirmed square</option><option value="no">Not set</option></select></label>)}<div className="soft-note"><Info size={17}/><p>Wall lengths alone may not fix the shape. A diagonal helps confirm where corners belong.</p></div></div></div>
    {error&&<p className="inline-error" role="alert">{error}</p>}{result?.ok&&<div className="solve-result" role="status"><p><Check size={16}/>Measurements applied.</p>{result.notes.map((note,i)=><p key={i}>{note}</p>)}</div>}
    <div className="modal-footer"><button className="outline-button" type="button" onClick={()=>useEditor.setState({dialog:null})}>Done</button><button className="primary-button" disabled={busy} type="submit">{busy?<LoaderCircle className="spin" size={16}/>:<Ruler size={16}/>}Apply measurements</button></div>
  </form></Modal>
}
function ExportDialog() {
  const s=useEditor(),[format,setFormat]=useState('map'),[paper,setPaper]=useState<'A4'|'A3'>('A3'),[scale,setScale]=useState<'fit'|50|100|200|500>(100),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const run=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setError('')
    try{
      const name=s.project.name.replace(/[^a-zA-Z0-9 -]/g,'').trim()||'factory-plan'
      if(['map','measuring','marking'].includes(format))download(await exportDrawing(s.project,s.floorId,format as 'map'|'measuring'|'marking',paper,scale),`${name}-${format}.pdf`,'application/pdf')
      else if(format==='csv')download(exportCsv(s.project,s.floorId),`${name}-machines.csv`,'text/csv;charset=utf-8')
      else if(format==='dxf')download(exportDxf(s.project,s.floorId),`${name}.dxf`,'application/dxf')
      else if(format==='png'){
        if(!mapStage)throw new Error('Return to the 2D plan before exporting a picture.')
        const data=mapStage.toDataURL({pixelRatio:2}),link=document.createElement('a');link.href=data;link.download=`${name}.png`;link.click()
      }
      s.notify('Export downloaded.');useEditor.setState({dialog:null})
    }catch(e){setError(e instanceof Error?e.message:'Could not export this drawing.')}finally{setBusy(false)}
  }
  return <Modal title="Export your plan" description="A clear drawing for the people doing the work."><form className="modal-form" onSubmit={run}>
    <label className="field"><span>Output</span><select value={format} onChange={e=>setFormat(e.target.value)}><option value="map">Factory map · PDF</option><option value="measuring">Measuring sheet · PDF</option><option value="marking">Machine marking sheet · PDF</option><option value="csv">Machine list · CSV</option><option value="dxf">Drawing exchange · DXF</option><option value="png">Current view · PNG</option></select></label>
    {['map','measuring','marking'].includes(format)&&<><div className="two-fields"><label className="field"><span>Paper</span><select value={paper} onChange={e=>setPaper(e.target.value as 'A4'|'A3')}><option>A3</option><option>A4</option></select></label><label className="field"><span>Drawing scale</span><select value={scale} onChange={e=>setScale(e.target.value==='fit'?'fit':Number(e.target.value) as 50|100|200|500)}><option value="fit">Fit to page</option>{[50,100,200,500].map(v=><option key={v} value={v}>1:{v}</option>)}</select></label></div><div className="print-preview"><div className="preview-building"><span>{s.project.name}</span><div/><small>{paper} landscape · {scale==='fit'?'Fit to page':`1:${scale}`}</small></div></div><p className="field-hint">Includes a title block and a physical 100 mm check bar. Print at actual size with page scaling off.</p></>}
    {format==='png'&&<p className="soft-note">Exports the visible 2D canvas at twice the screen resolution. Use PDF for scale drawings.</p>}
    {error&&<p className="inline-error" role="alert">{error}</p>}<div className="modal-footer"><span className="muted">{s.project.options.find(o=>o.id===s.project.activeOptionId)?.name} · Current floor</span><button className="primary-button" disabled={busy} type="submit">{busy?<LoaderCircle size={16} className="spin"/>:<Download size={16}/>}Export file</button></div>
  </form></Modal>
}
function IssuesDialog(){const s=useEditor(),{floor,layout}=activeData(s.project,s.floorId),issues=findIssues(layout.items,s.project.types,floor),assumed=floor.corners.filter(c=>c.square!=='yes'),missing=floor.walls.filter(w=>!floor.measurements.some(m=>(m.from===w.a&&m.to===w.b)||(m.from===w.b&&m.to===w.a))).length;return <Modal title="Items to resolve" description="Geometry and working-space notes for this plan."><div className="modal-form"><ul className="issue-list">{issues.map(issue=><li key={issue.id}><AlertTriangle size={18}/><div><strong>{issue.kind==='clearance'?'Working space':issue.kind==='overlap'?'Machine overlap':'Outside building'}</strong><p>{issue.message}</p><button className="text-button" onClick={()=>useEditor.setState({selected:issue.items[0],dialog:null,panel:'objects'})}>Show machine</button></div></li>)}{assumed.length>0&&<li><Info size={18}/><div><strong>{assumed.length} corner angles are unconfirmed</strong><p>Confirm the angles or enter diagonals to reduce uncertainty.</p><button className="text-button" onClick={()=>useEditor.setState({dialog:'measure',mode:'measure'})}>Open measurements</button></div></li>}{!issues.length&&!assumed.length&&!missing&&<li><Check size={18}/><div><strong>No geometry issues found</strong><p>Entered corner angles are marked confirmed. Review the drawing before using it on the floor.</p></div></li>}</ul>{missing>0&&<p className="soft-note">{missing} wall lengths have not been measured. Enter the measurements before using the plan.</p>}<p className="field-hint">These are geometric notes, not a compliance or safety approval.</p></div></Modal>}
function RevisionsDialog(){const s=useEditor(),[note,setNote]=useState('');return <Modal title="Revision notes" description="Record what changed in this project."><form className="modal-form" onSubmit={e=>{e.preventDefault();if(note.trim()){s.execute({type:'revision',note:note.trim(),date:new Date().toISOString()});setNote('');s.notify('Revision note recorded.')}}}><div className="revision-notice"><Info size={17}/>Position comparison between revisions is still in development.</div><div className="revision-list">{s.project.revisions.length?[...s.project.revisions].reverse().map(r=><div key={r.number}><span className="revision-number">R{String(r.number).padStart(2,'0')}</span><div><strong>{r.note}</strong><small>{new Date(r.date).toLocaleDateString()}</small></div></div>):<p className="muted">No revision notes yet.</p>}</div><label className="field"><span>What changed?</span><textarea required rows={3} value={note} onChange={e=>setNote(e.target.value)} placeholder="e.g. Moved milling machine to the north wall"/></label><div className="modal-footer"><span className="muted">Notes are included in your project file.</span><button className="primary-button" type="submit">Record revision</button></div></form></Modal>}
const shortcuts=[['Ctrl + N','New project'],['Ctrl + O','Open project'],['Ctrl + S','Save project'],['Ctrl + Z / Y','Undo / redo'],['Ctrl + C / V','Copy / paste machine'],['Ctrl + D','Duplicate machine'],['M / P','Measure / plan mode'],['A','Create machine card'],['R','Rotate selected machine 90°'],['Arrow keys','Nudge 10 mm'],['Shift + arrows','Nudge 100 mm'],['F','Fit map'],['3','3D view'],['Delete','Remove selected machine'],['Esc','Cancel tool or selection']]
function HelpDialog(){return <Modal title="A few useful shortcuts" description="Every distance field accepts mixed units, including 8ft 2in."><div className="modal-form"><table className="shortcut-table"><thead><tr><th>Shortcut</th><th>Action</th></tr></thead><tbody>{shortcuts.map(([keys,action])=><tr key={keys}><td><kbd>{keys}</kbd></td><td>{action}</td></tr>)}</tbody></table><p className="field-hint">Development preview. Site drawings, advanced model imports, tiled and Hindi printing are still being built.</p></div></Modal>}
export function Dialogs({ recovery,onRecovered }: { recovery:Project|null;onRecovered():void }){
  const dialog=useEditor(s=>s.dialog)
  if(dialog==='flow')return <Modal title="Material flow" description="Connect machines and marked areas in the order materials move through the floor." wide><FlowEditor/></Modal>
  if(dialog==='area')return <Modal title="Mark an area" description="Name this zone and choose how it is used."><MarkAreaEditor/></Modal>
  if(dialog==='import-floor')return <Modal title="Import floor plan" description="Choose a DXF building outline and check its dimensions before opening it as a project." wide className="machine-dialog"><FloorImportEditor/></Modal>
  switch(dialog){case'new':return <NewProjectDialog/>;case'machine':return <MachineDialog/>;case'measure':return <MeasurementsDialog/>;case'export':return <ExportDialog/>;case'issues':return <IssuesDialog/>;case'revisions':return <RevisionsDialog/>;case'help':return <HelpDialog/>;case'recovery':return <Modal title="Restore your last session?" description="A recovery copy was found on this computer."><div className="modal-form"><div className="soft-note"><Info size={18}/><p>{recovery?.name} has unsaved work. You can restore it or start with the sample.</p></div><div className="modal-footer"><button className="outline-button" onClick={()=>{localStorage.removeItem('factory-recovery');void window.desktop?.discardRecovery();useEditor.setState({dialog:null});onRecovered()}}>Discard recovery</button><button className="primary-button" onClick={()=>{if(recovery){useEditor.getState().load(recovery);useEditor.setState({savedProject:sampleProject()})}onRecovered()}}>Restore session</button></div></div></Modal>;default:return null}
}
export const machineCategory=categoryOf
