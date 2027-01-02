import { projectMeshFootprint } from '../core/footprint'
self.onmessage=(event:MessageEvent<{mesh:{vertices:number[];indices:number[]}}>)=>{
  try{self.postMessage({footprint:projectMeshFootprint(event.data.mesh)})}
  catch(error){self.postMessage({error:error instanceof Error?error.message:'The CAD top projection failed.'})}
}
