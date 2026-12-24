import * as THREE from 'three';
import type { Config } from '../config';
import { buildTable, rampPieces } from '../physics/table';
import type { Sim } from '../physics/sim';
import { brushed, canvas, card, carpet, FIELD, flapFace, grandstand, PAINT, playfield, RUN_FRAMES, runnerSheet, scuffs, speckle, texture } from './art';
import { Confetti } from './confetti';
import { AutoResolution, lite } from './quality';
import { buildRoom } from './room';
import { Scoreboard } from './scoreboard';

const FLAP_NAMES = ['OUT', 'SINGLE', 'DOUBLE', 'TRIPLE'];
const RAIL_TOP = 0.5;
const CABINET = { inner: 3.05, outer: 3.36, back: -6.45, front: 5.8, backTop: 1.9, frontTop: 1 };
const RUNNER_SIZE = 0.8;

interface Runner {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Position in bases: 0 is home, 4 is home again. */
  at: number;
  to: number;
}

interface Lamp {
  bulb: THREE.MeshStandardMaterial;
  glow: THREE.Mesh;
}

/** The whole machine as seen by the player. Everything on the table sits in a group tilted by its slope. */
export class TableView {
  readonly renderer: THREE.WebGLRenderer;
  readonly board = new Scoreboard();
  private boardGlass!: THREE.Mesh;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 80);
  private table = new THREE.Group();
  private ball: THREE.Mesh;
  private mirror: THREE.CubeCamera;
  private mirrorTarget: THREE.WebGLCubeRenderTarget;
  private roomBackground: THREE.Texture;
  private hiddenFromMirror: THREE.Object3D[] = [];
  private bat = new THREE.Group();
  private flaps: { hinge: THREE.Group; angle: number; speed: number }[] = [];
  private runners: Runner[] = [];
  private runnerArt = runnerSheet();
  private runnerShape: THREE.PlaneGeometry;
  /** Home, first, second, third, home, in table x and z. */
  private bases: (readonly [number, number])[];
  private lamps: Record<'strikes' | 'outs', Lamp[]> = { strikes: [], outs: [] };
  private glowArt: THREE.Texture;
  private bulbs: THREE.MeshBasicMaterial[] = [];
  private confetti: Confetti;
  private holeLight = new THREE.PointLight(0xff8a4a, 0, 5, 1.6);
  private party = 0;
  private clock = 0;
  private frame = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private steel: THREE.MeshStandardMaterial;
  /** Resizing wipes the picture, so it waits for `draw`, which fills it again before anyone sees. */
  private resized = false;
  private resolution = new AutoResolution((ratio) => {
    this.renderer.setPixelRatio(ratio);
    this.resize();
  });

  constructor(private c: Config, sim: Sim, private parent: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(lite ? this.resolution.ratio : Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // once per frame, not again for every reflection
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    parent.prepend(this.renderer.domElement);

    const { plate } = c.table;
    const home = [plate.x, plate.z] as const;
    this.bases = [home, FIELD.first, FIELD.second, FIELD.third, home];
    this.runnerShape = new THREE.PlaneGeometry(RUNNER_SIZE, RUNNER_SIZE).translate(0, RUNNER_SIZE * 0.42, 0);
    this.glowArt = this.makeGlow();
    this.steel = new THREE.MeshStandardMaterial({ color: 0xe2e5e8, metalness: 1, roughness: 0.62, roughnessMap: brushed() });

    // Light: soft light from the room, and a key lamp that casts shadows.
    const room = buildRoom();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 1.25;
    pmrem.dispose();
    const roomCube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    new THREE.CubeCamera(0.1, 100, roomCube).update(this.renderer, room);
    this.roomBackground = roomCube.texture;
    const key = new THREE.DirectionalLight(0xfff0d6, 2.5);
    key.position.set(-3.5, 11, 3.5);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(lite ? 1024 : 2048);
    key.shadow.radius = 3;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 8, bottom: -8, near: 1, far: 22 });
    // Soft fill with no highlight of its own: a point light's reflection here looked like a second ball.
    const fill = new THREE.HemisphereLight(0xe8f4ff, 0x40382c, 0.7);
    this.table.rotation.x = (c.world.slopeDeg * Math.PI) / 180;
    this.table.add(fill);
    if (!lite) this.table.add(this.holeLight); // even switched off, a light costs time at every pixel
    this.scene.add(this.table, key);

    this.buildFloor();
    this.buildCabinet();
    this.buildRamp();
    this.buildBackWall(sim);
    this.buildLamps();
    this.buildBat();
    this.buildBackbox();
    if (!lite) this.buildGlass(); // a faint sheen, but it covers the whole table

    // A mirror ball: it shows a live picture of the table around it.
    const target = new THREE.WebGLCubeRenderTarget(lite ? 64 : 128, {
      type: THREE.HalfFloatType,
      generateMipmaps: !lite,
      minFilter: lite ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter,
    });
    this.mirrorTarget = target;
    this.mirror = new THREE.CubeCamera(0.05, 40, target);
    this.scene.add(this.mirror);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(c.ball.radius, 48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.8, 1.85), map: scuffs(), envMap: target.texture }));
    this.ball.castShadow = true;
    this.table.add(this.ball);

    this.confetti = new Confetti(new THREE.Vector3(0, 2.6, -4.8));
    this.scene.add(this.confetti.mesh);
    this.hiddenFromMirror.push(this.ball, this.confetti.mesh);

    new ResizeObserver(() => (this.resized = true)).observe(parent);
    this.resize();
    this.warmUp();
  }

  /**
   * Draws everything once, hidden things too, so nothing has to be prepared in
   * the middle of a play. The spare runner stays, to keep its artwork loaded.
   */
  private warmUp() {
    const spare = this.makeRunner();
    const hidden: THREE.Object3D[] = [spare];
    this.scene.traverse((o) => {
      if (o.visible) return;
      hidden.push(o);
      o.visible = true;
    });
    this.updateMirror(true);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
  }

  /** Tells the view how long the last frame of play took. */
  paceFrame(ms: number) {
    if (lite) this.resolution.frame(ms);
  }

  /** Kicks a flap back; it swings on its hinge and settles by itself. */
  hitFlap(index: number, ballSpeed: number) {
    this.flaps[index].speed = ballSpeed * this.c.flaps.kick;
  }

  setLamps(strikes: number, outs: number) {
    const set = (lamps: Lamp[], n: number) =>
      lamps.forEach((l, i) => {
        l.bulb.emissiveIntensity = i < n ? 1.6 : 0;
        l.glow.visible = i < n;
      });
    set(this.lamps.strikes, strikes);
    set(this.lamps.outs, outs);
  }

  /** Lights, flashing sign, and confetti. */
  celebrate(seconds: number) {
    if (this.calm) return;
    this.party = seconds;
    this.board.celebrateFor(seconds);
    this.confetti.burst();
  }

  /** Sends runners around the bases. `from` 0 is the batter leaving home. */
  moveRunners(moves: { from: number; to: number }[]) {
    // Finish any run still in progress, so everyone starts from their real base.
    for (const r of this.runners) r.at = r.to;
    this.dropScored();
    for (const { from, to } of moves) {
      let r = from > 0 ? this.runners.find((x) => x.at === from && x.to === from) : undefined;
      if (!r) {
        r = { mesh: this.makeRunner(), at: from, to: from };
        this.runners.push(r);
      }
      r.to = to;
    }
  }

  clearRunners() {
    this.runners.forEach((r) => this.removeRunner(r));
    this.runners = [];
  }

  private removeRunner(r: Runner) {
    this.table.remove(r.mesh);
    r.mesh.material.map?.dispose();
    r.mesh.material.dispose();
  }

  private dropScored() {
    for (const r of this.runners) if (r.at >= 4) this.removeRunner(r);
    this.runners = this.runners.filter((r) => r.at < 4);
  }

  /** Moves everything that isn't physics along by `dt` seconds. */
  animate(dt: number) {
    this.clock += dt;
    this.board.update(dt);
    this.confetti.update(dt);
    const f = this.c.flaps;
    for (const flap of this.flaps) {
      // Small fixed steps keep the spring stable on a slow frame.
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        flap.speed -= (f.spring * flap.angle + f.damping * flap.speed) * h;
        flap.angle += flap.speed * h;
        if (flap.angle < 0) [flap.angle, flap.speed] = [0, -0.25 * flap.speed]; // clacks against its stop
        if (flap.angle > 1.3) [flap.angle, flap.speed] = [1.3, 0];
      }
      flap.hinge.rotation.x = flap.angle;
    }
    for (const r of this.runners) this.moveRunner(r, dt);
    this.dropScored();

    // Bulbs around the home run sign: a slow chase, quicker during a celebration.
    this.party = Math.max(0, this.party - dt);
    const beat = Math.floor(this.clock * (this.party ? 4 : 1.1)) % 2;
    this.bulbs.forEach((b, i) => b.color.set(0xffe2a0).multiplyScalar(i === beat || this.calm ? 2.4 : 0.35));
    this.holeLight.intensity = this.party ? (beat ? 9 : 4) : 0;
  }

  private moveRunner(r: Runner, dt: number) {
    r.at = Math.min(r.to, r.at + dt / this.c.pace.runnerSecondsPerBase);
    const i = Math.min(3, Math.floor(r.at));
    const [a, b] = [this.bases[i], this.bases[i + 1]];
    const x = a[0] + (b[0] - a[0]) * (r.at - i);
    const z = a[1] + (b[1] - a[1]) * (r.at - i);
    const y = this.surfaceY(x, z);
    r.mesh.position.set(x, y + 0.014, z);
    r.mesh.rotation.x = (y > 0 ? this.rampAngle : 0) - Math.PI / 2;
    const running = r.at < r.to;
    r.mesh.scale.x = running && b[0] < a[0] ? -1 : 1;
    const frame = running ? 1 + (Math.floor(r.at * RUN_FRAMES * 1.5) % RUN_FRAMES) : 0;
    r.mesh.material.map!.offset.x = frame / (RUN_FRAMES + 1);
  }

  /** `blend` is how far we are between the last two physics steps, 0 to 1. */
  draw(sim: Sim, blend: number) {
    if (this.resized) this.resize();
    const { pos, prevPos } = sim;
    this.ball.visible = sim.phase !== 'waiting';
    this.ball.position.set(
      prevPos.x + (pos.x - prevPos.x) * blend,
      prevPos.y + (pos.y - prevPos.y) * blend,
      prevPos.z + (pos.z - prevPos.z) * blend,
    );
    if (sim.phase === 'windup') {
      // Rises out of the mound over the first part of the windup.
      const t = Math.min(1, sim.onMound / 0.25);
      this.ball.position.y += (t - 1) * this.c.ball.radius * 2;
    }
    const r = sim.rotation;
    this.ball.quaternion.set(r.x, r.y, r.z, r.w);
    this.bat.rotation.y = -(sim.bat.prevAngle + (sim.bat.angle - sim.bat.prevAngle) * blend);

    // Refresh the ball's reflection every other frame; it is too small to tell.
    if (this.ball.visible && (this.frame++ % 2 === 0 || lite)) this.updateMirror();
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  /** On phones, one of the reflection's six sides is redrawn per frame, which keeps every frame equally light. */
  private updateMirror(all = !lite) {
    this.ball.getWorldPosition(this.mirror.position);
    const shown = this.hiddenFromMirror.map((o) => o.visible);
    this.hiddenFromMirror.forEach((o) => (o.visible = false));
    this.scene.background = this.roomBackground;
    if (all) this.mirror.update(this.renderer, this.scene);
    else {
      const side = this.frame % 6;
      const eye = this.mirror.children[side] as THREE.PerspectiveCamera;
      this.mirror.updateMatrixWorld();
      this.renderer.setRenderTarget(this.mirrorTarget, side);
      this.renderer.render(this.scene, eye);
      this.renderer.setRenderTarget(null);
    }
    this.scene.background = null;
    this.hiddenFromMirror.forEach((o, i) => (o.visible = shown[i]));
  }

  /** Backs the camera off just far enough to fit the whole machine, whatever the window's shape. */
  private resize() {
    this.resized = false;
    const { clientWidth: w, clientHeight: h } = this.parent;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.table.updateMatrixWorld(true);
    const { outer, front, frontTop, back, backTop } = CABINET;
    const corners = [-1, 1].flatMap((s) => [
      new THREE.Vector3(s * outer, frontTop, front),
      new THREE.Vector3(s * outer, backTop, back),
      new THREE.Vector3(s * 3.6, 4.2, -7.7),
    ]);
    corners.forEach((p) => this.table.localToWorld(p));
    const away = new THREE.Vector3(0, 0.72, 0.7).normalize();
    const target = new THREE.Vector3(0, 0, -0.5);
    const p = new THREE.Vector3();
    let distance = 20;
    for (let i = 0; i < 24; i++) {
      this.camera.position.copy(target).addScaledVector(away, distance);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld(true);
      const seen = corners.map((c) => p.copy(c).project(this.camera).clone());
      const [low, high] = [Math.min(...seen.map((s) => s.y)), Math.max(...seen.map((s) => s.y))];
      const wide = Math.max(...seen.map((s) => Math.abs(s.x)));
      target.z -= ((low + high) / 2) * distance * 0.25;
      distance *= 1 + 0.6 * (Math.max((high - low) / 2, wide) / 0.985 - 1);
    }
    this.camera.updateMatrixWorld(true);
    this.placeCorner(w, h);
  }

  /** Tells the page where the free corner of the scoreboard is, right of the title, for the Pause button. */
  private placeCorner(w: number, h: number) {
    const width = 6.7;
    const height = width / this.board.aspect;
    const at = (x: number, y: number) => {
      const p = this.boardGlass.localToWorld(new THREE.Vector3((x - 0.5) * width, (0.5 - y) * height, 0)).project(this.camera);
      return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
    };
    const [left] = at(0, 0.24);
    const [right, bottom] = at(0.995, 0.24);
    const style = this.parent.style;
    // On a small table, such as a phone held sideways, the button goes beside the scoreboard instead.
    const beside = right - left < 260 && w - right > 110;
    const size = beside ? 72 : Math.max(50, Math.min(96, 0.225 * (right - left)));
    style.setProperty('--corner-width', `${size}px`);
    style.setProperty('--corner-right', `${beside ? w - right - size - 20 : w - right}px`);
    style.setProperty('--corner-bottom', `${Math.max(30, bottom)}px`);
  }

  private add<M extends THREE.Material>(geo: THREE.BufferGeometry, material: M, castShadow = true, parent: THREE.Object3D = this.table) {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private box(x: [number, number], y: [number, number], z: [number, number], material: THREE.Material, castShadow = true) {
    const m = this.add(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), material, castShadow);
    m.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
    return m;
  }

  private get rampAngle() {
    const r = this.c.ramp;
    return Math.atan2(r.height, r.footZ - r.lipZ);
  }

  /** Height of the playfield, or of the ramp where it covers the playfield. */
  private surfaceY(x: number, z: number) {
    const r = this.c.ramp;
    if (Math.abs(x) > r.halfWidth || z > r.footZ || z < r.lipZ) return 0;
    return (r.footZ - z) * Math.tan(this.rampAngle);
  }

  /** Runners are printed flat on the table, like the painted players, so the ball rolls over them. */
  private makeRunner() {
    const map = this.runnerArt.clone();
    map.repeat.x = 1 / (RUN_FRAMES + 1);
    const m = new THREE.Mesh(this.runnerShape, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 2;
    this.table.add(m);
    return m;
  }

  private makeGlow() {
    const [cv, g] = canvas(128, 128);
    const fade = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,190,90,0.85)');
    fade.addColorStop(1, 'rgba(255,150,40,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
    return texture(cv);
  }

  private buildFloor() {
    const t = this.c.table;
    const w = t.halfWidth + 0.1;
    const [z0, z1] = [t.backZ - 0.9, t.drainZ];
    // Clear-coated, like a varnished and waxed playfield.
    const top = this.add(
      new THREE.PlaneGeometry(2 * w, z1 - z0),
      new THREE.MeshPhysicalMaterial({ map: playfield(this.c, w, z0, z1), roughness: 0.55, clearcoat: lite ? 0 : 0.7, clearcoatRoughness: 0.12 }),
      false,
    );
    top.rotation.x = -Math.PI / 2;
    top.position.z = (z0 + z1) / 2;
    const ply = new THREE.MeshStandardMaterial({ color: 0xc79a62, roughness: 0.8 });
    this.box([-t.drainHalfWidth, t.drainHalfWidth], [-0.14, -0.002], [z1 - 0.1, z1], ply, false);
    // The trough the ball drops into, under a steel lip.
    const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.9 });
    this.box([-t.drainHalfWidth, t.drainHalfWidth], [-0.95, -0.85], [z1 - 0.5, t.frontZ], dark, false);
    this.box([-t.drainHalfWidth, t.drainHalfWidth], [-0.95, RAIL_TOP], [t.frontZ, t.frontZ + 0.1], dark, false);

    const rug = this.add(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: carpet(), roughness: 1, envMapIntensity: 0.4 }), false, this.scene);
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = -9;
  }

  private buildCabinet() {
    const t = this.c.table;
    const { inner, outer, back, front, backTop, frontTop } = CABINET;
    const green = new THREE.MeshPhysicalMaterial({ color: PAINT.rail, roughness: 0.42, clearcoat: lite ? 0 : 0.35, clearcoatRoughness: 0.3 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x8c9198, roughness: 0.75 });
    for (const b of buildTable(this.c)) {
      if (!b.name.endsWith('side') && !b.name.endsWith('taper')) continue;
      const rail = this.add(new THREE.BoxGeometry(b.half[0] * 2, RAIL_TOP + 0.9, b.half[2] * 2), green);
      rail.position.set(b.center[0], (RAIL_TOP - 0.9) / 2, b.center[2]);
      rail.rotation.y = b.yaw;
      for (const y of [0.1, 0.2, 0.3]) {
        const rib = this.add(new THREE.BoxGeometry(b.half[0] * 2 - 0.12, 0.055, b.half[2] * 2 + 0.03), rubber, false);
        rib.position.set(b.center[0], y, b.center[2]);
        rib.rotation.y = b.yaw;
      }
    }
    const cream = new THREE.MeshStandardMaterial({ map: speckle(PAINT.cabinet, '#4b4326', 420), roughness: 0.6 });
    const slope = Math.atan2(backTop - frontTop, front - back);
    for (const s of [-1, 1]) {
      // Green apron filling the front corner, with an instruction card on it.
      const at = (x: number, z: number) => new THREE.Vector2(s * x, -z);
      const corner = new THREE.Shape([at(t.halfWidth + 0.1, t.taperZ), at(t.drainHalfWidth + 0.1, t.drainZ), at(t.drainHalfWidth, t.drainZ), at(t.drainHalfWidth, front), at(inner, front), at(inner, t.taperZ)]);
      const apron = this.add(new THREE.ExtrudeGeometry(corner, { depth: RAIL_TOP + 0.89, bevelEnabled: false }), green);
      apron.rotation.x = -Math.PI / 2;
      apron.position.y = -0.9;
      const print =
        s < 0
          ? card('DINGER ALLEY', [['3 outs per inning', ''], ['3 innings per game', ''], ['18 runs', '1 replay'], ['24 runs', '1 replay']])
          : card('HOW TO SCORE', [['Flaps', 'as marked'], ['Jump the gap', 'home run'], ['Roll back', 'strike'], ['3, 7, 12 homers', '+1 inning']]);
      const paper = this.add(new THREE.PlaneGeometry(1.12, 0.7), new THREE.MeshStandardMaterial({ map: print, roughness: 0.5 }), false);
      paper.rotation.x = -Math.PI / 2;
      paper.position.set(s * 2.33, RAIL_TOP + 0.004, 4.72);
      for (const dx of [-0.6, 0.6]) {
        const pin = this.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), this.steel, false);
        pin.position.set(s * 2.33 + dx, RAIL_TOP + 0.01, 4.72);
      }

      // Side of the cabinet, sloping down to the front, with a steel rail along the top.
      const side = new THREE.Shape([new THREE.Vector2(-back, -2.2), new THREE.Vector2(-front, -2.2), new THREE.Vector2(-front, frontTop), new THREE.Vector2(-back, backTop)]);
      const panel = this.add(new THREE.ExtrudeGeometry(side, { depth: outer - inner, bevelEnabled: false }), cream);
      panel.rotation.y = Math.PI / 2;
      panel.position.x = s < 0 ? -outer : inner;
      const rail = this.add(new THREE.BoxGeometry(0.2, 0.06, Math.hypot(front - back, backTop - frontTop)), this.steel);
      rail.position.set((s * (inner + outer)) / 2, (frontTop + backTop) / 2 + 0.03, (front + back) / 2);
      rail.rotation.x = slope;
    }
    const map = cream.map!;
    map.repeat.set(0.35, 0.35); // extruded sides are mapped in table units
    const cream2 = cream.clone();
    cream2.map = map.clone();
    cream2.map.repeat.set(3, 1);
    this.box([-inner, inner], [-2.2, frontTop - 0.05], [t.frontZ + 0.1, front], cream2);
    this.box([-outer - 0.04, outer + 0.04], [frontTop - 0.05, frontTop + 0.07], [t.frontZ + 0.06, front + 0.06], this.steel); // lock bar
  }

  private buildRamp() {
    const { ramp } = this.c;
    const [wedge, back] = rampPieces(this.c);
    const metal = new THREE.MeshPhysicalMaterial({ color: 0x27b295, roughness: 0.3, metalness: 0.25, clearcoat: lite ? 0 : 0.6, side: THREE.DoubleSide });
    const dark = new THREE.MeshStandardMaterial({ color: PAINT.teal, roughness: 0.6, side: THREE.DoubleSide });
    const solid = (corners: [number, number, number][], faces: number[][], material: THREE.Material) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat().flatMap((i) => corners[i]), 3));
      geo.computeVertexNormals();
      this.add(geo, material);
    };
    // Faces index into the corner lists in rampPieces.
    solid(wedge, [[0, 1, 5], [0, 5, 4], [0, 4, 2], [1, 3, 5], [2, 4, 5], [2, 5, 3]], metal);
    solid(back, [[2, 3, 5], [0, 2, 5], [0, 5, 4], [1, 4, 5], [1, 5, 3]], dark);
    this.box([-ramp.halfWidth, ramp.halfWidth], [ramp.height - 0.03, ramp.height + 0.004], [ramp.lipZ, ramp.lipZ + 0.06], new THREE.MeshStandardMaterial({ color: PAINT.cream, roughness: 0.8 }));
    const [x, z] = FIELD.second;
    // The ramp covers second base, so it is painted on the ramp instead.
    const base = this.add(new THREE.CircleGeometry(ramp.halfWidth - 0.02, 4), new THREE.MeshStandardMaterial({ color: PAINT.cream, roughness: 0.5 }), false);
    base.position.set(x, this.surfaceY(x, z) + 0.006, z);
    base.rotation.x = this.rampAngle - Math.PI / 2;
  }

  private buildBackWall(sim: Sim) {
    const { hole, table, flaps } = this.c;
    const { backZ } = table;
    const w = CABINET.inner;
    const top = CABINET.backTop;
    const h = flaps.height;
    const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.95 });
    // The painted face has a see-through window at the home run hole, with a dark box behind it.
    const face = this.add(
      new THREE.PlaneGeometry(2 * w, top - h),
      new THREE.MeshStandardMaterial({ map: grandstand(2 * w, top - h, { half: hole.halfWidth, y0: hole.bottom - h, y1: hole.top - h }), roughness: 0.55, alphaTest: 0.5 }),
      false,
    );
    face.position.set(0, (top + h) / 2, backZ + 0.004);
    for (const s of [-1, 1]) this.box(s < 0 ? [-w, -hole.halfWidth] : [hole.halfWidth, w], [h, top], [backZ - 0.9, backZ], dark);
    this.box([-hole.halfWidth, hole.halfWidth], [hole.top, top], [backZ - 0.9, backZ], dark);
    this.box([-hole.halfWidth, hole.halfWidth], [h - 0.06, hole.bottom], [backZ - 0.9, backZ], dark, false);
    this.box([-w, w], [0, top], [backZ - 0.95, backZ - 0.9], dark, false);
    this.box([-w, w], [h - 0.005, h + 0.035], [backZ, backZ + 0.03], dark, false);
    this.holeLight.position.set(0, hole.top, backZ + 0.7);

    // Bulbs around the sign, in two alternating sets.
    const spots: [number, number][] = [];
    const [bx, y0, y1] = [hole.halfWidth + 0.09, hole.bottom + 0.12, hole.top - 0.04];
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) spots.push([s * bx, y0 + ((y1 - y0) * i) / 5]);
    for (const set of [0, 1]) {
      const material = new THREE.MeshBasicMaterial();
      this.bulbs.push(material);
      const mine = spots.filter((_, i) => (Math.floor(i / 2) + set) % 2 === 0);
      const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 12, 8), material, mine.length);
      mine.forEach(([x, y], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, backZ + 0.03)));
      this.table.add(mesh);
    }

    for (const f of sim.flaps) {
      const width = f.x1 - f.x0 - 0.05;
      const hinge = new THREE.Group();
      hinge.position.set((f.x0 + f.x1) / 2, h, backZ - 0.03);
      const plate = this.add(new THREE.BoxGeometry(width, h - 0.03, 0.04), this.steel, true, hinge);
      plate.position.y = -h / 2;
      const front = this.add(
        new THREE.PlaneGeometry(width, h - 0.03),
        new THREE.MeshStandardMaterial({ map: flapFace(FLAP_NAMES[f.bases], width / (h - 0.03)), roughness: 0.4 }),
        false,
        hinge,
      );
      front.position.set(0, -h / 2, 0.022);
      // Lit a little from within, so the words read in shadow.
      Object.assign(front.material, { emissive: new THREE.Color(0xffffff), emissiveMap: front.material.map, emissiveIntensity: 0.45 });
      this.table.add(hinge);
      this.flaps.push({ hinge, angle: 0, speed: 0 });
    }
  }

  private buildLamps() {
    for (const name of ['strikes', 'outs'] as const)
      for (const [x, z] of FIELD[name]) {
        const bulb = new THREE.MeshStandardMaterial({ color: 0x6b3a18, emissive: 0xffa53a, emissiveIntensity: 0, roughness: 0.25 });
        const lens = this.add(new THREE.CircleGeometry(0.115, 32), bulb, false);
        lens.rotation.x = -Math.PI / 2;
        lens.position.set(x, 0.004, z);
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: this.glowArt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.rotation.x = -Math.PI / 2;
        glow.position.set(x, 0.008, z);
        glow.visible = false;
        this.table.add(glow);
        this.lamps[name].push({ bulb, glow });
      }
  }

  private buildBat() {
    const b = this.c.bat;
    const black = new THREE.MeshPhysicalMaterial({ color: 0x141416, roughness: 0.38, clearcoat: lite ? 0 : 0.5, clearcoatRoughness: 0.25 });
    const body = this.add(new THREE.CapsuleGeometry(b.radius, b.length, 12, 32), black, true, this.bat);
    body.rotation.z = -Math.PI / 2;
    body.position.x = b.length / 2;
    const hub = this.add(new THREE.CylinderGeometry(b.radius * 1.12, b.radius * 1.12, 0.3, 32), black, true, this.bat);
    hub.position.y = 0.01;
    const washer = this.add(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 24), this.steel, false, this.bat);
    washer.position.y = 0.17;
    const nut = this.add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6), this.steel, false, this.bat);
    nut.position.y = 0.2;
    this.bat.position.set(b.pivot.x, this.c.ball.radius + 0.01, b.pivot.z);
    this.table.add(this.bat);
  }

  private buildBackbox() {
    const box = new THREE.Group();
    const w = 6.7;
    const h = w / this.board.aspect;
    const cream = new THREE.MeshStandardMaterial({ map: speckle(PAINT.cabinet, '#4b4326', 300), roughness: 0.6 });
    const shell = this.add(new THREE.BoxGeometry(w + 0.5, h + 0.5, 0.9), cream, false, box);
    shell.position.z = -0.47;
    const trim = this.add(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), this.steel, false, box);
    trim.position.z = -0.01;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.board.texture, toneMapped: false }));
    glass.position.z = 0.02;
    box.add(glass);
    this.boardGlass = glass;
    box.position.set(0, 1.72 + h / 2, -6.8);
    box.rotation.x = -0.22;
    this.table.add(box);
  }

  /** The table glass. It is drawn as reflections only, so it never dims the table. */
  private buildGlass() {
    const { inner, back, front, backTop, frontTop } = CABINET;
    const length = Math.hypot(front - back, backTop - frontTop);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(inner * 2, length),
      new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, envMapIntensity: 0.8 }),
    );
    glass.rotation.x = -Math.PI / 2 + Math.atan2(backTop - frontTop, front - back);
    glass.position.set(0, (frontTop + backTop) / 2, (front + back) / 2);
    glass.renderOrder = 5;
    this.table.add(glass);
    this.hiddenFromMirror.push(glass);
  }
}
