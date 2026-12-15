/**
 * electro-quest-data.js
 * Dữ liệu Vật lý 11 (GDPT 2018) tinh gọn, ít chữ, rõ bản chất từng thí nghiệm.
 */

(function () {
  'use strict';

  const LAW_CARDS = [
    { id: 'coulomb', formula: '|<span class="vec">F</span><sub>12</sub>| = |<span class="vec">F</span><sub>21</sub>|', name: 'Coulomb & Newton III' },
    { id: 'field_def', formula: 'E = F / |q|', name: 'Cường độ điện trường' },
    { id: 'superpos', formula: '<span class="vec">E</span> = <span class="vec">E</span><sub>1</sub> + <span class="vec">E</span><sub>2</sub>', name: 'Chồng chất điện trường' },
    { id: 'work_parabola', formula: 'y = |q|UL<sup>2</sup> / (2mdv<sub>0</sub><sup>2</sup>)', name: 'Quỹ đạo & Công A = qEd' },
    { id: 'cap_u', formula: 'U = const (Đóng K)', name: 'Tụ nối nguồn (Q = CU)' },
    { id: 'cap_q', formula: 'Q = const (Ngắt K)', name: 'Tụ cô lập (W = Q<sup>2</sup>/2C)' }
  ];

  const DUNGEONS = [
    {
      id: 0,
      title: 'Phụ bản 1: Trường Tĩnh Điện',
      enemies: [
        {
          id: 'coulomb_mirror',
          name: 'Khủng Long Bạo Chúa',
          maxHp: 100,
          shields: 1,
          defaultParams: { r: 2, epsilon: 1 },
          controls: [
            { key: 'r', type: 'slider', label: 'Khoảng cách r', min: 1, max: 4, step: 1, unit: 'm' },
            {
              key: 'epsilon',
              type: 'toggle',
              label: 'Môi trường (ε)',
              options: [
                { val: 1, label: 'Không khí (ε=1)' },
                { val: 81, label: 'Nước cất (ε=81)' }
              ]
            }
          ],
          scanCards: [
            { text: 'q₁ = +2 μC, q₂ = −8 μC; cảm biến đo |F₁₂| = |F₂₁|.', isObjective: true },
            { text: 'q₂ lớn gấp 4 lần nên lực hút lên q₁ lớn gấp 4 lần.', isObjective: false },
            { text: 'Nước máy sinh hoạt có ε = 81 như nước cất.', isObjective: false }
          ],
          poePrompt: 'Khi tăng r hoặc nhúng vào nước cất (ε = 81), lực F thay đổi thế nào?',
          poeOptions: ['Giảm theo 1/(ε·r²)', 'Giảm một nửa', 'Tăng theo ε'],
          poeCorrect: 0,
          requireParams: (p) => p.epsilon !== 1 || p.r !== 2,
          craftAmmoText: (p) => `r=${p.r} m, ε=${p.epsilon} → |F₁₂|=|F₂₁|=${(144 / (p.epsilon * p.r * p.r)).toFixed(2)} mN`,
          sidekickTrap: {
            quote: '“q₂ gấp 4 lần q₁ nên lực tác dụng lên q₁ lớn gấp 4!”',
            consequence: 'Sai bản chất cặp lực trực đối (−25 HP)!'
          },
          correctLawId: 'coulomb',
          bossTaunt: {
            quote: '“Hai điện tích khác nhau thì lực lên hạt nhỏ phải lớn hơn chứ?”',
            question: 'Kết luận nào đúng theo định luật Coulomb?',
            options: [
              'Hai lực trực đối luôn bằng nhau: |F₁₂| = |F₂₁|.',
              'Điện tích lớn hơn luôn hút mạnh gấp bội.',
              'Trong nước cất hai lực không bằng nhau.'
            ],
            correctIdx: 0
          },
          scaffolding: [
            'Mức 1: So sánh độ dài 2 mũi tên lực xanh lá trên 3D.',
            'Mức 2: Đổi r hoặc chọn Nước cất (ε=81) rồi chạy mô phỏng.',
            'Mức 3: Công thức: |F₁₂| = |F₂₁| = k|q₁q₂| / (εr²).'
          ]
        },
        {
          id: 'field_phantom',
          name: 'Khủng Long (Bóng Ma)',
          maxHp: 100,
          shields: 1,
          defaultParams: { qProbe: 2, r: 2 },
          controls: [
            {
              key: 'qProbe',
              type: 'toggle',
              label: 'Điện tích thử q tại M',
              options: [
                { val: 2, label: '+2 nC' },
                { val: -2, label: '−2 nC' },
                { val: 0, label: 'Rút q (0)' }
              ]
            },
            { key: 'r', type: 'slider', label: 'Vị trí r', min: 1, max: 3, step: 1, unit: 'r₀' }
          ],
          scanCards: [
            { text: 'Rút bỏ điện tích thử q, mũi tên vàng E tại M vẫn còn.', isObjective: true },
            { text: 'Rút bỏ q thì F = 0 nên điện trường E cũng mất.', isObjective: false },
            { text: 'Tăng q gấp đôi thì cường độ E tăng gấp đôi.', isObjective: false }
          ],
          poePrompt: 'Khi đổi dấu q hoặc rút bỏ q (q = 0), vectơ E tại M sẽ?',
          poeOptions: ['Không đổi (chỉ phụ thuộc Q và r)', 'Biến mất về 0', 'Đảo chiều theo q'],
          poeCorrect: 0,
          requireParams: (p) => p.qProbe === 0 || p.r !== 2 || p.qProbe === -2,
          craftAmmoText: (p) => `q=${p.qProbe} nC, r=${p.r}r₀ → E=${(36 / (p.r * p.r)).toFixed(1)} kV/m`,
          sidekickTrap: {
            quote: '“Rút q thì F = 0, vậy E = F/q = 0!”',
            consequence: 'Nhầm E phụ thuộc vào điện tích thử (−25 HP)!'
          },
          correctLawId: 'field_def',
          bossTaunt: {
            quote: '“E = F/q, không có q thì lấy đâu ra điện trường?”',
            question: 'Vì sao E tại M không mất đi khi rút bỏ q?',
            options: [
              'E là thuộc tính riêng của nguồn Q tại M, không phụ thuộc q.',
              'Không có q thì F = 0 nên E bằng 0.',
              'Đặt q < 0 sẽ làm đảo ngược chiều vectơ E.'
            ],
            correctIdx: 0
          },
          scaffolding: [
            'Mức 1: Thử bấm “−2 nC” và “Rút q (0)” rồi nhìn mũi tên vàng E.',
            'Mức 2: Lực F đổi chiều theo q, nhưng mũi tên E có đổi không?',
            'Mức 3: Công thức: E = F/|q| = k|Q|/(εr²).'
          ]
        }
      ]
    },

    {
      id: 1,
      title: 'Phụ bản 2: Vectơ & Quỹ Đạo',
      enemies: [
        {
          id: 'superposition_knight',
          name: 'Voi Siêu To',
          maxHp: 100,
          shields: 1,
          defaultParams: { probeX: -2 },
          controls: [
            { key: 'probeX', type: 'slider', label: 'Vị trí đầu dò M', min: -6, max: 6, step: 1, unit: 'cm' }
          ],
          scanCards: [
            { text: 'Giữa +Q (x=−4) và −Q (x=+4), E₁ và E₂ luôn cùng chiều.', isObjective: true },
            { text: 'Vì (+Q) + (−Q) = 0 nên tại trung điểm x = 0 có E = 0.', isObjective: false },
            { text: 'Ở khoảng giữa, E₁ và E₂ ngược chiều nên triệt tiêu.', isObjective: false }
          ],
          poePrompt: 'Kéo M vào khoảng giữa (−3 đến +3 cm): hai vectơ E₁ và E₂ sẽ?',
          poeOptions: ['Cùng chiều nhau (E ≠ 0)', 'Triệt tiêu bằng 0', 'Vuông góc trục nối'],
          poeCorrect: 0,
          requireParams: (p) => Math.abs(p.probeX) <= 3,
          craftAmmoText: (p) => `x=${p.probeX} cm: <span class="vec">E</span><sub>1</sub> ↑↑ <span class="vec">E</span><sub>2</sub> → E ≠ 0`,
          sidekickTrap: {
            quote: '“Một bên +Q, một bên −Q thì ở giữa triệt tiêu bằng 0!”',
            consequence: 'Cộng đại số thay vì cộng vectơ (−25 HP)!'
          },
          correctLawId: 'superpos',
          bossTaunt: {
            quote: '“(+Q) + (−Q) = 0 rõ ràng, sao ở trung điểm E vẫn khác 0?”',
            question: 'Giải thích nào đúng theo nguyên lý chồng chất?',
            options: [
              'E₁ hướng ra xa +Q và E₂ hướng vào −Q nên cùng chiều.',
              'Chỉ hai điện tích cùng dấu ở giữa mới khác 0.',
              'Khoảng cách tới hai nguồn khác nhau nên không triệt tiêu.'
            ],
            correctIdx: 0
          },
          scaffolding: [
            'Mức 1: Kéo M vào khoảng −3 đến +3 cm rồi chạy mô phỏng.',
            'Mức 2: Nhìn chiều hai mũi tên Đỏ (E₁) và Xanh (E₂).',
            'Mức 3: Nguyên lý chồng chất vectơ: E = E₁ + E₂.'
          ]
        },
        {
          id: 'trajectory_gunner',
          name: 'Voi Siêu To (Pháo Thủ)',
          maxHp: 100,
          shields: 1,
          defaultParams: { topSign: 1, U: 100 },
          controls: [
            {
              key: 'topSign',
              type: 'toggle',
              label: 'Cực bản lái tia (hạt e⁻)',
              options: [
                { val: 1, label: 'Trên (+) / Dưới (−)' },
                { val: -1, label: 'Trên (−) / Dưới (+)' }
              ]
            },
            { key: 'U', type: 'slider', label: 'Hiệu điện thế U', min: 50, max: 300, step: 50, unit: 'V' }
          ],
          scanCards: [
            { text: 'Electron (q < 0) bay theo nhánh Parabol uốn về phía bản Dương (+).', isObjective: true },
            { text: 'Electron trong tụ phẳng bay theo đường thẳng xiên góc.', isObjective: false },
            { text: 'Công lực điện đi đường zíc-zắc lớn hơn đi thẳng.', isObjective: false }
          ],
          poePrompt: 'Bia lệch LÊN +2.0 cm (d = 2 cm). Chỉnh cực và U thế nào để trúng bia?',
          poeOptions: ['Bản trên (+), tăng U đạt độ lệch +2.0 cm', 'Bản trên (−), giữ U thấp', 'U không đổi độ lệch tia'],
          poeCorrect: 0,
          requireParams: (p) => p.topSign === 1 && p.U === 200,
          craftAmmoText: (p) => `Bản trên (+), U=${p.U} V → Parabol trúng tâm bia`,
          sidekickTrap: {
            quote: '“Đặt bản trên Âm (−) để đường sức đẩy electron bay lên!”',
            consequence: 'Electron bị hút lệch xuống đáy tụ (−25 HP)!'
          },
          correctLawId: 'work_parabola',
          bossTaunt: {
            quote: '“Sao lại đặt bản Dương ở trên để kéo electron bay lên?”',
            question: 'Khẳng định nào đúng về quỹ đạo electron?',
            options: [
              'q < 0 nên lực F ngược chiều E, uốn Parabol về bản Dương (+).',
              'Electron bay tròn đều về phía bản Âm (−).',
              'Độ lệch tia tỉ lệ nghịch với hiệu điện thế U.'
            ],
            correctIdx: 0
          },
          scaffolding: [
            'Mức 1: Bia ở phía TRÊN. Electron mang dấu âm bị hút về bản nào?',
            'Mức 2: Chọn Bản trên (+) và tăng U dần tới 200 V.',
            'Mức 3: Công thức: y = |q|UL² / (2mdv₀²).'
          ]
        }
      ]
    },

    {
      id: 2,
      title: 'Phụ bản 3: Chúa Tể Tụ Điện',
      enemies: [
        {
          id: 'sophos_capacitor',
          name: 'Sư Tử Chúa Tể',
          maxHp: 200,
          shields: 2,
          defaultParams: { kClosed: false, dScale: 1, epsilon: 1, lockedQ: 1000 },
          controls: [
            {
              key: 'kClosed',
              type: 'toggle',
              label: 'Khóa K',
              options: [
                { val: false, label: 'Ngắt K (Q=const)' },
                { val: true, label: 'Đóng K (U=const)' }
              ]
            },
            { key: 'dScale', type: 'slider', label: 'Khoảng cách d', min: 1, max: 2, step: 1, unit: 'd₀' },
            {
              key: 'epsilon',
              type: 'toggle',
              label: 'Điện môi (ε)',
              options: [
                { val: 1, label: 'Không khí (1)' },
                { val: 2, label: 'Thủy tinh (2)' }
              ]
            }
          ],
          scanCards: [
            { text: 'Ngắt K (Q = const), kéo d tăng 2 → C giảm 2 → W = Q²/(2C) tăng 2.', isObjective: true },
            { text: 'Ngắt K rồi kéo giãn bản tụ làm năng lượng W giảm.', isObjective: false },
            { text: 'Dù đóng hay ngắt K thì hiệu điện thế U luôn giữ nguyên.', isObjective: false }
          ],
          poePrompt: 'Khi NGẮT K (Q = const), kéo d tăng 2 làm năng lượng tụ W thay đổi ra sao?',
          poeOptions: ['Tăng gấp 2 (W = Q²/2C)', 'Giảm một nửa', 'Không đổi'],
          poeCorrect: 0,
          requireParams: (p) => p.kClosed === false && (p.dScale !== 1 || p.epsilon !== 1),
          craftAmmoText: (p) => `Ngắt K (Q=const), d=${p.dScale}d₀, ε=${p.epsilon} → C=${((p.epsilon * 10) / p.dScale).toFixed(1)} nF`,
          sidekickTrap: {
            quote: '“Ngắt nguồn rồi, kéo bản tụ ra xa cho điện dung giảm để tụ bớt năng lượng!”',
            consequence: 'Hiệu điện thế tăng vọt gây phóng điện (−25 HP)!'
          },
          correctLawId: 'cap_q',
          bossTaunt: {
            quote: '“C giảm một nửa mà năng lượng tụ lại tăng gấp đôi là vô lý!”',
            question: 'Giải thích nào đúng khi khóa K đang NGẮT?',
            options: [
              'Q = const, C giảm 2 nên U và W = Q²/(2C) đều tăng gấp 2.',
              'Ngắt K giữ U = const nên W = ½CU² giảm một nửa.',
              'Kéo hai bản ra xa làm điện tích Q tự thoát ra ngoài.'
            ],
            correctIdx: 0
          },
          enrage: {
            title: 'PHA 4 · SƯ TỬ HÓA CUỒNG (ĐẢO KHÓA K)',
            prompt: 'Boss ép ĐÓNG K (U = const)! Hãy chọn Đóng K + Thủy tinh (ε = 2) rồi chạy mô phỏng 3D!',
            requireParams: (p) => p.kClosed === true && p.epsilon === 2,
            correctLawId: 'cap_u',
            craftAmmoText: () => 'Đóng K (U=const), ε=2 → C, Q và W tăng 2',
            finisherQuestion: 'Khi ĐÓNG K (U = const) và chèn thủy tinh ε = 2, vì sao năng lượng tụ tăng?',
            finisherOptions: [
              'U = const, C tăng 2 nên Q = CU và W = ½CU² đều tăng 2.',
              'Đóng K giữ Q = const nên W = Q²/(2C) giảm một nửa.',
              'Chèn điện môi ε = 2 làm hiệu điện thế nguồn giảm nửa.'
            ],
            finisherCorrectIdx: 0
          },
          scaffolding: [
            'Mức 1: Ngắt K giữ Q không đổi; Đóng K giữ U không đổi.',
            'Mức 2: Pha 2 dùng Ngắt K + d=2d₀. Pha 4 dùng Đóng K + Thủy tinh.',
            'Mức 3: W = Q²/(2C) khi Q = const; W = ½CU² khi U = const.'
          ]
        }
      ]
    }
  ];

  window.ELECTRO_DATA = {
    LAW_CARDS,
    DUNGEONS
  };
})();
