import { LoadingManager, Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { z } from 'zod'
import occtRuntimeUrl from 'occt-import-js/dist/occt-import-js.js?url'
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url'
import { projectMeshFootprint, validateFootprint, type Footprint } from '../core/footprint'

export type ImportedCadModel = {
  length: number; width: number; height: number
  mesh: { vertices: number[]; indices: number[] }
  footprint: Footprint
}

const MAX_FILE_BYTES = 64 * 1024 * 1024
const MAX_VERTICES = 15000
const MAX_INDICES = 90000
const integer = z.number().int().nonnegative()
const tuple3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])
const nodeSchema = z.object({
  mesh: integer.optional(), children: z.array(integer).max(1000).optional(),
  matrix: z.array(z.number().finite()).length(16).optional(), translation: tuple3.optional(),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]).optional(), scale: tuple3.optional(),
  skin: integer.optional(), weights: z.array(z.number()).optional(),
})
const accessorSchema = z.object({
  bufferView: integer, byteOffset: integer.default(0), componentType: z.number().int(), count: integer.max(MAX_INDICES),
  type: z.enum(['SCALAR','VEC2','VEC3','VEC4','MAT2','MAT3','MAT4']), normalized: z.boolean().optional(),
  min: z.array(z.number().finite()).max(16).optional(), max: z.array(z.number().finite()).max(16).optional(),
  sparse: z.unknown().optional(),
})
const gltfSchema = z.object({
  asset: z.object({ version: z.literal('2.0') }),
  scene: integer.default(0), scenes: z.array(z.object({ nodes: z.array(integer).max(1000) })).min(1).max(100),
  nodes: z.array(nodeSchema).min(1).max(1000),
  meshes: z.array(z.object({ primitives: z.array(z.object({
    attributes: z.object({ POSITION: integer }), indices: integer.optional(), mode: z.number().int().optional(),
    targets: z.array(z.unknown()).optional(),
  })).min(1).max(100) })).min(1).max(1000),
  buffers: z.array(z.object({ byteLength: integer.max(MAX_FILE_BYTES), uri: z.string().optional() })).length(1),
  bufferViews: z.array(z.object({ buffer: z.literal(0), byteOffset: integer.default(0), byteLength: integer.max(MAX_FILE_BYTES), byteStride: integer.min(4).max(252).optional() })).min(1).max(4000),
  accessors: z.array(accessorSchema).min(1).max(4000),
  skins: z.array(z.unknown()).optional(), animations: z.array(z.unknown()).optional(), extensionsRequired: z.array(z.string()).optional(),
})
type GltfDocument = z.infer<typeof gltfSchema>

/** GLB geometry is metres per glTF 2.0. Returned geometry and dimensions are millimetres. */
export async function importCadModel(file: File): Promise<ImportedCadModel> {
  if (/\.(step|stp)$/i.test(file.name)) { const model=await importStepModel(file); return {...model,footprint:await projectTop(model.mesh)} }
  if (!/\.glb$/i.test(file.name)) throw new Error('Choose a binary glTF (.glb) or STEP (.step, .stp) model.')
  if (file.size === 0 || file.size > MAX_FILE_BYTES) throw new Error('Choose a GLB file smaller than 64 MB.')
  const bytes = await file.arrayBuffer()
  const { document, binary } = parseBinaryGltf(bytes)
  validateDocument(document, binary.byteLength)

  // Keep only geometry and node transforms. Never load images, textures, custom
  // extensions, animations or vendor-supplied URLs from a machine model.
  const clean = {
    asset: { version: '2.0' }, scene: document.scene, scenes: document.scenes,
    nodes: document.nodes.map(({ mesh, children, matrix, translation, rotation, scale }) => ({ mesh, children, matrix, translation, rotation, scale })),
    meshes: document.meshes.map(mesh => ({ primitives: mesh.primitives.map(({ attributes, indices, mode }) => ({ attributes, indices, mode })) })),
    buffers: document.buffers.map(({ byteLength }) => ({ byteLength })), bufferViews: document.bufferViews,
    accessors: document.accessors.map(({ sparse: _sparse, ...accessor }) => accessor),
  }
  const manager = new LoadingManager()
  manager.setURLModifier(() => { throw new Error('External resources are not allowed in imported machine models.') })
  const loader = new GLTFLoader(manager)
  let scene
  try { scene = await loader.parseAsync(buildGlb(clean, binary), '') }
  catch (error) { throw new Error(`The GLB geometry could not be read: ${error instanceof Error ? error.message : 'invalid binary data'}`) }

  const vertices: number[] = [], indices: number[] = [], point = new Vector3()
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity]
  try {
    scene.scene.updateMatrixWorld(true)
    scene.scene.traverse(object => {
      if (!(object instanceof Mesh)) return
      const geometry = object.geometry, positions = geometry.getAttribute('position')
      if (!positions) throw new Error('The model contains a mesh without vertex positions.')
      const offset = vertices.length / 3
      if (offset + positions.count > MAX_VERTICES) throw new Error('This model has more than 15,000 vertices. Simplify it in your CAD software first.')
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).multiplyScalar(1000)
        const values = [point.x,point.y,point.z]
        for (let axis = 0; axis < 3; axis++) {
          const value = values[axis]
          if (!Number.isFinite(value) || Math.abs(value) > 1e10) throw new Error('The model has invalid or excessively large coordinates.')
          min[axis] = Math.min(min[axis],value); max[axis] = Math.max(max[axis],value); vertices.push(value)
        }
      }
      const index = geometry.getIndex(), count = index?.count ?? positions.count
      if (indices.length + count > MAX_INDICES || count % 3 !== 0) throw new Error('This model is too detailed or does not contain complete triangles.')
      for (let i = 0; i < count; i++) {
        const value = index ? index.getX(i) : i
        if (!Number.isInteger(value) || value < 0 || value >= positions.count) throw new Error('The model contains a triangle with an invalid vertex index.')
        indices.push(offset + value)
      }
      // Reflected transforms reverse winding. Preserve the visible front faces.
      if (object.matrixWorld.determinant() < 0) for (let i = indices.length-count; i < indices.length; i += 3) [indices[i+1],indices[i+2]] = [indices[i+2],indices[i+1]]
    })
    if (!vertices.length || !indices.length) throw new Error('The model has no triangle geometry in its selected scene.')
    const spans = max.map((value,axis) => value-min[axis])
    if (spans.some(value => value < 1 || value > 10_000_000)) throw new Error('The model must have dimensions between 1 mm and 10,000 m on each axis.')
    const rounded = spans.map(value=>Math.round(value))
    // Align the stored mesh with the whole-mm card dimensions. This correction
    // is at most half a millimetre and prevents an apparent outside footprint.
    for (let i = 0; i < vertices.length; i++) vertices[i] = +((vertices[i]-min[i%3])*rounded[i%3]/spans[i%3]).toFixed(4)
    const mesh={vertices,indices}
    return { length: rounded[0], width: rounded[2], height: rounded[1], mesh, footprint:await projectTop(mesh) }
  } finally {
    const geometries = new Set<import('three').BufferGeometry>(), materials = new Set<import('three').Material>()
    for (const root of scene.scenes) root.traverse(object => { if (object instanceof Mesh) { geometries.add(object.geometry); for (const material of Array.isArray(object.material)?object.material:[object.material]) materials.add(material) } })
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose())
  }
}

async function importStepModel(file: File): Promise<Omit<ImportedCadModel,'footprint'>> {
  if (file.size===0 || file.size>16*1024*1024) throw new Error('Choose a STEP file smaller than 16 MB.')
  const bytes=await file.arrayBuffer()
  const header=new TextDecoder().decode(new Uint8Array(bytes,0,Math.min(bytes.byteLength,2048)))
  if (!/^\s*ISO-10303-21\s*;/i.test(header)) throw new Error('This is not a supported ISO 10303-21 STEP file.')
  if (typeof Worker==='undefined') throw new Error('STEP import requires a browser with Web Worker support.')
  const worker=new Worker(new URL('./cad-step.worker.ts',import.meta.url),{type:'classic'})
  return new Promise((resolve,reject)=>{
    const finish=(error?:string,model?:Omit<ImportedCadModel,'footprint'>)=>{clearTimeout(timeout);worker.terminate();if(error)reject(new Error(error));else if(model)resolve(model);else reject(new Error('The STEP reader returned no geometry.'))}
    const timeout=setTimeout(()=>finish('The STEP import took longer than 45 seconds. Simplify the model and try again.'),45000)
    worker.onerror=()=>finish('The local STEP reader could not start. Reload the app and try again.')
    worker.onmessage=(event:MessageEvent<{error?:string;model?:Omit<ImportedCadModel,'footprint'>}>)=>finish(event.data.error,event.data.model)
    worker.postMessage({bytes,runtime:new URL(occtRuntimeUrl,window.location.href).href,wasm:new URL(occtWasmUrl,window.location.href).href},[bytes])
  })
}

async function projectTop(mesh:ImportedCadModel['mesh']):Promise<Footprint>{
  if(typeof Worker==='undefined')return projectMeshFootprint(mesh)
  const worker=new Worker(new URL('./cad-projection.worker.ts',import.meta.url),{type:'module'})
  return new Promise((resolve,reject)=>{
    const finish=(error?:string,footprint?:Footprint)=>{clearTimeout(timeout);worker.terminate();if(error)reject(new Error(error));else if(footprint){try{validateFootprint(footprint);resolve(footprint)}catch(e){reject(e)}}else reject(new Error('The CAD projector returned no actual footprint.'))}
    const timeout=setTimeout(()=>finish('Top projection exceeded 30 seconds. Simplify the CAD model; no rectangle has been substituted.'),30000)
    worker.onerror=()=>finish('The local CAD projection worker could not start. Reload and try again.')
    worker.onmessage=(event:MessageEvent<{footprint?:Footprint;error?:string}>)=>finish(event.data.error,event.data.footprint)
    worker.postMessage({mesh})
  })
}

function parseBinaryGltf(bytes: ArrayBuffer): { document: GltfDocument; binary: Uint8Array } {
  if (bytes.byteLength < 28) throw new Error('This GLB file is incomplete.')
  const view = new DataView(bytes)
  if (view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 || view.getUint32(8,true)!==bytes.byteLength) throw new Error('Choose a valid glTF 2.0 binary (.glb) file.')
  let offset = 12, json: unknown, binary: Uint8Array | undefined
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) throw new Error('The GLB has a truncated chunk header.')
    const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true);offset+=8
    if (length%4 || offset+length>bytes.byteLength) throw new Error('The GLB has an invalid chunk length.')
    const chunk=new Uint8Array(bytes,offset,length)
    if (type===0x4e4f534a && json===undefined && offset===20) {
      if (length>8*1024*1024) throw new Error('The GLB metadata is too large.')
      try { json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(chunk).trim()) }
      catch { throw new Error('The GLB metadata is not valid JSON.') }
    } else if (type===0x004e4942 && binary===undefined && json!==undefined) binary=chunk
    else throw new Error('The GLB contains unsupported or duplicate chunks.')
    offset+=length
  }
  if (!binary || json===undefined) throw new Error('The GLB must contain embedded geometry data.')
  rejectUris(json)
  const result=gltfSchema.safeParse(json)
  if (!result.success) throw new Error(`Unsupported GLB structure at ${result.error.issues[0]?.path.join('.')||'root'}.`)
  return {document:result.data,binary}
}
function rejectUris(value: unknown, depth = 0): void {
  if (depth>64) throw new Error('The GLB metadata is too deeply nested.')
  if (!value || typeof value!=='object') return
  for (const [key,child] of Object.entries(value)) {
    if (key==='uri') throw new Error('External or URI-based resources are not allowed. Export a self-contained GLB with embedded geometry.')
    rejectUris(child,depth+1)
  }
}
function validateDocument(doc: GltfDocument, binaryLength: number): void {
  if (doc.buffers[0].byteLength>binaryLength || binaryLength-doc.buffers[0].byteLength>3) throw new Error('The embedded geometry buffer length does not match the GLB.')
  if (doc.animations?.length || doc.skins?.length || doc.nodes.some(n=>n.skin!==undefined || n.weights?.length)) throw new Error('Animated and skinned models are not supported. Export a static machine model.')
  if (doc.extensionsRequired?.length) throw new Error('Compressed or extension-dependent GLB models are not supported. Export uncompressed glTF 2.0 geometry.')
  for (const b of doc.bufferViews) if (b.byteOffset+b.byteLength>doc.buffers[0].byteLength || (b.byteStride!==undefined && b.byteStride%4)) throw new Error('A geometry buffer view is outside the embedded buffer.')
  const components:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16}
  const sizes:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
  for (const a of doc.accessors) {
    const b=doc.bufferViews[a.bufferView],size=sizes[a.componentType]
    if (!b || !size || a.sparse!==undefined || a.count<1) throw new Error('The model contains an unsupported or missing vertex accessor.')
    const packed=components[a.type]*size,stride=b.byteStride??packed
    if (stride<packed || a.byteOffset%size || a.byteOffset+(a.count-1)*stride+packed>b.byteLength) throw new Error('A vertex accessor extends beyond its geometry buffer.')
  }
  let declaredVertices=0,declaredIndices=0
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    const a=doc.accessors[p.attributes.POSITION],index=p.indices===undefined?undefined:doc.accessors[p.indices]
    if ((p.mode!==undefined&&p.mode!==4)||p.targets?.length||!a||a.type!=='VEC3'||a.componentType!==5126||a.normalized) throw new Error('Use static, uncompressed triangle meshes with floating-point vertex positions.')
    if (p.indices!==undefined&&(!index||index.type!=='SCALAR'||![5121,5123,5125].includes(index.componentType))) throw new Error('The model contains unsupported triangle indices.')
    declaredVertices+=a.count;declaredIndices+=index?.count??a.count
    if (declaredVertices>MAX_VERTICES || declaredIndices>MAX_INDICES) throw new Error('This model is too detailed. Simplify it to at most 15,000 vertices and 90,000 indices.')
  }
  if (!doc.scenes[doc.scene]) throw new Error('The selected GLB scene is missing.')
  let visits=0,sceneVertices=0,sceneIndices=0
  const visit=(id:number,ancestors:Set<number>)=>{
    const node=doc.nodes[id]
    if (!node || ancestors.has(id) || ++visits>1000 || ancestors.size>64) throw new Error('The GLB scene graph contains invalid references or a cycle.')
    if (node.matrix && (node.translation||node.rotation||node.scale)) throw new Error('A model node mixes matrix and component transforms.')
    if (node.rotation && Math.abs(Math.hypot(...node.rotation)-1)>.001) throw new Error('A model node has an invalid rotation quaternion.')
    if (node.mesh!==undefined) {
      const mesh=doc.meshes[node.mesh];if(!mesh)throw new Error('A scene node refers to a missing mesh.')
      for(const p of mesh.primitives){const a=doc.accessors[p.attributes.POSITION];sceneVertices+=a.count;sceneIndices+=p.indices===undefined?a.count:doc.accessors[p.indices].count}
      if(sceneVertices>MAX_VERTICES||sceneIndices>MAX_INDICES)throw new Error('The transformed model exceeds the supported mesh detail limit.')
    }
    const next=new Set(ancestors);next.add(id)
    for(const child of node.children??[])visit(child,next)
  }
  // GLTFLoader parses every scene; validate every root before it sees the file.
  for (const scene of doc.scenes) for (const root of scene.nodes) visit(root,new Set())
}
function buildGlb(document: unknown, binary: Uint8Array): ArrayBuffer {
  const json=new TextEncoder().encode(JSON.stringify(document)),jsonLength=Math.ceil(json.length/4)*4,binLength=Math.ceil(binary.length/4)*4
  const result=new ArrayBuffer(12+8+jsonLength+8+binLength),view=new DataView(result),bytes=new Uint8Array(result)
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,result.byteLength,true)
  view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);bytes.fill(32,20,20+jsonLength);bytes.set(json,20)
  const offset=20+jsonLength;view.setUint32(offset,binLength,true);view.setUint32(offset+4,0x004e4942,true);bytes.set(binary,offset+8)
  return result
}
