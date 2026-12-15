/**
 * scene-3d.js
 * Sân chơi Vật lý 3D WebGL (Three.js r147):
 *  - Phong cảnh thiên nhiên 3D hữu tình (núi non, hồ nước, rừng cây, trăng & mây trôi)
 *  - 3 Boss 3D chi tiết cao: Khủng Long Bạo Chúa, Voi Siêu To, Sư Tử Chúa Tể
 *  - Hiệu ứng chiến đấu 3D: Chùm hồ quang đa tia, sóng xung kích, mưa tia lửa, rung camera
 *  - Chống leak GPU triệt để (dispose geometry/material + tách riêng Boss & Scenic)
 */

(function () {
  'use strict';

  class LabAudio {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    _ensure() {
      if (!this.enabled) return false;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return !!this.ctx;
    }

    playSwitch() {
      if (!this._ensure()) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, t);
      o.frequency.exponentialRampToValueAtTime(190, t + 0.045);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(g).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.055);
    }

    playHit() {
      if (!this._ensure()) return;
      const t = this.ctx.currentTime;
      [330, 440, 659, 880].forEach((f, i) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = i === 0 ? 'sawtooth' : 'sine';
        o.frequency.setValueAtTime(f, t + i * 0.05);
        g.gain.setValueAtTime(0.12, t + i * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.24);
        o.connect(g).connect(this.ctx.destination);
        o.start(t + i * 0.05);
        o.stop(t + i * 0.05 + 0.26);
      });
    }

    playDamage() {
      if (!this._ensure()) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(190, t);
      o.frequency.linearRampToValueAtTime(65, t + 0.34);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      o.connect(g).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.38);
    }
  }

  class Arena3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b1626);
      this.scene.fog = new THREE.FogExp2(0x0b1626, 0.017);

      this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 140);
      this.camSpherical = { theta: 0.18, phi: 1.12, radius: 13.6 };
      this.camTarget = new THREE.Vector3(0, 1.35, -0.3);
      this.camShakeTimer = 0;
      this._updateCameraPos();

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (THREE.ACESFilmicToneMapping) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.18;
      }

      this.scenicGroup = new THREE.Group();
      this.enemyRootGroup = new THREE.Group();
      this.simGroup = new THREE.Group();
      this.fxGroup = new THREE.Group();
      this.scene.add(this.scenicGroup, this.enemyRootGroup, this.simGroup, this.fxGroup);

      this.currentEnemyKey = '';
      this.enemyGroup = null;
      this.enemyHitTimer = 0;
      this.isEnraged = false;
      this.fxObjects = [];
      this.fireflies = [];
      this.clouds = [];

      this._setupLightsAndScenicBackdrop();
      this._bindCameraControls();
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    /* ==================== ÁNH SÁNG & PHONG CẢNH HỮU TÌNH 3D ==================== */
    _setupLightsAndScenicBackdrop() {
      const amb = new THREE.AmbientLight(0x9ec5eb, 0.8);
      this.scene.add(amb);

      const dir = new THREE.DirectionalLight(0xfff3d6, 1.35);
      dir.position.set(8, 15, 10);
      dir.castShadow = true;
      dir.shadow.mapSize.set(512, 512);
      this.scene.add(dir);

      const rim = new THREE.DirectionalLight(0x60a5fa, 0.75);
      rim.position.set(-10, 8, -12);
      this.scene.add(rim);

      this.arenaLight = new THREE.PointLight(0x38bdf8, 1.0, 24);
      this.arenaLight.position.set(0, 4.8, 2);
      this.scene.add(this.arenaLight);

      // Mặt đất cỏ rêu tự nhiên & Hồ nước tĩnh lặng phía sau
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(90, 70),
        new THREE.MeshStandardMaterial({ color: 0x132620, roughness: 0.92 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.scenicGroup.add(ground);

      const lake = new THREE.Mesh(
        new THREE.PlaneGeometry(75, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f2d44, roughness: 0.14, metalness: 0.65 })
      );
      lake.rotation.x = -Math.PI / 2;
      lake.position.set(0, 0.03, -15);
      this.scenicGroup.add(lake);

      // Bệ thí nghiệm đá tròn trung tâm nổi bật
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(5.6, 6.0, 0.2, 48),
        new THREE.MeshStandardMaterial({ color: 0x182332, roughness: 0.52, metalness: 0.35 })
      );
      ped.position.y = 0.1;
      ped.receiveShadow = true;
      this.scenicGroup.add(ped);

      const pedRim = new THREE.Mesh(
        new THREE.TorusGeometry(5.62, 0.05, 10, 64),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
      );
      pedRim.rotation.x = Math.PI / 2;
      pedRim.position.y = 0.2;
      this.scenicGroup.add(pedRim);

      // Vầng trăng tròn sáng dịu trên nền trời đêm xanh
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 24, 24),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
      );
      moon.position.set(-13, 12.5, -36);
      this.scenicGroup.add(moon);

      const moonHalo = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 24, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.16 })
      );
      moonHalo.position.copy(moon.position);
      this.scenicGroup.add(moonHalo);

      // Dãy núi non trùng điệp phía chân trời
      const mtMat1 = new THREE.MeshStandardMaterial({ color: 0x1a2e3b, roughness: 0.95 });
      const mtMat2 = new THREE.MeshStandardMaterial({ color: 0x14222d, roughness: 0.95 });
      [
        [-22, 6.5, -28, 10, 13, mtMat1],
        [-11, 8.2, -31, 12, 16, mtMat2],
        [0, 5.8, -29, 11, 12, mtMat1],
        [12, 8.8, -32, 13, 17, mtMat2],
        [23, 6.2, -27, 10, 13, mtMat1]
      ].forEach(([mx, my, mz, mr, mh, mat]) => {
        const mt = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 7), mat);
        mt.position.set(mx, my - 1, mz);
        mt.rotation.y = mx * 0.2;
        this.scenicGroup.add(mt);
      });

      // Những đám mây 3D bồng bềnh
      const cloudMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9, transparent: true, opacity: 0.45 });
      [
        [-16, 10.2, -24, 1.1],
        [-4, 11.5, -27, 0.95],
        [11, 10.6, -25, 1.25]
      ].forEach(([cx, cy, cz, sc]) => {
        const cl = new THREE.Group();
        [
          [0, 0, 0, 1.4],
          [-1.2, -0.2, 0.1, 1.0],
          [1.2, -0.15, -0.1, 1.05]
        ].forEach(([px, py, pz, r]) => {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), cloudMat);
          puff.position.set(px, py, pz);
          puff.scale.y = 0.62;
          cl.add(puff);
        });
        cl.position.set(cx, cy, cz);
        cl.scale.setScalar(sc);
        this.scenicGroup.add(cl);
        this.clouds.push({ mesh: cl, baseX: cx, speed: 0.18 + sc * 0.05 });
      });

      // Rừng cây thông & cây tán tròn + đá cuội ven bờ hai bên
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452719, roughness: 0.9 });
      const pineMat = new THREE.MeshStandardMaterial({ color: 0x164e3b, roughness: 0.85 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x1f6347, roughness: 0.82 });
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });

      const treeSpots = [
        [-9.5, -6.5, 1.15, true],
        [-11.8, -4.2, 0.9, false],
        [-8.2, -9.2, 1.25, true],
        [-13.5, -8.5, 1.0, false],
        [9.2, -6.2, 1.1, false],
        [11.6, -4.8, 0.95, true],
        [8.4, -9.4, 1.3, true],
        [13.2, -8.8, 1.05, false]
      ];

      treeSpots.forEach(([tx, tz, sc, isPine]) => {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.6, 8), trunkMat);
        trunk.position.y = 0.8;
        tree.add(trunk);

        if (isPine) {
          for (let k = 0; k < 3; k++) {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15 - k * 0.24, 1.5, 8), pineMat);
            cone.position.y = 1.65 + k * 0.85;
            tree.add(cone);
          }
        } else {
          const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 12), leafMat);
          crown1.position.set(0, 2.2, 0);
          const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 10), leafMat);
          crown2.position.set(0.55, 1.9, 0.25);
          tree.add(crown1, crown2);
        }
        tree.position.set(tx, 0, tz);
        tree.scale.setScalar(sc);
        this.scenicGroup.add(tree);
      });

      // Tảng đá ven hồ
      [
        [-7.5, -7.8, 0.7],
        [7.8, -7.5, 0.85],
        [-6.6, -5.2, 0.45],
        [6.9, -5.0, 0.5]
      ].forEach(([rx, rz, rs]) => {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
        rock.position.set(rx, rs * 0.45, rz);
        rock.scale.y = 0.65;
        this.scenicGroup.add(rock);
      });

      // Đom đóm ánh sáng dịu bay lơ lửng quanh rừng cây
      const ffMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.75 });
      for (let i = 0; i < 14; i++) {
        const ff = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), ffMat);
        const bx = (i % 2 === 0 ? -1 : 1) * (6.5 + (i % 5) * 1.4);
        const by = 1.1 + (i % 4) * 0.7;
        const bz = -3.5 - (i % 6) * 1.1;
        ff.position.set(bx, by, bz);
        this.scenicGroup.add(ff);
        this.fireflies.push({ mesh: ff, bx, by, bz, phase: i * 0.9 });
      }
    }

    _bindCameraControls() {
      let dragging = false;
      let prevX = 0;
      let prevY = 0;

      this.canvas.addEventListener('mousedown', (e) => {
        dragging = true;
        prevX = e.clientX;
        prevY = e.clientY;
      });
      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        prevX = e.clientX;
        prevY = e.clientY;
        this.camSpherical.theta -= dx * 0.006;
        this.camSpherical.phi = Math.max(0.45, Math.min(1.42, this.camSpherical.phi - dy * 0.005));
        this._updateCameraPos();
      });
      window.addEventListener('mouseup', () => {
        dragging = false;
      });

      this.canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          this.camSpherical.radius = Math.max(8.5, Math.min(20, this.camSpherical.radius + e.deltaY * 0.008));
          this._updateCameraPos();
        },
        { passive: false }
      );
    }

    resetCamera() {
      this.camSpherical = { theta: 0.18, phi: 1.12, radius: 13.6 };
      this._updateCameraPos();
    }

    _updateCameraPos(shakeX = 0, shakeY = 0) {
      const { theta, phi, radius } = this.camSpherical;
      this.camera.position.set(
        this.camTarget.x + radius * Math.sin(phi) * Math.sin(theta) + shakeX,
        this.camTarget.y + radius * Math.cos(phi) + shakeY,
        this.camTarget.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      this.camera.lookAt(this.camTarget);
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const w = Math.max(320, parent.clientWidth);
      const h = Math.max(260, parent.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }

    _clearGroup(grp) {
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        obj.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m && m.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      }
    }

    _createArrow3D(origin, dirVec, length, hexColor) {
      const grp = new THREE.Group();
      const dir = dirVec.clone().normalize();
      const shaftLen = Math.max(0.08, length - 0.34);

      const mat = new THREE.MeshStandardMaterial({
        color: hexColor,
        emissive: hexColor,
        emissiveIntensity: 0.42,
        roughness: 0.28
      });

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, shaftLen, 12), mat);
      shaft.position.y = shaftLen / 2;
      grp.add(shaft);

      const head = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 14), mat);
      head.position.y = shaftLen + 0.16;
      grp.add(head);

      grp.position.copy(origin);
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      return grp;
    }

    /* ==================== 3 BOSS 3D CHI TIẾT CAO ==================== */
    _buildEnemyMesh(monsterId, isEnraged) {
      if (monsterId === 'superposition_knight' || monsterId === 'trajectory_gunner') {
        return this._buildElephantMesh(monsterId, isEnraged);
      }
      if (monsterId === 'sophos_capacitor') {
        return this._buildLionMesh(monsterId, isEnraged);
      }
      return this._buildTRexMesh(monsterId, isEnraged);
    }

    /* ---------- MÀN 1: KHỦNG LONG BẠO CHÚA T-REX CHI TIẾT ---------- */
    _buildTRexMesh(monsterId, isEnraged) {
      const grp = new THREE.Group();
      const skinHex = monsterId === 'field_phantom' ? 0x263547 : 0x1d4034;
      const bellyHex = 0x8da399;
      const glowHex = monsterId === 'field_phantom' ? 0x38bdf8 : 0xf59e0b;

      const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.45, metalness: 0.15 });
      const bellyMat = new THREE.MeshStandardMaterial({ color: bellyHex, roughness: 0.55 });
      const glowMat = new THREE.MeshStandardMaterial({ color: glowHex, emissive: glowHex, emissiveIntensity: 1.0, roughness: 0.2 });
      const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
      const toothMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
      const clawMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.5 });

      const torsoGroup = new THREE.Group();

      // Thân hình bầu dục cơ bắp thuôn mượt
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 22, 18), skinMat);
      body.scale.set(0.92, 0.88, 1.48);
      body.castShadow = true;
      torsoGroup.add(body);

      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.8, 18, 14), bellyMat);
      belly.position.set(0, -0.22, 0.15);
      belly.scale.set(0.82, 0.7, 1.32);
      torsoGroup.add(belly);

      // Cổ chữ S thuôn mượt
      const neckGroup = new THREE.Group();
      neckGroup.position.set(0, 0.42, 0.98);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.54, 1.15, 16), skinMat);
      neck.position.set(0, 0.48, 0.22);
      neck.rotation.x = 0.35;
      neck.castShadow = true;
      neckGroup.add(neck);

      // Đầu T-Rex chi tiết
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.02, 0.52);

      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), skinMat);
      cranium.scale.set(0.92, 0.78, 1.05);
      cranium.castShadow = true;
      headGroup.add(cranium);

      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.05, 14), skinMat);
      snout.rotation.x = Math.PI / 2;
      snout.scale.set(1, 1, 0.78);
      snout.position.set(0, -0.02, 0.72);
      snout.castShadow = true;
      headGroup.add(snout);

      // Mắt vàng sắc + đồng tử đen + sừng nhỏ sau gờ mắt
      [-1, 1].forEach((side) => {
        const brow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), skinMat);
        brow.scale.set(0.8, 0.55, 1.5);
        brow.position.set(side * 0.38, 0.26, 0.34);
        headGroup.add(brow);

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), eyeWhiteMat);
        eye.position.set(side * 0.44, 0.16, 0.36);
        headGroup.add(eye);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), pupilMat);
        pupil.position.set(side * 0.49, 0.16, 0.41);
        headGroup.add(pupil);

        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 8), glowMat);
        horn.position.set(side * 0.3, 0.42, -0.18);
        horn.rotation.x = -0.5;
        headGroup.add(horn);
      });

      // Răng nanh trên
      for (let i = 0; i < 5; i++) {
        const zp = 0.36 + i * 0.2;
        [-0.23, 0.23].forEach((xp) => {
          const t = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), toothMat);
          t.position.set(xp, -0.26, zp);
          t.rotation.x = Math.PI;
          headGroup.add(t);
        });
      }

      // Hàm dưới khớp động
      const jawGroup = new THREE.Group();
      jawGroup.position.set(0, -0.24, 0.08);
      const lowerJaw = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.15, 12), bellyMat);
      lowerJaw.rotation.x = Math.PI / 2;
      lowerJaw.scale.set(1, 1, 0.55);
      lowerJaw.position.set(0, -0.06, 0.58);
      jawGroup.add(lowerJaw);

      for (let i = 0; i < 4; i++) {
        const zp = 0.32 + i * 0.2;
        [-0.2, 0.2].forEach((xp) => {
          const t = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 6), toothMat);
          t.position.set(xp, 0.06, zp);
          jawGroup.add(t);
        });
      }
      headGroup.add(jawGroup);
      neckGroup.add(headGroup);
      torsoGroup.add(neckGroup);

      // Hàng gai tinh thể dọc sống lưng
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42 - i * 0.03, 6), glowMat);
        sp.position.set(0, 0.78 - i * 0.05, 0.75 - i * 0.38);
        sp.rotation.x = -0.35;
        torsoGroup.add(sp);
      }

      // Đuôi 5 đốt thuôn tròn uốn cong
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.05, -1.25);
      let pTail = tailPivot;
      for (let i = 0; i < 5; i++) {
        const r1 = 0.42 - i * 0.068;
        const r2 = Math.max(0.05, r1 - 0.068);
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 0.7, 12), skinMat);
        seg.rotation.x = Math.PI / 2;
        seg.position.set(0, 0, -0.32);
        seg.castShadow = true;

        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6), glowMat);
        sp.position.set(0, r1 * 0.9, -0.32);
        sp.rotation.x = -0.4;

        const nxt = new THREE.Group();
        nxt.position.set(0, 0, -0.62);
        pTail.add(seg, sp, nxt);
        pTail = nxt;
      }
      torsoGroup.add(tailPivot);

      // Chân sau 3 khúc tròn cơ bắp + tay trước
      [-1, 1].forEach((side) => {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.52, 10), skinMat);
        arm.position.set(side * 0.68, -0.18, 0.85);
        arm.rotation.x = -0.6;
        torsoGroup.add(arm);

        const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 14), skinMat);
        thigh.scale.set(0.75, 1.35, 0.95);
        thigh.position.set(side * 0.75, -0.45, -0.2);
        thigh.castShadow = true;

        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.82, 12), bellyMat);
        shin.position.set(side * 0.75, -1.15, -0.32);
        shin.rotation.x = 0.2;

        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), skinMat);
        foot.scale.set(1, 0.45, 1.45);
        foot.position.set(side * 0.75, -1.55, -0.1);
        torsoGroup.add(thigh, shin, foot);

        [-0.12, 0, 0.12].forEach((cx) => {
          const toe = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), clawMat);
          toe.position.set(side * 0.75 + cx, -1.58, 0.28);
          toe.rotation.x = Math.PI / 2;
          torsoGroup.add(toe);
        });
      });

      grp.add(torsoGroup);
      grp.scale.set(1.02, 1.02, 1.02);
      grp.position.set(0.35, 2.2, -4.45);
      grp.rotation.y = -0.55;
      grp.userData = { kind: 'trex', torsoGroup, headGroup, jawGroup, tailPivot };
      return grp;
    }

    /* ---------- MÀN 2: VOI SIÊU TO 3D CHI TIẾT ---------- */
    _buildElephantMesh(monsterId, isEnraged) {
      const grp = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ color: 0x5b6b7d, roughness: 0.58, metalness: 0.12 });
      const earInnerMat = new THREE.MeshStandardMaterial({ color: 0x9b7e82, roughness: 0.65 });
      const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.22 });
      const nailMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 });
      const glowHex = monsterId === 'trajectory_gunner' ? 0xf59e0b : 0x38bdf8;
      const glowMat = new THREE.MeshStandardMaterial({ color: glowHex, emissive: glowHex, emissiveIntensity: 0.95 });

      const torsoGroup = new THREE.Group();

      // Thân voi tròn trịa đồ sộ
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.28, 24, 18), skinMat);
      body.scale.set(0.95, 0.88, 1.32);
      body.castShadow = true;
      torsoGroup.add(body);

      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), glowMat);
      crest.position.set(0, 1.25, 0.1);
      torsoGroup.add(crest);

      // 4 Chân cột trụ tròn + ngón móng
      [
        [-0.72, 0.85],
        [0.72, 0.85],
        [-0.72, -0.88],
        [0.72, -0.88]
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.35, 1.55, 16), skinMat);
        leg.position.set(lx, -1.08, lz);
        leg.castShadow = true;
        torsoGroup.add(leg);

        [-0.15, 0, 0.15].forEach((nx) => {
          const nail = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), nailMat);
          nail.position.set(lx + nx, -1.78, lz + 0.3);
          torsoGroup.add(nail);
        });
      });

      // Đầu voi tròn vòm trán cao
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.56, 1.48);

      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.95, 22, 18), skinMat);
      skull.scale.set(0.96, 1.04, 0.92);
      skull.castShadow = true;
      headGroup.add(skull);

      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        eye.position.set(side * 0.68, 0.2, 0.68);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), new THREE.MeshBasicMaterial({ color: 0x090d16 }));
        pupil.position.set(side * 0.72, 0.2, 0.75);
        headGroup.add(eye, pupil);
      });

      // Hai tai voi vát tròn mềm mại
      const leftEarPivot = new THREE.Group();
      leftEarPivot.position.set(-0.78, 0.15, 0.05);
      const earGeo = new THREE.CylinderGeometry(0.85, 0.68, 0.12, 18);
      const earInGeo = new THREE.CylinderGeometry(0.62, 0.48, 0.14, 16);

      const leftEar = new THREE.Mesh(earGeo, skinMat);
      leftEar.rotation.x = Math.PI / 2;
      leftEar.position.set(-0.62, 0, -0.05);
      const leftEarIn = new THREE.Mesh(earInGeo, earInnerMat);
      leftEarIn.rotation.x = Math.PI / 2;
      leftEarIn.position.set(-0.58, 0, -0.02);
      leftEarPivot.add(leftEar, leftEarIn);

      const rightEarPivot = new THREE.Group();
      rightEarPivot.position.set(0.78, 0.15, 0.05);
      const rightEar = new THREE.Mesh(earGeo, skinMat);
      rightEar.rotation.x = Math.PI / 2;
      rightEar.position.set(0.62, 0, -0.05);
      const rightEarIn = new THREE.Mesh(earInGeo, earInnerMat);
      rightEarIn.rotation.x = Math.PI / 2;
      rightEarIn.position.set(0.58, 0, -0.02);
      rightEarPivot.add(rightEar, rightEarIn);
      headGroup.add(leftEarPivot, rightEarPivot);

      // Ngà voi cong vút
      [-1, 1].forEach((side) => {
        const tuskPts = [
          new THREE.Vector3(side * 0.42, -0.35, 0.62),
          new THREE.Vector3(side * 0.56, -0.55, 1.32),
          new THREE.Vector3(side * 0.48, -0.05, 1.98)
        ];
        const tusk = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tuskPts), 18, 0.12, 12, false),
          tuskMat
        );
        tusk.castShadow = true;
        headGroup.add(tusk);
      });

      // Vòi voi 6 đốt thuôn mềm
      const trunkPivot = new THREE.Group();
      trunkPivot.position.set(0, -0.22, 0.78);
      let curT = trunkPivot;
      for (let i = 0; i < 6; i++) {
        const r = 0.27 - i * 0.032;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, 0.4, 14), skinMat);
        seg.position.set(0, -0.18, 0.1);
        seg.rotation.x = i < 3 ? -0.2 : 0.32;
        const nxt = new THREE.Group();
        nxt.position.set(0, -0.35, 0.16);
        curT.add(seg, nxt);
        curT = nxt;
      }
      headGroup.add(trunkPivot);

      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.1, -1.62);
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.95, 8), skinMat);
      tail.position.set(0, -0.4, -0.18);
      tail.rotation.x = 0.42;
      tailPivot.add(tail);
      torsoGroup.add(tailPivot, headGroup);

      grp.add(torsoGroup);
      grp.scale.set(1.18, 1.18, 1.18);
      grp.position.set(0.35, 2.32, -4.65);
      grp.rotation.y = -0.58;
      grp.userData = { kind: 'elephant', torsoGroup, headGroup, leftEarPivot, rightEarPivot, trunkPivot, tailPivot, coreCrystal: crest };
      return grp;
    }

    /* ---------- MÀN 3: SƯ TỬ CHÚA TỂ 3D CHI TIẾT ---------- */
    _buildLionMesh(monsterId, isEnraged) {
      const grp = new THREE.Group();
      const furHex = isEnraged ? 0xb91c1c : 0xd97706;
      const maneHex = isEnraged ? 0x7f1d1d : 0x78350f;
      const glowHex = isEnraged ? 0xff2e2e : 0xfbbf24;

      const furMat = new THREE.MeshStandardMaterial({ color: furHex, roughness: 0.46 });
      const maneMat = new THREE.MeshStandardMaterial({ color: maneHex, roughness: 0.62 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: isEnraged ? 1.55 : 0.95
      });
      const toothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 });

      const torsoGroup = new THREE.Group();

      // Thân sư tử dẻo dai cơ bắp (ngực nở + eo thon)
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.88, 20, 16), furMat);
      chest.scale.set(0.92, 0.88, 1.15);
      chest.position.set(0, 0.08, 0.55);
      chest.castShadow = true;

      const waist = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 14), furMat);
      waist.scale.set(0.85, 0.8, 1.25);
      waist.position.set(0, 0.0, -0.68);
      waist.castShadow = true;
      torsoGroup.add(chest, waist);

      // 4 Chân sư tử cơ bắp + bàn chân
      [
        [-0.56, 0.82],
        [0.56, 0.82],
        [-0.48, -1.02],
        [0.48, -1.02]
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 1.38, 14), furMat);
        leg.position.set(lx, -0.92, lz);
        leg.castShadow = true;
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), furMat);
        paw.scale.set(1, 0.5, 1.35);
        paw.position.set(lx, -1.58, lz + 0.08);
        torsoGroup.add(leg, paw);
      });

      // Đầu & Bờm 2 lớp 20 múi cực nét
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.64, 1.35);

      const maneRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.34, 14, 24), maneMat);
      maneRing.position.z = 0.06;
      headGroup.add(maneRing);

      for (let i = 0; i < 20; i++) {
        const ang = (Math.PI * 2 * i) / 20;
        const mat = i % 2 === 0 ? maneMat : glowMat;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65, 6), mat);
        sp.position.set(Math.cos(ang) * 1.15, Math.sin(ang) * 1.15, 0.02);
        sp.rotation.z = ang - Math.PI / 2;
        headGroup.add(sp);
      }

      const face = new THREE.Mesh(new THREE.SphereGeometry(0.64, 20, 16), furMat);
      face.position.set(0, -0.02, 0.35);
      face.castShadow = true;
      headGroup.add(face);

      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 14), furMat);
      muzzle.scale.set(1.05, 0.75, 1.25);
      muzzle.position.set(0, -0.16, 0.78);
      headGroup.add(muzzle);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), maneMat);
      nose.scale.set(1.3, 0.85, 0.8);
      nose.position.set(0, -0.04, 1.18);
      headGroup.add(nose);

      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), glowMat);
        eye.position.set(side * 0.28, 0.18, 0.84);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), furMat);
        ear.position.set(side * 0.54, 0.56, 0.25);
        headGroup.add(eye, ear);
      });

      const jawGroup = new THREE.Group();
      jawGroup.position.set(0, -0.34, 0.42);
      const lowerJaw = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.65, 12), furMat);
      lowerJaw.rotation.x = Math.PI / 2;
      lowerJaw.scale.set(1, 1, 0.55);
      lowerJaw.position.set(0, -0.05, 0.3);
      jawGroup.add(lowerJaw);

      [-0.18, 0.18].forEach((tx) => {
        const fangUp = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), toothMat);
        fangUp.position.set(tx, -0.34, 0.98);
        fangUp.rotation.x = Math.PI;
        headGroup.add(fangUp);
      });
      headGroup.add(jawGroup);
      torsoGroup.add(headGroup);

      // Đuôi dài có chùm lông phát sáng
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.12, -1.4);
      const tailPts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.48, -0.75),
        new THREE.Vector3(0, 0.98, -1.25)
      ];
      const tailCurve = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailPts), 16, 0.065, 10, false),
        furMat
      );
      const tailTuft = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), glowMat);
      tailTuft.position.set(0, 0.98, -1.25);
      tailPivot.add(tailCurve, tailTuft);
      torsoGroup.add(tailPivot);

      const aura = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.06, 12, 48), glowMat);
      aura.rotation.x = Math.PI / 2;
      aura.position.y = -1.68;
      torsoGroup.add(aura);

      grp.add(torsoGroup);
      grp.scale.set(1.12, 1.12, 1.12);
      grp.position.set(0.35, 2.3, -4.5);
      grp.rotation.y = -0.58;
      grp.userData = { kind: 'lion', torsoGroup, headGroup, jawGroup, tailPivot };
      return grp;
    }

    /* ==================== DỰNG CẢNH MÔ PHỎNG 3D ==================== */
    updateExperimentScene(monsterId, simParams, isEnraged) {
      this.isEnraged = !!isEnraged;
      this._clearGroup(this.simGroup);

      const enemyKey = `${monsterId}_${this.isEnraged ? '1' : '0'}`;
      if (this.currentEnemyKey !== enemyKey) {
        this.currentEnemyKey = enemyKey;
        this._clearGroup(this.enemyRootGroup);
        this.enemyGroup = this._buildEnemyMesh(monsterId, this.isEnraged);
        this.enemyRootGroup.add(this.enemyGroup);
      }

      this.arenaLight.color.setHex(this.isEnraged ? 0xef4444 : 0x38bdf8);

      if (monsterId === 'coulomb_mirror') this._buildCoulombScene3D(simParams);
      else if (monsterId === 'field_phantom') this._buildFieldPhantomScene3D(simParams);
      else if (monsterId === 'superposition_knight') this._buildSuperpositionScene3D(simParams);
      else if (monsterId === 'trajectory_gunner') this._buildTrajectoryScene3D(simParams);
      else if (monsterId === 'sophos_capacitor') this._buildCapacitorBossScene3D(simParams);
    }

    _buildCoulombScene3D(p) {
      if (p.epsilon > 1) {
        const liqLvl = typeof p._liquidLevel === 'number' ? p._liquidLevel : 1;
        const tankH = Math.max(0.08, 2.2 * liqLvl);
        const tank = new THREE.Mesh(
          new THREE.BoxGeometry(8.2, tankH, 3.4),
          new THREE.MeshStandardMaterial({ color: 0x0369a1, transparent: true, opacity: 0.26, roughness: 0.15 })
        );
        tank.position.set(0, 0.1 + tankH / 2, 0.4);
        this.simGroup.add(tank);
      }

      const halfDist = p.r * 0.72;
      const pos1 = new THREE.Vector3(-halfDist, 1.25, 0.4);
      const pos2 = new THREE.Vector3(halfDist, 1.25, 0.4);

      const s1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 26, 26),
        new THREE.MeshStandardMaterial({ color: 0xe5483b, emissive: 0x991b1b, emissiveIntensity: 0.65 })
      );
      s1.position.copy(pos1);
      s1.castShadow = true;

      const s2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 26, 26),
        new THREE.MeshStandardMaterial({ color: 0x2b7fff, emissive: 0x1e3a8a, emissiveIntensity: 0.65 })
      );
      s2.position.copy(pos2);
      s2.castShadow = true;
      this.simGroup.add(s1, s2);

      const fRatio = 4 / (p.epsilon * p.r * p.r);
      const forceLen = Math.min(2.6, Math.max(0.08, fRatio * 2.1));
      this.simGroup.add(this._createArrow3D(pos1, new THREE.Vector3(1, 0, 0), forceLen, 0x10b981));
      this.simGroup.add(this._createArrow3D(pos2, new THREE.Vector3(-1, 0, 0), forceLen, 0x10b981));
    }

    _buildFieldPhantomScene3D(p) {
      const srcPos = new THREE.Vector3(-2.4, 1.3, 0.4);
      const src = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 26, 26),
        new THREE.MeshStandardMaterial({ color: 0xe5483b, emissive: 0xb91c1c, emissiveIntensity: 0.75 })
      );
      src.position.copy(srcPos);
      this.simGroup.add(src);

      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8;
        const dir = new THREE.Vector3(Math.cos(ang), Math.sin(ang) * 0.35, Math.sin(ang));
        this.simGroup.add(this._createArrow3D(srcPos, dir, 2.2, 0xf59e0b));
      }

      const eLen = Math.min(2.4, Math.max(0.18, 2.2 / (p.r * p.r)));
      const probePos = new THREE.Vector3(-2.4 + p.r * 1.4, 1.3, 0.4);
      if (p.qProbe !== 0) {
        const probeColor = p.qProbe > 0 ? 0xe5483b : 0x2b7fff;
        const probe = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 22, 22),
          new THREE.MeshStandardMaterial({ color: probeColor, emissive: probeColor, emissiveIntensity: 0.6 })
        );
        probe.position.copy(probePos);
        this.simGroup.add(probe);

        const fDir = p.qProbe > 0 ? 1 : -1;
        this.simGroup.add(this._createArrow3D(probePos, new THREE.Vector3(fDir, 0, 0), eLen * 0.9, 0x10b981));
      } else {
        const marker = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.34, 24),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
        );
        marker.position.copy(probePos);
        this.simGroup.add(marker);
      }
      this.simGroup.add(this._createArrow3D(probePos.clone().add(new THREE.Vector3(0, 0.55, 0)), new THREE.Vector3(1, 0, 0), eLen, 0xf59e0b));
    }

    _buildSuperpositionScene3D(p) {
      const rail = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 9.6, 12),
        new THREE.MeshStandardMaterial({ color: 0x64748b })
      );
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, 1.1, 0.5);
      this.simGroup.add(rail);

      const pos1 = new THREE.Vector3(-2.4, 1.1, 0.5);
      const pos2 = new THREE.Vector3(2.4, 1.1, 0.5);
      const q1Mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0xe5483b, emissive: 0x991b1b, emissiveIntensity: 0.65 })
      );
      q1Mesh.position.copy(pos1);

      const q2Mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0x2b7fff, emissive: 0x1e3a8a, emissiveIntensity: 0.65 })
      );
      q2Mesh.position.copy(pos2);
      this.simGroup.add(q1Mesh, q2Mesh);

      const safeCm = Math.abs(Math.abs(p.probeX) - 4) < 0.3 ? (p.probeX >= 0 ? 4.5 : -4.5) : p.probeX;
      const mx = Math.max(-4.2, Math.min(4.2, safeCm * 0.6));
      const mPos = new THREE.Vector3(mx, 1.1, 0.5);
      const probe = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 18, 18),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.8 })
      );
      probe.position.copy(mPos);
      this.simGroup.add(probe);

      const r1Cm = Math.max(1.0, Math.abs(safeCm - -4));
      const r2Cm = Math.max(1.0, Math.abs(safeCm - 4));
      const len1 = Math.min(2.2, Math.max(0.16, (1 / (r1Cm * r1Cm)) * 14));
      const len2 = Math.min(2.2, Math.max(0.16, (1 / (r2Cm * r2Cm)) * 14));

      const g1 = typeof p._e1Grow === 'number' ? p._e1Grow : 1;
      const g2 = typeof p._e2Grow === 'number' ? p._e2Grow : 1;
      const d1 = Math.sign(mx - pos1.x) || 1;
      const d2 = -Math.sign(mx - pos2.x) || 1;
      if (g1 > 0.05) this.simGroup.add(this._createArrow3D(mPos.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(d1, 0, 0), len1 * g1, 0xef4444));
      if (g2 > 0.05) this.simGroup.add(this._createArrow3D(mPos.clone().add(new THREE.Vector3(0, 0.92, 0)), new THREE.Vector3(d2, 0, 0), len2 * g2, 0x3b82f6));
    }

    _buildTrajectoryScene3D(p) {
      const plateGeo = new THREE.BoxGeometry(5.2, 0.16, 2.4);
      const topSign = p.topSign || 1;
      const topMat = new THREE.MeshStandardMaterial({ color: topSign > 0 ? 0x991b1b : 0x1e3a8a, emissive: topSign > 0 ? 0x7f1d1d : 0x1e3a8a, emissiveIntensity: 0.45 });
      const botMat = new THREE.MeshStandardMaterial({ color: topSign > 0 ? 0x1e3a8a : 0x991b1b, emissive: topSign > 0 ? 0x1e3a8a : 0x7f1d1d, emissiveIntensity: 0.45 });

      const topPlate = new THREE.Mesh(plateGeo, topMat);
      topPlate.position.set(0, 2.35, 0.5);
      const botPlate = new THREE.Mesh(plateGeo, botMat);
      botPlate.position.set(0, 0.55, 0.5);
      this.simGroup.add(topPlate, botPlate);

      const eDirY = topSign > 0 ? -1 : 1;
      const eStartY = topSign > 0 ? 2.15 : 0.75;
      [-1.4, 0, 1.4].forEach((ex) => {
        this.simGroup.add(this._createArrow3D(new THREE.Vector3(ex, eStartY, 0.5), new THREE.Vector3(0, eDirY, 0), 1.35, 0xf59e0b));
      });

      const gun = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 1.1, 16),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 })
      );
      gun.rotation.z = Math.PI / 2;
      gun.position.set(-3.6, 1.45, 0.5);
      this.simGroup.add(gun);

      const targetRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.07, 12, 28),
        new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.85 })
      );
      targetRing.rotation.y = Math.PI / 2;
      targetRing.position.set(3.8, 2.05, 0.5);
      this.simGroup.add(targetRing);

      const prog = typeof p._beamProgress === 'number' ? p._beamProgress : 1;
      const deflectY = (p.U / 200) * (topSign > 0 ? 0.41 : -0.41);
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const t = (i / 28) * prog;
        const x = -2.6 + t * 6.4;
        const tPlate = Math.min(1, (x + 2.6) / 5.2);
        const y = x <= 2.6 ? 1.45 + deflectY * tPlate * tPlate : 1.45 + deflectY + 2 * (deflectY / 5.2) * (x - 2.6);
        if (x <= 2.6 && (y >= 2.24 || y <= 0.66)) {
          pts.push(new THREE.Vector3(x, Math.max(0.66, Math.min(2.24, y)), 0.5));
          break;
        }
        pts.push(new THREE.Vector3(x, y, 0.5));
      }

      if (pts.length >= 2 && prog > 0.03) {
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.055, 8, false),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
        );
        this.simGroup.add(tube);

        const electron = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        electron.position.copy(pts[pts.length - 1]);
        this.simGroup.add(electron);
      }
    }

    _buildCapacitorBossScene3D(p) {
      const gap = 1.2 + (p.dScale || 1) * 1.1;
      const leftPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 2.4, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x7f1d1d, emissiveIntensity: 0.5 })
      );
      leftPlate.position.set(-gap / 2, 1.35, 0.6);

      const rightPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 2.4, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x1e3a8a, emissiveIntensity: 0.5 })
      );
      rightPlate.position.set(gap / 2, 1.35, 0.6);
      this.simGroup.add(leftPlate, rightPlate);

      if (p.epsilon > 1) {
        const dropT = typeof p._dielDrop === 'number' ? p._dielDrop : 1;
        const diel = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 2.15, 2.15),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.36 })
        );
        diel.position.set(0, THREE.MathUtils.lerp(3.9, 1.35, dropT), 0.6);
        this.simGroup.add(diel);
      }

      [-0.6, 0.6].forEach((ey) => {
        this.simGroup.add(
          this._createArrow3D(new THREE.Vector3(-gap / 2 + 0.25, 1.35 + ey, 0.6), new THREE.Vector3(1, 0, 0), gap - 0.5, 0xf59e0b)
        );
      });

      const wireMat = new THREE.MeshStandardMaterial({
        color: p.kClosed ? 0x10b981 : 0x475569,
        emissive: p.kClosed ? 0x059669 : 0x000000,
        emissiveIntensity: p.kClosed ? 0.65 : 0
      });
      [-1, 1].forEach((side) => {
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8), wireMat);
        wire.rotation.x = Math.PI / 2;
        wire.position.set(side * (gap / 2), 0.22, 1.7);
        this.simGroup.add(wire);
      });

      const kColor = p.kClosed ? 0x10b981 : 0xf59e0b;
      const switchBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.7), new THREE.MeshStandardMaterial({ color: 0x334155 }));
      switchBase.position.set(0, 0.2, 2.8);
      const lever = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.12, 0.14),
        new THREE.MeshStandardMaterial({ color: kColor, emissive: kColor, emissiveIntensity: 0.7 })
      );
      lever.position.set(0, p.kClosed ? 0.36 : 0.68, 2.8);
      lever.rotation.z = p.kClosed ? 0 : 0.65;
      this.simGroup.add(switchBase, lever);
    }

    /* ==================== HOẠT ẢNH THỰC NGHIỆM TỪNG BƯỚC (2.4 GIÂY) ==================== */
    runStepAnimation(monsterId, fromParams, toParams, isEnraged, onTick, onComplete) {
      const duration = 2400;
      const startTime = performance.now();

      const step = (now) => {
        const rawT = Math.min(1, (now - startTime) / duration);
        const t = rawT * rawT * (3 - 2 * rawT);
        const cur = { ...toParams };

        if (monsterId === 'coulomb_mirror') {
          cur.r = THREE.MathUtils.lerp(fromParams.r ?? toParams.r, toParams.r, t);
          cur.epsilon = THREE.MathUtils.lerp(fromParams.epsilon ?? toParams.epsilon, toParams.epsilon, t);
          cur._liquidLevel = toParams.epsilon > 1 ? Math.min(1, rawT * 1.45) : 0;
        } else if (monsterId === 'field_phantom') {
          cur.r = THREE.MathUtils.lerp(fromParams.r ?? toParams.r, toParams.r, t);
          cur.qProbe = rawT < 0.55 ? (fromParams.qProbe ?? 2) : toParams.qProbe;
        } else if (monsterId === 'superposition_knight') {
          const moveT = Math.min(1, rawT / 0.45);
          const smoothMove = moveT * moveT * (3 - 2 * moveT);
          cur.probeX = THREE.MathUtils.lerp(fromParams.probeX ?? -2, toParams.probeX, smoothMove);
          cur._e1Grow = rawT < 0.42 ? 0.01 : Math.min(1, (rawT - 0.42) / 0.28);
          cur._e2Grow = rawT < 0.7 ? 0.01 : Math.min(1, (rawT - 0.7) / 0.28);
        } else if (monsterId === 'trajectory_gunner') {
          cur._beamProgress = Math.max(0.03, t);
        } else if (monsterId === 'sophos_capacitor') {
          cur.dScale = THREE.MathUtils.lerp(fromParams.dScale ?? toParams.dScale, toParams.dScale, t);
          cur.epsilon = rawT < 0.25 ? (fromParams.epsilon ?? 1) : toParams.epsilon;
          cur._dielDrop = toParams.epsilon > 1 ? Math.min(1, Math.max(0, (rawT - 0.25) / 0.65)) : 0;
        }

        this.updateExperimentScene(monsterId, cur, isEnraged);
        if (onTick) onTick(cur, rawT);

        if (rawT < 1) {
          requestAnimationFrame(step);
        } else {
          this.updateExperimentScene(monsterId, toParams, isEnraged);
          if (onComplete) onComplete();
        }
      };

      requestAnimationFrame(step);
    }

    /* ==================== HIỆU ỨNG CHIẾN ĐẤU 3D HOÀNH TRÁNG ==================== */
    spawnAttackBeam(isHitEnemy) {
      this.enemyHitTimer = isHitEnemy ? 34 : 0;
      this.camShakeTimer = 22;

      const start = isHitEnemy ? new THREE.Vector3(0, 1.35, 0.5) : new THREE.Vector3(0.35, 3.0, -4.3);
      const end = isHitEnemy ? new THREE.Vector3(0.35, 2.7, -4.3) : new THREE.Vector3(0, 1.1, 3.2);
      const mainColor = isHitEnemy ? 0x38bdf8 : 0xef4444;

      // 1. Chùm 3 tia hồ quang điện đa nhánh
      for (let b = 0; b < 3; b++) {
        const pts = [start];
        for (let i = 1; i < 9; i++) {
          const t = i / 9;
          pts.push(
            new THREE.Vector3(
              THREE.MathUtils.lerp(start.x, end.x, t) + (Math.random() - 0.5) * (0.45 + b * 0.28),
              THREE.MathUtils.lerp(start.y, end.y, t) + (Math.random() - 0.5) * (0.45 + b * 0.25),
              THREE.MathUtils.lerp(start.z, end.z, t)
            )
          );
        }
        pts.push(end);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, b === 0 ? 0.1 : 0.045, 8, false),
          new THREE.MeshBasicMaterial({ color: b === 0 ? 0xffffff : mainColor, transparent: true, opacity: 1 })
        );
        this.fxGroup.add(tube);
        this.fxObjects.push({ kind: 'fade', mesh: tube, life: 1.0, decay: 0.032 });
      }

      // 2. Sóng xung kích vòng tròn 3D lan tỏa tại điểm nổ
      const shockRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.08, 10, 32),
        new THREE.MeshBasicMaterial({ color: isHitEnemy ? 0xfbbf24 : 0xef4444, transparent: true, opacity: 1 })
      );
      shockRing.position.copy(end);
      this.fxGroup.add(shockRing);
      this.fxObjects.push({ kind: 'shock', mesh: shockRing, life: 1.0, decay: 0.03 });

      // 3. Mưa 24 hạt tia lửa nổ văng 3D
      for (let p = 0; p < 24; p++) {
        const spark = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 6, 6),
          new THREE.MeshBasicMaterial({ color: p % 2 === 0 ? 0xfef08a : mainColor, transparent: true, opacity: 1 })
        );
        spark.position.copy(end);
        const vx = (Math.random() - 0.5) * 0.24;
        const vy = (Math.random() - 0.2) * 0.22;
        const vz = (Math.random() - 0.5) * 0.24;
        this.fxGroup.add(spark);
        this.fxObjects.push({ kind: 'particle', mesh: spark, vx, vy, vz, life: 1.0, decay: 0.028 });
      }
    }

    renderFrame(nowSec) {
      // Rung camera khi va chạm đòn
      if (this.camShakeTimer > 0) {
        this.camShakeTimer--;
        const mag = (this.camShakeTimer / 22) * 0.22;
        this._updateCameraPos((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Mây trôi & đom đóm bay nhẹ nhàng trong phong cảnh
      for (const cl of this.clouds) {
        cl.mesh.position.x = cl.baseX + Math.sin(nowSec * cl.speed) * 2.2;
      }
      for (const ff of this.fireflies) {
        ff.mesh.position.y = ff.by + Math.sin(nowSec * 1.8 + ff.phase) * 0.35;
        ff.mesh.position.x = ff.bx + Math.cos(nowSec * 1.1 + ff.phase) * 0.45;
      }

      // Hoạt ảnh Boss sống động
      if (this.enemyGroup) {
        const ud = this.enemyGroup.userData;
        const baseY = ud.kind === 'elephant' ? 2.32 : ud.kind === 'lion' ? 2.3 : 2.2;
        this.enemyGroup.position.y = baseY + Math.sin(nowSec * 2.4) * 0.06;

        if (this.enemyHitTimer > 0) {
          this.enemyHitTimer--;
          this.enemyGroup.position.x = 0.35 + (Math.random() - 0.5) * 0.4;
          if (ud.jawGroup) ud.jawGroup.rotation.x = 0.62;
        } else {
          this.enemyGroup.position.x = 0.35;
          if (ud.jawGroup) {
            ud.jawGroup.rotation.x = (this.isEnraged ? 0.36 : 0.14) + Math.abs(Math.sin(nowSec * 2.1)) * 0.18;
          }
        }

        if (ud.headGroup) {
          ud.headGroup.rotation.y = Math.sin(nowSec * 1.1) * 0.15;
          ud.headGroup.rotation.x = Math.sin(nowSec * 1.7) * 0.05;
        }
        if (ud.tailPivot) ud.tailPivot.rotation.y = Math.sin(nowSec * 2.4) * 0.24;
        if (ud.kind === 'elephant') {
          if (ud.leftEarPivot) ud.leftEarPivot.rotation.y = 0.18 + Math.sin(nowSec * 2.8) * 0.22;
          if (ud.rightEarPivot) ud.rightEarPivot.rotation.y = -0.18 - Math.sin(nowSec * 2.8) * 0.22;
          if (ud.trunkPivot) ud.trunkPivot.rotation.x = Math.sin(nowSec * 2.2) * 0.18;
          if (ud.coreCrystal) ud.coreCrystal.rotation.y += 0.025;
        }
      }

      // Cập nhật VFX chiến đấu 3D & giải phóng bộ nhớ sau khi tắt
      for (let i = this.fxObjects.length - 1; i >= 0; i--) {
        const fx = this.fxObjects[i];
        fx.life -= fx.decay;
        if (fx.kind === 'shock') {
          const s = 1 + (1 - fx.life) * 5.2;
          fx.mesh.scale.set(s, s, s);
          fx.mesh.material.opacity = Math.max(0, fx.life);
        } else if (fx.kind === 'particle') {
          fx.mesh.position.x += fx.vx;
          fx.mesh.position.y += fx.vy;
          fx.mesh.position.z += fx.vz;
          fx.vy -= 0.008;
          fx.mesh.material.opacity = Math.max(0, fx.life);
        } else {
          fx.mesh.material.opacity = Math.max(0, fx.life);
        }

        if (fx.life <= 0) {
          this.fxGroup.remove(fx.mesh);
          if (fx.mesh.geometry) fx.mesh.geometry.dispose();
          if (fx.mesh.material) fx.mesh.material.dispose();
          this.fxObjects.splice(i, 1);
        }
      }

      this.renderer.render(this.scene, this.camera);
    }
  }

  window.LabAudio = LabAudio;
  window.Arena3D = Arena3D;
})();
