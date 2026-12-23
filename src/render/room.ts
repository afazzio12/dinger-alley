import * as THREE from 'three';

/** The dim arcade around the machine. It is never seen directly, only in reflections and as soft light. */
export function buildRoom() {
  const room = new THREE.Scene();
  const panel = (w: number, h: number, color: number, power: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  room.add(new THREE.Mesh(new THREE.BoxGeometry(44, 24, 44), new THREE.MeshBasicMaterial({ color: 0x6a6a74, side: THREE.BackSide })));
  for (const x of [-7, 7]) panel(1.8, 17, 0xfff1d8, 11, x, 11.5, 0); // ceiling tubes
  panel(9, 1.2, 0xffd9a0, 5, 0, 11, 14);
  panel(3, 6, 0xff4f86, 2.6, -20, 1, -8); // neon and other machines
  panel(3, 6, 0x38c8ff, 2.6, 20, 1, -6);
  panel(4, 5, 0xffa53c, 2, 19, 0, 10);
  panel(4, 5, 0x7cff9a, 1.4, -19, 0, 9);
  return room;
}
