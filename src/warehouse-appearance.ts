import {BoxGeometry,MeshStandardMaterial} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {packagingTexture} from './packaging-textures'

export function warehouseAppearance(){
  const maps=[packagingTexture('carton'),packagingTexture('top'),packagingTexture('wood')]
  const side=new MeshStandardMaterial({map:maps[0],roughness:.92})
  const top=new MeshStandardMaterial({map:maps[1],roughness:.88})
  const wood=new MeshStandardMaterial({map:maps[2],roughness:.95})
  const carton=[side,side,top,side,side,side]
  const pieces:BoxGeometry[]=[]
  const plank=(x:number,y:number,z:number,w:number,h:number,d:number)=>{const g=new BoxGeometry(w,h,d);g.translate(x,y,z);pieces.push(g)}
  for(let i=0;i<5;i++)plank(0,.05,(i-2)*.235,1.02,.025,.19)
  for(const x of [-.4,0,.4]){
    plank(x,-.05,0,.16,.025,1.18)
    for(const z of [-.45,0,.45])plank(x,0,z,.16,.075,.18)
  }
  const pallet=mergeGeometries(pieces,false);pieces.forEach(g=>g.dispose())
  return {carton,wood,pallet,dispose(){side.dispose();top.dispose();wood.dispose();pallet.dispose();maps.forEach(m=>m.dispose())}}
}
