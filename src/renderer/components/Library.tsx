import { useEffect, useState, type FocusEvent, type PointerEvent } from 'react'
import { Boxes, ChevronDown, ChevronRight, CirclePlus, Layers2, LockKeyhole, PackagePlus, Search, SlidersHorizontal } from 'lucide-react'
import { categoryOf, groups } from '../../../data/library'
import { activeData, placeMachine, useEditor } from '../store'
import { MachineGlyph } from './MachineGlyph'
import { useMachineQuickDetails } from './MachineQuickDetails'
import type { Item, ObjectType } from '../../core/model'
export function Library() {
  const s = useEditor(), [query,setQuery] = useState(''), [group,setGroup] = useState<string>('Machines'), [source,setSource] = useState<'built-in'|'mine'>('built-in')
  const { layout } = activeData(s.project, s.floorId)
  const quick=useMachineQuickDetails()
  useEffect(()=>{quick.close()},[s.dialog,s.panel,s.project.activeOptionId,query,group,source,quick.close])
  const detailEvents=(type:ObjectType,item?:Item)=>{
    const target=item?.id??type.id
    const show=(event:PointerEvent<HTMLButtonElement>|FocusEvent<HTMLButtonElement>)=>{
      if('pointerType' in event&&event.pointerType==='touch')return
      const box=event.currentTarget.getBoundingClientRect()
      quick.show({type,item,target,anchor:{x:box.right-4,y:box.top}})
    }
    return { onPointerEnter:show,onPointerLeave:quick.leave,onFocus:show,onBlur:quick.leave,'aria-describedby':quick.target===target?quick.id:undefined }
  }
  const types = s.project.types.filter(t => (source === 'mine' ? !t.id.startsWith('builtin-') : categoryOf(t.id) === group) && t.name.toLowerCase().includes(query.toLowerCase()))
  if (s.panel === 'objects') return <aside className="library-panel"><div className="panel-title"><h2>On this floor</h2><span className="count">{layout.items.length}</span></div><p className="panel-description">Select a machine to view its details.</p><div className="object-list">{layout.items.map((item,i) => {
    const type=s.project.types.find(card=>card.id===item.typeId)
    return <button key={item.id} className={`object-row ${s.selected === item.id ? 'active' : ''}`} {...(type?detailEvents(type,item):{})} onClick={()=>{quick.close();useEditor.setState({selected:item.id})}}><span className="item-number">{String(i+1).padStart(2,'0')}</span><span><strong>{item.label}</strong><small>{item.status}</small></span>{item.locked ? <LockKeyhole size={14}/> : <ChevronRight size={14}/>}</button>
  })}</div>{quick.tooltip}</aside>
  return <aside className="library-panel">
    <div className="panel-title"><h2>{s.mode === 'measure' ? 'Building tools' : 'Object library'}</h2><SlidersHorizontal size={16}/></div>
    {s.mode === 'measure' ? <><p className="panel-description">Start with the outline. Let real measurements shape the map.</p><div className="building-tools">
      <button onClick={()=>useEditor.setState({ tool:'sketch' })}><Layers2 size={20}/><span><strong>Sketch the outline</strong><small>Click corners, then close the shape</small></span></button>
      <button onClick={()=>useEditor.setState({ dialog:'measure' })}><SlidersHorizontal size={20}/><span><strong>Enter measurements</strong><small>Wall lengths and diagonals</small></span></button>
    </div><div className="soft-note"><strong>Inside face to inside face</strong><p>All wall measurements refer to the inside of the building. Dashed corners are assumed square.</p></div></> : <>
      <p className="panel-description">Real dimensions. Ready to place.</p>
      <div className="segmented library-tabs"><button className={source === 'built-in' ? 'active' : ''} onClick={()=>setSource('built-in')}>Built-in library</button><button className={source === 'mine' ? 'active' : ''} onClick={()=>setSource('mine')}>My machines</button></div>
      <label className="search-field"><Search size={16}/><input aria-label="Search machines" placeholder="Search objects..." value={query} onChange={e=>setQuery(e.target.value)}/><kbd>/</kbd></label>
      {source === 'built-in' && <div className="category-select"><Boxes size={15}/><select aria-label="Object category" value={group} onChange={e=>setGroup(e.target.value)}>{groups.map(g=><option key={g}>{g}</option>)}</select><ChevronDown size={14}/></div>}
      <div className="library-section-label"><span>{source === 'mine' ? 'Your saved machines' : group}</span><span>{types.length} objects</span></div>
      <div className="machine-grid">{types.map(type=><button className="machine-card" key={type.id} draggable {...detailEvents(type)} onDragStart={e=>{quick.close();e.dataTransfer.setData('application/factory-type',type.id)}} onClick={()=>{quick.close();placeMachine(type.id)}} title={`Add ${type.name}`}><MachineGlyph name={type.name}/><strong>{type.name}</strong><span>{type.length.toLocaleString()} × {type.width.toLocaleString()} mm</span><CirclePlus className="add-indicator" size={16}/></button>)}{!types.length && <div className="empty-state"><Boxes size={26}/><p>{query ? 'No matching objects.' : 'Create a machine card to start your library.'}</p></div>}</div>
      <div className="library-bottom"><button className="outline-button" onClick={()=>useEditor.setState({ dialog:'machine' })}><PackagePlus size={16}/>Create machine card</button><p>Click to add, or drag onto the map.</p></div>
    </>}
    {quick.tooltip}
  </aside>
}
