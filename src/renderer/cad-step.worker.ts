// Kept as a classic, separately served worker: OCCT's unmodified LGPL runtime
// uses importScripts. This worker never evaluates model text as JavaScript.
type OcctMeshResult = { attributes: { position: { array: number[] } }; index: { array: number[] } }
type OcctImportResult = { success: boolean; meshes: OcctMeshResult[] }
type OcctWorkerScope = typeof self & {
  importScripts(...urls:string[]):void
  occtimportjs(options:{locateFile(path:string):string;print(...args:unknown[]):void;printErr(...args:unknown[]):void}):Promise<{ReadStepFile(bytes:Uint8Array,params:Record<string,unknown>):OcctImportResult}>
}
const stepScope=self as OcctWorkerScope
stepScope.onmessage=async(event:MessageEvent<{bytes:ArrayBuffer;runtime:string;wasm:string}>)=>{
  try {
    const {bytes,runtime,wasm}=event.data
    if (!(bytes instanceof ArrayBuffer)||bytes.byteLength>16*1024*1024)throw new Error('The STEP file is too large.')
    for(const value of [runtime,wasm]){
      const url=new URL(value,stepScope.location.href)
      if(url.origin!==stepScope.location.origin||!['https:','http:','file:'].includes(url.protocol))throw new Error('The STEP reader can only load its bundled local resources.')
    }
    stepScope.importScripts(runtime)
    const occt=await stepScope.occtimportjs({locateFile:path=>path.endsWith('.wasm')?wasm:path,print:()=>{},printErr:()=>{}})
    const result=occt.ReadStepFile(new Uint8Array(bytes),{linearUnit:'millimeter',linearDeflectionType:'bounding_box_ratio',linearDeflection:.003,angularDeflection:.35})
    if(!result.success||!Array.isArray(result.meshes)||!result.meshes.length)throw new Error('The STEP file contains no readable solid geometry.')
    const vertices:number[]=[],indices:number[]=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    for(const mesh of result.meshes){
      const source=mesh.attributes?.position?.array,triangles=mesh.index?.array
      if(!Array.isArray(source)||!Array.isArray(triangles)||source.length%3||triangles.length%3)throw new Error('The STEP reader returned invalid mesh geometry.')
      const offset=vertices.length/3,count=source.length/3
      if(offset+count>15000||indices.length+triangles.length>90000)throw new Error('This STEP model is too detailed. Simplify it to at most 15,000 vertices and 90,000 indices.')
      for(let i=0;i<source.length;i+=3){
        // STEP engineering coordinates conventionally use Z up; renderer uses Y up.
        const values=[source[i],source[i+2],source[i+1]]
        for(let axis=0;axis<3;axis++){
          const value=values[axis]
          if(!Number.isFinite(value)||Math.abs(value)>1e10)throw new Error('The STEP model contains invalid or excessively large coordinates.')
          min[axis]=Math.min(min[axis],value);max[axis]=Math.max(max[axis],value);vertices.push(value)
        }
      }
      for(let i=0;i<triangles.length;i+=3){
        const face=[triangles[i],triangles[i+2],triangles[i+1]]
        if(face.some(index=>!Number.isInteger(index)||index<0||index>=count))throw new Error('The STEP model contains an invalid triangle index.')
        indices.push(...face.map(index=>index+offset))
      }
    }
    const spans=max.map((value,axis)=>value-min[axis]),rounded=spans.map(value=>Math.round(value))
    if(spans.some(value=>!Number.isFinite(value)||value<1||value>10_000_000))throw new Error('The STEP model dimensions must be between 1 mm and 10,000 m on each axis.')
    for(let i=0;i<vertices.length;i++)vertices[i]=+((vertices[i]-min[i%3])*rounded[i%3]/spans[i%3]).toFixed(4)
    stepScope.postMessage({model:{length:rounded[0],width:rounded[2],height:rounded[1],mesh:{vertices,indices}}})
  }catch(error){stepScope.postMessage({error:error instanceof Error?error.message:'The STEP file could not be imported.'})}
}
