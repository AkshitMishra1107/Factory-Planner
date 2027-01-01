import { Component, type ReactNode, Suspense, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Edges, OrbitControls } from '@react-three/drei'
import { Shape, DoubleSide } from 'three'
import { activeData, useEditor } from '../store'
import { distance } from '../../core/geometry'
class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed:false }
  static getDerivedStateFromError() { return {failed:true} }
  render(){return this.state.failed?<div className="view-fallback"><h2>3D could not start on this computer.</h2><p>Your plan is safe. Continue editing in 2D.</p><button className="primary-button" onClick={()=>useEditor.setState({mode:'plan'})}>Back to plan</button></div>:this.props.children}
}
function Scene() {
  const s=useEditor(),{floor,layout}=activeData(s.project,s.floorId)
  const maxX=Math.max(...floor.corners.map(p=>p.x))/1000,maxY=Math.max(...floor.corners.map(p=>p.y))/1000
  const shape=useMemo(()=>{const result=new Shape();floor.corners.forEach((p,i)=>{if(i===0)result.moveTo(p.x/1000,-p.y/1000);else result.lineTo(p.x/1000,-p.y/1000)});result.closePath();return result},[floor.corners])
  return <><ambientLight intensity={1.5}/><directionalLight position={[10,25,8]} intensity={2.5}/><directionalLight position={[-10,10,-10]} intensity={1}/>
    <group position={[-maxX/2,0,-maxY/2]}>
      <mesh rotation={[-Math.PI/2,0,0]}><shapeGeometry args={[shape]}/><meshStandardMaterial color="#e4eaf2" side={DoubleSide}/></mesh>
      {floor.walls.map((wall,i)=>{const a=floor.corners.find(c=>c.id===wall.a),b=floor.corners.find(c=>c.id===wall.b);if(!a||!b)return null;const length=distance(a,b)/1000;return <mesh key={wall.id} position={[(a.x+b.x)/2000,wall.height/2000,(a.y+b.y)/2000]} rotation={[0,-Math.atan2(b.y-a.y,b.x-a.x),0]}><boxGeometry args={[length,wall.height/1000,wall.thickness/1000]}/><meshStandardMaterial color={i<2?'#c5cfde':'#d8e0ea'} transparent opacity={.45}/><Edges color="#8c9bb0"/></mesh>})}
      {layout.items.map(item=>{const type=s.project.types.find(t=>t.id===item.typeId);if(!type)return null;const angle=item.angle*Math.PI/180,c=Math.cos(angle),sin=Math.sin(angle),cx=item.x+(type.length*c-type.width*sin)/2,cy=item.y+(type.length*sin+type.width*c)/2;return <mesh key={item.id} position={[cx/1000,(type.height??1200)/2000,cy/1000]} rotation={[0,-angle,0]}><boxGeometry args={[type.length/1000,(type.height??1200)/1000,type.width/1000]}/><meshStandardMaterial color={item.id===s.selected?'#3165dd':item.status==='new'?'#7d9dd8':'#9caec5'}/><Edges color="#627893"/></mesh>})}
    </group><gridHelper args={[60,60,'#c4cede','#dce3ed']} position={[0,-.015,0]}/><OrbitControls makeDefault target={[0,0,0]} minDistance={5} maxDistance={70} maxPolarAngle={Math.PI/2-.02}/></>
}
export default function View3D(){return <ViewBoundary><div className="view3d"><div className="map-context">3D view <span>/</span> Read only</div><Suspense fallback={<div className="view-fallback">Opening 3D view…</div>}><Canvas camera={{position:[23,24,26],fov:42}}><Scene/></Canvas></Suspense><div className="three-help">Drag to orbit · Scroll to zoom · Editing stays in 2D</div></div></ViewBoundary>}
