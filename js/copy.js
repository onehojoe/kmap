/* KMAP 문구 — 화면에 나가는 모든 말은 여기 한 곳에만 있다.
 *
 * ★다국어(i18n)를 나중에 붙일 때: 아래 `ko` 옆에 `en`을 하나 더 만들고
 *   맨 아래 LOCALE 결정 한 줄만 바꾸면 끝난다. 다른 파일은 손대지 않는다.
 *   (지금은 ko 하나. 사용자 위치 기반 자동 선택은 미구현 — 결정 대기)
 */
(function (global) {
'use strict';

const ko = {
  docTitle: 'KMAP — 폴더에 숨은 지도',
  docDesc: '폴더를 끌어다 놓으면 지도가 됩니다. 업로드 없이, 이 브라우저 안에서.',

  brand: 'KMAP',
  privacy: '업로드 없음 · 전부 이 브라우저 안에서',
  privacyShort: 'LOCAL PROCESSING',
  privacyMono: 'NO UPLOAD / LOCAL ONLY',
  privacyTitle: '무료 티어는 파일을 밖으로 내보내지 않습니다',

  heroLine1: '당신의 폴더에는',
  heroEm: '지도',
  heroLine2: '가 이미 있습니다.',
  heroStat1: 'AWAITING DIRECTORY INPUT // 6 VIEWS READY',
  heroStat2: 'NO INSTALL / NO LOGIN / FILES NEVER LEAVE THIS WINDOW',

  dropTitle: '폴더를 여기에',
  dropSub: '또는 눌러서 선택',
  dropAria: '폴더를 끌어다 놓거나 눌러서 선택',

  sampleDesc: {
    photos: '사진 400장 · 시간과 장소',
    notes: '노트 77장 · 위키링크',
    work: '문서 83개 · 6단계 공정',
  },

  /* 진행 단계 — 기계가 무엇을 하는지 한 줄로 */
  stage: {
    fs: '폴더의 뼈대를 세웁니다',
    link: '문서가 서로 부른 곳을 잇습니다',
    time: '같은 시간에 손댄 것을 묶습니다',
    sim: '말이 겹치는 곳을 찾습니다',
    cluster: '무리를 가려냅니다',
  },

  /* 질문 버튼 — 처음 온 사람은 스타일 5개 중 뭘 눌러야 할지 모른다. 그 공백을 메운다 */
  ask: {
    hub: '무엇이 중심인가',
    orphan: '무엇이 버려졌나',
    busy: '언제 바빴나',
    all: '전체 보기',
  },
  answer: {
    hub: (names, n) => '가장 많이 이어진 ' + n + '개 — ' + names,
    orphan: n => n ? '아무와도 이어지지 않은 것 ' + n + '개' : '외따로 떨어진 것은 없습니다',
    busy: (m, n) => m + '에 가장 많았습니다 — ' + n + '개',
    none: '해당하는 것이 없습니다',
  },

  /* 시간 브러시 */
  brush: { all: '전체 기간', play: '재생', stop: '정지', rec: '영상으로', recing: '녹화 중…' },
  toastRecOn: '재생하며 녹화합니다 — 끝나면 자동으로 저장됩니다',
  toastRecDone: '영상을 저장했습니다 (webm)',
  toastRecFail: '이 브라우저에서는 영상 저장이 지원되지 않습니다',

  tabView: 'VIEW', tabClusters: 'GROUP', tabSel: 'NODE', tabExport: 'OUT',
  hKinds: '종류', hRules: '이음의 근거',
  selEmpty: '점을 하나 누르면 여기에 나옵니다.',
  sheet: '자세히',
  back: '처음으로',
  themeTitle: '밝게 / 어둡게',
  hint: '탭해서 보기 · 끌어서 이동 · 휠로 확대',

  statFiles: '파일', statNodes: '노드', statEdges: '연결', statClusters: '무리',

  hLegend: '범례', hClusters: '무리', hSelected: '고른 것', hExport: '내보내기',
  legendNote: '색은 세 가지뿐입니다(색각 검증). 나머지는 형태로 — ●문서 ■표 ◆PDF ▲도면. 무리는 색이 아니라 자리가 말합니다.',
  kind: { doc: '문서', image: '사진', other: '그 밖' },
  rule: { fs: '폴더', link: '링크', time: '시간', sim: '의미' },
  more: n => '외 ' + n + '개',

  selPath: '자리', selKind: '종류', selTime: '때', selDeg: '이어진 수', selCluster: '무리',

  exportPoster: '포스팅용 이미지',
  exportPack: 'AI에게 넘길 파일',
  exportPro: '원본 해상도 · 벡터 · 전체 구조',
  tierFree: '무료', tierPro: '유료',
  exportNote: '무료 이미지에는 표식이 남습니다. AI 파일은 중심 20개까지 담습니다.',

  toastPoster: p => p + ' 저장했습니다',
  toastPack: 'AI 대화창에 그대로 첨부해 보세요',
  toastPro: '준비 중입니다 — 원본 해상도 · 벡터 · 전체 구조 · AI 관계 라벨',
  toastTrunc: (lim, n) => '무료는 ' + lim + '개까지입니다. ' + n + '개는 지도에서 뺐습니다',

  /* 스타일 — 기술이 아니라 '무엇이 보이는지'를 적는다 */
  style: {
    constellation: { label: '성좌', sub: '이어진 것끼리 모인다' },
    terrain: { label: '지형', sub: '닮은 것이 섬이 된다' },
    mycelium: { label: '균사체', sub: '자라나는 선' },
    circuit: { label: '회로', sub: '단계가 층이 된다' },
    strata: { label: '지층', sub: '시간이 아래로 쌓인다' },
    dandelion: { label: '고리와 격자', sub: '엮인 것은 밖, 성긴 것은 안' },
  },

  /* 포스터 */
  poster: {
    story: '스토리 9:16', feed: '피드 4:5', square: '정사각 1:1', wide: '가로 16:9',
    faces: '다섯 얼굴 4:5',
    facesTitle: '하나의 폴더,\n다섯 개의 그림',
    caption: (n, e, c) => n + '개 · 이음 ' + e.toLocaleString() + ' · 무리 ' + c,
    madeWith: '내 폴더로 만든 지도',
  },

  /* 컨텍스트 팩 */
  pack: {
    title: '지식 컨텍스트 팩',
    lead: '이 파일을 AI에게 첨부하고 "이 구조를 참고해서 …"라고 말하면 됩니다. KMAP이 로컬에서 만들었습니다.',
    hOverview: '한눈에', hStructure: '무리', hHubs: '중심에 있는 것', hTime: '흐름',
    rules: '이음의 근거: 폴더 · 링크 · 같은 시간 · 겹치는 말(TF-IDF)',
    rep: '대표',
    foot: n => '무료 — 중심 ' + n + '개까지. 전체 구조와 AI 관계 라벨은 유료입니다.',
  },
};

const LOCALE = { ko };
global.COPY = LOCALE.ko;          // ← i18n 시 이 한 줄만 바꾼다
})(window);
