// 게임 프로필
// yaw: 감도 1일 때 마우스 1카운트가 돌리는 각도(도)
// fovType: h169 = 16:9 가로 시야각, h43 = 4:3 가로 시야각, v = 세로 시야각
// style: tactical = 머리 높이 위주의 좌우 조준, mobile = 위아래까지 넓게 움직이는 조준
export const GAMES = [
  { id: 'valorant', name: 'VALORANT', yaw: 0.07, sens: 0.4, step: 0.001, dec: 3, uiStep: 0.001, uiDec: 3, min: 0.01, max: 10,
    fov: 103, fovType: 'h169', fovFixed: true, style: 'tactical', arena: 'lanes', arenaName: '실내 사격 레인', color: '#ffb020' },
  { id: 'cs2', name: 'Counter-Strike 2', yaw: 0.022, sens: 1.25, step: 0.001, dec: 3, uiStep: 0.01, uiDec: 2, min: 0.05, max: 20,
    fov: 90, fovType: 'h43', fovFixed: true, style: 'tactical', arena: 'warehouse', arenaName: '창고 훈련장', color: '#2ee6d6' },
  { id: 'apex', name: 'Apex Legends', yaw: 0.022, sens: 1.5, step: 0.001, dec: 3, uiStep: 0.1, uiDec: 1, min: 0.1, max: 20,
    fov: 90, fovMin: 70, fovMax: 110, fovType: 'h43', style: 'mobile', arena: 'canyon', arenaName: '협곡 야외 사격장', color: '#a4ff3d' },
  { id: 'ow2', name: 'Overwatch 2', yaw: 0.0066, sens: 5, step: 0.01, dec: 2, uiStep: 0.01, uiDec: 2, min: 0.1, max: 100,
    fov: 103, fovMin: 80, fovMax: 103, fovType: 'h169', style: 'mobile', arena: 'plaza', arenaName: '도심 훈련 광장', color: '#ff4d2e' },
  { id: 'fortnite', name: 'Fortnite', yaw: 0.005555, sens: 7, step: 0.01, dec: 2, uiStep: 0.1, uiDec: 1, min: 0.1, max: 100, unit: '%',
    fov: 80, fovType: 'h169', fovFixed: true, style: 'mobile', arena: 'island', arenaName: '초원 섬 훈련장', color: '#ff3d9a' },
  { id: 'cod', name: 'Call of Duty', yaw: 0.0066, sens: 5, step: 0.01, dec: 2, uiStep: 0.01, uiDec: 2, min: 0.1, max: 100,
    fov: 80, fovMin: 60, fovMax: 120, fovType: 'h169', style: 'mobile', arena: 'depot', arenaName: '컨테이너 야적장', color: '#00e0ff' },
  { id: 'r6', name: 'Rainbow Six Siege', yaw: 0.00572957795, sens: 6, step: 0.01, dec: 2, uiStep: 1, uiDec: 0, min: 1, max: 100,
    fov: 60, fovMin: 60, fovMax: 90, fovType: 'v', style: 'tactical', arena: 'killhouse', arenaName: '실내 진입 훈련장', color: '#4dff88' },
  { id: 'custom', name: '직접 설정', yaw: 0.022, sens: 1, step: 0.001, dec: 3, uiStep: 0.001, uiDec: 3, min: 0.001, max: 1000, custom: true,
    fov: 103, fovMin: 60, fovMax: 130, fovType: 'h169', style: 'mobile', arena: 'grid', arenaName: '기본 격자 훈련장', color: '#ff5a36' },
];
export const gameById = id => GAMES.find(g => g.id === id) || GAMES[0];
