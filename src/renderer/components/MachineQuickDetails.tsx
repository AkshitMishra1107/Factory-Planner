import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Item, ObjectType } from '../../core/model'
import { machineAreaM2 } from '../../core/geometry'

type Anchor = { x:number;y:number }
type QuickDetails = { type:ObjectType; item?:Item; anchor:Anchor; target:string }

export function useMachineQuickDetails() {
  const id=useId(),[details,setDetails]=useState<QuickDetails|null>(null)
  const hideTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const stopTimer=useCallback(()=>{if(hideTimer.current!==null){clearTimeout(hideTimer.current);hideTimer.current=null}},[])
  const close=useCallback(()=>{stopTimer();setDetails(null)},[stopTimer])
  const show=(value:QuickDetails)=>{stopTimer();setDetails(value)}
  const leave=()=>{stopTimer();hideTimer.current=setTimeout(close,250)}
  useEffect(()=>{
    const dismiss=(event:KeyboardEvent)=>{if(event.key==='Escape')close()}
    window.addEventListener('keydown',dismiss)
    return()=>{window.removeEventListener('keydown',dismiss);stopTimer()}
  },[close,stopTimer])

  return {id,target:details?.target,show,leave,close,tooltip:details&&createPortal(<MachineQuickDetails id={id} value={details} keep={stopTimer} leave={leave}/>,document.body)}
}

function MachineQuickDetails({id,value,keep,leave}:{id:string;value:QuickDetails;keep():void;leave():void}) {
  const {type,item,anchor}=value
  const left=Math.max(8,Math.min(anchor.x+12,window.innerWidth-252))
  const top=Math.max(8,anchor.y>window.innerHeight-190?anchor.y-160:anchor.y+12)
  const dimensions=[type.length,type.width,...(type.height===undefined?[]:[type.height])].map(size=>size.toLocaleString()).join(' × ')
  return <div id={id} className="machine-quick-details" role="tooltip" style={{left,top}} onPointerEnter={keep} onPointerLeave={leave}>
    <strong>{item?.label??type.name}</strong>
    <p>{item ? `${type.name} · ${item.status}${item.locked?' · locked':''}` : type.mount==='floor'?'Floor-mounted equipment':`${type.mount}-mounted equipment`}</p>
    <dl><div><dt>Dimensions</dt><dd>{dimensions} mm</dd></div>
      {(type.footprint||type.outline)&&<div><dt>Footprint</dt><dd>{machineAreaM2(type).toFixed(2)} m²</dd></div>}
      {type.powerKw!==undefined&&<div><dt>Power</dt><dd>{type.powerKw.toLocaleString()} kW</dd></div>}
    </dl>
    {type.note&&<p className="quick-detail-note">{type.note.slice(0,130)}{type.note.length>130?'…':''}</p>}
  </div>
}
