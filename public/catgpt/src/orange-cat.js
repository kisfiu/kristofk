// Loads the orange cat model. Its own animation clip is not used: src/moves.js poses the bones.
import { GLTFLoader } from '../vendor/GLTFLoader.js'

export async function loadCat(url = new URL('../models/orange-cat/scene.gltf', import.meta.url).href) {
  const cat = (await new GLTFLoader().loadAsync(url)).scene
  cat.traverse(o => {
    if (!o.isMesh) return
    o.frustumCulled = false   // skinned bounds don't follow the animation
    if (o.material.transparent) o.material.depthWrite = false   // fur cards: avoid sorting holes
  })
  return { cat }
}
