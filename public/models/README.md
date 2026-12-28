# models/

Drop licensed `.glb` / `.gltf` files here to replace the original procedural
figures. The client exposes a GLTFLoader hook (`tryLoadGLB` in
`public/js/world.js`): if `models/monster.glb` or `models/player.glb` exists it
is loaded, otherwise the built-in procedural model is used. No licensed models
ship with this project — everything visible by default is original,
code-built geometry.
