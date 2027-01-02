import { describe,expect,it,vi } from 'vitest'
import { importCadModel } from '../src/renderer/cad-model'
import { footprintAreaMm2 } from '../src/core/footprint'

function fixture(options: { document?: Record<string,unknown>; indices?: number[]; positions?: number[]; name?: string } = {}): File {
  const positions=options.positions??[0,0,0,2,0,0,0,1,3],indices=options.indices??[0,1,2]
  const vertices=new Float32Array(positions),indexArray=new Uint16Array(indices),binary=new Uint8Array(Math.ceil((vertices.byteLength+indexArray.byteLength)/4)*4)
  binary.set(new Uint8Array(vertices.buffer));binary.set(new Uint8Array(indexArray.buffer),vertices.byteLength)
  const document={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,translation:[4,5,6]}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    buffers:[{byteLength:vertices.byteLength+indexArray.byteLength}],bufferViews:[{buffer:0,byteLength:vertices.byteLength},{buffer:0,byteOffset:vertices.byteLength,byteLength:indexArray.byteLength}],
    accessors:[{bufferView:0,componentType:5126,count:positions.length/3,type:'VEC3',min:[0,0,0],max:[2,1,3]},{bufferView:1,componentType:5123,count:indices.length,type:'SCALAR'}],...options.document}
  const json=new TextEncoder().encode(JSON.stringify(document)),jsonLength=Math.ceil(json.length/4)*4,buffer=new ArrayBuffer(28+jsonLength+binary.length),view=new DataView(buffer),bytes=new Uint8Array(buffer)
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,buffer.byteLength,true);view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);bytes.fill(32,20,20+jsonLength);bytes.set(json,20)
  view.setUint32(20+jsonLength,binary.length,true);view.setUint32(24+jsonLength,0x004e4942,true);bytes.set(binary,28+jsonLength)
  return new File([buffer],options.name??'machine.glb',{type:'model/gltf-binary'})
}
describe('self-contained machine GLB import',()=>{
  it('converts metres to mm, applies node transforms and normalizes each axis',async()=>{
    const model=await importCadModel(fixture())
    expect(model.length).toBe(2000);expect(model.width).toBe(3000);expect(model.height).toBe(1000)
    expect(model.mesh.vertices).toEqual([0,0,0,2000,0,0,0,1000,3000]);expect(model.mesh.indices).toEqual([0,1,2])
    expect(model.footprint[0].outer).toHaveLength(3);expect(footprintAreaMm2(model.footprint)).toBe(3_000_000)
  })
  it('preserves reflected and scaled nodes and reverses triangle winding',async()=>{
    const model=await importCadModel(fixture({document:{nodes:[{mesh:0,scale:[-2,3,1]}]}}))
    expect(model.length).toBe(4000);expect(model.height).toBe(3000);expect(model.mesh.indices).toEqual([0,2,1])
    expect(Math.min(...model.mesh.vertices.filter((_,i)=>i%3===0))).toBe(0)
  })
  it('returns a through-hole and disconnected island from real GLB triangle geometry',async()=>{
    const rectangles=[[0,0,4,1],[0,3,4,1],[0,1,1,2],[3,1,1,2],[6,0,1,1]],positions:number[]=[],indices:number[]=[]
    for(const [x,z,w,d] of rectangles){const n=positions.length/3;positions.push(x,0,z,x+w,1,z,x+w,1,z+d,x,0,z+d);indices.push(n,n+1,n+2,n,n+2,n+3)}
    const model=await importCadModel(fixture({positions,indices}))
    expect(model.footprint).toHaveLength(2);expect(model.footprint.reduce((sum,region)=>sum+region.holes.length,0)).toBe(1)
    expect(footprintAreaMm2(model.footprint)).toBe(13_000_000)
  })
  it('keeps fractional converted vertices inside the rounded whole-mm card',async()=>{
    const model=await importCadModel(fixture({positions:[0,0,0,2.0004,0,0,0,1.0004,3.0004]}))
    expect(model.length).toBe(2000);expect(model.width).toBe(3000);expect(model.height).toBe(1000)
    for(let i=0;i<model.mesh.vertices.length;i++)expect(model.mesh.vertices[i]).toBeLessThanOrEqual([model.length,model.height,model.width][i%3])
  })
  it('never fetches external URIs, including vendor texture URLs',async()=>{
    const fetch=vi.spyOn(globalThis,'fetch')
    await expect(importCadModel(fixture({document:{images:[{uri:'https://example.com/private.png'}]}}))).rejects.toThrow('URI-based')
    await expect(importCadModel(fixture({document:{buffers:[{byteLength:42,uri:'https://example.com/mesh.bin'}]}}))).rejects.toThrow('URI-based')
    expect(fetch).not.toHaveBeenCalled();fetch.mockRestore()
  })
  it('discards embedded images and materials while importing only geometry',async()=>{
    const result=await importCadModel(fixture({document:{images:[{bufferView:0,mimeType:'image/png'}],textures:[{source:0}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]}}))
    expect(result.length).toBe(2000)
  })
  it('rejects malformed headers, missing binary data and non-GLB files',async()=>{
    await expect(importCadModel(new File(['not glb'],'test.glb'))).rejects.toThrow('incomplete')
    await expect(importCadModel(fixture({name:'test.obj'}))).rejects.toThrow('.glb')
    await expect(importCadModel(fixture({name:'test.step'}))).rejects.toThrow('ISO 10303-21')
    const good=await fixture().arrayBuffer();new DataView(good).setUint32(8,10,true)
    await expect(importCadModel(new File([good],'bad.glb'))).rejects.toThrow('valid glTF')
  })
  it('rejects invalid triangle indices and accessor reads outside a buffer',async()=>{
    await expect(importCadModel(fixture({indices:[0,1,99]}))).rejects.toThrow('invalid vertex index')
    await expect(importCadModel(fixture({document:{accessors:[{bufferView:0,componentType:5126,count:15000,type:'VEC3'}]}}))).rejects.toThrow('beyond its geometry buffer')
  })
  it('refuses cycles and animated or compressed models before loader execution',async()=>{
    await expect(importCadModel(fixture({document:{nodes:[{mesh:0,children:[0]}]}}))).rejects.toThrow('cycle')
    await expect(importCadModel(fixture({document:{animations:[{}]}}))).rejects.toThrow('Animated')
    await expect(importCadModel(fixture({document:{extensionsRequired:['KHR_draco_mesh_compression']}}))).rejects.toThrow('extension-dependent')
  })
  it('limits transformed geometry when scene nodes duplicate a mesh',async()=>{
    const manyNodes=Array.from({length:1001},()=>({mesh:0}))
    await expect(importCadModel(fixture({document:{nodes:manyNodes}}))).rejects.toThrow('Unsupported GLB structure')
    const repeated=Array.from({length:100},(_,i)=>({mesh:0,translation:[i,0,0]}))
    const model=await importCadModel(fixture({document:{nodes:repeated,scenes:[{nodes:repeated.map((_,i)=>i)}]}}))
    expect(model.mesh.vertices).toHaveLength(900);expect(model.mesh.indices).toHaveLength(300)
  })
})
