import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import { DoubleSide, Shape } from 'three'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Footprints, Rotate3D } from 'lucide-react'
import { activeData, useEditor } from '../store'
import { distance, itemFootprint, itemOutline, pointInPolygon, ringFootprint } from '../../core/geometry'
import { arrowHead, resolveMaterialLink } from '../../core/flow'
import type { Floor, Point } from '../../core/model'
import { MachineModel } from './MachineModel'

class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <div className="view-fallback"><h2>3D could not start on this computer.</h2><p>Your plan is safe. Continue editing in 2D.</p><button className="primary-button" onClick={()=>useEditor.setState({mode:'plan'})}>Back to plan</button></div> : this.props.children
  }
}

function wallParts(floor: Floor) {
  return floor.walls.flatMap(wall => {
    const a = floor.corners.find(c => c.id === wall.a), b = floor.corners.find(c => c.id === wall.b)
    if (!a || !b) return []
    const length = distance(a,b)
    if (!length) return []
    const dx = (b.x-a.x)/length, dy = (b.y-a.y)/length
    const openings = floor.openings.filter(opening => opening.wallId === wall.id)
    const cuts = Array.from(new Set([0,length,...openings.flatMap(o=>[o.offset,o.offset+o.width])])).sort((x,y)=>x-y)
    return cuts.slice(1).flatMap((end,i)=>{
      const start=cuts[i], mid=(start+end)/2, opening=openings.find(o=>mid>o.offset&&mid<o.offset+o.width)
      const spans = opening ? [[0,opening.sill],[opening.sill+opening.height,wall.height]] : [[0,wall.height]]
      return spans.filter(([low,high])=>high-low>0).map(([low,high],index)=>({
        key:`${wall.id}-${i}-${index}`, position:[(a.x+dx*mid)/1000,(low+high)/2000,(a.y+dy*mid)/1000] as [number,number,number],
        rotation:-Math.atan2(dy,dx), size:[(end-start)/1000,(high-low)/1000,wall.thickness/1000] as [number,number,number], edge:[{x:a.x+dx*start,y:a.y+dy*start},{x:a.x+dx*end,y:a.y+dy*end}],
        atEye: low<1700 && high>300 && wall.inner,
      }))
    })
  })
}

function segmentDistance(p: Point, a: Point, b: Point) {
  const x=b.x-a.x,y=b.y-a.y
  const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)))
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y)
}

function WalkingCamera({ spawn, canWalk, keys, onExit, turn }: { spawn: Point; canWalk(p:Point):boolean; keys: Set<string>; onExit():void; turn: { yaw:number; pitch:number } }) {
  const { camera, gl } = useThree(), position = useRef({ ...spawn })
  useEffect(()=>{
    const canvas=gl.domElement
    let pointer: number | null = null, lastX=0,lastY=0
    const down=(event:PointerEvent)=>{ if(event.button!==0)return;pointer=event.pointerId;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId) }
    const move=(event:PointerEvent)=>{
      if(event.pointerId!==pointer)return
      turn.yaw-=(event.clientX-lastX)*.004
      turn.pitch=Math.max(-1.2,Math.min(1.2,turn.pitch-(event.clientY-lastY)*.004))
      lastX=event.clientX;lastY=event.clientY
    }
    const stop=()=>{pointer=null}
    const keydown=(event:KeyboardEvent)=>{
      if(event.ctrlKey||event.metaKey||event.altKey||(event.target instanceof HTMLElement && event.target.matches('input,textarea,select,[contenteditable]')))return
      if(event.code==='Escape'){event.stopImmediatePropagation();onExit();return}
      if(!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code))return
      event.preventDefault();event.stopImmediatePropagation();keys.add(event.code)
    }
    const up=(event:KeyboardEvent)=>keys.delete(event.code)
    const blur=()=>keys.clear()
    canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('lostpointercapture',stop)
    window.addEventListener('keydown',keydown,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',blur)
    return ()=>{canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('lostpointercapture',stop);window.removeEventListener('keydown',keydown,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',blur);keys.clear()}
  },[gl,keys,onExit,turn])
  useFrame((_,delta)=>{
    const dt=Math.min(delta,.05)
    if(keys.has('ArrowLeft'))turn.yaw+=dt*1.7
    if(keys.has('ArrowRight'))turn.yaw-=dt*1.7
    const forward=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'))
    const strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const step=1450*dt/(Math.hypot(forward,strafe)||1), sin=Math.sin(turn.yaw),cos=Math.cos(turn.yaw)
    const p=position.current
    const nextX={x:p.x+step*(strafe*cos-forward*sin),y:p.y}
    if(canWalk(nextX))p.x=nextX.x
    const nextY={x:p.x,y:p.y+step*(-strafe*sin-forward*cos)}
    if(canWalk(nextY))p.y=nextY.y
    camera.position.set(p.x/1000,1.65,p.y/1000)
    camera.rotation.set(turn.pitch,turn.yaw,0,'YXZ')
  })
  return null
}

function Scene({ walking, keys, exit, turn }: {walking:boolean;keys:Set<string>;exit():void;turn:{yaw:number;pitch:number}}) {
  const project=useEditor(s=>s.project),floorId=useEditor(s=>s.floorId),selected=useEditor(s=>s.selected),showFlows=useEditor(s=>s.showFlows)
  const {floor,layout}=activeData(project,floorId)
  const bounds=useMemo(()=>{
    const x=floor.corners.map(p=>p.x),y=floor.corners.map(p=>p.y)
    return {left:Math.min(...x),right:Math.max(...x),top:Math.min(...y),bottom:Math.max(...y)}
  },[floor.corners])
  const center = { x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2 }
  const floorSize=Math.max(bounds.right-bounds.left,bounds.bottom-bounds.top)/1000
  const types=useMemo(()=>new Map(project.types.map(t=>[t.id,t])),[project.types])
  const shape=useMemo(()=>{const result=new Shape();floor.corners.forEach((p,i)=>{if(i===0)result.moveTo(p.x/1000,-p.y/1000);else result.lineTo(p.x/1000,-p.y/1000)});result.closePath();return result},[floor.corners])
  const walls=useMemo(()=>wallParts(floor),[floor])
  const ceilingLights=useMemo(()=>{
    const lights:Point[]=[]
    const columns=Math.min(10,Math.max(1,Math.round((bounds.right-bounds.left)/4000)))
    const rows=Math.min(8,Math.max(1,Math.round((bounds.bottom-bounds.top)/4400)))
    for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
      const point={x:bounds.left+(bounds.right-bounds.left)*(i+.5)/columns,y:bounds.top+(bounds.bottom-bounds.top)*(j+.5)/rows}
      if(pointInPolygon(point,floor.corners))lights.push(point)
    }
    return lights
  },[bounds,floor.corners])
  const floorMarkings=useMemo(()=>layout.paths.filter(path=>path.kind==='walkway').flatMap(path=>path.points.slice(1).flatMap((to,i)=>{
    const from=path.points[i],length=distance(from,to)
    if(!length||!path.width)return []
    const yaw=-Math.atan2(to.y-from.y,to.x-from.x)
    return [{id:`${path.id}-${i}`,x:(from.x+to.x)/2000,z:(from.y+to.y)/2000,length:length/1000,width:path.width/1000,yaw}]
  })),[layout.paths])
  const obstacles=useMemo(()=>[
    ...layout.items.filter(item=>item.status!=='removing'&&types.has(item.typeId)).flatMap(item=>itemFootprint(item,types.get(item.typeId)!)),
    ...floor.columns.flatMap(c=>ringFootprint(itemOutline({x:c.x,y:c.y,angle:c.angle} as Parameters<typeof itemOutline>[0],{length:c.width,width:c.depth} as Parameters<typeof itemOutline>[1]))),
  ],[layout.items,floor.columns,types])
  const flows=useMemo(()=>(layout.flows??[]).flatMap(link=>{
    const route=resolveMaterialLink(layout,types,link)
    return route?[{id:link.id,points:route.points,head:arrowHead(route.points,340)}]:[]
  }),[layout,types])
  const atFloor=(points:Point[])=>points.map(p=>[p.x/1000,.019,p.y/1000] as [number,number,number])
  const canWalk=(p:Point)=>pointInPolygon(p,floor.corners) && !floor.corners.some((q,i)=>segmentDistance(p,q,floor.corners[(i+1)%floor.corners.length])<220) && !obstacles.some(poly=>(pointInPolygon(p,poly.outer)&&!poly.holes.some(hole=>pointInPolygon(p,hole)))||[poly.outer,...poly.holes].some(ring=>ring.some((q,i)=>segmentDistance(p,q,ring[(i+1)%ring.length])<220))) && !walls.some(w=>w.atEye&&segmentDistance(p,w.edge[0],w.edge[1])<220+w.size[2]*500)
  let spawn=center, found=canWalk(center)
  if(walking&&!found)for(let y=1;y<25&&!found;y++)for(let x=1;x<25&&!found;x++){
    const trial={x:bounds.left+(bounds.right-bounds.left)*x/25,y:bounds.top+(bounds.bottom-bounds.top)*y/25}
    if(canWalk(trial)){spawn=trial;found=true}
  }
  return <>
    <color attach="background" args={[walking?'#cfdde5':'#e6edf2']}/>
    <hemisphereLight args={['#eff7ff','#958673',2]}/><directionalLight position={[center.x/1000+8,17,center.y/1000-6]} intensity={2.45}/><directionalLight position={[-10,8,12]} intensity={.45}/>
    <mesh rotation={[-Math.PI/2,0,0]} receiveShadow><shapeGeometry args={[shape]}/><meshStandardMaterial color="#a7b2b5" side={DoubleSide} roughness={.9}/></mesh>
    {walking&&<><mesh position={[0,floor.height/1000,0]} rotation={[-Math.PI/2,0,0]}><shapeGeometry args={[shape]}/><meshStandardMaterial color="#aebbbf" side={DoubleSide} roughness={.82}/></mesh>
      {ceilingLights.map(p=><mesh key={`${p.x}:${p.y}`} position={[p.x/1000,floor.height/1000-.06,p.y/1000]}><boxGeometry args={[1.25,.08,.22]}/><meshBasicMaterial color="#edf8ff"/></mesh>)}
    </>}
    {!walking&&<gridHelper args={[floorSize+4,Math.min(64,Math.max(4,Math.ceil(floorSize))), '#9ca9ad','#9ca9ad']} position={[center.x/1000,.004,center.y/1000]}/>}
    {floorMarkings.map(mark=> <group key={mark.id} position={[mark.x,.01,mark.z]} rotation={[0,mark.yaw,0]}>
      <mesh rotation={[-Math.PI/2,0,0]}><planeGeometry args={[mark.length,mark.width]}/><meshStandardMaterial color="#879fa5" roughness={.96}/></mesh>
      {[-1,1].map(side=><mesh key={side} position={[0,.002,side*mark.width/2]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[mark.length,.045]}/><meshStandardMaterial color="#d8b169" roughness={.85}/></mesh>)}
    </group>)}
    {layout.areas.filter(area=>area.purpose).map(area=><Line key={area.id} points={atFloor([...area.outline,area.outline[0]])} color="#24628e" lineWidth={2}/>)}
    {showFlows&&flows.map(flow=><group key={flow.id}><Line points={atFloor(flow.points)} color="#215883" lineWidth={2.5}/>{flow.head&&<Line points={atFloor(flow.head)} color="#215883" lineWidth={2.5}/>}</group>)}
    {walls.filter(w=>walking||w.position[1]-w.size[1]/2<.01).map(w=><mesh key={w.key} position={walking?w.position:[w.position[0],Math.min(.65,w.size[1])/2,w.position[2]]} rotation={[0,w.rotation,0]}><boxGeometry args={[w.size[0],walking?w.size[1]:Math.min(.65,w.size[1]),w.size[2]]}/><meshStandardMaterial color={walking?'#d1dbdb':'#9eafb9'} transparent={!walking} opacity={walking?1:.56}/></mesh>)}
    {floor.columns.map(c=><group key={c.id} position={[c.x/1000,0,c.y/1000]} rotation={[0,-c.angle*Math.PI/180,0]}><mesh position={[c.width/2000,floor.height/2000,c.depth/2000]}>{c.shape==='round'?<cylinderGeometry args={[c.width/2000,c.width/2000,floor.height/1000,16]}/>:<boxGeometry args={[c.width/1000,floor.height/1000,c.depth/1000]}/>}<meshStandardMaterial color="#657884"/></mesh></group>)}
    {layout.items.filter(item=>item.status!=='removing').map(item=>{const type=types.get(item.typeId);return type&&<MachineModel key={item.id} item={item} type={type} selected={item.id===selected}/>})}
    {walking ? <WalkingCamera spawn={spawn} canWalk={canWalk} keys={keys} onExit={exit} turn={turn}/> : <OrbitControls makeDefault target={[center.x/1000,0,center.y/1000]} minDistance={1.8} maxDistance={Math.max(50,floorSize*4)} maxPolarAngle={Math.PI/2-.02}/>}
  </>
}

export default function View3D() {
  const [walking,setWalking]=useState(false)
  const keys=useRef(new Set<string>()), turn=useRef({yaw:0,pitch:0}), exit=useRef(()=>setWalking(false))
  const orbitButton=useRef<HTMLButtonElement>(null)
  const { floor }=activeData()
  const extent=Math.max(...floor.corners.map(p=>Math.hypot(p.x,p.y)))/1000
  useEffect(()=>{exit.current=()=>{setWalking(false);orbitButton.current?.focus()}},[])
  return <ViewBoundary><div className="view3d">
    <div className="view3d-topbar"><div className="view3d-context"><strong>{floor.name}</strong><span>{walking?'Eye level · 1.65 m':'3D overview'}</span></div>
    <div className="view3d-controls" role="group" aria-label="Camera mode"><button ref={orbitButton} className="outline-button" onClick={()=>setWalking(false)} aria-pressed={!walking}><Rotate3D size={16}/>Orbit</button><button className="outline-button" onClick={()=>setWalking(true)} aria-pressed={walking}><Footprints size={16}/>Walk through</button></div></div>
    <Suspense fallback={<div className="view-fallback">Opening 3D view…</div>}><Canvas key={`${floor.id}-${walking}`} camera={{position:[extent*.95,extent*.8,extent*1.02],fov:walking?66:43,near:.025,far:Math.max(250,extent*5)}} dpr={[1,1.5]} style={{touchAction:'none'}}><Scene walking={walking} keys={keys.current} exit={exit.current} turn={turn.current}/></Canvas></Suspense>
    <div className="view3d-bottom"><p className="view3d-instructions">{walking?'WASD or arrow keys to walk · Drag to look · Esc for orbit':'Drag to orbit · Scroll to zoom'}</p>
    {walking&&<div className="walk-controls" role="group" aria-label="Walk controls">{([{key:'ArrowLeft',label:'Turn left',Icon:ArrowLeft},{key:'ArrowUp',label:'Move forward',Icon:ArrowUp},{key:'ArrowDown',label:'Move backward',Icon:ArrowDown},{key:'ArrowRight',label:'Turn right',Icon:ArrowRight}]).map(({key,label,Icon})=><button className="icon-button" key={key} aria-label={label} title={label} onClick={e=>{if(e.detail===0){const held=keys.current;held.add(key);setTimeout(()=>held.delete(key),180)}}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);keys.current.add(key)}} onLostPointerCapture={()=>keys.current.delete(key)}><Icon size={20}/></button>)}</div>}</div>
  </div></ViewBoundary>
}
