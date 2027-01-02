import { useId, useMemo, useState, type FormEvent } from 'react'
import { ArrowDownUp, ArrowRight, GitBranch, Trash2 } from 'lucide-react'
import { resolveMaterialLink } from '../../core/flow'
import type { Area, FlowEndpoint, MaterialLink } from '../../core/model'
import { activeData, useEditor } from '../store'
import { formatLength } from '../../core/units'

export const areaPurposeLabels: Record<NonNullable<Area['purpose']>,string> = {
  production:'Production', staging:'Staging', packing:'Packing', storage:'Storage', dispatch:'Dispatch',
}
const keyFor = (end:FlowEndpoint) => `${end.kind}:${end.id}`

export function FlowEditor() {
  const s=useEditor(), {layout}=activeData(s.project,s.floorId)
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[label,setLabel]=useState(''),[editing,setEditing]=useState<string|null>(null),[error,setError]=useState('')
  const errorId=useId()
  const endpoints=useMemo(()=>[
    ...layout.items.filter(item=>item.status!=='removing').map(item=>({kind:'item' as const,id:item.id,name:item.label})),
    ...layout.areas.map(area=>({kind:'area' as const,id:area.id,name:area.name})),
  ],[layout.items,layout.areas])
  const byKey=new Map(endpoints.map(end=>[keyFor(end),end]))
  const names=new Map([
    ...layout.items.map(item=>[keyFor({kind:'item',id:item.id}),item.label] as const),
    ...layout.areas.map(area=>[keyFor({kind:'area',id:area.id}),area.name] as const),
  ])
  const types=new Map(s.project.types.map(type=>[type.id,type]))
  const links=layout.flows??[]
  function reset(){setFrom('');setTo('');setLabel('');setEditing(null);setError('')}
  function save(e:FormEvent) {
    e.preventDefault();setError('')
    const source=byKey.get(from),target=byKey.get(to)
    if(!source||!target||from===to){setError('Choose two different stations or areas.');return}
    const old=links.find(link=>link.id===editing)
    const link:MaterialLink={id:editing??crypto.randomUUID(),from:{kind:source.kind,id:source.id},to:{kind:target.kind,id:target.id},label:label.trim()||undefined,via:old?.via}
    if(s.execute({type:'put-flow',floorId:s.floorId,link})){reset();useEditor.setState({showFlows:true})}
    else setError(useEditor.getState().toast)
  }
  return <div className="flow-editor">
    <form className="flow-form" onSubmit={save} aria-describedby={error?errorId:undefined}>
      <div className="flow-endpoints">
        <label className="field"><span>From</span><select aria-label="From" autoFocus required value={from} onChange={e=>{setFrom(e.target.value);setError('')}}><option value="">Choose a source</option>{endpoints.map(end=><option key={keyFor(end)} value={keyFor(end)} disabled={keyFor(end)===to}>{end.name}</option>)}</select></label>
        <ArrowRight size={20} aria-hidden="true"/>
        <label className="field"><span>To</span><select aria-label="To" required value={to} onChange={e=>{setTo(e.target.value);setError('')}}><option value="">Choose a destination</option>{endpoints.map(end=><option key={keyFor(end)} value={keyFor(end)} disabled={keyFor(end)===from}>{end.name}</option>)}</select></label>
      </div>
      <label className="field"><span>Material or step (optional)</span><input maxLength={120} value={label} onChange={e=>setLabel(e.target.value)} placeholder="e.g. Mixed dough"/></label>
      {error&&<p id={errorId} className="inline-error" role="alert">{error}</p>}
      <div className="flow-form-actions"><label className="check-label"><input type="checkbox" checked={s.showFlows} onChange={e=>useEditor.setState({showFlows:e.target.checked})}/>Show arrows on plan</label><div>{editing&&<button className="outline-button" type="button" onClick={reset}>Cancel edit</button>}<button className="primary-button" disabled={endpoints.length<2} type="submit">{editing?'Save connection':'Add connection'}</button></div></div>
      {endpoints.length<2&&<p className="field-hint">Place two machines or draw a marked area to start.</p>}
    </form>
    <section aria-labelledby="flow-list-heading"><h3 id="flow-list-heading">Connections <span>{links.length}</span></h3>
      {links.length===0?<p className="flow-empty"><GitBranch size={18} aria-hidden="true"/>No connections on this floor yet.</p>:<ul className="flow-list">{links.map(link=>{
        const route=resolveMaterialLink(layout,types,link)
        const start=names.get(keyFor(link.from))??'Missing source',end=names.get(keyFor(link.to))??'Missing destination'
        const title=`${start} to ${end}`
        return <li key={link.id}>
          <div className="flow-link-info"><strong>{start} <ArrowRight size={14} aria-label="to"/> {end}</strong><small>{link.label&&`${link.label} · `}{route?formatLength(route.distance,s.project.unit):'No visible gap'}</small></div>
          <button type="button" className="outline-button" aria-label={`Edit ${title}`} onClick={()=>{setFrom(keyFor(link.from));setTo(keyFor(link.to));setLabel(link.label??'');setEditing(link.id);setError('')}}>Edit</button>
          <button type="button" className="icon-button" aria-label={`Reverse ${title}`} title="Reverse direction" onClick={()=>{if(!s.execute({type:'put-flow',floorId:s.floorId,link:{...link,from:link.to,to:link.from,via:link.via?.slice().reverse()}}))setError(useEditor.getState().toast);else reset()}}><ArrowDownUp size={16}/></button>
          <button type="button" className="icon-button" aria-label={`Remove ${title}`} title="Remove connection" onClick={()=>{s.execute({type:'remove-flow',floorId:s.floorId,id:link.id});if(editing===link.id)reset()}}><Trash2 size={16}/></button>
        </li>
      })}</ul>}
    </section>
  </div>
}

export function MarkAreaEditor() {
  const s=useEditor(),[name,setName]=useState(''),[purpose,setPurpose]=useState<NonNullable<Area['purpose']>>('production'),[error,setError]=useState('')
  const save=(event:FormEvent)=>{
    event.preventDefault()
    if(!s.areaDraft)return
    if(s.execute({type:'add-area',floorId:s.floorId,area:{id:crypto.randomUUID(),name:name.trim(),purpose,outline:s.areaDraft,tags:[],isRoom:false}}))useEditor.setState({areaDraft:null,dialog:null})
    else setError(useEditor.getState().toast)
  }
  return <form className="modal-form" onSubmit={save}>
    <label className="field"><span>Area name</span><input autoFocus required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Final packing area"/></label>
    <label className="field"><span>Purpose</span><select aria-label="Purpose" value={purpose} onChange={e=>setPurpose(e.target.value as typeof purpose)}>{Object.entries(areaPurposeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    {error&&<p className="inline-error" role="alert">{error}</p>}
    <div className="modal-footer"><span className="muted">Use Material flow to connect this area.</span><button className="primary-button" type="submit">Mark area</button></div>
  </form>
}
