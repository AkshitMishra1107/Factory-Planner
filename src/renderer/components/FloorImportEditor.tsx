import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { FileUp, Layers2, LoaderCircle } from 'lucide-react'
import { inspectFloorDxf, selectFloorDxf, type FloorDxfInspection } from '../../core/floor-dxf'
import { DXF_UNITS, type DxfUnit } from '../../core/dxf-import'
import { createProject } from '../../../data/sample'
import { distance } from '../../core/geometry'
import type { Corner } from '../../core/model'
import { parseLength } from '../../core/units'
import { useEditor } from '../store'
import { footprintPath } from '../footprintPath'

function cornerLabel(index:number):string {
  let n=index+1,label=''
  while(n){n--;label=String.fromCharCode(65+n%26)+label;n=Math.floor(n/26)}
  return label
}

export function FloorImportEditor() {
  const s=useEditor(),[file,setFile]=useState<File|null>(null),[unit,setUnit]=useState<DxfUnit|''>(''),[inspection,setInspection]=useState<FloorDxfInspection|null>(null)
  const [candidate,setCandidate]=useState(''),[name,setName]=useState(''),[height,setHeight]=useState('4000 mm'),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [reference,setReference]=useState(true),[dragging,setDragging]=useState(false)
  const [source,setSource]=useState<string|null>(null)

  function choose(next:File|null){
    setDragging(false)
    if(!next)return
    if(!/\.dxf$/i.test(next.name)||next.size>8*1024*1024){setError('Choose an ASCII DXF file under 8 MB.');return}
    setFile(next);setUnit('');setSource(null);setInspection(null);setCandidate('');setBusy(true);setError('')
    if(!name.trim())setName(next.name.replace(/\.dxf$/i,'').slice(0,100))
  }
  useEffect(()=>{
    if(!file)return
    let current=true
    file.text().then(text=>{if(current)setSource(text)}).catch(()=>{if(current){setError('The DXF file could not be read.');setBusy(false)}})
    return()=>{current=false}
  },[file])
  useEffect(()=>{
    if(source===null)return
    let current=true
    const timer=setTimeout(()=>{
      if(!current)return
      try {
        const result=inspectFloorDxf(source,unit||undefined)
        setInspection(result)
        const valid=result.candidates.filter(option=>option.valid)
        setCandidate(valid.length===1?valid[0].id:'')
        setError(valid.length?'':'Draw a closed, straight outline around the building in your CAD editor, then export it as DXF.')
      }catch(e){setError(e instanceof Error?e.message:'The floor plan could not be read.')}
      finally{setBusy(false)}
    },0)
    return()=>{current=false;clearTimeout(timer)}
  },[source,unit])

  const preview=useMemo(()=>{
    if(!inspection||!candidate)return null
    try { return selectFloorDxf(inspection,candidate) } catch { return null }
  },[inspection,candidate])
  const referencePath=useMemo(()=>preview?.referenceSegments.map(({a,b})=>`M ${a.x} ${a.y} L ${b.x} ${b.y}`).join(' ')??'', [preview])

  function create(event:FormEvent){
    event.preventDefault()
    if(!preview||!file)return
    try {
      const title=name.trim(),floorHeight=parseLength(height)
      if(!title)throw new Error('Enter a project name.')
      if(floorHeight<100)throw new Error('Enter a floor height of at least 100 mm.')
      if(s.project!==s.savedProject&&!window.confirm('Open the imported plan? Save your current project first to keep its changes.'))return
      const project=createProject(title),building=project.buildings[0],floor=building.floors[0]
      const corners=preview.outline.map((point,index,ring):Corner=>{
        const a=ring[(index+ring.length-1)%ring.length],b=ring[(index+1)%ring.length]
        const cosine=((a.x-point.x)*(b.x-point.x)+(a.y-point.y)*(b.y-point.y))/(distance(a,point)*distance(b,point))
        return {...point,id:cornerLabel(index),square:Math.abs(cosine)<.004?'assumed':'no'}
      })
      floor.height=floorHeight
      floor.corners=corners
      floor.walls=corners.map((corner,index)=>({id:`cad-wall-${index}`,a:corner.id,b:corners[(index+1)%corners.length].id,thickness:230,height:floorHeight,inner:false}))
      floor.measurements=corners.map((corner,index)=>({id:`cad-measure-${index}`,from:corner.id,to:corners[(index+1)%corners.length].id,parts:[distance(corner,corners[(index+1)%corners.length])]}))
      if(reference&&preview.referenceSegments.length)floor.cadReference={sourceName:file.name.slice(0,220),boundaryLayer:preview.sourceLayer.slice(0,200),segments:preview.referenceSegments.map(({a,b,layer})=>({a,b,layer:layer.slice(0,200)}))}
      building.roof.eaves=floorHeight;building.roof.ridge=floorHeight+1500
      s.load(project,true)
      s.notify('DXF imported. Edit the outline in Measure mode, or place machines in Plan.')
    } catch(e){setError(e instanceof Error?e.message:'The floor plan could not be created.')}
  }

  const margin=preview?Math.max(preview.length,preview.width)*.075:0
  const polygon=preview?footprintPath([{outer:preview.outline,holes:[]}]):''
  return <form className="floor-import-form" onSubmit={create} aria-busy={busy}>
    <div className="machine-dialog-body">
      <div className="machine-fields machine-geometry-fields">
        <label className={`cad-dropzone ${dragging?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(e.dataTransfer.files.length===1)choose(e.dataTransfer.files[0]);else setError('Drop one DXF file at a time.')}}>
          <FileUp size={22} aria-hidden="true"/><span><strong>{file?file.name:'Choose or drop a floor plan'}</strong><small>ASCII DXF · up to 8 MB</small></span><input aria-label="Floor plan file" type="file" accept=".dxf" onChange={e=>{choose(e.target.files?.[0]??null);e.target.value=''}}/>
        </label>
        <label className="field"><span>Drawing units</span><select aria-label="Drawing units" value={unit} onChange={e=>{setInspection(null);setCandidate('');setError('');if(source!==null)setBusy(true);setUnit(e.target.value as DxfUnit|'')}}><option value="">Use file units</option>{DXF_UNITS.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>
        {inspection&&<label className="field"><span>Building outline</span><select aria-label="Building outline" required value={candidate} onChange={e=>setCandidate(e.target.value)}><option value="">Select an outline</option>{inspection.candidates.map(option=><option disabled={!option.valid} key={option.id} value={option.id}>{option.layer} · {option.areaM2.toFixed(1)} m² · {option.pointCount} corners{option.valid?'':' · invalid'}</option>)}</select></label>}
        <div className="two-fields"><label className="field"><span>Project name</span><input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label className="field"><span>Floor height</span><input required value={height} onChange={e=>setHeight(e.target.value)}/></label></div>
        <label className="check-label"><input type="checkbox" checked={reference} onChange={e=>setReference(e.target.checked)}/>Keep CAD linework as a reference</label>
        {error&&<p className="inline-error" role="alert">{error}</p>}
      </div>
      <aside className="machine-preview" aria-labelledby="floor-dxf-preview-title"><h3 id="floor-dxf-preview-title">Floor plan preview</h3>
        {busy?<div className="machine-preview-empty" role="status"><LoaderCircle className="spin"/>Reading floor plan…</div>:preview?<div className="cad-preview">
          <svg role="img" aria-label="Imported floor outline" viewBox={`${-margin} ${-margin} ${preview.length+2*margin} ${preview.width+2*margin}`}><path d={polygon} fill="var(--blue-soft)" stroke="var(--blue)" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/>{reference&&<path d={referencePath} fill="none" stroke="var(--muted)" opacity=".5" strokeWidth=".7" vectorEffect="non-scaling-stroke"/>}</svg>
          <dl><div><dt>Drawing units</dt><dd>{preview.unit}</dd></div><div><dt>Extents</dt><dd>{preview.length.toLocaleString()} × {preview.width.toLocaleString()} mm</dd></div></dl>
          <p>The selected outline becomes editable walls. Other supported lines are shown as a separate reference.</p>
        </div>:<div className="machine-preview-empty"><Layers2 aria-hidden="true"/><p>Choose a DXF, confirm the units, and select the inside building outline.</p></div>}
        {inspection&&inspection.skipped.length>0&&<p className="field-hint">Skipped DXF entities: {inspection.skipped.map(item=>`${item.type} (${item.count})`).join(', ')}.</p>}
        {preview&&preview.omittedReferenceCount>0&&<p className="field-hint">{preview.omittedReferenceCount} reference segments fell outside the imported coordinate range.</p>}
      </aside>
    </div>
    <div className="modal-footer"><span className="muted">DXF is processed on this device.</span><button className="primary-button" type="submit" disabled={busy||!preview}>Open imported plan</button></div>
  </form>
}
