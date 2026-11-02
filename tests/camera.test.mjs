import assert from 'node:assert/strict'
import {test} from 'node:test'
import {PerspectiveCamera,Vector3} from 'three'
import {frameWarehouse,frameStudy} from '../src/warehouse-camera.ts'

for(const view of ['Isometric','Top','Front','Side'])for(const aspect of [.5,1,2.8])test(`Study ${view} fits the full building at aspect ${aspect}`,()=>{
 const camera=new PerspectiveCamera(38,aspect,.1,2000),width=400,length=500,height=22,target=frameStudy(camera,width,length,height,aspect,view);
 for(const x of [-10,width+10])for(const y of [-.3,height])for(const z of [-10,length+10]){const point=new Vector3(x,y,z).project(camera);assert(Math.abs(point.x)<1&&Math.abs(point.y)<1);assert(point.z>-1&&point.z<1);}
 assert.deepEqual(target.toArray(),[200,11,250]);assert.deepEqual(camera.scale.toArray(),[1,1,1]);
});

for(const [width,length,height] of [[32,48,1],[32,48,6.4],[200,300,19.2],[3,200,1],[200,3,9]]){
  for(const aspect of [.5,1,2.8]){
    test(`Perspective keeps ${width} × ${length} × ${height} m within a ${aspect} viewport`,()=>{
      const camera=new PerspectiveCamera(38,aspect,.1,2000)
      const target=frameWarehouse(camera,width,length,height,aspect)
      for(const x of [-width/2-5,width/2+5])for(const y of [-2.4,Math.max(height,1)-2])for(const z of [-length/2-5,length/2+5]){
        const point=new Vector3(x,y,z).project(camera)
        assert(Math.abs(point.x)<1 && Math.abs(point.y)<1,'Building or dimension annotation is clipped')
        assert(point.z>-1 && point.z<1,'Building is outside clipping planes')
      }
      assert(camera.getWorldDirection(new Vector3()).dot(target.clone().sub(camera.position).normalize())>.9999)
      assert.deepEqual(camera.scale.toArray(),[1,1,1],'Do not stretch the scene to fit the viewport')
    })
  }
}
