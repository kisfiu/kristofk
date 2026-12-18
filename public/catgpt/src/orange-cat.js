// Loads the orange cat and plays its built-in animation. Call update(dt) every frame.
import { AnimationMixer, LoopRepeat } from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

export async function loadCat(url = new URL('../models/orange-cat/scene.gltf', import.meta.url).href) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const cat = gltf.scene;
  cat.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; // skinned bounds don't follow the animation
    if (o.material.transparent) o.material.depthWrite = false; // fur cards: avoid sorting holes
  });
  const mixer = new AnimationMixer(cat);
  const action = mixer.clipAction(gltf.animations[0]);
  action.setLoop(LoopRepeat).play();
  return { cat, mixer, action, update: (dt) => mixer.update(dt) };
}
