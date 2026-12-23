import * as THREE from 'three';

const COUNT = 220;
const LIFE = 3.2;

/** Paper confetti for home runs. One draw call, and nothing at all when idle. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private age = LIFE;
  private bits = Array.from({ length: COUNT }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(), spin: 0 }));
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor(private from: THREE.Vector3) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.07), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const colors = [0xffcf4d, 0xd6372b, 0xf4ecd6, 0x35b59b, 0x4d7fd0].map((c) => new THREE.Color(c));
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, colors[i % colors.length]);
  }

  burst() {
    this.age = 0;
    this.mesh.visible = true;
    this.bits.forEach((b, i) => {
      const side = i % 2 ? 1 : -1;
      b.p.copy(this.from).add(new THREE.Vector3(side * 1.6 + (Math.random() - 0.5), Math.random() * 0.3, 0));
      b.v.set((Math.random() - 0.5) * 6 - side * 1.2, 3 + Math.random() * 6, 1 + Math.random() * 7);
      b.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      b.spin = 4 + Math.random() * 10;
    });
  }

  update(dt: number) {
    if (this.age >= LIFE) return;
    this.age += dt;
    const size = Math.min(1, (LIFE - this.age) * 2);
    this.bits.forEach((b, i) => {
      b.v.multiplyScalar(Math.exp(-1.3 * dt)); // paper slows quickly in air
      b.v.y -= 7 * dt;
      b.p.addScaledVector(b.v, dt);
      this.q.setFromAxisAngle(b.axis, b.spin * this.age);
      this.mesh.setMatrixAt(i, this.m.compose(b.p, this.q, this.s.setScalar(Math.max(0.001, size))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.age < LIFE;
  }
}
