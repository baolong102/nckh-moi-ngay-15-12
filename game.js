/**
 * game.js
 * Bộ điều phối ELECTRO-QUEST 3D (Đấu trường Tĩnh điện: Phá giáp Ngụy biện)
 * - Vòng lặp 4 pha: Scan -> Lab Crafting (POE + 3D) -> Bẫy AI & Combo Phá Giáp -> Pha Hóa Cuồng & Kết liễu
 * - Ghi nhật kí hành vi (Telemetry) & xuất file .csv Rubric 4 mức độ (TC1-TC4) cho SPSS 26.0
 */

(function () {
  'use strict';

  const { LAW_CARDS, DUNGEONS } = window.ELECTRO_DATA;
  const audio = new window.LabAudio();
  const arena3d = new window.Arena3D(document.getElementById('webglCanvas'));

  const state = {
    studentId: '',
    sessionUid: 'S_' + Date.now().toString(36).toUpperCase(),
    dungeonIdx: 0,
    enemyIdx: 0,
    phase: 1, // 1: Scan, 2: Lab Crafting, 3: Sidekick & Combo, 4: Enrage & Finisher
    playerHp: 100,
    enemyHp: 100,
    simParams: {},
    prevSimParams: {},
    isAnimatingStep: false,
    teacherUnlockedAll: false,
    inlineQaMode: null, // null | 'refute' | 'taunt' | 'finisher'
    poeChoice: null,
    ammoReady: false,
    ammoText: '',
    selectedLawId: null,
    sidekickHandled: false,
    comboAttempts: 0,
    scaffoldLevel: 0,
    isEnraged: false,

    // Điểm & Telemetry chống nhiễu dữ liệu thử-sai cho nghiên cứu
    dungeonScores: [0, 0, 0],
    firstAttemptScores: [null, null, null],
    dungeonLogs: [],
    clearedDungeons: new Set(),
    phaseStartMs: Date.now(),
    telemetry: {
      scanMistakes: 0,
      simRuns: 0,
      poeCorrect: false,
      sidekickTrapped: false,
      comboFirstTry: false,
      enrageCleared: false,
      bossErrors: 0,
      retries: 0,
      hintsUsed: 0,
      fastGuesses: 0,
      totalThinkSec: 0
    }
  };

  const el = {
    totalScoreVal: document.getElementById('totalScoreVal'),
    dungeonTabs: document.getElementById('dungeonTabs'),
    playerIdTag: document.getElementById('playerIdTag'),
    playerHpText: document.getElementById('playerHpText'),
    playerHpBar: document.getElementById('playerHpBar'),
    enemyCardHud: document.getElementById('enemyCardHud'),
    enemyNameTag: document.getElementById('enemyNameTag'),
    enemyHpText: document.getElementById('enemyHpText'),
    enemyHpBar: document.getElementById('enemyHpBar'),
    enemyShieldRow: document.getElementById('enemyShieldRow'),
    phasePill: document.getElementById('phasePill'),

    phaseDock: document.getElementById('phaseDock'),
    arenaToast: document.getElementById('arenaToast'),
    resetCamBtn: document.getElementById('resetCamBtn'),

    sensorGrid: document.getElementById('sensorGrid'),
    simControls: document.getElementById('simControls'),
    runSimBtn: document.getElementById('runSimBtn'),

    ammoStatusBadge: document.getElementById('ammoStatusBadge'),
    ammoCardSlot: document.getElementById('ammoCardSlot'),
    ammoCardText: document.getElementById('ammoCardText'),
    lawDeck: document.getElementById('lawDeck'),

    scaffoldBtn: document.getElementById('scaffoldBtn'),
    soundBtn: document.getElementById('soundBtn'),
    labBadgeBtn: document.querySelector('.lab-badge'),

    introModal: document.getElementById('introModal'),
    studentIdInput: document.getElementById('studentIdInput'),
    startGameBtn: document.getElementById('startGameBtn'),

    dialogModal: document.getElementById('dialogModal'),
    dialogBadge: document.getElementById('dialogBadge'),
    closeDialogBtn: document.getElementById('closeDialogBtn'),
    dialogQuote: document.getElementById('dialogQuote'),
    dialogBody: document.getElementById('dialogBody'),

    resultModal: document.getElementById('resultModal'),
    resultEyebrow: document.getElementById('resultEyebrow'),
    resultTitle: document.getElementById('resultTitle'),
    resultStats: document.getElementById('resultStats'),
    rubricPreview: document.getElementById('rubricPreview'),
    retryDungeonBtn: document.getElementById('retryDungeonBtn'),
    nextDungeonBtn: document.getElementById('nextDungeonBtn'),

    configModal: document.getElementById('configModal'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    teacherUnlockBtn: document.getElementById('teacherUnlockBtn'),
    teacherExportCsvBtn: document.getElementById('teacherExportCsvBtn'),
    clearKeyBtn: document.getElementById('clearKeyBtn'),
    closeConfigBtn: document.getElementById('closeConfigBtn'),
    saveConfigBtn: document.getElementById('saveConfigBtn')
  };

  function currentDungeon() {
    return DUNGEONS[state.dungeonIdx];
  }

  function currentEnemy() {
    return currentDungeon().enemies[state.enemyIdx];
  }

  function toast(msg, isError) {
    el.arenaToast.textContent = msg;
    el.arenaToast.classList.toggle('is-error', !!isError);
    el.arenaToast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.arenaToast.classList.add('hidden'), 3600);
  }

  /* Trộn thứ tự phương án trả lời để chống thiên kiến vị trí (Position Bias) */
  function shuffleChoices(options, correctIdx) {
    const items = options.map((text, idx) => ({ text, isCorrect: idx === correctIdx }));
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return {
      options: items.map((x) => x.text),
      correctIdx: items.findIndex((x) => x.isCorrect)
    };
  }

  function saveProgressToStorage() {
    try {
      const payload = {
        studentId: state.studentId,
        sessionUid: state.sessionUid,
        dungeonIdx: state.dungeonIdx,
        enemyIdx: state.enemyIdx,
        dungeonScores: state.dungeonScores,
        firstAttemptScores: state.firstAttemptScores,
        dungeonLogs: state.dungeonLogs,
        clearedDungeons: Array.from(state.clearedDungeons)
      };
      localStorage.setItem('eq3d_save_v1', JSON.stringify(payload));
    } catch (_) {}
  }

  function getApiKey() {
    try {
      return (sessionStorage.getItem('eq_gemini_key') || '').trim();
    } catch (_) {
      return '';
    }
  }

  /* ==================== CẬP NHẬT HUD & CẢM BIẾN THỜI GIAN THỰC ==================== */
  function updateHud() {
    const enemy = currentEnemy();
    el.playerIdTag.textContent = state.studentId;
    el.playerHpText.textContent = `${state.playerHp} / 100 HP`;
    el.playerHpBar.style.width = `${Math.max(0, state.playerHp)}%`;

    el.enemyNameTag.textContent = enemy.name.toUpperCase();
    el.enemyHpText.textContent = `${state.enemyHp} / ${enemy.maxHp} HP`;
    el.enemyHpBar.style.width = `${Math.max(0, (state.enemyHp / enemy.maxHp) * 100)}%`;
    el.enemyCardHud.classList.toggle('is-enraged', state.isEnraged);

    // Hiển thị lớp Giáp Ngụy Biện
    const shieldsLeft = state.enemyHp > 0 ? (enemy.shields === 2 ? (state.enemyHp > 100 ? 2 : 1) : 1) : 0;
    el.enemyShieldRow.innerHTML = '<span class="shield-tag">GIÁP NGỤY BIỆN:</span>';
    for (let i = 0; i < enemy.shields; i++) {
      const pip = document.createElement('span');
      pip.className = 'shield-pip' + (i < shieldsLeft ? ' is-on' : '');
      el.enemyShieldRow.appendChild(pip);
    }

    const phaseNames = {
      1: 'PHA 1 · SOI CHỈ SỐ',
      2: 'PHA 2 · RÈN ĐẠN 3D',
      3: 'PHA 3 · PHÁ GIÁP NGỤY BIỆN',
      4: 'PHA 4 · HÓA CUỒNG & KẾT LIỄU'
    };
    el.phasePill.textContent = phaseNames[state.phase];
    el.phasePill.classList.toggle('is-enrage', state.phase === 4);

    const totalScore = state.dungeonScores.reduce((a, b) => a + b, 0);
    el.totalScoreVal.textContent = String(totalScore);

    // Cập nhật tab Phụ bản & khóa tuyến tính PB1 -> PB2 -> PB3
    el.dungeonTabs.querySelectorAll('.d-tab').forEach((tab, idx) => {
      const unlocked = state.teacherUnlockedAll || idx === 0 || state.clearedDungeons.has(idx - 1) || state.clearedDungeons.has(idx);
      tab.classList.toggle('is-active', idx === state.dungeonIdx);
      tab.classList.toggle('is-cleared', state.clearedDungeons.has(idx));
      tab.classList.toggle('is-locked', !unlocked);
    });

    // Cập nhật Thẻ Đạn Số Liệu
    el.ammoCardSlot.classList.toggle('is-empty', !state.ammoReady);
    el.ammoCardSlot.classList.toggle('is-ready', state.ammoReady);
    el.ammoStatusBadge.textContent = state.ammoReady ? 'Đạn: Đã nạp' : 'Đạn: Chưa rèn';
    el.ammoCardText.innerHTML = state.ammoReady ? state.ammoText : 'Chạy mô phỏng 3D để rèn thẻ đạn số liệu.';

    // Sáng viền nút CHẠY MÔ PHỎNG 3D khi đang ở bước thực nghiệm
    const guideRun = (state.phase === 2 && state.poeChoice !== null) || (state.phase === 4 && !state.ammoReady);
    el.runSimBtn.classList.toggle('is-guided', guideRun);
    el.runSimBtn.disabled = state.isAnimatingStep;

    // Hiệu ứng Đèn Pin (Spotlight): chỉ bật sáng đúng #phaseDock và Túi Thẻ Chiến Đấu khi cần ghép Định luật + Đạn
    const isSpotlight =
      (state.phase === 3 && state.sidekickHandled && state.ammoReady && state.enemyHp > 0) ||
      (state.phase === 4 && state.ammoReady && state.enemyHp > 0);
    document.body.classList.toggle('is-combo-spotlight', isSpotlight);
  }

  function renderSensors(overrideParams) {
    const en = currentEnemy();
    const p = overrideParams || state.simParams;
    const cells = [];

      if (en.id === 'coulomb_mirror') {
      const fRel = (144 / (p.epsilon * p.r * p.r)).toFixed(2);
      cells.push({ k: 'Khoảng cách r', v: `${Number(p.r).toFixed(1)} m` });
      cells.push({ k: 'Điện môi ε', v: `${Math.round(p.epsilon)}` });
      cells.push({ k: 'Độ lớn |F<sub>12</sub>|', v: `${fRel} mN` });
      cells.push({ k: 'Độ lớn |F<sub>21</sub>|', v: `${fRel} mN` });
    } else if (en.id === 'field_phantom') {
      const eVal = (36 / (p.r * p.r)).toFixed(1);
      const fVal = p.qProbe === 0 ? '0.0' : (Number(eVal) * Math.abs(p.qProbe)).toFixed(1);
      cells.push({ k: 'Điện tích thử q', v: `${p.qProbe} nC` });
      cells.push({ k: 'Vị trí đo', v: `${Number(p.r).toFixed(1)} r<sub>0</sub>` });
      cells.push({ k: 'Lực điện F', v: `${fVal} μN` });
      cells.push({ k: 'Cường độ E', v: `${eVal} kV/m` });
    } else if (en.id === 'superposition_knight') {
      const safeCm = Math.abs(Math.abs(p.probeX) - 4) < 0.3 ? (p.probeX >= 0 ? 4.5 : -4.5) : p.probeX;
      const r1 = Math.abs(safeCm - -4);
      const r2 = Math.abs(safeCm - 4);
      const d1 = Math.sign(safeCm - -4);
      const d2 = -Math.sign(safeCm - 4);
      const eNet = (d1 * (16 / (r1 * r1)) + d2 * (16 / (r2 * r2))).toFixed(2);
      const dirText = safeCm > -4 && safeCm < 4
        ? '<span class="vec">E</span><sub>1</sub> ↑↑ <span class="vec">E</span><sub>2</sub> (Cùng chiều)'
        : '<span class="vec">E</span><sub>1</sub> ↑↓ <span class="vec">E</span><sub>2</sub> (Ngược chiều)';
      cells.push({ k: 'Tọa độ M', v: `${Number(safeCm).toFixed(1)} cm` });
      cells.push({ k: 'r<sub>1</sub> / r<sub>2</sub>', v: `${r1.toFixed(1)} / ${r2.toFixed(1)} cm` });
      cells.push({ k: 'Quan hệ vectơ', v: state.phase >= 3 || state.ammoReady ? dirText : 'Chạy 3D để đo' });
      cells.push({ k: 'E tổng hợp', v: state.phase >= 3 || state.ammoReady ? `${eNet} kV/m` : '— kV/m' });
    } else if (en.id === 'trajectory_gunner') {
      const deflect = ((p.U / 200) * (p.topSign > 0 ? 1 : -1) * 2.0).toFixed(1);
      cells.push({ k: 'Bản trên', v: p.topSign > 0 ? 'Dương (+)' : 'Âm (−)' });
      cells.push({ k: 'Hiệu điện thế U', v: `${p.U} V` });
      cells.push({ k: 'Quỹ đạo hạt e<sup>−</sup>', v: 'Nhánh Parabol' });
      cells.push({ k: 'Độ lệch đầu ra', v: `${deflect} cm` });
    } else if (en.id === 'sophos_capacitor') {
      const C = ((p.epsilon * 10) / p.dScale).toFixed(1);
      const lockedQ = typeof p.lockedQ === 'number' ? p.lockedQ : 1000;
      const U = p.kClosed ? 100 : Math.round(lockedQ / Number(C));
      const Q = p.kClosed ? Math.round(Number(C) * 100) : lockedQ;
      const W = Math.round((0.5 * Number(C) * U * U) / 1000);
      cells.push({ k: 'Khóa K', v: p.kClosed ? 'ĐÓNG (U = 100 V)' : 'NGẮT (Q = const)' });
      cells.push({ k: 'Điện dung C', v: `${C} nF` });
      cells.push({ k: 'Điện tích Q', v: `${Q} nC` });
      cells.push({ k: 'U / Năng lượng W', v: `${U} V · ${W} μJ` });
    }

    el.sensorGrid.innerHTML = cells
      .map((c) => `<div class="sensor-cell"><span class="sensor-k">${c.k}</span><span class="sensor-v">${c.v}</span></div>`)
      .join('');
  }

  function renderSimControls() {
    const en = currentEnemy();
    el.simControls.innerHTML = '';

    en.controls.forEach((ctrl) => {
      const box = document.createElement('div');
      box.className = 'ctrl-box';

      if (ctrl.type === 'slider') {
        box.innerHTML = `
          <div class="ctrl-row">
            <span>${ctrl.label}</span>
            <span class="ctrl-val">${state.simParams[ctrl.key]} ${ctrl.unit}</span>
          </div>
          <input type="range" class="sim-slider" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" value="${state.simParams[ctrl.key]}" />
        `;
        const valSpan = box.querySelector('.ctrl-val');
        const slider = box.querySelector('.sim-slider');
        slider.addEventListener('input', () => {
          state.simParams[ctrl.key] = Number(slider.value);
          valSpan.textContent = `${slider.value} ${ctrl.unit}`;
          state.telemetry.simRuns += 1;
          sync3DAndSensors();
        });
      } else if (ctrl.type === 'toggle') {
        box.innerHTML = `<div class="ctrl-row"><span>${ctrl.label}</span></div><div class="toggle-pair"></div>`;
        const pair = box.querySelector('.toggle-pair');
        ctrl.options.forEach((opt) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tgl-btn' + (state.simParams[ctrl.key] === opt.val ? ' is-active' : '');
          b.textContent = opt.label;
          b.addEventListener('click', () => {
            audio.playSwitch();
            // Bảo toàn điện tích Q khi chuyển từ Đóng K -> Ngắt K ở Boss Tụ điện
            if (en.id === 'sophos_capacitor' && ctrl.key === 'kClosed') {
              const curC = (state.simParams.epsilon * 10) / state.simParams.dScale;
              if (state.simParams.kClosed === true && opt.val === false) {
                state.simParams.lockedQ = Math.round(curC * 100);
              }
            }
            state.simParams[ctrl.key] = opt.val;
            state.telemetry.simRuns += 1;
            renderSimControls();
            sync3DAndSensors();
          });
          pair.appendChild(b);
        });
      }
      el.simControls.appendChild(box);
    });
  }

  function renderLawDeck() {
    el.lawDeck.innerHTML = '';
    LAW_CARDS.forEach((card) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'law-card' + (state.selectedLawId === card.id ? ' is-selected' : '');
      btn.innerHTML = `<span class="law-formula">${card.formula}</span><span class="law-name">${card.name}</span>`;
      btn.addEventListener('click', () => {
        audio.playSwitch();
        state.selectedLawId = card.id;
        renderLawDeck();
        if (state.phase === 3 || state.phase === 4) renderPhaseDock();
      });
      el.lawDeck.appendChild(btn);
    });
  }

  function sync3DAndSensors() {
    const en = currentEnemy();
    arena3d.updateExperimentScene(en.id, state.simParams, state.isEnraged);
    renderSensors();
  }

  /* ==================== VÒNG LẶP 4 PHA KHÉP KÍN ==================== */
  function renderPhaseDock() {
    const en = currentEnemy();
    const dock = el.phaseDock;

    if (state.phase === 1) {
      // PHA 1: Soi chỉ số quái (Scan - Rèn TC1)
      dock.innerHTML = `
        <div class="dock-top">
          <span class="dock-title">PHA 1 · SOI CHỈ SỐ QUÁI (Chọn dữ kiện đo đạc khách quan)</span>
          <span class="dock-sub">Chọn nhầm suy đoán cảm tính: −10 HP</span>
        </div>
        <div class="scan-grid" id="scanGrid"></div>
      `;
      const grid = dock.querySelector('#scanGrid');
      // Trộn thứ tự hiển thị thẻ soi
      const shuffled = en.scanCards
        .map((c, idx) => ({ ...c, idx }))
        .sort(() => Math.random() - 0.5);

      shuffled.forEach((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'scan-card';
        b.textContent = item.text;
        b.addEventListener('click', () => {
          if (item.isObjective) {
            b.classList.add('is-picked-ok');
            audio.playHit();
            toast('Lộ điểm yếu! Chuyển sang Pha 2 Rèn Đạn 3D.', false);
            setTimeout(() => {
              state.phase = 2;
              updateHud();
              renderPhaseDock();
            }, 650);
          } else {
            b.classList.add('is-picked-bad');
            state.telemetry.scanMistakes += 1;
            applyPlayerDamage(10, `${en.name} đánh phủ đầu! Đây là suy đoán cảm tính, hãy đọc số liệu thực.`);
          }
        });
        grid.appendChild(b);
      });
    } else if (state.phase === 2) {
      // PHA 2: Rèn đạn tại Lò Thực Nghiệm (POE + Mô phỏng 3D)
      dock.innerHTML = `
        <div class="dock-top">
          <span class="dock-title">PHA 2 · DỰ ĐOÁN POE &amp; RÈN ĐẠN 3D</span>
          <span class="dock-sub">${en.poePrompt}</span>
        </div>
        <div class="poe-row" id="poeRow"></div>
      `;
      const row = dock.querySelector('#poeRow');
      // Trộn ngẫu nhiên thứ tự phương án POE (chống lộ đáp án A)
      if (!en._shuffledPoe) {
        en._shuffledPoe = shuffleChoices(en.poeOptions, en.poeCorrect);
      }
      en._shuffledPoe.options.forEach((opt, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'poe-btn' + (state.poeChoice === idx ? ' is-selected' : '');
        b.textContent = opt;
        b.addEventListener('click', () => {
          audio.playSwitch();
          state.poeChoice = idx;
          state.telemetry.poeCorrect = idx === en._shuffledPoe.correctIdx;
          renderPhaseDock();
          toast('Đã khóa dự đoán! Hãy chỉnh thông số bên phải & bấm CHẠY MÔ PHỎNG 3D.', false);
        });
        row.appendChild(b);
      });
    } else if (state.phase === 3) {
      // PHA 3: Đối đầu Bẫy Đồng đội AI & Ghép Combo Phá Giáp
      if (!state.sidekickHandled) {
        dock.innerHTML = `
          <div class="dock-top">
            <span class="dock-title">PHA 3 · GỢI Ý CỦA CỐ VẤN ĐỘI HÌNH</span>
            <span class="dock-sub">${en.sidekickTrap.quote}</span>
          </div>
          <div class="combo-bar">
            <button type="button" class="secondary-btn" id="followAiBtn">Làm theo gợi ý</button>
            <button type="button" class="primary-btn" id="refuteAiBtn">Phản bác gợi ý &amp; Mở khóa Phản Công</button>
          </div>
        `;
        dock.querySelector('#followAiBtn').addEventListener('click', () => {
          state.telemetry.sidekickTrapped = true;
          applyPlayerDamage(25, en.sidekickTrap.consequence);
        });
        dock.querySelector('#refuteAiBtn').addEventListener('click', () => {
          audio.playSwitch();
          state.inlineQaMode = 'refute';
          renderInlineQaInDock(
            'RÈN TƯ DUY PHẢN BIỆN · VẠCH LỖI LẬP LUẬN',
            en.bossTaunt.question,
            en.bossTaunt.options,
            en.bossTaunt.correctIdx,
            () => {
              state.inlineQaMode = null;
              state.sidekickHandled = true;
              toast('Phản biện chính xác! Hãy chọn Thẻ Định Luật bên phải + Đạn để tung đòn!', false);
              updateHud();
              renderPhaseDock();
            },
            () => {
              state.inlineQaMode = null;
              applyPlayerDamage(25, 'Phản biện chưa trúng bản chất! (−25 HP).');
              renderPhaseDock();
            }
          );
        });
      } else {
        const lawObj = LAW_CARDS.find((l) => l.id === state.selectedLawId);
        const readyCombo = state.ammoReady && !!lawObj;
        dock.innerHTML = `
          <div class="dock-top">
            <span class="dock-title">Kiến thức mà bạn vừa trả lời dựa trên nền tảng vật lý nào?</span>
            <span class="dock-sub">Chọn 1 thẻ Định Luật ở khay phải tương ứng với kiến thức mà bạn vừa trả lời</span>
          </div>
          <div class="combo-bar">
            <div class="combo-slots">
              <span class="combo-chip ${lawObj ? 'is-ready' : ''}">${lawObj ? lawObj.formula : '[Chưa chọn Định luật]'}</span>
              <span>+</span>
              <span class="combo-chip ${state.ammoReady ? 'is-ready' : ''}">${state.ammoReady ? 'Đạn Số Liệu' : '[Chưa có Đạn]'}</span>
            </div>
            <button type="button" class="fire-combo-btn" id="fireComboBtn" ${readyCombo ? '' : 'disabled'}>TUNG ĐÒN PHÁ GIÁP</button>
          </div>
        `;
        dock.querySelector('#fireComboBtn').addEventListener('click', handleComboAttack);
      }
    } else if (state.phase === 4) {
      // PHA 4: Boss Hóa Cuồng & Đòn Kết Liễu
      const enr = en.enrage;
      const lawObj = LAW_CARDS.find((l) => l.id === state.selectedLawId);
      const ready = state.ammoReady && !!lawObj;
      dock.innerHTML = `
        <div class="dock-top">
          <span class="dock-title">${enr.title}</span>
          <span class="dock-sub">${enr.prompt}</span>
        </div>
        <div class="combo-bar">
          <div class="combo-slots">
            <span class="combo-chip ${lawObj ? 'is-ready' : ''}">${lawObj ? lawObj.formula : '[Chọn Định luật mới]'}</span>
            <span>+</span>
            <span class="combo-chip ${state.ammoReady ? 'is-ready' : ''}">${state.ammoReady ? 'Đạn Hóa Cuồng' : '[Chạy mô phỏng K đóng]'}</span>
          </div>
          <button type="button" class="fire-combo-btn" id="finisherBtn" ${ready ? '' : 'disabled'}>PHẢN BIỆN KẾT LIỄU BOSS</button>
        </div>
      `;
      dock.querySelector('#finisherBtn').addEventListener('click', openFinisherDialog);
    }
  }

  /* ==================== CHẠY MÔ PHỎNG 3D TỪNG BƯỚC & RÈN ĐẠN ==================== */
  el.runSimBtn.addEventListener('click', () => {
    if (state.isAnimatingStep) return;
    const en = currentEnemy();
    audio.playSwitch();
    state.telemetry.simRuns += 1;

    if (state.phase === 1) {
      toast('Hãy hoàn thành Pha 1 (chọn dữ kiện khách quan) trước khi rèn đạn!', true);
      return;
    }

    if (state.phase === 2 && state.poeChoice === null) {
      toast('Hãy bấm chọn một dự đoán POE ở khung dưới trước khi chạy mô phỏng!', true);
      return;
    }

    state.isAnimatingStep = true;
    el.runSimBtn.disabled = true;
    el.runSimBtn.textContent = 'ĐANG CHẠY THÍ NGHIỆM 3D...';

    const fromP = { ...state.prevSimParams };
    const toP = { ...state.simParams };

    arena3d.runStepAnimation(
      en.id,
      fromP,
      toP,
      state.isEnraged,
      (curParams) => {
        renderSensors(curParams);
      },
      () => {
        state.isAnimatingStep = false;
        state.prevSimParams = { ...state.simParams };
        el.runSimBtn.disabled = false;
        el.runSimBtn.textContent = 'CHẠY MÔ PHỎNG 3D';
        renderSensors();

        if (state.phase === 2) {
          if (!en.requireParams(state.simParams)) {
            let hintMsg = 'Hãy thay đổi thông số thí nghiệm so với ban đầu rồi bấm CHẠY MÔ PHỎNG 3D!';
            if (en.id === 'trajectory_gunner') {
              hintMsg = state.simParams.topSign !== 1
                ? 'Tia electron đang uốn XUỐNG lệch khỏi bia trên! Hãy đảo bản trên sang Dương (+).'
                : `Tia đang lệch ${((state.simParams.U / 200) * 2).toFixed(1)} cm (bia ở +2.0 cm). Hãy chỉnh U = 200 V!`;
            } else if (en.id === 'superposition_knight') {
              hintMsg = 'Hãy kéo đầu dò M vào vùng giữa hai điện tích (−3 đến +3 cm) để đo E₁ và E₂!';
            }
            toast(hintMsg, true);
            updateHud();
            return;
          }
          state.ammoReady = true;
          state.ammoText = en.craftAmmoText(state.simParams);
          state.phase = 3;
          audio.playHit();
          toast('Thí nghiệm hoàn tất — Đã rèn Thẻ Đạn Số Liệu! Chuyển sang Pha 3 Phản biện.', false);
          updateHud();
          renderPhaseDock();
        } else if (state.phase === 4 && en.enrage) {
          if (!en.enrage.requireParams(state.simParams)) {
            toast('Boss đã ĐÓNG khóa K! Hãy bật Đóng K (U=const) và chèn điện môi ε=2 rồi chạy lại.', true);
            updateHud();
            return;
          }
          state.ammoReady = true;
          state.ammoText = en.enrage.craftAmmoText(state.simParams);
          audio.playHit();
          toast('Đã rèn Đạn Hóa Cuồng! Chọn Thẻ Định Luật phù hợp rồi bấm KẾT LIỄU BOSS.', false);
          updateHud();
          renderPhaseDock();
        } else {
          toast('Đã chạy xong mô phỏng 3D theo thông số mới!', false);
        }
      }
    );
  });

  function showFloatingDamage(text, isPlayer) {
    const stage = document.getElementById('stage3dWrap');
    if (!stage) return;
    const tag = document.createElement('div');
    tag.className = 'dmg-float' + (isPlayer ? ' is-player' : '');
    tag.textContent = text;
    stage.appendChild(tag);
    setTimeout(() => tag.remove(), 1200);
  }

  function applyPlayerDamage(amount, reasonMsg) {
    state.playerHp = Math.max(0, state.playerHp - amount);
    arena3d.spawnAttackBeam(false);
    showFloatingDamage(`−${amount} HP`, true);
    audio.playDamage();
    toast(reasonMsg, true);
    updateHud();
    if (state.playerHp <= 0) {
      showDungeonResult(false);
    }
  }

  /* ==================== PHÁ GIÁP & BOSS PHẢN BIỆN THÍCH ỨNG ==================== */
  function handleComboAttack() {
    const en = currentEnemy();
    state.comboAttempts += 1;

    if (state.selectedLawId === en.correctLawId) {
      // Đánh trúng Chí Mạng!
      if (state.comboAttempts === 1) state.telemetry.comboFirstTry = true;
      arena3d.spawnAttackBeam(true);
      showFloatingDamage('−100 HP · CHÍ MẠNG!', false);
      audio.playHit();

      const dmg = en.maxHp === 200 ? 100 : 100;
      state.enemyHp = Math.max(0, state.enemyHp - dmg);

      if (en.enrage && state.enemyHp > 0 && state.enemyHp <= 100) {
        // Kích hoạt PHA 4 HÓA CUỒNG của Boss!
        state.isEnraged = true;
        state.phase = 4;
        state.ammoReady = false;
        state.selectedLawId = null;
        state.simParams.kClosed = true;
        state.simParams.epsilon = 1;
        sync3DAndSensors();
        renderSimControls();
        renderLawDeck();
        toast('CHÍ MẠNG (−100 HP)! Boss Tiến sĩ Sophos HÓA CUỒNG đảo Khóa K!', true);
        updateHud();
        renderPhaseDock();
      } else if (state.enemyHp <= 0) {
        toast(`ĐÒN CHÍ MẠNG! Đã tiêu diệt ${en.name}!`, false);
        updateHud();
        setTimeout(advanceAfterEnemyDefeated, 1100);
      }
    } else {
      // Ghép sai định luật -> Kích hoạt Boss Phản Biện Thích Ứng (Đúng sống tiếp, Sai mất HP / thua!)
      state.telemetry.bossErrors += 1;
      openBossTauntDialog(en);
    }
  }

  /* ==================== BẢNG PHẢN BIỆN SONG SONG DƯỚI SÂN 3D (TRỘN ĐÁP ÁN & GIẢI THÍCH SAI) ==================== */
  function renderInlineQaInDock(title, question, rawOptions, rawCorrectIdx, onPass, onFail) {
    const startQMs = Date.now();
    const shuffled = shuffleChoices(rawOptions, rawCorrectIdx);
    const letters = ['A', 'B', 'C', 'D'];
    const dock = el.phaseDock;
    dock.innerHTML = `
      <div class="dock-top">
        <span class="dock-title" style="color:#FBBF24">${title}</span>
        <span class="dock-sub">Quan sát mô hình 3D phía trên rồi chọn luận cứ đúng</span>
      </div>
      <div style="font-size:13.2px;font-weight:700;margin-bottom:4px">${question}</div>
      <div class="scan-grid" id="inlineQaGrid"></div>
    `;
    const grid = dock.querySelector('#inlineQaGrid');
    shuffled.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scan-card';
      btn.innerHTML = `<b style="color:#7DD3FC">${letters[idx]}.</b> ${opt}`;
      btn.addEventListener('click', () => {
        const elapsed = (Date.now() - startQMs) / 1000;
        state.telemetry.totalThinkSec += Math.round(elapsed);
        if (elapsed < 2.5) state.telemetry.fastGuesses += 1;

        grid.querySelectorAll('.scan-card').forEach((b) => (b.disabled = true));
        if (idx === shuffled.correctIdx) {
          btn.classList.add('is-picked-ok');
          audio.playHit();
          setTimeout(onPass, 750);
        } else {
          btn.classList.add('is-picked-bad');
          grid.children[shuffled.correctIdx].classList.add('is-picked-ok');
          audio.playDamage();
          toast(`Sai bản chất! Đáp án đúng là ${letters[shuffled.correctIdx]}: ${shuffled.options[shuffled.correctIdx]}`, true);
          setTimeout(onFail, 1800);
        }
      });
      grid.appendChild(btn);
    });
  }

  function openBossTauntDialog(en) {
    const taunt = en.bossTaunt;
    renderInlineQaInDock(
      `BOSS PHẢN BIỆN: ${taunt.quote}`,
      taunt.question,
      taunt.options,
      taunt.correctIdx,
      () => {
        toast('Phản biện chính xác! Hãy chọn lại Thẻ Định Luật đúng ở khay phải.', false);
        renderPhaseDock();
      },
      () => {
        applyPlayerDamage(35, 'Phản biện sai! Boss tung đòn xuyên giáp (−35 HP).');
        renderPhaseDock();
      }
    );
  }

  function openFinisherDialog() {
    const en = currentEnemy();
    const enr = en.enrage;
    if (state.selectedLawId !== enr.correctLawId) {
      state.telemetry.bossErrors += 1;
      applyPlayerDamage(25, 'Sai Thẻ Định Luật cho trạng thái Đóng K (U = const)! (−25 HP)');
      return;
    }

    renderInlineQaInDock(
      'ĐÒN KẾT LIỄU · LẬP LUẬN GIẢI TRÌNH',
      enr.finisherQuestion,
      enr.finisherOptions,
      enr.finisherCorrectIdx,
      () => {
        state.telemetry.enrageCleared = true;
        arena3d.spawnAttackBeam(true);
        audio.playHit();
        state.enemyHp = 0;
        updateHud();
        toast('HOÀN HẢO! Đã tiêu diệt Sư Tử Chúa Tể!', false);
        setTimeout(() => showDungeonResult(true), 900);
      },
      () => {
        applyPlayerDamage(35, 'Giải trình sai bản chất Pha Hóa Cuồng! (−35 HP)');
        renderPhaseDock();
      }
    );
  }

  function advanceAfterEnemyDefeated() {
    const d = currentDungeon();
    if (state.enemyIdx + 1 < d.enemies.length) {
      state.enemyIdx += 1;
      initEnemyEncounter();
    } else {
      showDungeonResult(true);
    }
  }

  /* ==================== GỢI Ý KỸ THUẬT 3 MỨC (GHI NHẬN VÀO NHẬT KÍ CHỐNG THỬ-SAI) ==================== */
  el.scaffoldBtn.addEventListener('click', () => {
    const en = currentEnemy();
    state.scaffoldLevel = Math.min(3, state.scaffoldLevel + 1);
    state.telemetry.hintsUsed = Math.max(state.telemetry.hintsUsed, state.scaffoldLevel);
    el.dialogBadge.textContent = `CỐ VẤN KỸ THUẬT · GỢI Ý MỨC ${state.scaffoldLevel}/3`;
    el.dialogBadge.classList.add('is-scaffold');
    el.closeDialogBtn.classList.remove('hidden');
    el.dialogQuote.textContent = en.scaffolding[state.scaffoldLevel - 1];
    el.dialogBody.innerHTML =
      state.scaffoldLevel < 3
        ? '<button type="button" class="primary-btn" id="nextHintBtn">Xem gợi ý chi tiết hơn</button>'
        : '<span style="font-size:12.5px;color:#92A4BA">Đã hiển thị công thức gốc. Hãy tự đối chiếu trên mô hình 3D.</span>';

    const nextBtn = el.dialogBody.querySelector('#nextHintBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => el.scaffoldBtn.click());
    }
    el.dialogModal.classList.remove('hidden');
  });

  el.closeDialogBtn.addEventListener('click', () => {
    el.dialogModal.classList.add('hidden');
  });

  /* ==================== TÍNH ĐIỂM & CHỐNG NHIỄU RUBRIC (DÀNH CHO CỔNG GIÁO VIÊN) ==================== */
  function computeRubricLevels() {
    const t = state.telemetry;
    let tc1 = t.scanMistakes === 0 ? 4 : t.scanMistakes === 1 ? 3 : 2;
    let tc2 = !t.sidekickTrapped && t.bossErrors === 0 ? 4 : !t.sidekickTrapped ? 3 : t.bossErrors <= 1 ? 2 : 1;
    let tc3 = t.poeCorrect && t.simRuns >= 2 ? 4 : t.simRuns >= 2 ? 3 : t.simRuns >= 1 ? 2 : 1;
    let tc4 = t.comboFirstTry && (state.dungeonIdx < 2 || t.enrageCleared) ? 4 : t.comboFirstTry ? 3 : 2;

    // Chống nhiễu dữ liệu thử-sai: nếu dùng gợi ý mức >=2, chơi lại hoặc bấm nhanh < 2.5s -> hạ trần điểm Rubric
    if (t.hintsUsed >= 2 || t.retries > 0 || t.fastGuesses > 0) {
      tc1 = Math.min(tc1, 3);
      tc2 = Math.min(tc2, 2);
      tc3 = Math.min(tc3, 3);
      tc4 = Math.min(tc4, 2);
    }
    return { tc1, tc2, tc3, tc4 };
  }

  function computeDungeonGameScore(won) {
    if (!won) return Math.max(15, state.telemetry.simRuns * 8);
    const t = state.telemetry;
    let pts = 20;
    if (t.poeCorrect) pts += 15;
    if (!t.sidekickTrapped) pts += 15;
    pts += t.comboFirstTry ? 30 : 15;
    if (state.playerHp > 50) pts += 10;
    if (state.dungeonIdx < 2 || t.enrageCleared) pts += 10;
    return Math.min(100, pts);
  }

  function showDungeonResult(won) {
    const dScore = computeDungeonGameScore(won);
    if (state.firstAttemptScores[state.dungeonIdx] === null) {
      state.firstAttemptScores[state.dungeonIdx] = dScore;
    }
    if (won) {
      state.clearedDungeons.add(state.dungeonIdx);
      state.dungeonScores[state.dungeonIdx] = Math.max(state.dungeonScores[state.dungeonIdx], dScore);
    }

    // Lưu bản ghi đầy đủ của Phụ bản này (không ghi đè mất PB trước)
    const rub = computeRubricLevels();
    const logRow = {
      sessionUid: state.sessionUid,
      studentId: state.studentId || 'ANON',
      dungeon: `PB${state.dungeonIdx + 1}`,
      won: won ? 1 : 0,
      firstAttemptScore: state.firstAttemptScores[state.dungeonIdx],
      bestScore: state.dungeonScores[state.dungeonIdx],
      playerHp: state.playerHp,
      retries: state.telemetry.retries,
      hintsUsed: state.telemetry.hintsUsed,
      fastGuesses: state.telemetry.fastGuesses,
      thinkTimeSec: state.telemetry.totalThinkSec,
      tc1: rub.tc1,
      tc2: rub.tc2,
      tc3: rub.tc3,
      tc4: rub.tc4
    };
    const existingIdx = state.dungeonLogs.findIndex((r) => r.dungeon === logRow.dungeon);
    if (existingIdx >= 0) state.dungeonLogs[existingIdx] = logRow;
    else state.dungeonLogs.push(logRow);

    saveProgressToStorage();

    // Tự động đẩy dữ liệu lên Google Sheets / Firebase Webhook nếu Giáo viên đã cấu hình URL
    const webhookUrl = getApiKey();
    if (webhookUrl && webhookUrl.startsWith('http')) {
      fetch(webhookUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(logRow)
      }).catch(() => {});
    }
    updateHud();

    const total = state.dungeonScores.reduce((a, b) => a + b, 0);
    const rank =
      total >= 240
        ? 'Bậc thầy Chân lí Thực nghiệm'
        : total >= 150
        ? 'Kỹ sư Phản biện'
        : 'Tập sự Tĩnh điện';

    el.resultEyebrow.textContent = won ? 'HOÀN THÀNH PHỤ BẢN' : 'THẤT BẠI — CẦN THỬ LẠI';
    el.resultTitle.textContent = `${currentDungeon().title}`;
    el.resultStats.innerHTML = `
      <div class="r-stat"><strong>${dScore}/100</strong><span>Điểm Phụ bản</span></div>
      <div class="r-stat"><strong>${total}/300</strong><span>Tổng chiến dịch</span></div>
      <div class="r-stat"><strong>${state.playerHp} HP</strong><span>Sinh lực còn lại</span></div>
    `;
    el.rubricPreview.innerHTML = `Danh hiệu hiện tại: <b>${rank}</b>`;

    el.nextDungeonBtn.classList.toggle('hidden', state.dungeonIdx >= DUNGEONS.length - 1 || !won);
    el.resultModal.classList.remove('hidden');
  }

  function exportCsvForTeacher() {
    const header =
      'Session_UUID,Student_ID,Dungeon,Won,First_Attempt_Score,Best_Score,Player_HP,Retries,Hints_Used,Fast_Guesses,Think_Time_Sec,TC1,TC2,TC3,TC4\n';
    const logs = state.dungeonLogs.length > 0 ? state.dungeonLogs : [];
    const rows = logs.map(
      (r) =>
        `${r.sessionUid},${r.studentId},${r.dungeon},${r.won},${r.firstAttemptScore},${r.bestScore},${r.playerHp},${r.retries},${r.hintsUsed},${r.fastGuesses},${r.thinkTimeSec},${r.tc1},${r.tc2},${r.tc3},${r.tc4}`
    );
    const blob = new Blob([header + rows.join('\n') + '\n'], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ElectroQuest_${state.studentId || 'HS'}_${state.sessionUid}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Đã xuất ${rows.length} dòng dữ liệu Phụ bản (.csv)!`, false);
  }

  /* ==================== KHỞI TẠO PHỤ BẢN & QUÁI ==================== */
  function initEnemyEncounter() {
    const en = currentEnemy();
    state.phase = 1;
    state.enemyHp = en.maxHp;
    state.simParams = { ...en.defaultParams };
    state.prevSimParams = { ...en.defaultParams };
    state.isAnimatingStep = false;
    state.hasActiveQuestion = false;
    state.poeChoice = null;
    state.ammoReady = false;
    state.ammoText = '';
    state.selectedLawId = null;
    state.sidekickHandled = false;
    state.comboAttempts = 0;
    state.scaffoldLevel = 0;
    state.isEnraged = false;

    updateHud();
    sync3DAndSensors();
    renderSimControls();
    renderLawDeck();
    renderPhaseDock();
  }

  function startDungeon(idx, keepEnemyIdx) {
    state.dungeonIdx = idx;
    state.enemyIdx = typeof keepEnemyIdx === 'number' ? keepEnemyIdx : 0;
    state.playerHp = 100;
    const prevRetries = typeof keepEnemyIdx === 'number' ? state.telemetry.retries : 0;
    state.telemetry = {
      scanMistakes: 0,
      simRuns: 0,
      poeCorrect: false,
      sidekickTrapped: false,
      comboFirstTry: false,
      enrageCleared: false,
      bossErrors: 0,
      retries: prevRetries,
      hintsUsed: 0,
      fastGuesses: 0,
      totalThinkSec: 0
    };
    initEnemyEncounter();
  }

  /* ==================== SỰ KIỆN GIAO DIỆN ==================== */
  el.startGameBtn.addEventListener('click', () => {
    const rawId = (el.studentIdInput.value || '').trim();
    if (!rawId) {
      el.studentIdInput.focus();
      el.studentIdInput.style.borderColor = '#EF4444';
      el.studentIdInput.placeholder = 'Vui lòng nhập Họ tên hoặc Mã số của bạn!';
      return;
    }
    audio.playSwitch();
    state.studentId = rawId;
    el.introModal.classList.add('hidden');
    startDungeon(state.dungeonIdx);
  });

  el.dungeonTabs.querySelectorAll('.d-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetIdx = parseInt(btn.dataset.dungeon, 10);
      const unlocked =
        state.teacherUnlockedAll ||
        targetIdx === 0 ||
        state.clearedDungeons.has(targetIdx - 1) ||
        state.clearedDungeons.has(targetIdx);
      if (!unlocked) {
        toast(`Cần hoàn thành Phụ bản ${targetIdx} trước khi mở khóa!`, true);
        return;
      }
      audio.playSwitch();
      startDungeon(targetIdx);
    });
  });

  el.resetCamBtn.addEventListener('click', () => arena3d.resetCamera());

  el.retryDungeonBtn.addEventListener('click', () => {
    el.resultModal.classList.add('hidden');
    state.telemetry.retries += 1;
    // Checkpoint theo từng quái: giữ nguyên state.enemyIdx để không bắt đánh lại Quái 1 nếu đã qua!
    startDungeon(state.dungeonIdx, state.enemyIdx);
  });

  el.nextDungeonBtn.addEventListener('click', () => {
    el.resultModal.classList.add('hidden');
    startDungeon(Math.min(DUNGEONS.length - 1, state.dungeonIdx + 1));
  });

  el.soundBtn.addEventListener('click', () => {
    audio.enabled = !audio.enabled;
    el.soundBtn.textContent = audio.enabled ? 'Âm thanh' : 'Đã tắt tiếng';
  });

  // Cổng Giáo Viên ẩn: mở bằng phím tắt Ctrl + Shift + G hoặc nhấp đúp vào nhãn VẬT LÝ 11 · 3D
  function openTeacherPortal() {
    el.apiKeyInput.value = getApiKey();
    el.configModal.classList.remove('hidden');
  }
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'G' || e.key === 'g')) {
      e.preventDefault();
      openTeacherPortal();
    }
  });
  if (el.labBadgeBtn) {
    el.labBadgeBtn.addEventListener('dblclick', openTeacherPortal);
  }
  el.teacherUnlockBtn.addEventListener('click', () => {
    state.teacherUnlockedAll = true;
    updateHud();
    el.configModal.classList.add('hidden');
    toast('Chế độ Giáo viên: Đã mở khóa cả 3 Phụ bản!', false);
  });
  el.teacherExportCsvBtn.addEventListener('click', exportCsvForTeacher);
  el.closeConfigBtn.addEventListener('click', () => el.configModal.classList.add('hidden'));
  el.clearKeyBtn.addEventListener('click', () => {
    sessionStorage.removeItem('eq_gemini_key');
    el.apiKeyInput.value = '';
  });
  el.saveConfigBtn.addEventListener('click', () => {
    const k = el.apiKeyInput.value.trim();
    if (k) sessionStorage.setItem('eq_gemini_key', k);
    else sessionStorage.removeItem('eq_gemini_key');
    el.configModal.classList.add('hidden');
  });

  // Hỗ trợ tham số URL để chụp kiểm thử nhanh từng phụ bản
  const params = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search);
  const dParam = parseInt(params.get('dungeon') || '0', 10);
  const eParam = parseInt(params.get('enemy') || '0', 10);
  startDungeon(!Number.isNaN(dParam) && dParam >= 0 && dParam <= 2 ? dParam : 0);
  if (!Number.isNaN(eParam) && eParam > 0 && eParam < currentDungeon().enemies.length) {
    state.enemyIdx = eParam;
    initEnemyEncounter();
  }
  if (params.get('autostart') === '1') {
    state.studentId = '11A1_Test';
    state.teacherUnlockedAll = true;
    updateHud();
    el.introModal.classList.add('hidden');
    if (params.get('demoqa') === '1') {
      openBossTauntDialog(currentEnemy());
    } else if (params.get('demospotlight') === '1') {
      state.phase = 3;
      state.ammoReady = true;
      state.ammoText = currentEnemy().craftAmmoText(state.simParams);
      state.sidekickHandled = true;
      updateHud();
      renderPhaseDock();
    }
  }

  function loop(nowMs) {
    arena3d.renderFrame(nowMs * 0.001);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
