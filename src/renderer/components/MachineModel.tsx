import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Shape, Vector2 } from 'three'
import type { Item, ObjectType } from '../../core/model'
import { inferAppearance } from '../../core/appearance'

type Triple = [number, number, number]
const steel = '#8c9da8', dark = '#34434b', light = '#ced8db', hazard = '#d8a745'
function Part({ position, size, color = steel, metalness = 0.38 }: { position: Triple; size: Triple; color?: string; metalness?: number }) {
  return <mesh position={position} castShadow receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} metalness={metalness} roughness={.53}/></mesh>
}
function Drum({ position, radius, height, color = steel, horizontal = false }: { position: Triple; radius: number; height: number; color?: string; horizontal?: boolean }) {
  return <mesh position={position} rotation={horizontal ? [0,0,Math.PI/2] : undefined} castShadow receiveShadow><cylinderGeometry args={[radius,radius,height,20]}/><meshStandardMaterial color={color} metalness={.45} roughness={.39}/></mesh>
}
function Prototype({ type, accent }: {type: ObjectType; accent: string}) {
  const shape = type.appearance ?? inferAppearance(type.name, type.note)
  const rail = <Part position={[.5,.08,.5]} size={[1,.16,1]} color={dark}/>
  const glass = '#426777'
  switch (shape) {
    case 'lathe': return <>{rail}<Part position={[.5,.31,.5]} size={[.93,.31,.85]} color={accent}/><Part position={[.5,.51,.5]} size={[.95,.13,1]} color={steel}/><Part position={[.16,.78,.5]} size={[.32,.44,.94]} color={accent}/><Drum position={[.38,.76,.5]} radius={.21} height={.13} horizontal/><Drum position={[.61,.76,.5]} radius={.055} height={.4} color={light} horizontal/><Part position={[.85,.66,.5]} size={[.26,.18,.64]} color={steel}/><Part position={[.63,.56,.67]} size={[.21,.12,.49]} color={light}/><Part position={[.16,.83,.98]} size={[.15,.13,.025]} color={dark}/></>
    case 'mill': return <>{rail}<Part position={[.5,.54,.47]} size={[1,.92,.94]} color={light}/><Part position={[.47,.59,.965]} size={[.68,.71,.07]} color={accent}/><Part position={[.45,.7,1]} size={[.47,.3,.012]} color={glass}/><Part position={[.82,.64,.99]} size={[.12,.25,.03]} color={dark}/><Part position={[.82,.7,1]} size={[.078,.092,.012]} color="#87aab9"/><Part position={[.46,.44,1]} size={[.06,.13,.024]} color={steel}/></>
    case 'press': return <>{rail}{[.12,.88].map(x=><Part key={x} position={[x,.5,.5]} size={[.24,.85,.77]} color={accent}/>)}<Part position={[.5,.88,.5]} size={[1,.24,1]} color={accent}/><Part position={[.5,.37,.5]} size={[.79,.13,1]} color={steel}/><Drum position={[.5,.66,.5]} radius={.15} height={.22} color={steel}/><Part position={[.5,.88,.97]} size={[.59,.055,.03]} color={hazard}/></>
    case 'rack': return <>{[.04,.96].flatMap(x=>[.045,.955].map(z=><Part key={`${x}:${z}`} position={[x,.5,z]} size={[.08,1,.09]} color={accent}/>))}{[.14,.42,.7,.95].map(y=><group key={y}><Part position={[.5,y,.5]} size={[1,.045,1]} color={steel}/><Part position={[.5,y,.975]} size={[1,.057,.05]} color={hazard}/></group>)}</>
    case 'bench': return <>{[.07,.93].flatMap(x=>[.085,.915].map(z=><Part key={`${x}:${z}`} position={[x,.46,z]} size={[.075,.92,.075]} color={dark}/>))}<Part position={[.5,.94,.5]} size={[1,.12,1]} color="#a88b63"/><Part position={[.5,.21,.5]} size={[.88,.055,.82]} color={steel}/></>
    case 'tank': return <>{rail}<Drum position={[.5,.55,.5]} radius={.45} height={.89} color={accent}/><Drum position={[.5,.965,.5]} radius={.16} height={.07} color={light}/><Part position={[.5,.45,.95]} size={[.28,.13,.06]} color={dark}/></>
    case 'conveyor': return <>{[.09,.91].map(x=><Part key={x} position={[x,.36,.5]} size={[.12,.72,.88]} color={dark}/>)}<Part position={[.5,.79,.5]} size={[1,.17,1]} color={accent}/>{Array.from({length:8},(_,i)=><Part key={i} position={[(i+.5)/8,.92,.5]} size={[.095,.16,.83]} color={i%2?steel:light}/>)}</>
    default: return <>{rail}<Part position={[.5,.56,.46]} size={[1,.88,.92]} color={accent}/><Part position={[.5,.56,.94]} size={[.91,.78,.09]} color={light}/><Part position={[.61,.67,.99]} size={[.25,.17,.025]} color={dark}/><Part position={[.84,.43,.99]} size={[.039,.18,.025]} color={steel}/></>
  }
}

function ImportedGeometry({ type, color }: {type:ObjectType; color:string}) {
  const geometry = useMemo(() => {
    if (type.cadMesh) {
      const mesh = new BufferGeometry()
      mesh.setAttribute('position',new Float32BufferAttribute(type.cadMesh.vertices.map(value=>value/1000),3))
      mesh.setIndex(type.cadMesh.indices); mesh.computeVertexNormals()
      return mesh
    }
    const shape = new Shape(type.outline!.map(point=>new Vector2(point.x/1000,-point.y/1000)))
    const extrusion = new ExtrudeGeometry(shape,{depth:(type.height??1200)/1000,bevelEnabled:false})
    extrusion.rotateX(-Math.PI/2)
    return extrusion
  },[type])
  useEffect(()=>()=>geometry.dispose(),[geometry])
  return <mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial color={color} metalness={.4} roughness={.52} side={DoubleSide}/></mesh>
}

export function MachineModel({ item, type, selected }: { item: Item; type: ObjectType; selected: boolean }) {
  const accent = selected?'#3972b9':item.status==='new'?'#587ea0':'#63827c'
  return <group position={[item.x/1000,item.z/1000,item.y/1000]} rotation={[0,-item.angle*Math.PI/180,0]}>
    {type.cadMesh||type.outline ? <ImportedGeometry type={type} color={accent}/> : <group scale={[type.length/1000,(type.height??1200)/1000,type.width/1000]}><Prototype type={type} accent={accent}/></group>}
  </group>
}
