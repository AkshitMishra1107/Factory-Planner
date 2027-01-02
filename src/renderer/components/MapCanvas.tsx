import { useEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Group, Rect, Line, Text, Circle, Arrow, Path as CanvasPath } from 'react-konva'
import Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { Crosshair, Minus, Plus, Scan, SquareMousePointer } from 'lucide-react'
import { activeData, placeMachine, useEditor } from '../store'
import { areaM2, distance, isSimplePolygon, signedArea } from '../../core/geometry'
import { findIssues } from '../../core/issues'
import { formatLength } from '../../core/units'
import type { Point } from '../../core/model'
import { resolveMaterialLink } from '../../core/flow'
import { footprintPath } from '../footprintPath'
import { useMachineQuickDetails } from './MachineQuickDetails'
import { areaPurposeLabels } from './FlowEditor'
export let mapStage: Konva.Stage | null = null

export function MapCanvas() {
  const s = useEditor(), { floor,layout } = activeData(s.project,s.floorId)
  const host = useRef<HTMLDivElement>(null), stageRef = useRef<Konva.Stage>(null), [size,setSize] = useState({width:900,height:650}), [pan,setPan] = useState({x:0,y:0})
  const coordinateText=useRef<HTMLSpanElement>(null)
  const [draft,setDraft] = useState<Point[]>([]), [cursor,setCursor] = useState<Point|null>(null), panStart = useRef<{pointer:Point;pan:Point}|null>(null)
  const minX = Math.min(...floor.corners.map(p=>p.x)), minY = Math.min(...floor.corners.map(p=>p.y)), maxX = Math.max(...floor.corners.map(p=>p.x)), maxY = Math.max(...floor.corners.map(p=>p.y))
  const fit = Math.max(.00001,Math.min((size.width-160)/(maxX-minX+460),(size.height-170)/(maxY-minY+460)))
  const k = fit*s.zoom, origin = {x:(size.width-(maxX-minX)*k)/2-minX*k+pan.x,y:(size.height-(maxY-minY)*k)/2-minY*k+pan.y}
  const issues = useMemo(()=>findIssues(layout.items,s.project.types,floor),[layout.items,s.project.types,floor])
  const cards=useMemo(()=>new Map(s.project.types.map(type=>[type.id,type])),[s.project.types])
  const projectedPaths=useMemo(()=>new Map(s.project.types.filter(type=>type.footprint).map(type=>[type.id,footprintPath(type.footprint!)])),[s.project.types])
  const referencePath=useMemo(()=>floor.cadReference?.segments.map(({a,b})=>`M ${a.x} ${a.y} L ${b.x} ${b.y}`).join(' '),[floor.cadReference])
  const flow=useMemo(()=>(layout.flows??[]).flatMap(link=>{
    const route=resolveMaterialLink(layout,cards,link)
    return route?[{link,route}]:[]
  }),[layout,cards])
  const quick=useMachineQuickDetails()
  useEffect(()=>{quick.close()},[s.dialog,s.tool,s.floorId,s.project.activeOptionId,quick.close])
  const colors = {ink:s.theme==='dark'?'#b7c8dc':'#5f7189',wall:s.theme==='dark'?'#8295ad':'#626f80',fill:s.theme==='dark'?'#1d2939':'#ffffff',zone:s.theme==='dark'?'#233145':'#f4f7fb',rule:s.theme==='dark'?'#3a4a60':'#c9d5e4'}
  const flowColor=s.theme==='dark'?'#7cc5ff':'#175785'
  const perimeterOrientation=Math.sign(signedArea(floor.corners))||1
  useEffect(()=>{
    const observer = new ResizeObserver(entries=>{const {width,height}=entries[0].contentRect;setSize({width,height})})
    if(host.current)observer.observe(host.current)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{setPan({x:0,y:0});setDraft([])},[s.fitNonce,s.floorId])
  useEffect(()=>{setDraft([])},[s.tool])
  useEffect(()=>{mapStage=stageRef.current;return()=>{mapStage=null}},[])
  const snap = (v:number)=>s.snap?Math.round(v/100)*100:Math.round(v)
  const worldPointer = ():Point|null=>{const p=stageRef.current?.getPointerPosition();return p?{x:snap((p.x-origin.x)/k),y:snap((p.y-origin.y)/k)}:null}
  const finish = (points = draft) => {
    const id = crypto.randomUUID()
    if(s.tool==='sketch') {
      if(!isSimplePolygon(points)){s.notify('Close at least three corners without crossing walls.',true);return}
      if(layout.items.length && !window.confirm('Replace the building outline? Existing machines may need repositioning.'))return
      const first=points[0],angle=Math.atan2(points[1].y-first.y,points[1].x-first.x),cos=Math.cos(angle),sin=Math.sin(angle)
      const corners=points.map((p,i)=>({x:Math.round((p.x-first.x)*cos+(p.y-first.y)*sin),y:Math.round(-(p.x-first.x)*sin+(p.y-first.y)*cos),id:String.fromCharCode(65+i),square:'assumed' as const}))
      if(!s.execute({type:'set-floor',floor:{...floor,corners,measurements:[],walls:corners.map((c,i)=>({id:`wall-${id}-${i}`,a:c.id,b:corners[(i+1)%corners.length].id,thickness:230,height:floor.height,inner:false})),openings:[],columns:[]}}))return
      s.notify('Outline created. Enter wall lengths to give it real dimensions.');useEditor.setState({tool:'select',dialog:'measure',zoom:1,fitNonce:s.fitNonce+1})
    } else if((s.tool==='route'||s.tool==='walkway')&&points.length>=2){
      s.execute({type:'add-path',floorId:s.floorId,path:{id,kind:s.tool,width:1200,points:points.map(p=>({...p,z:0}))}});useEditor.setState({tool:'select'})
    }
    setDraft([])
  }
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{if((e.target as HTMLElement).matches('input,textarea,select'))return;if(e.key==='Enter'&&draft.length){e.preventDefault();finish()}if(e.key==='Escape')setDraft([])}
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)
  })
  const onClick=(event:KonvaEventObject<MouseEvent>)=>{
    if(event.evt.button!==0||s.tool==='pan')return
    const p=worldPointer();if(!p)return
    if(s.tool==='select'){useEditor.setState({selected:null});return}
    if(s.tool==='note'){
      const text=window.prompt('Note for the floor team:')
      if(text?.trim())s.execute({type:'add-note',floorId:s.floorId,note:{id:crypto.randomUUID(),...p,text:text.trim()}})
      useEditor.setState({tool:'select'});return
    }
    if(s.tool==='area'&&draft.length){
      const a=draft[0],width=Math.abs(a.x-p.x),height=Math.abs(a.y-p.y)
      if(width<100||height<100){s.notify('Choose two opposite corners at least 100 mm apart.',true);return}
      setDraft([])
      useEditor.setState({tool:'select',dialog:'area',areaDraft:[a,{x:p.x,y:a.y},p,{x:a.x,y:p.y}]})
      return
    }
    if(s.tool==='sketch'&&draft.length>=3&&distance(p,draft[0])<18/k){finish();return}
    setDraft([...draft,p])
    if(s.tool==='walkway'&&draft.length===1)finish([...draft,p])
  }
  const flat=(points:Point[])=>points.flatMap(p=>[p.x,p.y])
  const dim=(a:Point,b:Point,offset:number,label:string,key:string)=>{
    const len=distance(a,b);if(!len)return null
    const dx=(b.x-a.x)/len,dy=(b.y-a.y)/len,n={x:dy*offset*perimeterOrientation,y:-dx*offset*perimeterOrientation},aa={x:a.x+n.x,y:a.y+n.y},bb={x:b.x+n.x,y:b.y+n.y}
    return <Group key={key} listening={false}><Line points={[a.x+n.x*.3,a.y+n.y*.3,aa.x+n.x*.2,aa.y+n.y*.2]} stroke={colors.rule} strokeWidth={1/k}/><Line points={[b.x+n.x*.3,b.y+n.y*.3,bb.x+n.x*.2,bb.y+n.y*.2]} stroke={colors.rule} strokeWidth={1/k}/><Line points={[aa.x,aa.y,bb.x,bb.y]} stroke={colors.ink} strokeWidth={.8/k}/>{[aa,bb].map((p,i)=><Line key={i} points={[p.x-4/k,p.y+4/k,p.x+4/k,p.y-4/k]} stroke={colors.ink} strokeWidth={1/k}/>)}<Group x={(aa.x+bb.x)/2} y={(aa.y+bb.y)/2} rotation={Math.abs(dy)>.5?-90:0}><Rect x={-38/k} y={-9/k} width={76/k} height={18/k} fill={s.theme==='dark'?'#182331':'#f3f5f8'}/><Text text={label} x={-48/k} y={-5.5/k} width={96/k} align="center" fontSize={11/k} fill={colors.ink} fontFamily="Inter"/></Group></Group>
  }
  const step = 500*Math.max(1,Math.ceil(12/(k*500)))
  const gridX=Array.from({length:Math.min(200,Math.ceil((maxX-minX+4000)/step))},(_,i)=>Math.floor((minX-2000)/step)*step+i*step)
  const gridY=Array.from({length:Math.min(200,Math.ceil((maxY-minY+4000)/step))},(_,i)=>Math.floor((minY-2000)/step)*step+i*step)
  return <div className={`map-host tool-${s.tool}`} ref={host} data-testid="map-canvas" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const typeId=e.dataTransfer.getData('application/factory-type');if(!typeId)return;const rect=e.currentTarget.getBoundingClientRect();placeMachine(typeId,{x:snap((e.clientX-rect.left-origin.x)/k),y:snap((e.clientY-rect.top-origin.y)/k)})}}>
    <div className="map-context"><span className="context-dot"/>{s.project.buildings[0].name}<span>/</span>{floor.name}<span className="map-view-label">Top view</span></div>
    {floor.cadReference&&<label className="cad-reference-switch" title={floor.cadReference.sourceName}><input type="checkbox" checked={s.showCadReference} onChange={e=>useEditor.setState({showCadReference:e.target.checked})}/>CAD reference</label>}
    <Stage ref={stageRef} width={size.width} height={size.height} onClick={onClick} onDblClick={()=>{if(draft.length>=2)finish()}} onMouseDown={e=>{if(s.tool==='pan'||e.evt.button===1){e.evt.preventDefault();const p=stageRef.current!.getPointerPosition()!;panStart.current={pointer:p,pan}}}} onMouseUp={()=>{panStart.current=null}} onMouseLeave={()=>{panStart.current=null}} onMouseMove={()=>{const p=stageRef.current?.getPointerPosition();if(p&&panStart.current){const start=panStart.current;setPan({x:start.pan.x+p.x-start.pointer.x,y:start.pan.y+p.y-start.pointer.y})}else {const world=worldPointer();if(draft.length)setCursor(world);if(coordinateText.current&&world)coordinateText.current.textContent=`${world.x.toLocaleString()}, ${world.y.toLocaleString()} mm`}}} onWheel={e=>{e.evt.preventDefault();useEditor.setState({zoom:Math.max(.25,Math.min(4,s.zoom*(e.evt.deltaY>0?.93:1.07)))})}}>
      <Layer><Group x={origin.x} y={origin.y} scaleX={k} scaleY={k}>
        {s.grid&&<Group listening={false}>{gridX.map(x=>gridY.map(y=><Circle key={`${x}-${y}`} x={x} y={y} radius={.75/k} fill={s.theme==='dark'?'#344359':'#d2dae5'}/>))}</Group>}
        <Line points={flat(floor.corners)} closed fill={colors.fill} stroke={colors.wall} strokeWidth={460} lineJoin="miter" listening={false}/>
        <Line points={flat(floor.corners)} closed fill={colors.fill} listening={false}/>
        {layout.areas.map((area,i)=>{
          const x=Math.min(...area.outline.map(p=>p.x))+280,y=Math.min(...area.outline.map(p=>p.y))+250
          return <Group key={area.id} listening={false}>
            <Line points={flat(area.outline)} closed fill={area.purpose?(s.theme==='dark'?'#293d57':'#eaf2fb'):i%2?colors.zone:colors.fill} stroke={area.purpose?flowColor:colors.rule} strokeWidth={(area.purpose?1.2:.8)/k} dash={area.purpose?[6/k,3/k]:[4/k,5/k]} opacity={.8}/>
            <Text x={x} y={y} text={area.name} fontFamily="Inter" fontStyle={area.purpose?'600':'normal'} fontSize={11/k} fill={area.purpose?flowColor:colors.ink}/>
            <Text x={x} y={y+16/k} text={`${area.purpose?`${areaPurposeLabels[area.purpose]} · `:''}${areaM2(area.outline).toFixed(1)} m²`} fontFamily="Inter" fontSize={9/k} fill={colors.ink}/>
          </Group>
        })}
        {s.showCadReference&&referencePath&&<CanvasPath data={referencePath} listening={false} stroke={s.theme==='dark'?'#7493b4':'#748ba6'} opacity={.63} strokeWidth={1/k} perfectDrawEnabled={false}/>}
        {layout.paths.map(path=><Group key={path.id} listening={false}>{path.kind==='walkway'?<><Line points={flat(path.points)} stroke={s.theme==='dark'?'#293b50':'#edf2f7'} strokeWidth={path.width}/><Line points={flat(path.points)} stroke={colors.rule} strokeWidth={1/k} dash={[6/k,5/k]}/><Text x={path.points[0].x+300} y={path.points[0].y-4/k} text={`Walkway · ${path.width.toLocaleString()} mm`} fill={colors.ink} fontSize={9/k} fontFamily="Inter"/></>:<><Arrow points={flat(path.points)} stroke="#3165dd" fill="#3165dd" strokeWidth={2/k} pointerLength={8/k} pointerWidth={7/k}/><Text x={path.points[0].x} y={path.points[0].y-18/k} text={`${path.kind==='route'?'Material route':path.kind} · ${formatLength(path.points.slice(1).reduce((sum,p,i)=>sum+distance(p,path.points[i]),0),s.project.unit)}`} fill="#3165dd" fontSize={11/k} fontFamily="Inter"/></>}</Group>)}
        {floor.walls.filter(w=>w.inner).map(w=>{const a=floor.corners.find(p=>p.id===w.a),b=floor.corners.find(p=>p.id===w.b);return a&&b?<Line key={w.id} points={[a.x,a.y,b.x,b.y]} stroke={colors.wall} strokeWidth={w.thickness} listening={false}/>:null})}
        {floor.columns.map(c=>c.shape==='round'?<Circle key={c.id} x={c.x+c.width/2} y={c.y+c.depth/2} radius={c.width/2} fill={colors.wall} listening={false}/>:<Rect key={c.id} x={c.x} y={c.y} width={c.width} height={c.depth} rotation={c.angle} fill={colors.wall} listening={false}/>)}
        {floor.openings.map(o=>{const wall=floor.walls.find(w=>w.id===o.wallId),a=floor.corners.find(c=>c.id===wall?.a),b=floor.corners.find(c=>c.id===wall?.b);if(!a||!b)return null;const len=distance(a,b),dx=(b.x-a.x)/len,dy=(b.y-a.y)/len;return <Group key={o.id} listening={false}><Line points={[a.x+dx*o.offset,a.y+dy*o.offset,a.x+dx*(o.offset+o.width),a.y+dy*(o.offset+o.width)]} stroke={colors.fill} strokeWidth={(wall?.thickness??230)*2+20}/><Line points={[a.x+dx*o.offset,a.y+dy*o.offset,a.x+dx*(o.offset+o.width),a.y+dy*(o.offset+o.width)]} stroke={colors.rule} strokeWidth={1/k} dash={[3/k,3/k]}/><Text x={a.x+dx*(o.offset+o.width/2)-50/k} y={a.y+dy*(o.offset+o.width/2)+15/k} width={100/k} align="center" text={`Entry · ${o.width/1000} m`} fontSize={10/k} fontFamily="Inter" fill={colors.ink}/></Group>})}
        {layout.items.map((item,i)=>{
          const type=cards.get(item.typeId);if(!type)return null
          const selected=s.selected===item.id,overlap=issues.some(v=>v.kind!=='clearance'&&v.items.includes(item.id)),warning=issues.some(v=>v.kind==='clearance'&&v.items.includes(item.id)),stroke=overlap?'#ca3c46':selected?'#3165dd':colors.ink
          const fill=overlap?'#fff0f1':selected?'#e9f0ff':s.theme==='dark'?'#33455c':'#e9eef4'
          const dash=overlap||item.status==='new'&&!selected?[5/k,2/k]:undefined
          return <Group key={item.id} id={item.id} x={item.x} y={item.y} rotation={item.angle} opacity={item.status==='removing'?.45:1} draggable={!item.locked&&s.mode==='plan'&&s.tool==='select'}
            onMouseEnter={e=>{if(s.tool==='select'&&!s.dialog&&!stageRef.current?.isDragging())quick.show({type,item,target:item.id,anchor:{x:e.evt.clientX,y:e.evt.clientY}})}} onMouseLeave={quick.leave}
            onClick={e=>{if(s.tool==='select'){e.cancelBubble=true;quick.close();useEditor.setState({selected:item.id})}}} onDragStart={()=>{quick.close();useEditor.setState({selected:item.id})}} onDragEnd={e=>{const x=snap(e.target.x()),y=snap(e.target.y());if(!s.execute({type:'update-item',floorId:s.floorId,id:item.id,patch:{x,y}}))e.target.position({x:item.x,y:item.y});else e.target.position({x,y})}}>
            {(selected||s.clearances||warning)&&<Group listening={false}><Rect x={-type.space.left} y={-type.space.back} width={type.length+type.space.left+type.space.right} height={type.width+type.space.front+type.space.back} fill={warning?'#e7b45519':'#3165dd09'} stroke={warning?'#b98023':'#7fa0e6'} strokeWidth={.8/k} dash={[4/k,4/k]}/></Group>}
            {type.footprint ? <CanvasPath data={projectedPaths.get(type.id)} fillRule="evenodd" fill={fill} stroke={stroke} strokeWidth={(selected?1.7:1)/k} dash={dash}/> : type.outline ? <Line points={flat(type.outline)} closed fill={fill} stroke={stroke} strokeWidth={(selected?1.7:1)/k} dash={dash}/> : <><Rect width={type.length} height={type.width} cornerRadius={50} fill={fill} stroke={stroke} strokeWidth={(selected?1.7:1)/k} dash={dash}/>
            <Group clipX={0} clipY={0} clipWidth={type.length} clipHeight={type.width} listening={false}>{overlap&&Array.from({length:15},(_,j)=><Line key={j} points={[j*400-2000,0,j*400,type.width]} stroke="#ca3c46" opacity={.3} strokeWidth={1/k}/>)}
              {/rack|shelf/i.test(type.name)?Array.from({length:4},(_,j)=><Rect key={j} x={120+j*(type.length-240)/4} y={120} width={(type.length-240)/4-50} height={Math.max(50,type.width-240)} stroke={stroke} strokeWidth={.7/k}/>):<><Rect x={type.length*.1} y={type.width*.18} width={type.length*.22} height={type.width*.64} fill={stroke} opacity={.16} cornerRadius={30}/><Line points={[type.length*.38,type.width*.5,type.length*.86,type.width*.5]} stroke={stroke} strokeWidth={1/k}/><Line points={[type.length*.64,type.width*.25,type.length*.64,type.width*.75]} stroke={stroke} strokeWidth={1/k}/></>}
            </Group></>}
            {selected&&!type.footprint&&(type.outline?type.outline.map(p=>[p.x,p.y]):[[0,0],[type.length,0],[0,type.width],[type.length,type.width]]).map(([x,y],j)=><Rect key={j} x={x-3/k} y={y-3/k} width={6/k} height={6/k} fill="#fff" stroke="#3165dd" strokeWidth={1.2/k} listening={false}/>)}
            <Text x={-20/k} y={type.width+8/k} width={type.length+40/k} align="center" text={item.label} fontFamily="Inter" fontSize={10/k} fill={selected?'#3165dd':colors.ink} listening={false}/>
            <Circle x={-7/k} y={-7/k} radius={8/k} fill={colors.fill} stroke={selected?'#3165dd':colors.rule} strokeWidth={1/k} listening={false}/><Text x={-15/k} y={-11.5/k} width={16/k} align="center" text={String(i+1)} fontFamily="Inter" fontSize={8/k} fill={stroke} listening={false}/>
          </Group>
        })}
        {s.showFlows&&flow.map(({link,route})=>{
          const segment=route.points.slice(1).map((p,i)=>({a:route.points[i],b:p,length:distance(route.points[i],p)})).sort((a,b)=>b.length-a.length)[0]
          const tail=distance(route.points[route.points.length-2],route.points[route.points.length-1])
          const x=(segment.a.x+segment.b.x)/2,y=(segment.a.y+segment.b.y)/2
          return <Group key={link.id} listening={false}>
            <Arrow points={flat(route.points)} stroke={flowColor} fill={flowColor} strokeWidth={2/k} pointerLength={Math.min(10/k,tail*.65)} pointerWidth={Math.min(8/k,tail*.9)} lineCap="round" lineJoin="round"/>
            {link.label&&segment.length*k>38&&<Text x={x-65/k} y={y-15/k} width={130/k} align="center" text={link.label} ellipsis wrap="none" fontFamily="Inter" fontSize={10/k} fill={flowColor} stroke={colors.fill} strokeWidth={2.4/k} fillAfterStrokeEnabled/>}
          </Group>
        })}
        {s.dimensions&&floor.corners.map((a,i)=>{const b=floor.corners[(i+1)%floor.corners.length];const measurement=floor.measurements.find(m=>(m.from===a.id&&m.to===b.id)||(m.from===b.id&&m.to===a.id));return dim(a,b,1300,`${measurement?'':'≈ '}${formatLength(distance(a,b),s.project.unit)}`,`dim-${i}`)})}
        {s.mode==='measure'&&floor.corners.map(c=><Group key={c.id} listening={false}><Circle x={c.x} y={c.y} radius={5/k} fill={colors.fill} stroke="#3165dd" strokeWidth={1.5/k}/><Text x={c.x+9/k} y={c.y+9/k} text={c.id} fontFamily="Inter" fontStyle="bold" fontSize={12/k} fill="#3165dd"/>{c.square==='assumed'&&<Line points={[c.x+12/k,c.y+3/k,c.x+12/k,c.y+12/k,c.x+3/k,c.y+12/k]} stroke="#8194ac" strokeWidth={1/k} dash={[2/k,2/k]}/>}</Group>)}
        {layout.notes.map(note=><Text key={note.id} x={note.x} y={note.y} text={note.text} fill={colors.ink} fontSize={12/k} fontFamily="Inter" listening={false}/>)}
        {draft.length>0&&<Group listening={false}><Line points={flat([...draft,...(cursor?[cursor]:[])])} stroke="#3165dd" strokeWidth={2/k} dash={[5/k,4/k]}/>{draft.map((p,i)=><Circle key={i} x={p.x} y={p.y} radius={4/k} fill="#3165dd"/>)}</Group>}
      </Group></Layer>
    </Stage>
    {s.tool!=='select'&&s.tool!=='pan'&&<div className="drawing-hint"><SquareMousePointer size={16}/>{s.tool==='sketch'?'Click each corner. Click the first corner or press Enter to close.':s.tool==='area'?'Click two opposite corners of the area.':s.tool==='note'?'Click where the note should go.':'Click to draw a path. Press Enter to finish.'}<button onClick={()=>useEditor.setState({tool:'select'})}>Cancel</button></div>}
    <div className="north-indicator"><span>N</span><svg viewBox="0 0 24 36" width="18" height="28" aria-hidden="true"><path d="M12 3L21 30 12 23 3 30Z" fill="none" stroke="currentColor" strokeWidth="1.2"/><path d="M12 3v20l9 7Z" fill="currentColor"/></svg></div>
    <div className="map-legend"><span><i className="legend-existing"/>Existing</span><span><i className="legend-new"/>New</span><span><i className="legend-working"/>Working space</span>{s.showFlows&&flow.length>0&&<span className="legend-flow"><b aria-hidden="true">→</b>Material flow</span>}</div>
    <div className="zoom-controls"><button className="icon-button" aria-label="Zoom out" onClick={()=>useEditor.setState({zoom:Math.max(.25,s.zoom-.1)})}><Minus size={15}/></button><span>{Math.round(s.zoom*100)}%</span><button className="icon-button" aria-label="Zoom in" onClick={()=>useEditor.setState({zoom:Math.min(4,s.zoom+.1)})}><Plus size={15}/></button><i/><button className="icon-button" aria-label="Fit map" onClick={()=>useEditor.setState({zoom:1,fitNonce:s.fitNonce+1})}><Scan size={17}/></button></div>
    <div className="coordinate-readout"><Crosshair size={12}/><span ref={coordinateText}>Inside wall measurements</span></div>
    {quick.tooltip}
  </div>
}
