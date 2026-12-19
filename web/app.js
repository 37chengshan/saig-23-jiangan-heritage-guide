/* 江岸老街讲解 & 巴公房子双语礼宾独立台
   内置 10 栋江岸历史建筑 CC 实拍 WebP 横滑缩略条（kems-swipe-picker）+ 高清实景史实出处卡 + 双语切换 + 本地实时证件隐私拦截 + 一键转前台工单抽屉 */
(function () {
  var STORE_KEY = 'saig_heritage_guide_v8';
  var SB_KEY = 'saig_heritage_guide_sb_v1';
  var TICKET_PAGE_SIZE = 6;
  var SOURCE_PAGE_SIZE = 8;
  var qs = new URLSearchParams(window.location.search);

  function sanitizeUiText(raw) {
    if (raw == null) return '';
    var s = String(raw);
    s = s.replace(/\/Users\/[^\s"'<>]+/g, '本地档案库');
    s = s.replace(/(?:deepseek|gemini|gpt|claude)-[a-z0-9._-]+/gi, '史料核验引擎');
    s = s.replace(/#(\d{2})\b/g, 'NO.$1');
    return s.trim();
  }

  var ENTITY_LABELS_ZH = {
    bagong_house: '巴公房子',
    song_qingling: '宋庆龄汉口旧居',
    august_7: '八七会议会址',
    zhan_tianyou: '詹天佑故居',
    pinghe_packing: '平和打包厂旧址',
    new_fourth_army: '汉口新四军军部旧址',
    cpc_central: '中共中央机关旧址',
    hsbc_hankou: '汉口汇丰银行大楼',
    orthodox_church: '汉口东正教堂',
    us_navy_ymca: '美国海军青年会旧址',
    lihuangpi_road: '黎黄陂路街头博物馆',
    xiananfang: '咸安坊历史里份',
  };

  var PANOFF_TOPIC_LABELS_ZH = {
    checkin: '入住退房礼宾',
    breakfast: '早餐厅与汉口特色',
    museum: '万里茶道展览馆',
    transit: '地铁步行路线',
    luggage: '行李寄存服务',
    heritage_walk: '老街漫步礼宾',
    hotel_panoff: '巴公邸酒店服务',
  };

  // 本地离线相对路径 WebP 实拍映射（零外部依赖）
  var LOCAL_WEBP_PHOTOS = {
    bagong_house: { file: 'static/photos/01-bagong.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240526-%E5%B7%B4%E5%85%AC%E6%88%BF%E5%AD%90-%E6%AD%A3%E9%9D%A2.png' },
    song_qingling: { file: 'static/photos/02-soong-ching-ling.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Russo-Chinese_Bank_Building_in_Hankou.jpg' },
    august_7: { file: 'static/photos/03-august-7.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240526-%E5%85%AB%E4%B8%83%E4%BC%9A%E8%AE%AE%E4%BC%9A%E5%9D%80-%E6%AD%A3%E9%9D%A2%E4%BF%AF%E7%9E%B0.png' },
    zhan_tianyou: { file: 'static/photos/04-zhan-tianyou.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Residence_of_Jeme_Tien_Yow_01.jpg' },
    pinghe_packing: { file: 'static/photos/05-pinghe.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Site_of_Ping_He_Packaging_Factory_01.jpg' },
    new_fourth_army: { file: 'static/photos/06-new-fourth-army.webp', author: 'Time-137', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%B1%89%E5%8F%A3%E6%96%B0%E5%9B%9B%E5%86%9B%E5%86%9B%E9%83%A8%E6%97%A7%E5%9D%80%E4%B8%BB%E4%BD%93.jpg' },
    cpc_central: { file: 'static/photos/07-cpc-central.webp', author: '霧島聖', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%AD%A6%E6%B1%89%E4%B8%AD%E5%85%B1%E4%B8%AD%E5%A4%AE%E6%9C%BA%E5%85%B3%E6%97%A7%E5%9D%80.jpg' },
    hsbc_hankou: { file: 'static/photos/08-hsbc.webp', author: 'Howchou', license: 'CC BY-SA 3.0', source_page: 'https://commons.wikimedia.org/wiki/File:HSBC_building_in_Hankou.jpg' },
    orthodox_church: { file: 'static/photos/09-orthodox-church.webp', author: 'Chen Huang', license: 'CC BY 3.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%B1%89%E5%8F%A3%E4%B8%9C%E6%AD%A3%E6%95%99%E5%A0%82_-_Hankou_Orthodox_Church_-_2016.04_-_panoramio.jpg' },
    us_navy_ymca: { file: 'static/photos/10-american-navy-ymca.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240719-%E6%B1%89%E5%8F%A3%E7%BE%8E%E5%9B%BD%E6%B5%B7%E5%86%9B%E9%9D%92%E5%B9%B4%E4%BC%9A%E6%97%A7%E5%9D%80.jpg' },
    bagong_side: { file: 'static/photos/11-lihuangpi.webp', author: 'Towerman', license: 'CC BY-SA 3.0', source_page: 'https://commons.wikimedia.org/wiki/File:Ba_Gong_House_in_Hankou_2.jpg' },
  };

  var DEFAULT_BUILDINGS = [
    {
      id: 'bagong_house',
      walk_order: 1,
      name_zh: '巴公房子',
      name_en: 'Bagong House (Hotel Panoff)',
      year: '1901–1910',
      address_zh: '武汉市江岸区鄱阳街、洞庭街、兰陵路与黎黄陂路交会处',
      address_en: 'Poyang St & Lihuangpi Rd Junction, Jiang\'an, Wuhan',
      protection_zh: '湖北省文物保护单位 / 万里茶道世遗预备名单',
      protection_en: 'Hubei Provincial Heritage / Wanli Tea Road Tentative List',
      original_use_zh: '俄国茶商巴诺夫兄弟出资兴建的汉口首座多层高端公寓',
      current_use_zh: '武汉风貌巴公邸酒店与万里茶道历史展览馆',
      lat: 30.58962,
      lng: 114.29528,
      facts: [
        { text: '始建于1901年、1910年落成，由俄商巴诺夫兄弟（J.K. Panoff）出资建造，分大巴公与小巴公两座红砖锐角围合建筑。', source_title: '湖北省文物保护单位名录 · 江岸近代建筑卷', source_url: 'https://wlt.hubei.gov.cn/' },
        { text: '作为近代汉口俄租界标志性居住建筑与万里茶道重要节点，现修缮活化为巴公邸精品酒店及一楼公共展览空间。', source_title: '武汉市首批优秀历史建筑保护图则', source_url: 'https://wlj.wuhan.gov.cn/' },
      ],
    },
  ];

  // 本地实时证件隐私正则（18位二代身份证、中外因私/公务护照号、港澳通行证等）
  var LOCAL_PII_REGEX = /(?:\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b|\b[A-Z]{1,2}\d{7,8}\b|(?:passport|护照号?|身份证号?)\s*[:：#]?\s*[A-Za-z0-9]{7,18})/gi;

  function detectLocalPii(text) {
    var s = String(text || '');
    var matches = s.match(LOCAL_PII_REGEX);
    return matches ? Array.from(new Set(matches)) : [];
  }

  function redactLocalPii(text) {
    return String(text || '').replace(LOCAL_PII_REGEX, '[证件号已本地隐去]');
  }

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (_) { return {}; }
  }
  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        sessions: state.sessions,
      }));
    } catch (_) {}
  }

  var saved = loadStore();
  var initMode = qs.get('mode') === 'bagong_house' ? 'bagong_house' : 'old_street';
  var rawSb = localStorage.getItem(SB_KEY);

  var state = {
    mode: initMode,
    view: qs.get('view') === 'admin' ? 'admin' : 'studio',
    adminTab: qs.get('adminTab') === 'sources' ? 'sources' : 'tickets',
    lang: qs.get('lang') === 'en' ? 'en' : (initMode === 'bagong_house' ? 'en' : 'zh'),
    tab: ['map', 'detail', 'sources'].includes(qs.get('tab')) ? qs.get('tab') : 'map',
    deskDrawerOpen: qs.get('tab') === 'desk',
    sidebarCollapsed: rawSb === '1' || rawSb === 'true',
    streamWidth: 376,
    ttsVoice: 'stella',
    welcomeAccIdx: 0,
    buildings: DEFAULT_BUILDINGS,
    mapAttribution: '底图 © OpenStreetMap contributors（ODbL · 内置江岸老街离线瓦片）',
    credits: {},
    sources: [],
    handoffs: [],
    selectedBuildingId: 'bagong_house',
    selectedTopicId: 'checkin',
    composerDraft: '',
    piiHits: [],
    deskPiiHits: [],
    busy: false,
    recording: false,
    voiceEnabled: true,
    voiceCallActive: false,
    voicePhase: 'idle',
    speakingText: '',
    speakingTurnId: null,
    speakingSegIdx: -1,
    speakingVoiceLabel: '',
    sessions: {
      old_street: (saved.sessions && Array.isArray(saved.sessions.old_street)) ? saved.sessions.old_street : [],
      bagong_house: (saved.sessions && Array.isArray(saved.sessions.bagong_house)) ? saved.sessions.bagong_house : [],
    },
    activeSessionId: {
      old_street: null,
      bagong_house: null,
    },
    ticketStatus: ['all', 'pending', 'resolved'].includes(qs.get('tktStatus')) ? qs.get('tktStatus') : 'all',
    ticketSearch: qs.get('tktQ') || '',
    ticketPage: Math.max(1, Number(qs.get('tktPage')) || 1),
    ticketSort: { key: '', dir: 'none' },
    sourceEntity: qs.get('srcEntity') || 'all',
    sourceSearch: qs.get('srcQ') || '',
    sourcePage: Math.max(1, Number(qs.get('srcPage')) || 1),
    sourceSort: { key: '', dir: 'none' },
    viewerSourceSort: { key: '', dir: 'none' },
    deskTicketSort: { key: '', dir: 'none' },
    handoffForm: { guest_label: '', room_number: '', category: '延迟退房 / Late Check-out', note: '' },
    handoffErr: '',
    handoffOk: '',
  };

  var ZH_COLLATOR = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

  function cycleSortState(cur, colKey) {
    if (!cur || cur.key !== colKey) return { key: colKey, dir: 'asc' };
    if (cur.dir === 'asc') return { key: colKey, dir: 'desc' };
    return { key: '', dir: 'none' };
  }

  function stableSortRows(rows, sortState, comparators) {
    if (!sortState || !sortState.key || sortState.dir === 'none') return rows.slice();
    var cmp = comparators && comparators[sortState.key];
    if (typeof cmp !== 'function') return rows.slice();
    var factor = sortState.dir === 'asc' ? 1 : -1;
    return rows
      .map(function (item, idx) { return { item: item, idx: idx }; })
      .sort(function (a, b) {
        var res = cmp(a.item, b.item);
        if (res !== 0 && !isNaN(res)) return res * factor;
        return a.idx - b.idx;
      })
      .map(function (x) { return x.item; });
  }

  function sortArrowSvg(dir) {
    if (dir === 'asc') {
      return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5V2.5M3.25 5.25L6 2.5L8.75 5.25"/></svg>';
    }
    if (dir === 'desc') {
      return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5V9.5M3.25 6.75L6 9.5L8.75 6.75"/></svg>';
    }
    return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.75 4.5L6 2.25L8.25 4.5M3.75 7.5L6 9.75L8.25 7.5"/></svg>';
  }

  function renderSortTh(tableId, colKey, label, sortState) {
    var active = Boolean(sortState && sortState.key === colKey && sortState.dir !== 'none');
    var dir = active ? sortState.dir : 'none';
    var ariaSort = dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';
    var tip = dir === 'asc' ? '当前从小到大 ↑ · 点击切换从大到小 ↓' : dir === 'desc' ? '当前从大到小 ↓ · 点击恢复默认顺序' : '点击按此列从小到大 ↑ 排序';
    return '<th scope="col" aria-sort="' + ariaSort + '" class="th-sortable ' + (active ? 'is-sorted' : '') + '" data-sort-table="' + esc(tableId) + '" data-sort-key="' + esc(colKey) + '" data-sort-dir="' + dir + '">' +
      '<button type="button" class="th-sort-btn" title="' + esc(label + ' · ' + tip) + '">' +
        '<span>' + esc(label) + '</span>' +
        '<span class="th-sort-ic">' + sortArrowSvg(dir) + '</span>' +
      '</button>' +
    '</th>';
  }

  function syncUrlState() {
    try {
      var u = new URL(window.location.href);
      if (state.view === 'admin') {
        u.searchParams.set('view', 'admin');
        u.searchParams.set('adminTab', state.adminTab);
        if (state.adminTab === 'tickets') {
          if (state.ticketStatus !== 'all') u.searchParams.set('tktStatus', state.ticketStatus); else u.searchParams.delete('tktStatus');
          if (state.ticketSearch) u.searchParams.set('tktQ', state.ticketSearch); else u.searchParams.delete('tktQ');
          if (state.ticketPage > 1) u.searchParams.set('tktPage', String(state.ticketPage)); else u.searchParams.delete('tktPage');
          u.searchParams.delete('srcEntity');
          u.searchParams.delete('srcQ');
          u.searchParams.delete('srcPage');
        } else {
          if (state.sourceEntity !== 'all') u.searchParams.set('srcEntity', state.sourceEntity); else u.searchParams.delete('srcEntity');
          if (state.sourceSearch) u.searchParams.set('srcQ', state.sourceSearch); else u.searchParams.delete('srcQ');
          if (state.sourcePage > 1) u.searchParams.set('srcPage', String(state.sourcePage)); else u.searchParams.delete('srcPage');
          u.searchParams.delete('tktStatus');
          u.searchParams.delete('tktQ');
          u.searchParams.delete('tktPage');
        }
      } else {
        u.searchParams.delete('view');
        u.searchParams.delete('adminTab');
        u.searchParams.delete('tktStatus');
        u.searchParams.delete('tktQ');
        u.searchParams.delete('tktPage');
        u.searchParams.delete('srcEntity');
        u.searchParams.delete('srcQ');
        u.searchParams.delete('srcPage');
      }
      window.history.replaceState(null, '', u.toString());
    } catch (_) {}
  }

  var QUICK_GUIDE_PANOFF = [
    { id: 'checkin', icon: 'clock:duotone', zh: '入住与退房礼宾', en: 'Check-in & Check-out', sub: '15:00', q_en: 'What are check-in and check-out times, and how do I reach Hotel Panoff by metro?', q_zh: '巴公邸酒店入住和退房时间是几点？坐地铁怎么到？' },
    { id: 'breakfast', icon: 'sparkles:duotone', zh: '早餐厅与时段', en: 'Breakfast Hours', sub: '07:00', q_en: 'What time is breakfast served and what local Wuhan options are available?', q_zh: '酒店早餐几点开始，有哪些汉口特色餐品？' },
    { id: 'museum', icon: 'landmark:duotone', zh: '万里茶道展馆', en: 'Wanli Tea Museum', sub: '1F', q_en: 'Tell me about the Wanli Tea Road exhibition inside Bagong House.', q_zh: '一楼万里茶道展览馆的开放时间与看点是什么？' },
    { id: 'nearby', icon: 'map:duotone', zh: '黎黄陂路漫步', en: 'Lihuangpi Walk', sub: '5 min', q_en: 'What historic buildings are within a 5-minute walk of Bagong House?', q_zh: '从巴公房子出发步行 5 分钟有哪些必看历史建筑？' },
  ];

  var WELCOME_ACCORDION_HERITAGE = [
    {
      id: 'bagong_house',
      title_zh: '巴公房子 · 巴公邸',
      title_en: 'Bagong House · Hotel Panoff',
      year: '1910',
      tag_zh: '俄商红砖锐角公寓',
      tag_en: 'Russian Red-Brick Flatiron',
      hook_zh: '汉口首座多层高端公寓，现修缮活化为巴公邸酒店与万里茶道展馆。',
      hook_en: 'Hankou\'s earliest luxury apartment block (1910), now Hotel Panoff & Wanli Tea Road Museum.',
      q_zh: '站在巴公房子前，请给我讲讲它的建造年代、俄商故事与活化现状。',
      q_en: 'Could you introduce the history, 1910 architecture, and current status of Bagong House?',
    },
    {
      id: 'pinghe_packing',
      title_zh: '平和打包厂旧址',
      title_en: 'Pinghe Packing Plant',
      year: '1905',
      tag_zh: '汉口早期近代工业遗产',
      tag_en: '1905 Industrial Heritage',
      hook_zh: '英国平和洋行建于 1905 年的棉花打包厂，钢混砖木工业肌理保存完好。',
      hook_en: 'Built in 1905 by Liddell Bros., preserving early reinforced-concrete industrial trusses.',
      q_zh: '平和打包厂旧址以前是做什么用的？现在保护修缮成了什么样？',
      q_en: 'What was the original function of Pinghe Packing Plant and how is it preserved today?',
    },
    {
      id: 'august_7',
      title_zh: '八七会议会址',
      title_en: 'August 7th Conference Site',
      year: '1927',
      tag_zh: '全国重点文保单位',
      tag_en: 'National Key Heritage',
      hook_zh: '鄱阳街 139 号原俄商怡和新房，1927 年历史转折紧急会议在此召开。',
      hook_en: 'No. 139 Poyang Street, designated a National Key Cultural Relics Protection Unit.',
      q_zh: '请介绍八七会议会址的历史背景、建筑位置与官方史料出处。',
      q_en: 'Please introduce the historical significance and heritage status of the August 7th Conference Site.',
    },
    {
      id: 'song_qingling',
      title_zh: '宋庆龄汉口旧居',
      title_en: 'Soong Ching Ling Residence',
      year: '1896',
      tag_zh: '黎黄陂路沿江起点',
      tag_en: 'Russo-Chinese Bank Site',
      hook_zh: '原华俄道胜银行汉口分行，1927 年国民政府财政部与宋庆龄寓所。',
      hook_en: 'Formerly the Russo-Chinese Bank (1896) on Yanjiang Ave at the head of Lihuangpi Road.',
      q_zh: '宋庆龄汉口旧居原是什么建筑？和黎黄陂路有什么历史渊源？',
      q_en: 'What was Soong Ching Ling\'s Hankou Residence originally built as in 1896?',
    },
  ];

  var leafletMap = null;
  var leafletMarkers = {};
  var voiceAudioCtx = null;
  var voiceController = null;
  var voiceRecorder = null;
  var voiceLevel = 0;
  var voiceHist = new Array(14).fill(0);
  var voiceRaf = 0;
  var activeAudio = null;
  var activeAudioUrl = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.classList.remove('is-shield');
    el.textContent = sanitizeUiText(msg);
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function toastShield(subMsg) {
    var el = document.getElementById('toast');
    if (!el) return;
    var en = state.lang === 'en';
    var detail = sanitizeUiText(subMsg || (en
      ? 'Passport / ID detected & blocked in browser · 0 bytes uploaded'
      : '检测到护照/身份证号，已在浏览器本机阻断发送，0 字节上传'));
    el.classList.add('is-shield');
    el.innerHTML =
      '<div class="toast-shield-row">' +
        '<span class="toast-shield-ic">' + kicon('shield:duotone', 14) + '</span>' +
        '<div class="toast-shield-body">' +
          '<div class="toast-shield-head">' +
            '<span class="toast-shield-stamp">盾牌轻印章 · 本机已拦截，零外发</span>' +
          '</div>' +
          '<div class="toast-shield-sub">' + esc(detail) + '</div>' +
        '</div>' +
      '</div>';
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 3400);
  }

  function detectLangOfText(text) {
    var s = String(text || '');
    var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    var latin = (s.match(/[A-Za-z]/g) || []).length;
    return (latin >= 20 && latin > cjk * 2) ? 'en' : 'zh';
  }

  function sortedBuildings() {
    return (state.buildings || DEFAULT_BUILDINGS).slice().sort(function (a, b) {
      return (a.walk_order || 99) - (b.walk_order || 99);
    });
  }

  function currentBuilding() {
    var list = state.buildings && state.buildings.length ? state.buildings : DEFAULT_BUILDINGS;
    return list.find(function (b) { return b.id === state.selectedBuildingId; }) || list[0] || DEFAULT_BUILDINGS[0];
  }

  function photoOf(bid) {
    if (LOCAL_WEBP_PHOTOS[bid]) return LOCAL_WEBP_PHOTOS[bid];
    var remote = state.credits[bid];
    if (remote) {
      return {
        file: LOCAL_WEBP_PHOTOS.bagong_house.file,
        author: remote.author || 'Wikimedia Commons',
        license: remote.license || 'CC BY-SA 4.0',
        source_page: remote.source_page || 'https://commons.wikimedia.org/',
      };
    }
    return LOCAL_WEBP_PHOTOS.bagong_house;
  }

  function shortBuildingName(b) {
    if (!b) return '';
    if (state.lang === 'en' && b.name_en) {
      return b.name_en.split('(')[0].trim();
    }
    return (b.name_zh || '').split('（')[0].trim();
  }

  function resolveSourceEntityMeta(r) {
    var eid = String((r && r.entity_id) || '').trim();
    var cid = String((r && r.corpus_id) || '').trim();
    if (ENTITY_LABELS_ZH[eid]) {
      return { key: eid, label: ENTITY_LABELS_ZH[eid] };
    }
    var bHit = (state.buildings || []).find(function (b) { return b.id === eid; });
    if (bHit && bHit.name_zh) {
      return { key: eid, label: bHit.name_zh.split('（')[0].trim() };
    }
    if (cid === 'bagong_house') {
      var subTopic = PANOFF_TOPIC_LABELS_ZH[eid] || sanitizeUiText(eid || '酒店礼宾');
      return { key: 'panoff_concierge', label: '巴公房子 · 巴公邸（' + subTopic + '）' };
    }
    return { key: eid || 'other', label: sanitizeUiText(eid || '江岸老街档案') };
  }

  function formatTicketTime(isoStr) {
    if (!isoStr) return '刚刚';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(0, 16).replace('T', ' ');
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderAdminPagerHtml(page, totalPages, totalItems, unit, attrName) {
    var safeTotal = Math.max(1, totalPages);
    var cur = Math.min(Math.max(1, page), safeTotal);
    var nums = [];
    if (safeTotal <= 6) {
      for (var i = 1; i <= safeTotal; i++) nums.push(i);
    } else {
      var start = Math.max(1, cur - 1);
      var end = Math.min(safeTotal, cur + 1);
      nums.push(1);
      if (start > 2) nums.push('…');
      for (var j = start; j <= end; j++) {
        if (j !== 1 && j !== safeTotal) nums.push(j);
      }
      if (end < safeTotal - 1) nums.push('…');
      nums.push(safeTotal);
    }
    return (
      '<div class="adm-pager" role="navigation" aria-label="分页导航">' +
        '<span class="adm-pager-info num">第 ' + cur + ' / ' + safeTotal + ' 页 · 共 ' + totalItems + ' ' + unit + '</span>' +
        '<div class="adm-pager-btns">' +
          '<button type="button" class="adm-page-btn" ' + attrName + '="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>上一页</button>' +
          nums.map(function (n) {
            return n === '…'
              ? '<span class="muted" style="padding:0 4px;font-size:11.5px">…</span>'
              : '<button type="button" class="adm-page-btn ' + (n === cur ? 'on' : '') + '" ' + attrName + '="' + n + '">' + n + '</button>';
          }).join('') +
          '<button type="button" class="adm-page-btn" ' + attrName + '="' + (cur + 1) + '"' + (cur >= safeTotal ? ' disabled' : '') + '>下一页</button>' +
        '</div>' +
      '</div>'
    );
  }

  function parseTimeMs(raw) {
    if (!raw) return 0;
    var ms = Date.parse(raw);
    return isNaN(ms) ? 0 : ms;
  }

  function deriveSourceTier(r) {
    var blob = String((r && r.org) || '') + ' ' + String((r && r.title) || '');
    if (r && r.corpus_id === 'bagong_house') return { rank: 1, label: '酒店官方规程' };
    if (/国务院|国家文物局|全国重点|世界文化遗产/.test(blob)) return { rank: 4, label: '国家级文保' };
    if (/湖北省/.test(blob)) return { rank: 3, label: '省级文保档案' };
    return { rank: 2, label: '市级官方档案' };
  }

  var TICKET_COMPARATORS = {
    ticket_code: function (a, b) { return ZH_COLLATOR.compare(a.ticket_code || '', b.ticket_code || ''); },
    guest: function (a, b) {
      return ZH_COLLATOR.compare(
        sanitizeUiText((a.guest_label || '') + ' · ' + (a.room_number || '')),
        sanitizeUiText((b.guest_label || '') + ' · ' + (b.room_number || ''))
      );
    },
    category: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.category || ''), sanitizeUiText(b.category || '')); },
    note: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.note || ''), sanitizeUiText(b.note || '')); },
    created_at: function (a, b) {
      return (parseTimeMs(a.created_at) - parseTimeMs(b.created_at)) || ((Number(a.id) || 0) - (Number(b.id) || 0));
    },
    status: function (a, b) { return Number(a.status === 'resolved') - Number(b.status === 'resolved'); },
    action: function (a, b) { return Number(a.status === 'resolved') - Number(b.status === 'resolved'); },
  };

  var SOURCE_COMPARATORS = {
    seq: function (a, b) { return (a._seqNum || 0) - (b._seqNum || 0); },
    entity: function (a, b) { return ZH_COLLATOR.compare(resolveSourceEntityMeta(a).label, resolveSourceEntityMeta(b).label); },
    entity_id: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.entity_id || ''), sanitizeUiText(b.entity_id || '')); },
    title: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.title || ''), sanitizeUiText(b.title || '')); },
    org: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.org || ''), sanitizeUiText(b.org || '')); },
    ref: function (a, b) { return ZH_COLLATOR.compare(sanitizeUiText(a.ref || ''), sanitizeUiText(b.ref || '')); },
    verified: function (a, b) { return deriveSourceTier(a).rank - deriveSourceTier(b).rank; },
  };

  function getFilteredTickets() {
    var q = state.ticketSearch.trim().toLowerCase();
    var matched = state.handoffs.filter(function (h) {
      if (state.ticketStatus === 'pending' && h.status === 'resolved') return false;
      if (state.ticketStatus === 'resolved' && h.status !== 'resolved') return false;
      if (q) {
        var hay = ((h.ticket_code || '') + ' ' + (h.guest_label || '') + ' ' + (h.room_number || '') + ' ' + (h.category || '') + ' ' + (h.note || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    return stableSortRows(matched, state.ticketSort, TICKET_COMPARATORS);
  }

  function getFilteredSources() {
    var q = state.sourceSearch.trim().toLowerCase();
    var withSeq = state.sources.map(function (r, idx) {
      var seqNum = idx + 1;
      return Object.assign({}, r, {
        _seqNum: seqNum,
        _seqCode: 'SRC-' + String(seqNum).padStart(2, '0'),
      });
    });
    var matched = withSeq.filter(function (r) {
      var meta = resolveSourceEntityMeta(r);
      if (state.sourceEntity !== 'all' && meta.key !== state.sourceEntity) return false;
      if (q) {
        var hay = (r._seqCode + ' ' + meta.label + ' ' + (r.title || '') + ' ' + (r.org || '') + ' ' + (r.ref || '') + ' ' + (r.entity_id || '') + ' ' + (r.card_id || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    return stableSortRows(matched, state.sourceSort, SOURCE_COMPARATORS);
  }

  function inferCiteUrl(c) {
    if (c && c.url) return c.url;
    var blob = ((c && (c.title + ' ' + c.org + ' ' + c.ref)) || '').toLowerCase();
    if (blob.indexOf('wlt.hubei') >= 0 || blob.indexOf('湖北省文旅') >= 0 || blob.indexOf('湖北省文物') >= 0) return 'https://wlt.hubei.gov.cn/';
    if (blob.indexOf('国家文物局') >= 0 || blob.indexOf('全国重点文物保护单位') >= 0) return 'http://www.ncha.gov.cn/';
    if (blob.indexOf('武汉市文化和旅游局') >= 0) return 'https://wlj.wuhan.gov.cn/';
    return 'https://www.wuhan.gov.cn/';
  }

  function renderInlineMd(raw) {
    var s = esc(sanitizeUiText(raw || ''));
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="og-md-link" href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    return s;
  }

  function stripSourcesSection(text) {
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var kept = [];
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (/^(?:#{1,4}\s*)?(?:\*\*)?(?:sources?|references?|出处|参考出处|官方出处)\s*[:：]?\s*(?:\*\*)?$/i.test(trimmed)) break;
      kept.push(lines[i]);
    }
    return kept.join('\n').trim();
  }

  function cleanForSpeech(raw) {
    var s = stripSourcesSection(raw || '');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
    s = s.replace(/https?:\/\/\S+/g, '');
    s = s.replace(/^\s{0,3}#{1,6}\s*/gm, '');
    s = s.replace(/^\s*[-*•]\s+/gm, '');
    s = s.replace(/^\s*\d+\.\s+/gm, '');
    s = s.replace(/[*_`~]/g, '');
    return s.replace(/\s+/g, ' ').trim();
  }

  function formatAnswerHtml(text, streaming, turnId) {
    var body = stripSourcesSection(text || '');
    var lines = body.split('\n');
    var html = [];
    var inUl = false;
    var inOl = false;
    var segIdx = 0;
    var activeTurn = (!streaming && turnId != null && String(state.speakingTurnId) === String(turnId));

    function wrapSeg(innerHtml) {
      if (streaming) return innerHtml;
      var idx = segIdx++;
      var cls = 'tts-seg' + (activeTurn && state.speakingSegIdx === idx ? ' speaking' : '');
      return '<span class="' + cls + '" data-tts-turn="' + esc(turnId == null ? '' : turnId) + '" data-tts-idx="' + idx + '">' + innerHtml + '</span>';
    }
    function closeLists() {
      if (inUl) { html.push('</ul>'); inUl = false; }
      if (inOl) { html.push('</ol>'); inOl = false; }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) { closeLists(); continue; }
      var hMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) { closeLists(); html.push('<h4 class="og-md-h">' + wrapSeg(renderInlineMd(hMatch[1])) + '</h4>'); continue; }
      var ulMatch = line.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) { html.push('</ol>'); inOl = false; }
        if (!inUl) { html.push('<ul class="og-md-ul">'); inUl = true; }
        html.push('<li>' + wrapSeg(renderInlineMd(ulMatch[1])) + '</li>');
        continue;
      }
      var olMatch = line.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) { html.push('</ul>'); inUl = false; }
        if (!inOl) { html.push('<ol class="og-md-ol">'); inOl = true; }
        html.push('<li>' + wrapSeg(renderInlineMd(olMatch[1])) + '</li>');
        continue;
      }
      closeLists();
      html.push('<p class="og-md-p">' + wrapSeg(renderInlineMd(line)) + '</p>');
    }
    closeLists();
    if (!html.length) {
      return '<div class="og-md"><p class="og-md-p">' + (streaming ? '<span class="stream-caret"></span>' : '') + '</p></div>';
    }
    if (streaming) {
      var lastIdx = html.length - 1;
      html[lastIdx] = html[lastIdx].replace(/(<\/(?:p|li|h4)>)$/, '<span class="stream-caret"></span>$1');
    }
    return '<div class="og-md">' + html.join('') + '</div>';
  }

  function cselHtml(id, label, options, currentVal, extraCls) {
    var items = options.map(function (o) {
      return '<button type="button" class="csel-opt ' + (o.value === currentVal ? 'on' : '') + '" data-csel="' + id + '" data-val="' + esc(o.value) + '"><span>' + esc(o.label) + '</span>' + (o.value === currentVal ? kicon('check:line', 12) : '') + '</button>';
    }).join('');
    return '<div class="csel ' + (extraCls || '') + '" data-csel-box="' + id + '">' +
      '<button type="button" class="csel-btn" data-csel-toggle="' + id + '"><span>' + esc(label) + '</span>' + kicon('chevron-down:line', 11) + '</button>' +
      '<div class="csel-menu">' + items + '</div></div>';
  }

  function getActiveSession(corpus) {
    var c = corpus || state.mode;
    var sid = state.activeSessionId[c];
    if (!sid) return null;
    return state.sessions[c].find(function (s) { return s.id === sid; }) || null;
  }

  function getActiveTurns(corpus) {
    var s = getActiveSession(corpus);
    return s ? (s.turns || []) : [];
  }

  function persistSessionBackend(corpus, sess) {
    if (!sess || !sess.id || !sess.turns || !sess.turns.length) return;
    fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: sess.id,
        corpus: corpus,
        title: sess.title,
        building_id: sess.buildingId || null,
        turns: sess.turns,
        is_demo: !!sess.isDemo,
      }),
    }).catch(function () {});
  }

  function ensureOrCreateSession(corpus, firstQuery) {
    var cur = getActiveSession(corpus);
    if (cur) return cur;
    var title = sanitizeUiText(firstQuery).slice(0, 32);
    var sess = {
      id: 's_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title: title,
      buildingId: state.selectedBuildingId,
      turns: [],
    };
    state.sessions[corpus].unshift(sess);
    state.sessions[corpus] = state.sessions[corpus].slice(0, 15);
    state.activeSessionId[corpus] = sess.id;
    saveStore();
    return sess;
  }

  function selectBuilding(bid, scrollCard) {
    state.selectedBuildingId = bid;
    renderSidebar();
    updateShowcaseInPlace();
    if (leafletMap) {
      var b = currentBuilding();
      if (b && typeof b.lat === 'number' && typeof b.lng === 'number') {
        leafletMap.flyTo([b.lat, b.lng], 17, { duration: 0.55 });
      }
      syncMapMarkers();
    }
    if (scrollCard) {
      var cardEl = document.querySelector('.kems-card[data-building="' + bid + '"]');
      if (cardEl && cardEl.scrollIntoView) {
        cardEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  }

  async function runStreamRequest(opts, onMeta, onDelta) {
    var t0 = performance.now();
    var res = await fetch('/api/qa/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        corpus: opts.corpus,
        query: opts.query,
        lang: opts.lang || state.lang || 'auto',
        building_id: opts.building_id || null,
        history: opts.history || [],
      }),
    });
    if (!res.ok || !res.body) throw new Error('stream_failed');
    var reader = res.body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buf = '';
    var curEvent = 'message';
    var out = {
      answer: '',
      citations: [],
      refused: false,
      privacyBlocked: false,
      handoffSuggested: false,
      entityId: opts.building_id || null,
      elapsed: 0,
      failed: false,
      retrievedCount: 0,
    };

    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });
      var lines = buf.split('\n');
      buf = lines.pop() || '';
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.startsWith('event:')) curEvent = line.slice(6).trim();
        else if (line.startsWith('data:')) {
          var payload = {};
          try { payload = JSON.parse(line.slice(5).trim()); } catch (_) { continue; }
          if (curEvent === 'meta') {
            out.citations = payload.citations || [];
            out.privacyBlocked = !!payload.privacy_warning;
            out.handoffSuggested = !!payload.suggest_handoff;
            out.entityId = payload.entity_id || out.entityId;
            out.retrievedCount = payload.retrieved_count || 0;
            if (onMeta) onMeta(payload, Math.max(8, Math.round(performance.now() - t0)));
          } else if (curEvent === 'delta') {
            out.answer += payload.text || '';
            if (onDelta) onDelta(payload.text || '', out.answer);
          } else if (curEvent === 'error') {
            out.failed = true;
            out.answer = sanitizeUiText(payload.message || '档案讲解服务暂忙，请稍后重试');
          } else if (curEvent === 'done') {
            out.elapsed = payload.elapsed_ms || Math.max(20, Math.round(performance.now() - t0));
            out.refused = !!payload.refused;
            if (Array.isArray(payload.citations)) out.citations = payload.citations;
            if (typeof payload.suggest_handoff === 'boolean') out.handoffSuggested = payload.suggest_handoff;
          }
        }
      }
    }
    if (!out.elapsed) out.elapsed = Math.max(20, Math.round(performance.now() - t0));
    return out;
  }

  function smartScrollBottom(box) {
    if (!box) return;
    var dist = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (dist < 180) box.scrollTop = box.scrollHeight;
  }

  async function askServer(queryText, opts) {
    opts = opts || {};
    var q = (queryText || '').trim();
    if (!q) {
      toast(state.lang === 'en' ? 'Please enter a question first' : '请先输入想了解的建筑或住客问题');
      return;
    }
    // 本地实时证件隐私拦截：绝不把护照/身份证号发往网络
    var hits = detectLocalPii(q);
    if (hits.length) {
      state.composerDraft = q;
      state.piiHits = hits;
      renderPrivacyBarInPlace();
      var inp = document.getElementById('chatInput');
      if (inp) { inp.value = q; inp.focus(); }
      toastShield(state.lang === 'en'
        ? 'Local Privacy Shield: Passport/ID blocked locally (0 bytes sent)'
        : '本机已拦截，零外发 · 请点下方「一键隐去并发送」');
      return;
    }
    if (state.busy) {
      toast(state.lang === 'en' ? 'Generating previous answer…' : '正在核验上一条史料，请稍候');
      return;
    }

    state.composerDraft = '';
    state.piiHits = [];
    var corpus = state.mode;
    var isHeritage = corpus === 'old_street';
    var sess = ensureOrCreateSession(corpus, q);

    var history = (sess.turns || []).slice(-6).reduce(function (acc, item) {
      if (item.query) acc.push({ role: 'user', content: item.query });
      if (item.answer && !item.failed) acc.push({ role: 'assistant', content: item.answer });
      return acc;
    }, []);

    var turn = {
      id: String(Date.now()) + '_' + Math.floor(Math.random() * 10000),
      query: q,
      loading: true,
      streaming: true,
      elapsed: 0,
      answer: '',
      citations: [],
      refusal: false,
      privacyBlocked: false,
      handoffSuggested: false,
      entityId: opts.explicitBuildingId || sess.buildingId || state.selectedBuildingId,
      failed: false,
      stepsOpen: false,
      steps: [],
    };
    sess.turns.push(turn);
    state.busy = true;
    saveStore();
    renderStream();
    renderSidebar();

    var streamRaf = 0;
    var latestFull = '';
    function flushStreamingDelta() {
      streamRaf = 0;
      var ansEl = document.querySelector('[data-turn-ans="' + turn.id + '"]');
      if (!ansEl) return;
      ansEl.innerHTML = formatAnswerHtml(latestFull, true, turn.id);
      smartScrollBottom(document.getElementById('msgScroll'));
    }

    try {
      var res = await runStreamRequest(
        {
          corpus: corpus,
          query: q,
          lang: state.lang || 'auto',
          building_id: isHeritage ? (opts.explicitBuildingId || sess.buildingId || null) : null,
          history: history,
        },
        function (payload, metaMs) {
          turn.loading = false;
          turn.citations = payload.citations || [];
          turn.privacyBlocked = !!payload.privacy_warning;
          turn.handoffSuggested = !!payload.suggest_handoff;
          if (payload.entity_id && LOCAL_WEBP_PHOTOS[payload.entity_id]) {
            turn.entityId = payload.entity_id;
            sess.buildingId = payload.entity_id;
            selectBuilding(payload.entity_id, true);
          }
          turn.steps = [
            { title: state.lang === 'en' ? 'Official Archive Lookup' : '官方文保档案检索', ms: metaMs, sub: payload.privacy_warning ? '隐私保护拦截' : ('命中 ' + (payload.retrieved_count || 0) + ' 条核验档案') },
            { title: state.lang === 'en' ? 'Grounded Response' : '有据讲解生成', ms: 0, sub: '输出中' },
          ];
          var curEl = document.querySelector('[data-turn-id="' + turn.id + '"]');
          if (curEl) {
            curEl.outerHTML = renderTurnHtml(turn, isHeritage);
            smartScrollBottom(document.getElementById('msgScroll'));
          }
        },
        function (_delta, full) {
          turn.loading = false;
          turn.answer = full;
          latestFull = full;
          if (!streamRaf) streamRaf = requestAnimationFrame(flushStreamingDelta);
        }
      );

      if (streamRaf) { cancelAnimationFrame(streamRaf); streamRaf = 0; }
      turn.loading = false;
      turn.streaming = false;
      turn.failed = res.failed;
      turn.answer = sanitizeUiText(res.answer);
      turn.elapsed = res.elapsed;
      turn.refusal = res.refused;
      turn.citations = res.citations || turn.citations;
      turn.handoffSuggested = res.handoffSuggested;
      if (turn.steps[1]) {
        turn.steps[1].ms = Math.max(10, turn.elapsed - (turn.steps[0] ? turn.steps[0].ms : 8));
        turn.steps[1].sub = turn.privacyBlocked ? '隐私拦截' : (turn.refusal ? '未收录事项克制拒答' : (turn.citations.length + ' 份官方出处'));
      }
    } catch (_) {
      if (streamRaf) { cancelAnimationFrame(streamRaf); streamRaf = 0; }
      turn.loading = false;
      turn.streaming = false;
      turn.failed = true;
      turn.answer = state.lang === 'en' ? 'Archive service busy, please tap Retry.' : '讲解服务暂忙，请点击右侧重试';
    }
    state.busy = false;
    saveStore();
    if (!turn.failed) persistSessionBackend(corpus, sess);

    var doneEl = document.querySelector('[data-turn-id="' + turn.id + '"]');
    if (doneEl) {
      doneEl.outerHTML = renderTurnHtml(turn, isHeritage);
      smartScrollBottom(document.getElementById('msgScroll'));
    } else {
      renderStream();
    }
    renderSidebar();
  }

  function stopSpeaking(silent) {
    if (window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      window.speechSynthesis.cancel();
    }
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.src = ''; } catch (_) {}
      activeAudio = null;
    }
    if (activeAudioUrl) {
      try { URL.revokeObjectURL(activeAudioUrl); } catch (_) {}
      activeAudioUrl = '';
    }
    state.speakingText = '';
    state.speakingTurnId = null;
    state.speakingSegIdx = -1;
    document.querySelectorAll('.tts-seg.speaking').forEach(function (el) { el.classList.remove('speaking'); });
    if (!silent) toast(state.lang === 'en' ? 'Audio stopped' : '已停止语音导览');
  }

  function speakText(text, turnId) {
    var key = turnId != null ? String(turnId) : String(text || '');
    if (state.speakingText === key && (state.speakingTurnId != null || (window.speechSynthesis && window.speechSynthesis.speaking))) {
      stopSpeaking(false);
      renderStream();
      return;
    }
    stopSpeaking(true);
    var cleaned = cleanForSpeech(text);
    if (!cleaned) { toast('无可朗读正文'); return; }
    var lang = detectLangOfText(cleaned);
    state.speakingText = key;
    state.speakingTurnId = turnId != null ? turnId : null;
    toast(lang === 'en' ? 'Synthesizing bilingual audio guide…' : '正在合成晴晴自然语音导览…');

    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleaned.slice(0, 360), lang: lang, voice: state.ttsVoice || 'stella' }),
    }).then(function (resp) {
      if (!resp.ok) throw new Error('tts_fallback');
      return resp.blob();
    }).then(function (blob) {
      if (state.speakingText !== key) return;
      activeAudioUrl = URL.createObjectURL(blob);
      var audio = new Audio(activeAudioUrl);
      activeAudio = audio;
      audio.onended = function () { stopSpeaking(true); renderStream(); };
      audio.onerror = function () { stopSpeaking(true); };
      audio.play().catch(function () { stopSpeaking(true); });
    }).catch(function () {
      if (!window.speechSynthesis) { stopSpeaking(true); return; }
      var u = new SpeechSynthesisUtterance(cleaned.slice(0, 300));
      u.lang = lang === 'en' ? 'en-US' : 'zh-CN';
      u.onend = function () { stopSpeaking(true); renderStream(); };
      u.onerror = function () { stopSpeaking(true); };
      window.speechSynthesis.speak(u);
    });
  }

  // === 前台礼宾工单抽屉（含本地实时证件拦截） ===
  async function loadHandoffs() {
    try {
      var r = await fetch('/api/handoff');
      if (r.ok) state.handoffs = (await r.json()).items || [];
    } catch (_) {}
  }

  async function loadSources() {
    try {
      var r = await fetch('/api/sources');
      if (r.ok) state.sources = (await r.json()).items || [];
    } catch (_) {}
  }

  async function submitHandoff() {
    state.handoffErr = '';
    state.handoffOk = '';
    var g = state.handoffForm.guest_label.trim();
    var rm = state.handoffForm.room_number.trim();
    var nt = state.handoffForm.note.trim();
    if (!g) {
      state.handoffErr = state.lang === 'en' ? 'Please enter your name or title (no ID number needed).' : '请填写称呼（无需填写身份证或护照号）';
      renderDeskDrawer();
      toast(state.handoffErr);
      return;
    }
    var pii = detectLocalPii(g + ' ' + rm + ' ' + nt);
    if (pii.length) {
      state.deskPiiHits = pii;
      state.handoffErr = state.lang === 'en'
        ? 'Local Privacy Shield: 本机已拦截，零外发 · Tap "Mask ID" below before sending.'
        : '本机已拦截，零外发：检测到证件号，礼宾工单严禁留存证件信息，请点「一键隐去证件号」';
      renderDeskDrawer();
      toastShield(state.handoffErr);
      return;
    }
    try {
      var res = await fetch('/api/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_label: g,
          room_number: rm || '待到店确认',
          category: state.handoffForm.category,
          lang: state.lang === 'en' ? 'en' : 'zh',
          note: nt,
        }),
      });
      var data = await res.json();
      if (!res.ok) {
        state.handoffErr = sanitizeUiText((data.detail && data.detail.message) || '工单校验未通过');
        toast(state.handoffErr);
      } else {
        state.handoffOk = data.ticket
          ? ((state.lang === 'en' ? 'Ticket ' : '已转达一楼前台 · 工单 ') + data.ticket.ticket_code)
          : (state.lang === 'en' ? 'Front desk notified' : '已转达一楼礼宾前台');
        state.handoffForm.note = '';
        state.deskPiiHits = [];
        await loadHandoffs();
        toast(state.handoffOk);
      }
    } catch (_) {
      state.handoffErr = state.lang === 'en' ? 'Network error, please retry.' : '网络异常，请重试';
      toast(state.handoffErr);
    }
    renderDeskDrawer();
    renderSidebar();
  }

  async function patchHandoff(id, nextStatus) {
    await fetch('/api/handoff/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus, staff_reply: nextStatus === 'resolved' ? '前台礼宾已办结' : '已受理' }),
    });
    await loadHandoffs();
    toast(state.lang === 'en' ? 'Ticket status updated' : '前台工单状态已更新');
    render();
  }

  function renderDeskDrawer() {
    var root = document.getElementById('deskDrawerRoot');
    if (!root) return;
    root.classList.toggle('open', !!state.deskDrawerOpen);
    root.setAttribute('aria-hidden', state.deskDrawerOpen ? 'false' : 'true');
    var en = state.lang === 'en';
    var cats = [
      '延迟退房 / Late Check-out',
      '双语路线与叫车 / Transit & Taxi',
      '行李寄存 / Luggage Concierge',
      '老街导览预约 / Heritage Walk Booking',
    ];
    root.innerHTML =
      '<div class="desk-backdrop" data-action="close-desk-drawer"></div>' +
      '<aside class="desk-panel" role="dialog" aria-modal="true" aria-label="' + (en ? '24h Front Desk Concierge' : '巴公邸一楼 24h 前台工单抽屉') + '">' +
        '<header class="desk-head">' +
          '<div style="display:flex;align-items:center;gap:7px">' +
            kicon('phone:line', 15) +
            '<strong style="font-size:13.5px;color:var(--strong)">' + (en ? 'Hotel Panoff 24h Front Desk' : '巴公房子 · 一键转前台礼宾工单') + '</strong>' +
          '</div>' +
          '<button type="button" class="ghost sm" data-action="close-desk-drawer" aria-label="关闭工单抽屉" title="关闭 (Esc)">' + kicon('x:line', 13) + '</button>' +
        '</header>' +
        '<div class="desk-body">' +
          '<div class="privacy-guard-bar">' +
            '<span style="display:flex;align-items:center;gap:5px">' + kicon('shield:duotone', 13) + '<span>' + (en ? 'Zero-ID Policy: Never enter passport/ID numbers.' : '证件零留存：仅需填称呼与房号，本地实时拦截护照/身份证') + '</span></span>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
            '<div><div class="muted" style="font-size:11px;margin-bottom:3px">' + (en ? 'Guest Name' : '住客/访客称呼') + '</div><input id="hfGuest" class="field-in" value="' + esc(state.handoffForm.guest_label) + '" placeholder="' + (en ? 'e.g. Alex' : '如：陈先生 / Alex') + '"/></div>' +
            '<div><div class="muted" style="font-size:11px;margin-bottom:3px">' + (en ? 'Room / Status' : '房号（访客可免填）') + '</div><input id="hfRoom" class="field-in" value="' + esc(state.handoffForm.room_number) + '" placeholder="' + (en ? '302 / Visitor' : '302 / 街区访客') + '"/></div>' +
          '</div>' +
          '<div><div class="muted" style="font-size:11px;margin-bottom:3px">' + (en ? 'Service Category' : '礼宾服务事项') + '</div>' +
            cselHtml('hfCat', state.handoffForm.category, cats.map(function (c) { return { value: c, label: c }; }), state.handoffForm.category, '') +
          '</div>' +
          '<div><div class="muted" style="font-size:11px;margin-bottom:3px">' + (en ? 'Request Note (No Passport/ID)' : '需求备注（严禁填护照/身份证号）') + '</div><input id="hfNote" class="field-in" value="' + esc(state.handoffForm.note) + '" placeholder="' + (en ? 'e.g. Request 14:00 check-out' : '如：申请 14:00 退房，或预约英文讲解折页') + '"/></div>' +
          (state.deskPiiHits.length
            ? '<div class="og-refusal" style="border-color:var(--warn);color:#96281B;display:flex;align-items:center;justify-content:space-between;gap:8px">' +
                '<span>' + (en ? 'Blocked ID/Passport in form' : '已拦截证件号输入') + '</span>' +
                '<button type="button" class="seal sm warn-seal" data-action="mask-desk-pii">' + (en ? 'Mask ID' : '一键隐去证件号') + '</button>' +
              '</div>'
            : '') +
          (state.handoffErr ? '<div class="pill-tag warn" style="height:auto;padding:6px 8px;white-space:normal">' + esc(state.handoffErr) + '</div>' : '') +
          (state.handoffOk ? '<div class="pill-tag ok" style="height:auto;padding:6px 8px;white-space:normal">' + esc(state.handoffOk) + '</div>' : '') +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
            '<button type="button" class="ghost sm" data-action="open-handoff-admin">' + kicon('file-check:duotone', 12) + '<span>' + (en ? 'Ticket Console' : '工单管理后台') + '</span></button>' +
            '<button type="button" class="seal" id="submitHandoffBtn">' + kicon('send:line', 12) + '<span>' + (en ? 'Send to Front Desk' : '提交至一楼前台') + '</span></button>' +
          '</div>' +
          '<div style="font-size:11.5px;font-weight:600;color:var(--strong);margin-top:4px">' + (en ? 'Recent Front Desk Tickets' : '近期前台响应工单') + '</div>' +
          '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' +
            renderSortTh('deskTickets', 'ticket_code', en ? 'Ticket' : '工单号', state.deskTicketSort) +
            renderSortTh('deskTickets', 'guest', en ? 'Guest' : '称呼/房号', state.deskTicketSort) +
            renderSortTh('deskTickets', 'status', en ? 'Status' : '状态', state.deskTicketSort) +
          '</tr></thead><tbody>' +
          (stableSortRows(state.handoffs, state.deskTicketSort, TICKET_COMPARATORS).slice(0, 5).map(function (h) {
            return '<tr><td class="num" style="font-weight:600">' + esc(h.ticket_code) + '</td><td>' + esc(sanitizeUiText(h.guest_label + ' · ' + h.room_number)) + '</td><td><span class="pill-tag ' + (h.status === 'resolved' ? 'ok' : '') + '">' + esc(h.status === 'resolved' ? (en ? 'Resolved' : '已办结') : (en ? 'Pending' : '受理中')) + '</span></td></tr>';
          }).join('') || '<tr><td colspan="3" class="muted" style="text-align:center">暂无工单</td></tr>') +
          '</tbody></table></div>' +
        '</div>' +
      '</aside>';
  }

  function renderPrivacyBarHtml() {
    var en = state.lang === 'en';
    if (state.piiHits.length) {
      return (
        '<div class="privacy-guard-bar is-blocked" role="alert">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
            '<span class="shield-seal-badge">' + kicon('shield:duotone', 12) + '<span>盾牌轻印章 · 本机已拦截，零外发</span></span>' +
            '<span style="font-size:11px;font-weight:600">' + (en ? 'Passport / ID intercepted locally (0 bytes uploaded)' : '护照/身份证号已在本机阻断，零字节上传网络') + '</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
            '<span style="font-size:11px;opacity:0.92">' + (en ? 'Mask sensitive ID or transfer to Front Desk.' : '导览与礼宾无需采集证件号，请隐去后发送或转一楼前台协助。') + '</span>' +
            '<div style="display:flex;gap:6px">' +
              '<button type="button" class="seal sm warn-seal" data-action="mask-and-send">' + kicon('shield:duotone', 12) + '<span>' + (en ? 'Mask & Send' : '一键隐去并发送') + '</span></button>' +
              '<button type="button" class="ghost sm" data-action="open-desk-drawer">' + kicon('phone:line', 12) + '<span>' + (en ? 'Front Desk' : '转前台工单') + '</span></button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }
    return (
      '<div class="privacy-guard-bar">' +
        '<span style="display:flex;align-items:center;gap:5px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
          '<span class="shield-seal-badge calm">' + kicon('shield:duotone', 12) + '<span>' + (en ? 'Local Shield · 0 Uploaded' : '本机隐私盾 · 零外发') + '</span></span>' +
          '<span style="overflow:hidden;text-overflow:ellipsis">' + (en ? 'Passport/ID blocked locally' : '护照/身份证本机实时拦截已开启') + '</span>' +
        '</span>' +
        '<button type="button" class="ghost sm" style="height:22px;padding:0 7px;font-size:11px;flex:none;white-space:nowrap" data-action="test-pii-shield" title="填入模拟护照/身份证号实测本机隐私拦截">' +
          (en ? 'Test Shield' : '实测拦截') +
        '</button>' +
      '</div>'
    );
  }

  function renderQuickChipsHtml() {
    var en = state.lang === 'en';
    var isHeritage = state.mode === 'old_street';
    var chips = isHeritage
      ? [
          { bid: 'bagong_house', lbl: en ? 'Bagong 1910 Facts' : '巴公房子1910史实', q: en ? 'Introduce the 1910 construction history and official citations of Bagong House.' : '请结合官方档案介绍巴公房子的建造年代、俄商故事与保护出处。' },
          { bid: 'pinghe_packing', lbl: en ? 'Pinghe 1905 Plant' : '平和打包厂工业遗产', q: en ? 'What was Pinghe Packing Plant built for in 1905 and how is it preserved?' : '平和打包厂旧址1905年原用途是什么？现在修缮现状如何？' },
          { bid: 'august_7', lbl: en ? 'Aug 7th Site' : '八七会议会址出处', q: en ? 'Introduce the historical significance and official sources of the August 7th Conference Site.' : '请介绍八七会议会址的建筑位置与全国重点文保出处。' },
          { bid: 'song_qingling', lbl: en ? 'Lihuangpi Walk' : '黎黄陂路5分钟漫步', q: en ? 'Recommend a 5-minute heritage walk from Bagong House along Lihuangpi Road.' : '从巴公房子出发沿黎黄陂路步行5分钟有哪些历史建筑？' },
        ]
      : QUICK_GUIDE_PANOFF.map(function (g) {
          return { bid: 'bagong_house', lbl: en ? g.en : g.zh, q: en ? g.q_en : g.q_zh };
        });
    return (
      '<div class="og-quick-strip" role="group" aria-label="' + (en ? 'Quick Concierge Questions' : '快捷导览与礼宾提问') + '">' +
        chips.map(function (c) {
          return '<button type="button" class="og-quick-chip" data-quick-ask="' + esc(c.q) + '" data-quick-bid="' + esc(c.bid) + '">' +
            kicon('sparkles:line', 11) +
            '<span>' + esc(c.lbl) + '</span>' +
          '</button>';
        }).join('') +
      '</div>'
    );
  }

  function renderPrivacyBarInPlace() {
    var slot = document.getElementById('privacyGuardSlot');
    if (slot) slot.innerHTML = renderPrivacyBarHtml();
  }

  function renderMobileTop() {
    var en = state.lang === 'en';
    document.getElementById('mobileTop').innerHTML =
      '<div style="display:flex;align-items:center;gap:6px;font-weight:600;font-size:12.5px;min-width:0;overflow:hidden">' +
        kicon('landmark:duotone', 15) +
        '<span style="overflow:hidden;text-overflow:ellipsis">' + (en ? 'Jiang\'an & Panoff' : '江岸老街 · 巴公邸') + '</span>' +
      '</div>' +
      '<div style="display:flex;gap:6px;align-items:center;flex:none;flex-wrap:nowrap">' +
        '<div class="lang-seg" role="group" aria-label="双语切换">' +
          '<button type="button" class="' + (!en ? 'on' : '') + '" data-set-lang="zh">中文</button>' +
          '<button type="button" class="' + (en ? 'on' : '') + '" data-set-lang="en">EN</button>' +
        '</div>' +
        '<button type="button" class="seal sm" data-action="open-desk-drawer">' + kicon('phone:line', 12) + '<span>' + (en ? 'Desk' : '前台工单') + '</span></button>' +
      '</div>';
  }

  function toggleSidebarCollapsed() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(SB_KEY, state.sidebarCollapsed ? '1' : '0');
    renderSidebar();
    setTimeout(function () { if (leafletMap) leafletMap.invalidateSize(); }, 250);
  }

  function renderSidebar() {
    var sbEl = document.getElementById('sidebar');
    sbEl.setAttribute('data-collapsed', state.sidebarCollapsed ? 'true' : 'false');
    var isHeritage = state.mode === 'old_street';
    var en = state.lang === 'en';
    var sessions = state.sessions[state.mode] || [];
    var activeId = state.activeSessionId[state.mode];
    var bList = sortedBuildings();

    var listHtml = '';
    if (isHeritage) {
      listHtml = '<div class="og-sb-sec">' + (en ? '10 Heritage Landmarks' : '江岸十栋历史建筑') + '</div>' +
        bList.map(function (b, idx) {
          var ic = idx % 2 === 0 ? 'landmark:duotone' : 'building:duotone';
          return '<button type="button" class="og-sb-item ' + (b.id === state.selectedBuildingId && state.view === 'studio' ? 'on' : '') + '" data-building="' + esc(b.id) + '" title="' + esc(shortBuildingName(b)) + '">' +
            '<span class="sb-ic">' + kicon(ic, 16) + '</span>' +
            '<span class="lbl">' + esc(shortBuildingName(b)) + '</span>' +
            '<span class="yr-tag num">' + esc((b.year || '').slice(0, 4)) + '</span></button>';
        }).join('');
    } else {
      listHtml = '<div class="og-sb-sec">' + (en ? 'Hotel Panoff Concierge' : '巴公邸住客礼宾') + '</div>' +
        QUICK_GUIDE_PANOFF.map(function (g) {
          return '<button type="button" class="og-sb-item ' + (g.id === state.selectedTopicId && state.view === 'studio' ? 'on' : '') + '" data-topic="' + g.id + '" title="' + esc(en ? g.en : g.zh) + '">' +
            '<span class="sb-ic">' + kicon(g.icon, 16) + '</span>' +
            '<span class="lbl">' + esc(en ? g.en : g.zh) + '</span>' +
            '<span class="yr-tag num">' + esc(g.sub) + '</span></button>';
        }).join('');
    }

    var recentHtml = sessions.length
      ? ('<div class="og-sb-sec">' + (en ? 'Saved Dialogues' : '讲解对话记录') + '</div>' +
          sessions.slice(0, 4).map(function (s) {
            return '<button type="button" class="og-sb-item ' + (s.id === activeId && state.view === 'studio' ? 'on' : '') + '" data-session="' + esc(s.id) + '" title="' + esc(sanitizeUiText(s.title)) + '">' +
              '<span class="sb-ic">' + kicon('book-open:duotone', 16) + '</span>' +
              '<span class="lbl">' + esc(sanitizeUiText(s.title)) + '</span></button>';
          }).join(''))
      : '';

    sbEl.innerHTML =
      '<div class="og-sb-head">' +
        '<div class="og-sb-brand" title="' + (isHeritage ? '江岸老街讲解' : 'Hotel Panoff') + '">' +
          '<span class="sb-ic">' + kicon(isHeritage ? 'landmark:duotone' : 'home:duotone', 16) + '</span>' +
          '<span class="og-sb-brand-txt">' + (isHeritage ? (en ? 'Jiang\'an Guide' : '江岸老街讲解') : 'Hotel Panoff') + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="og-sb-body">' +
        '<button type="button" class="og-sb-item ' + (isHeritage && state.view === 'studio' ? 'on' : '') + '" data-set-mode="old_street" title="江岸老街实景导览">' +
          '<span class="sb-ic">' + kicon('map:duotone', 16) + '</span><span class="lbl">' + (en ? 'Old Street Guide' : '老街实景导览') + '</span><span class="cnt num">' + bList.length + '</span>' +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (!isHeritage && state.view === 'studio' ? 'on' : '') + '" data-set-mode="bagong_house" title="巴公房子双语礼宾">' +
          '<span class="sb-ic">' + kicon('home:duotone', 16) + '</span><span class="lbl">' + (en ? 'Panoff Concierge' : '巴公邸双语礼宾') + '</span>' +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (state.view === 'admin' && state.adminTab === 'tickets' ? 'on' : '') + '" data-open-admin="tickets" title="前台礼宾工单台账后台">' +
          '<span class="sb-ic">' + kicon('file-check:duotone', 16) + '</span><span class="lbl">' + (en ? 'Concierge Tickets' : '礼宾工单台账') + '</span><span class="cnt num">' + state.handoffs.length + '</span>' +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (state.view === 'admin' && state.adminTab === 'sources' ? 'on' : '') + '" data-open-admin="sources" title="27 条官方文献与史实出处库">' +
          '<span class="sb-ic">' + kicon('file-text:duotone', 16) + '</span><span class="lbl">' + (en ? 'Official Sources' : '官方文献出处库') + '</span><span class="cnt num">' + (state.sources.length || 27) + '</span>' +
        '</button>' +
        listHtml +
        recentHtml +
      '</div>' +
      '<div class="og-sb-bottom">' +
        '<button type="button" class="og-sb-item sb-collapse-row" data-action="toggle-sidebar" aria-expanded="' + (state.sidebarCollapsed ? 'false' : 'true') + '" aria-label="' + (state.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏') + '" title="' + (state.sidebarCollapsed ? '展开侧边栏 (⌘B)' : '收起侧边栏 (⌘B)') + '">' +
          '<span class="sb-ic">' + kicon('panel-left:line', 16) + '</span>' +
          '<span class="lbl">' + (state.sidebarCollapsed ? '展开侧栏' : '收起侧栏') + '</span>' +
          '<span class="yr-tag num">⌘B</span>' +
        '</button>' +
        '<div class="og-sb-foot">' +
          '<span class="sb-ic sb-avatar" title="24h 前台礼宾与史料核验">' + kicon('shield:duotone', 16) + '</span>' +
          '<div class="og-sb-foot-meta" style="min-width:0;flex:1">' +
            '<div style="font-size:12px;font-weight:600;color:var(--strong);white-space:nowrap">' + (en ? '100% Cited · Zero ID' : '100% 史实标出处') + '</div>' +
            '<div class="muted" style="font-size:11px;white-space:nowrap">' + (en ? 'Wikimedia CC Photos' : '证件号本地零留存') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function renderWelcomeAccordion() {
    var en = state.lang === 'en';
    var isHeritage = state.mode === 'old_street';
    if (!isHeritage) {
      return (
        '<div class="acc-welcome">' +
          '<div class="acc-head"><strong>' + (en ? 'Hotel Panoff Bilingual Concierge' : '巴公邸酒店双语礼宾向导') + '</strong><span>' + (en ? 'Instant ZH / EN' : '中英双语即时响应') + '</span></div>' +
          '<div class="acc-list">' +
            QUICK_GUIDE_PANOFF.map(function (g, idx) {
              var open = state.welcomeAccIdx === idx;
              return (
                '<div class="acc-item ' + (open ? 'open' : '') + '" data-acc-idx="' + idx + '">' +
                  '<button type="button" class="acc-trig" data-acc-toggle="' + idx + '">' +
                    '<span class="acc-trig-l">' + kicon(g.icon, 14) + '<strong>' + esc(en ? g.en : g.zh) + '</strong><span class="acc-yr num">' + esc(g.sub) + '</span></span>' +
                    kicon('chevron-down:line', 12) +
                  '</button>' +
                  '<div class="acc-panel"><div class="acc-panel-in">' +
                    '<div class="acc-acts">' +
                      '<button type="button" class="seal sm" data-acc-ask="' + esc(en ? g.q_en : g.q_zh) + '">' + kicon('sparkles:line', 12) + '<span>' + (en ? 'Ask Concierge' : '向晴晴提问') + '</span></button>' +
                      '<button type="button" class="ghost sm" data-action="open-desk-drawer">' + kicon('phone:line', 12) + '<span>' + (en ? 'Front Desk' : '转前台工单') + '</span></button>' +
                    '</div>' +
                  '</div></div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>'
      );
    }
    return (
      '<div class="acc-welcome">' +
        '<div class="acc-head"><strong>' + (en ? 'Jiang\'an Historic Street Guide' : '江岸老街代表建筑速览') + '</strong><span>' + (en ? 'Tap to inspect & ask' : '点开看实拍 · 一键听讲解') + '</span></div>' +
        '<div class="acc-list">' +
          WELCOME_ACCORDION_HERITAGE.map(function (item, idx) {
            var ph = photoOf(item.id);
            var open = state.welcomeAccIdx === idx;
            var title = en ? item.title_en : item.title_zh;
            var tag = en ? item.tag_en : item.tag_zh;
            var hook = en ? item.hook_en : item.hook_zh;
            var q = en ? item.q_en : item.q_zh;
            return (
              '<div class="acc-item ' + (open ? 'open' : '') + '" data-acc-idx="' + idx + '">' +
                '<button type="button" class="acc-trig" data-acc-toggle="' + idx + '" data-acc-bid="' + esc(item.id) + '">' +
                  '<span class="acc-trig-l">' +
                    '<img class="acc-thumb" src="' + ph.file + '" alt="" />' +
                    '<strong>' + esc(title) + '</strong>' +
                    '<span class="acc-tag">' + esc(tag) + '</span>' +
                  '</span>' +
                  '<span class="acc-trig-r"><span class="acc-yr num">' + esc(item.year) + '</span>' + kicon('chevron-down:line', 12) + '</span>' +
                '</button>' +
                '<div class="acc-panel"><div class="acc-panel-in">' +
                  '<div class="acc-photo">' +
                    '<img src="' + ph.file + '" alt="' + esc(title) + '" />' +
                    '<span class="acc-credit">' + esc(ph.author + ' · ' + ph.license) + '</span>' +
                  '</div>' +
                  '<p class="acc-hook">' + esc(hook) + '</p>' +
                  '<div class="acc-acts">' +
                    '<button type="button" class="seal sm" data-acc-ask="' + esc(q) + '" data-acc-bid="' + esc(item.id) + '">' + kicon('sparkles:line', 12) + '<span>' + (en ? 'Ask Guide' : '听晴晴讲解') + '</span></button>' +
                    '<button type="button" class="ghost sm" data-cite-jump="' + esc(item.id) + '" data-cite-idx="0">' + kicon('map-pin:duotone', 12) + '<span>' + (en ? 'Locate Citation' : '定位出处卡') + '</span></button>' +
                  '</div>' +
                '</div></div>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderTurnHtml(t, isHeritage) {
    var ansLang = detectLangOfText(t.answer || t.query);
    var citeCount = (t.citations || []).length;
    var statusLabel = t.loading
      ? (ansLang === 'en' ? 'Checking official archives…' : '正在核验官方文保档案…')
      : t.streaming
        ? (ansLang === 'en' ? 'Streaming response…' : '正在生成有据讲解…')
        : t.failed
          ? (ansLang === 'en' ? 'Service busy' : '服务暂忙')
          : (citeCount
            ? (ansLang === 'en' ? ('Verified · ' + citeCount + ' official sources') : ('已核验 ' + citeCount + ' 份官方史料出处'))
            : (ansLang === 'en' ? 'Archive check complete' : '已完成档案核验'));

    var traceHtml = (t.loading || t.streaming)
      ? '<div class="og-steps-pill"><span class="og-dots"><i></i><i></i><i></i></span><span>' + esc(statusLabel) + '</span></div>'
      : '<button type="button" class="og-steps-pill" data-toggle-trace="' + esc(t.id) + '"><i class="dot-ok"></i><span>' + esc(statusLabel) + '</span>' + kicon('chevron-down:line', 11) + '</button>' +
        (t.stepsOpen ? '<div class="og-trace">' + (t.steps || []).map(function (s) {
          return '<div class="og-trace-row"><i class="og-trace-dot"></i><div class="og-trace-body"><div class="og-trace-head"><span>' + esc(s.title) + '</span><span class="dim num">' + s.ms + 'ms</span></div><div class="og-trace-sub">' + esc(s.sub) + '</div></div></div>';
        }).join('') + '</div>' : '');

    var ph = photoOf(isHeritage ? t.entityId : 'bagong_side');
    var isSpeakingThis = String(state.speakingTurnId) === String(t.id);
    var speakBtnHtml =
      '<button type="button" class="ghost sm ' + (isSpeakingThis ? 'on' : '') + '" data-speak-turn="' + esc(t.id) + '">' +
        kicon('volume-2:line', 12) +
        '<span>' + (isSpeakingThis ? (ansLang === 'en' ? 'Stop' : '停止') : (ansLang === 'en' ? 'Speak' : '朗读')) + '</span>' +
      '</button>';

    var citesHtml = '<div class="og-sources-box">' +
      '<div class="og-sources-head"><span class="og-sources-lbl">' +
        (citeCount ? (ansLang === 'en' ? 'OFFICIAL SOURCES' : '官方史料出处') : (ansLang === 'en' ? 'AUDIO GUIDE' : '语音导览')) +
      '</span>' + speakBtnHtml + '</div>' +
      (citeCount
        ? '<div class="og-cite-bar">' + (t.citations || []).slice(0, 3).map(function (c, idx) {
            return '<button type="button" class="og-cite-chip" data-cite-jump="' + esc(c.entity_id || t.entityId || state.selectedBuildingId) + '" data-cite-title="' + esc(sanitizeUiText(c.title || '')) + '" data-cite-idx="' + idx + '" title="点击平滑定位到对应史实出处卡">' + kicon('file-text:duotone', 12) + '<span>' + esc(sanitizeUiText(c.title)) + '</span></button>';
          }).join('') + '</div>'
        : '') +
    '</div>';

    var bodyHtml = t.loading ? '' : (
      '<div class="og-answer">' +
        (t.failed
          ? '<div class="og-refusal" style="border-color:var(--warn);color:var(--warn);display:flex;align-items:center;justify-content:space-between;gap:8px"><span>' + esc(t.answer) + '</span><button type="button" class="seal sm warn-seal" data-retry-q="' + esc(t.query) + '">' + kicon('refresh:line', 12) + '<span>重试</span></button></div>'
          : (t.refusal || t.privacyBlocked
            ? '<div class="og-refusal" data-turn-ans="' + esc(t.id) + '">' + formatAnswerHtml(t.answer, t.streaming, t.id) + '</div>'
            : '<div data-turn-ans="' + esc(t.id) + '">' + formatAnswerHtml(t.answer, t.streaming, t.id) + '</div>')) +
        (!t.failed && !t.streaming ? citesHtml : '') +
        (!t.failed && !t.streaming && !t.refusal && !t.privacyBlocked ? '<div class="og-inline-card"><img src="' + ph.file + '" alt="" /><span class="og-inline-cap">' + esc(ph.author + ' · ' + ph.license) + '</span></div>' : '') +
        (!t.failed && (t.handoffSuggested || !isHeritage) ? '<div><button type="button" class="seal sm" data-action="open-desk-drawer">' + kicon('phone:line', 12) + '<span>' + (ansLang === 'en' ? 'Transfer to 24h Front Desk' : '一键转一楼前台工单') + '</span></button></div>' : '') +
      '</div>'
    );

    return '<div class="og-turn" data-turn-id="' + esc(t.id) + '"><div class="og-user">' + esc(sanitizeUiText(t.query)) + '</div>' + traceHtml + bodyHtml + '</div>';
  }

  function renderStream() {
    var pane = document.getElementById('streamPane');
    if (state.view === 'admin') { pane.classList.add('hidden'); return; }
    pane.classList.remove('hidden');

    var isHeritage = state.mode === 'old_street';
    var en = state.lang === 'en';
    var turns = getActiveTurns();
    var hostAvatar = state.busy
      ? '<video src="static/assets/mascot/thinking.webm" autoplay loop muted playsinline></video>'
      : '<img src="static/assets/mascot/idle.png" alt="晴晴" />';

    var turnsHtml = turns.length
      ? turns.map(function (t) { return renderTurnHtml(t, isHeritage); }).join('')
      : renderWelcomeAccordion();

    var curInput = document.getElementById('chatInput');
    var draftVal = curInput ? curInput.value : state.composerDraft;

    pane.innerHTML =
      '<header class="og-stream-top">' +
        '<strong style="font-size:13px;color:var(--strong)">' + (isHeritage ? (en ? 'Bilingual Heritage Guide' : '老街史实双语问答') : (en ? 'Hotel Panoff Concierge' : '巴公邸住客双语礼宾')) + '</strong>' +
        '<button type="button" class="ghost sm" data-action="new-chat" title="' + (en ? 'Start a fresh conversation' : '开启新对话') + '">' + kicon('sparkles:line', 12) + '<span>' + (en ? 'New' : '新对话') + '</span></button>' +
      '</header>' +
      '<div class="og-messages" id="msgScroll">' +
        '<div class="og-host-banner">' +
          '<div class="og-host-av">' + hostAvatar + '</div>' +
          '<div style="min-width:0;flex:1">' +
            '<div class="og-host-title"><i class="' + (state.busy ? 'dot-busy' : 'dot-ok') + '"></i><span>' + (state.busy ? (en ? 'Qingqing · Checking archives…' : '晴晴 · 正在核验官方档案…') : (en ? 'Qingqing · Heritage & Panoff' : '晴晴 · 江岸老街与巴公邸礼宾')) + '</span></div>' +
            '<div class="og-host-sub">' + (en ? 'Every fact cited · Unverified claims refused' : '每条史实标官方出处 · 未收录事项克制拒答') + '</div>' +
          '</div>' +
        '</div>' +
        turnsHtml +
      '</div>' +
      '<div class="og-dock">' +
        renderQuickChipsHtml() +
        '<div id="privacyGuardSlot">' + renderPrivacyBarHtml() + '</div>' +
        '<div class="og-composer">' +
          '<textarea id="chatInput" class="og-input" rows="2" placeholder="' + (en ? 'Ask in English or 中文 about any building, metro route, or hotel service…' : '用中文或 English 提问建筑历史、地铁步行或巴公邸礼宾服务…') + '">' + esc(draftVal) + '</textarea>' +
          '<div class="og-comp-foot">' +
            '<div class="og-comp-tools">' +
              '<button type="button" class="og-tool-pill" data-action="open-desk-drawer" title="一键打开一楼 24h 前台礼宾工单抽屉">' + kicon('phone:line', 12) + '<span>' + (en ? 'Front Desk' : '转前台工单') + '</span></button>' +
              '<button type="button" class="og-tool-pill" data-action="speak-current-building" title="语音朗读当前选中建筑简介">' + kicon('volume-2:line', 12) + '<span>' + (en ? 'Audio Guide' : '语音讲解') + '</span></button>' +
            '</div>' +
            '<button type="button" class="og-send-btn" id="sendBtn" aria-label="发送提问" title="发送提问"' + (state.busy ? ' disabled' : '') + '>' + kicon('send:line', 13) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var sc = document.getElementById('msgScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function renderShowcaseCardInner(b) {
    var en = state.lang === 'en';
    var ph = photoOf(b.id);
    var facts = (b.facts && b.facts.length)
      ? b.facts.slice(0, 3)
      : DEFAULT_BUILDINGS[0].facts;
    var stationCode = 'NO.' + String(b.walk_order || 1).padStart(2, '0');
    var displayName = en && b.name_en ? b.name_en : b.name_zh;
    var displayAddr = en && b.address_en ? b.address_en : (b.address_zh || '武汉市江岸区历史文化街区');
    var displayProt = en && b.protection_en
      ? b.protection_en.split('/')[0].trim()
      : ((b.protection_zh || '优秀历史建筑').split('/')[0].trim());

    return (
      '<div class="og-hero">' +
        '<img src="' + ph.file + '" alt="' + esc(displayName) + '" />' +
        '<div class="og-hero-scrim">' +
          '<div style="min-width:0">' +
            '<div style="font-size:15px;font-weight:700;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(shortBuildingName(b)) + '</div>' +
            '<a href="' + esc(ph.source_page) + '" target="_blank" rel="noopener" style="font-size:11px;color:#FFFFFF;opacity:0.92;text-decoration:none">' +
              'Wikimedia CC · ' + esc(ph.author + ' (' + ph.license + ')') +
            '</a>' +
          '</div>' +
          '<span class="pill-tag num" style="background:rgba(255,255,255,0.92);border:0;font-weight:700;color:var(--brand-ink)">' + esc(stationCode) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="showcase-body">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
          '<span class="og-sb-pill">' + esc(displayProt) + '</span>' +
          '<div style="display:flex;gap:5px;flex:none">' +
            '<button type="button" class="ghost sm" data-action="speak-current-building" title="朗读当前建筑史实">' + kicon('volume-2:line', 12) + '<span>' + (en ? 'Listen' : '朗读') + '</span></button>' +
            '<button type="button" class="seal sm" data-ask-building="' + esc(b.id) + '">' + kicon('sparkles:line', 12) + '<span>' + (en ? 'Ask Guide' : '深度讲解') + '</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="muted" style="font-size:11.5px;line-height:1.4">' + kicon('map-pin:duotone', 12) + ' ' + esc(displayAddr) + '</div>' +
        '<div class="hspec-grid">' +
          '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Built' : '建成年代') + '</div><div class="hspec-v num">' + esc(b.year || '1910') + '</div></div>' +
          '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Walk Stop' : '漫步站点') + '</div><div class="hspec-v num">' + esc(stationCode + ' / ' + (state.buildings.length || 10)) + '</div></div>' +
          '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Original Use' : '历史原貌') + '</div><div class="hspec-v">' + esc(b.original_use_zh || '近代历史风貌建筑') + '</div></div>' +
          '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Current Status' : '活化现状') + '</div><div class="hspec-v">' + esc(b.current_use_zh || '保护修缮开放地标') + '</div></div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">' +
          '<strong style="font-size:12px;color:var(--strong)">' + (en ? 'Verified Historical Facts & Citations' : '核验史实出处卡') + '</strong>' +
          '<div style="display:flex;align-items:center;gap:4px;flex:none">' +
            facts.map(function (_f, fi) {
              return '<button type="button" class="og-cite-chip num" style="height:22px;padding:0 6px" data-cite-jump="' + esc(b.id) + '" data-cite-idx="' + fi + '" title="定位高亮第 ' + (fi + 1) + ' 条出处">[' + (fi + 1) + ']</button>';
            }).join('') +
            '<button type="button" class="ghost sm" style="height:22px;padding:0 7px;font-size:11px" data-tab="sources">' + (en ? 'All' : '全部出处') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="hfact-list">' +
          facts.map(function (f, fi) {
            return '<div class="hfact-item" data-fact-card="' + fi + '" data-fact-title="' + esc(sanitizeUiText(f.source_title || '')) + '">' +
              '<div>' + esc(sanitizeUiText(f.text)) + '</div>' +
              '<a class="hfact-src" href="' + esc(f.source_url || 'https://wlt.hubei.gov.cn/') + '" target="_blank" rel="noopener">' +
                kicon('file-text:duotone', 11) +
                '<span>' + esc(sanitizeUiText(f.source_title || '武汉市历史建筑保护名录')) + '</span>' +
              '</a>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderSwipeStripHtml() {
    var bList = sortedBuildings();
    return bList.map(function (x) {
      var ph = photoOf(x.id);
      var on = x.id === state.selectedBuildingId;
      var code = 'NO.' + String(x.walk_order || 1).padStart(2, '0');
      return (
        '<article class="kems-card ' + (on ? 'on' : '') + '" tabindex="0" data-building="' + esc(x.id) + '" title="' + esc(shortBuildingName(x)) + '">' +
          '<img src="' + ph.file + '" alt="' + esc(shortBuildingName(x)) + '" />' +
          '<div class="kems-meta">' +
            '<span class="kems-title">' + esc(shortBuildingName(x)) + '</span>' +
            '<span class="kems-sub num">' + esc((x.year || '').slice(0, 4) + ' · ' + code) + '</span>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function updateShowcaseInPlace() {
    var strip = document.getElementById('kemsSwipeStrip');
    if (strip) strip.innerHTML = renderSwipeStripHtml();
    var card = document.getElementById('selectedShowcaseCard');
    if (card) card.innerHTML = renderShowcaseCardInner(currentBuilding());
  }

  function initLeafletMap() {
    var el = document.getElementById('heritageMap');
    if (!el || typeof window.L === 'undefined') return;
    if (leafletMap) {
      try { leafletMap.remove(); } catch (_) {}
      leafletMap = null;
      leafletMarkers = {};
    }
    var cur = currentBuilding();
    leafletMap = window.L.map(el, {
      center: [cur.lat || 30.5882, cur.lng || 114.2950],
      zoom: 16,
      minZoom: 14,
      maxZoom: 17,
      zoomControl: false,
      attributionControl: false,
    });
    window.L.control.zoom({ position: 'bottomright' }).addTo(leafletMap);

    var tileLayer = window.L.tileLayer('static/assets/tiles/{z}/{x}/{y}.png?v=osm1', {
      minZoom: 14,
      maxZoom: 17,
      maxNativeZoom: 17,
      errorTileUrl: '',
    });
    tileLayer.on('tileerror', function (ev) {
      if (ev.tile && !ev.tile.dataset.retried) {
        ev.tile.dataset.retried = '1';
        var c = ev.coords;
        ev.tile.src = 'https://tile.openstreetmap.org/' + c.z + '/' + c.x + '/' + c.y + '.png';
      }
    });
    tileLayer.addTo(leafletMap);

    var sorted = sortedBuildings();
    var routePts = sorted
      .filter(function (b) { return typeof b.lat === 'number' && typeof b.lng === 'number'; })
      .map(function (b) { return [b.lat, b.lng]; });
    if (routePts.length > 1) {
      window.L.polyline(routePts, {
        color: '#1F5F5B',
        weight: 2.5,
        opacity: 0.58,
        dashArray: '6 6',
      }).addTo(leafletMap);
    }

    sorted.forEach(function (b) {
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number') return;
      var ph = photoOf(b.id);
      var icon = window.L.divIcon({
        className: 'hpin-wrap',
        html: '<div class="hpin ' + (b.id === state.selectedBuildingId ? 'active' : '') + '" data-pin-id="' + esc(b.id) + '">' +
          '<img class="hpin-img" src="' + ph.file + '" alt="" />' +
          '<span class="hpin-idx">' + String(b.walk_order || 1).padStart(2, '0') + '</span>' +
          '<span class="hpin-lbl">' + esc(shortBuildingName(b).slice(0, 7)) + '</span></div>',
        iconSize: [0, 0],
      });
      var marker = window.L.marker([b.lat, b.lng], { icon: icon }).addTo(leafletMap);
      marker.on('click', function () {
        selectBuilding(b.id, true);
      });
      leafletMarkers[b.id] = marker;
    });

    setTimeout(function () {
      if (leafletMap) leafletMap.invalidateSize();
    }, 80);
  }

  function syncMapMarkers() {
    Object.keys(leafletMarkers).forEach(function (bid) {
      var m = leafletMarkers[bid];
      var el = m && m.getElement ? m.getElement() : null;
      if (!el) return;
      var pin = el.querySelector('.hpin');
      if (pin) pin.classList.toggle('active', bid === state.selectedBuildingId);
    });
  }

  function fitAllMarkers() {
    if (!leafletMap) return;
    var pts = sortedBuildings()
      .filter(function (b) { return typeof b.lat === 'number' && typeof b.lng === 'number'; })
      .map(function (b) { return [b.lat, b.lng]; });
    if (pts.length) leafletMap.fitBounds(pts, { padding: [36, 36] });
  }

  function renderViewer() {
    var pane = document.getElementById('viewerPane');
    if (state.view === 'admin') { pane.classList.add('hidden'); return; }
    pane.classList.remove('hidden');

    var en = state.lang === 'en';
    var b = currentBuilding();
    var srcList = state.sources.filter(function (s) { return !s.corpus_id || s.corpus_id === 'old_street'; });

    var headerHtml =
      '<header class="og-vt">' +
        '<div class="og-vt-tabs" role="tablist" aria-label="老街与礼宾主视图">' +
          '<button type="button" role="tab" aria-selected="' + (state.tab === 'map') + '" class="og-vt-tab ' + (state.tab === 'map' ? 'on' : '') + '" data-tab="map">' + kicon('landmark:duotone', 13) + '<span>' + (en ? 'Photo & Street Map' : '实景出处与地图') + '</span></button>' +
          '<button type="button" role="tab" aria-selected="' + (state.tab === 'detail') + '" class="og-vt-tab ' + (state.tab === 'detail' ? 'on' : '') + '" data-tab="detail">' + kicon('book-open:duotone', 13) + '<span>' + (en ? 'Full Archive' : '建筑深度档案') + '</span></button>' +
          '<button type="button" role="tab" aria-selected="' + (state.tab === 'sources') + '" class="og-vt-tab ' + (state.tab === 'sources' ? 'on' : '') + '" data-tab="sources">' + kicon('file-text:duotone', 13) + '<span>' + (en ? 'Citations' : '官方出处表') + '</span><span class="num muted">' + (srcList.length || 10) + '</span></button>' +
        '</div>' +
        '<div class="og-vt-right">' +
          '<div class="lang-seg" role="group" aria-label="双语切换">' +
            '<button type="button" class="' + (!en ? 'on' : '') + '" data-set-lang="zh">中文</button>' +
            '<button type="button" class="' + (en ? 'on' : '') + '" data-set-lang="en">EN</button>' +
          '</div>' +
          '<a class="ghost sm" href="/api/sources?corpus=old_street&format=csv" download title="导出官方史料出处 CSV">' + kicon('download:line', 12) + '<span>' + (en ? 'CSV' : '导出出处') + '</span></a>' +
          '<button type="button" class="seal sm" data-action="open-desk-drawer" title="一键打开巴公邸一楼 24h 前台工单抽屉">' + kicon('phone:line', 12) + '<span>' + (en ? 'Front Desk' : '转前台工单') + '</span></button>' +
        '</div>' +
      '</header>' +
      '<div class="kems-swipe-strip" id="kemsSwipeStrip" aria-label="江岸十栋历史建筑实拍横滑选择条">' +
        renderSwipeStripHtml() +
      '</div>';

    if (leafletMap && state.tab !== 'map') {
      try { leafletMap.remove(); } catch (_) {}
      leafletMap = null;
      leafletMarkers = {};
    }

    var bodyHtml = '';
    if (state.tab === 'map') {
      bodyHtml =
        '<div class="showcase-split">' +
          '<div class="showcase-card" id="selectedShowcaseCard">' +
            renderShowcaseCardInner(b) +
          '</div>' +
          '<div class="hmap-stage">' +
            '<div id="heritageMap" class="hmap-canvas"></div>' +
            '<div class="hmap-top-bar">' +
              '<div class="hmap-chip">' + kicon('compass:duotone', 13) + '<strong>' + (en ? '10 Verified Heritage Sites' : '江岸老街 10 栋实拍核验路线') + '</strong></div>' +
              '<button type="button" class="hmap-chip" data-action="fit-map" title="缩放全览全部 10 栋历史建筑">' + kicon('map:duotone', 13) + '<span>' + (en ? 'Fit All 10' : '全览 10 栋') + '</span></button>' +
            '</div>' +
            '<div class="hmap-attr">' + esc(state.mapAttribution) + '</div>' +
          '</div>' +
        '</div>';
    } else if (state.tab === 'detail') {
      var ph = photoOf(b.id);
      var facts = b.facts || DEFAULT_BUILDINGS[0].facts;
      bodyHtml =
        '<div class="showcase-card">' +
          '<div class="og-hero" style="height:224px">' +
            '<img src="' + ph.file + '" alt="' + esc(b.name_zh) + '" />' +
            '<div class="og-hero-scrim">' +
              '<div><div style="font-size:16px;font-weight:700">' + esc(en && b.name_en ? b.name_en : b.name_zh) + '</div>' +
              '<a href="' + esc(ph.source_page) + '" target="_blank" rel="noopener" style="font-size:11px;color:#FFFFFF;opacity:0.92;text-decoration:none">Wikimedia Commons · ' + esc(ph.author + ' · ' + ph.license) + '</a></div>' +
              '<button type="button" class="seal sm" style="background:#FFFFFF" data-ask-building="' + esc(b.id) + '">' + kicon('sparkles:line', 12) + '<span>' + (en ? 'Ask Guide' : '向晴晴提问') + '</span></button>' +
            '</div>' +
          '</div>' +
          '<div class="showcase-body">' +
            '<div class="hspec-grid">' +
              '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Built Year' : '建造年代') + '</div><div class="hspec-v num">' + esc(b.year) + '</div></div>' +
              '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Protection Level' : '文物保护级别') + '</div><div class="hspec-v">' + esc(en && b.protection_en ? b.protection_en : b.protection_zh) + '</div></div>' +
              '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Original Function' : '历史原用途') + '</div><div class="hspec-v">' + esc(b.original_use_zh || '近代历史建筑') + '</div></div>' +
              '<div class="hspec-cell"><div class="hspec-k">' + (en ? 'Current Function' : '当前活化状态') + '</div><div class="hspec-v">' + esc(b.current_use_zh || '历史风貌保护地标') + '</div></div>' +
            '</div>' +
            '<div class="hfact-list">' +
              facts.map(function (f, i) {
                return '<div class="hfact-item" data-fact-card="' + i + '" data-fact-title="' + esc(sanitizeUiText(f.source_title || '')) + '"><div><strong class="num" style="color:var(--brand-ink);margin-right:6px">F' + (i + 1) + '</strong>' + esc(sanitizeUiText(f.text)) + '</div>' +
                  '<a class="hfact-src" href="' + esc(f.source_url || 'https://wlt.hubei.gov.cn/') + '" target="_blank" rel="noopener">' + kicon('file-text:duotone', 11) + '<span>' + esc(sanitizeUiText(f.source_title + (f.source_org ? ' · ' + f.source_org : ''))) + '</span></a></div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>';
    } else {
      var sortedViewerSrc = stableSortRows(srcList, state.viewerSourceSort, SOURCE_COMPARATORS);
      bodyHtml =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
          '<strong style="font-size:13.5px;color:var(--strong)">' + (en ? 'Official Historical Sources Registry' : '江岸老街十栋历史建筑官方史料出处清单') + '</strong>' +
          '<div style="display:flex;gap:6px">' +
            '<a class="ghost sm" href="/api/sources?corpus=old_street&format=md" download>' + kicon('download:line', 12) + '<span>Markdown</span></a>' +
            '<a class="seal sm" href="/api/sources?corpus=old_street&format=csv" download>' + kicon('download:line', 12) + '<span>CSV</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' +
          renderSortTh('viewerSources', 'entity', en ? 'Entity' : '关联建筑', state.viewerSourceSort) +
          renderSortTh('viewerSources', 'title', en ? 'Archive Document' : '官方文献名称', state.viewerSourceSort) +
          renderSortTh('viewerSources', 'org', en ? 'Authority' : '发布机构', state.viewerSourceSort) +
          renderSortTh('viewerSources', 'ref', en ? 'Reference' : '档案索引', state.viewerSourceSort) +
        '</tr></thead><tbody>' +
        (sortedViewerSrc.length ? sortedViewerSrc.map(function (r) {
          var meta = resolveSourceEntityMeta(r);
          return '<tr><td style="font-weight:600">' + esc(meta.label) + '</td><td>' + esc(sanitizeUiText(r.title)) + '</td><td class="muted">' + esc(sanitizeUiText(r.org)) + '</td><td class="muted">' + esc(sanitizeUiText(r.ref)) + '</td></tr>';
        }).join('') : '<tr><td colspan="4" class="muted" style="text-align:center;padding:18px">加载中…</td></tr>') +
        '</tbody></table></div>';
    }

    pane.innerHTML = headerHtml + '<div class="og-vp">' + bodyHtml + '</div>';
    if (state.tab === 'map') {
      initLeafletMap();
    }
  }

  function renderAdmin() {
    var pane = document.getElementById('adminPane');
    if (state.view !== 'admin') {
      pane.classList.add('hidden');
      syncUrlState();
      return;
    }
    pane.classList.remove('hidden');

    var activeEl = document.activeElement;
    var activeId = activeEl && pane.contains(activeEl) ? activeEl.id : '';
    var selStart = activeId && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
    var selEnd = activeId && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

    var bList = sortedBuildings();
    var allTickets = state.handoffs;
    var pendingCnt = allTickets.filter(function (h) { return h.status !== 'resolved'; }).length;
    var resolvedCnt = allTickets.length - pendingCnt;
    var totalSourcesCnt = state.sources.length || 27;

    var subViewHtml = '';
    if (state.adminTab === 'tickets') {
      var filteredTickets = getFilteredTickets();
      var tktTotalPages = Math.max(1, Math.ceil(filteredTickets.length / TICKET_PAGE_SIZE));
      if (state.ticketPage > tktTotalPages) state.ticketPage = tktTotalPages;
      if (state.ticketPage < 1) state.ticketPage = 1;
      var tktStart = (state.ticketPage - 1) * TICKET_PAGE_SIZE;
      var pageTickets = filteredTickets.slice(tktStart, tktStart + TICKET_PAGE_SIZE);

      subViewHtml =
        '<div class="adm-chart-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
            '<strong style="font-size:12.5px;color:var(--strong)">十栋历史建筑官方史实条目分布</strong>' +
            '<span class="muted num" style="font-size:11px">1896–1938 近代风貌建筑群</span>' +
          '</div>' +
          '<div class="adm-bars">' +
            bList.slice(0, 10).map(function (b) {
              var cnt = (b.facts && b.facts.length) || 3;
              var pct = Math.min(100, 22 + cnt * 16);
              return '<div class="adm-bar-col"><span class="num" style="font-size:11px;font-weight:600;color:var(--brand)">' + cnt + '</span><div class="adm-bar" style="height:' + pct + '%"></div><span class="adm-bar-lbl">' + esc(shortBuildingName(b).slice(0, 4)) + '</span></div>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="adm-toolbar">' +
          '<div class="adm-seg-group" role="group" aria-label="工单状态筛选">' +
            '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'all' ? 'on' : '') + '" data-tkt-status="all"><span>全部</span><span class="adm-seg-cnt">' + allTickets.length + '</span></button>' +
            '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'pending' ? 'on' : '') + '" data-tkt-status="pending"><span>待受理</span><span class="adm-seg-cnt">' + pendingCnt + '</span></button>' +
            '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'resolved' ? 'on' : '') + '" data-tkt-status="resolved"><span>已办结</span><span class="adm-seg-cnt">' + resolvedCnt + '</span></button>' +
          '</div>' +
          '<input id="adminTicketSearchIn" class="field-in" style="width:228px" value="' + esc(state.ticketSearch) + '" placeholder="搜索工单号、住客称呼、房号或事项…" aria-label="搜索礼宾工单"/>' +
          '<button type="button" class="ghost sm" style="margin-left:auto" data-action="open-desk-drawer">' + kicon('phone:line', 12) + '<span>新建礼宾工单</span></button>' +
        '</div>' +
        '<div class="adm-table-wrap">' +
          '<table class="adm-table">' +
            '<thead><tr>' +
              renderSortTh('tickets', 'ticket_code', '工单编号', state.ticketSort) +
              renderSortTh('tickets', 'guest', '住客 / 房号', state.ticketSort) +
              renderSortTh('tickets', 'category', '礼宾事项', state.ticketSort) +
              renderSortTh('tickets', 'note', '需求备注', state.ticketSort) +
              renderSortTh('tickets', 'created_at', '提交时间', state.ticketSort) +
              renderSortTh('tickets', 'status', '状态', state.ticketSort) +
              renderSortTh('tickets', 'action', '操作', state.ticketSort) +
            '</tr></thead>' +
            '<tbody>' +
              (pageTickets.length ? pageTickets.map(function (h) {
                var isResolved = h.status === 'resolved';
                return '<tr>' +
                  '<td class="num" style="font-weight:600">' + esc(h.ticket_code) + '</td>' +
                  '<td style="font-weight:600">' + esc(sanitizeUiText(h.guest_label + ' · ' + h.room_number)) + '</td>' +
                  '<td>' + esc(sanitizeUiText(h.category)) + '</td>' +
                  '<td class="muted wrap-cell">' + esc(sanitizeUiText(h.note || '—')) + '</td>' +
                  '<td class="muted num">' + esc(formatTicketTime(h.created_at)) + '</td>' +
                  '<td><span class="pill-tag ' + (isResolved ? 'ok' : '') + '">' + (isResolved ? '已办结' : '待受理') + '</span></td>' +
                  '<td>' +
                    (!isResolved
                      ? '<button type="button" class="seal sm" data-patch-id="' + h.id + '" data-patch-st="resolved">' + kicon('check:line', 11) + '<span>办结</span></button>'
                      : '<span class="dim">已完成</span>') +
                  '</td>' +
                '</tr>';
              }).join('') : '<tr><td colspan="7" class="muted" style="text-align:center;padding:18px">当前筛选条件下暂无礼宾工单</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
        renderAdminPagerHtml(state.ticketPage, tktTotalPages, filteredTickets.length, '单', 'data-tkt-page');
    } else {
      var entityCounts = {};
      var entityOrder = [];
      state.sources.forEach(function (r) {
        var meta = resolveSourceEntityMeta(r);
        if (!entityCounts[meta.key]) {
          entityCounts[meta.key] = { count: 0, label: meta.key === 'panoff_concierge' ? '巴公房子 · 巴公邸礼宾专题' : meta.label };
          entityOrder.push(meta.key);
        }
        entityCounts[meta.key].count += 1;
      });
      var entityOpts = [{ value: 'all', label: '全部建筑与主题 (' + state.sources.length + ')' }].concat(
        entityOrder.map(function (k) {
          return { value: k, label: entityCounts[k].label + ' (' + entityCounts[k].count + ')' };
        })
      );
      var curEntityLabel = state.sourceEntity === 'all'
        ? ('全部建筑与主题 (' + state.sources.length + ')')
        : ((entityCounts[state.sourceEntity] && entityCounts[state.sourceEntity].label) || state.sourceEntity);

      var filteredSources = getFilteredSources();
      var srcTotalPages = Math.max(1, Math.ceil(filteredSources.length / SOURCE_PAGE_SIZE));
      if (state.sourcePage > srcTotalPages) state.sourcePage = srcTotalPages;
      if (state.sourcePage < 1) state.sourcePage = 1;
      var srcStart = (state.sourcePage - 1) * SOURCE_PAGE_SIZE;
      var pageSources = filteredSources.slice(srcStart, srcStart + SOURCE_PAGE_SIZE);

      subViewHtml =
        '<div class="adm-toolbar">' +
          cselHtml('srcEntity', curEntityLabel, entityOpts, state.sourceEntity, '') +
          '<input id="adminSourceSearchIn" class="field-in" style="width:256px" value="' + esc(state.sourceSearch) + '" placeholder="检索文献、发布机构或建筑（如：巴公）…" aria-label="检索官方文献出处库"/>' +
          (state.sourceSearch || state.sourceEntity !== 'all'
            ? '<button type="button" class="ghost sm" data-action="reset-source-filter">' + kicon('x:line', 11) + '<span>清除筛选</span></button>'
            : '') +
          '<div style="margin-left:auto;display:flex;align-items:center;gap:6px">' +
            '<a class="ghost sm" href="/api/sources?format=md" download>' + kicon('download:line', 12) + '<span>导出 MD</span></a>' +
            '<a class="seal sm" id="exportSourcesCsvBtn" href="/api/sources?format=csv" download>' + kicon('download:line', 12) + '<span>导出出处 CSV</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="adm-table-wrap">' +
          '<table class="adm-table">' +
            '<thead><tr>' +
              renderSortTh('sources', 'seq', '序号', state.sourceSort) +
              renderSortTh('sources', 'entity', '关联建筑 / 主题', state.sourceSort) +
              renderSortTh('sources', 'title', '官方文献与史实档案出处', state.sourceSort) +
              renderSortTh('sources', 'org', '权威发布机构', state.sourceSort) +
              renderSortTh('sources', 'ref', '参考索引与年份', state.sourceSort) +
              renderSortTh('sources', 'verified', '核验级别', state.sourceSort) +
            '</tr></thead>' +
            '<tbody>' +
              (pageSources.length ? pageSources.map(function (r, idx) {
                var meta = resolveSourceEntityMeta(r);
                var tier = deriveSourceTier(r);
                var seq = r._seqCode || ('SRC-' + String(srcStart + idx + 1).padStart(2, '0'));
                return '<tr>' +
                  '<td class="num muted">' + esc(seq) + '</td>' +
                  '<td style="font-weight:600">' + esc(meta.label) + '</td>' +
                  '<td class="wrap-cell" style="font-weight:600;color:var(--strong)">' + esc(sanitizeUiText(r.title)) + '</td>' +
                  '<td class="muted">' + esc(sanitizeUiText(r.org)) + '</td>' +
                  '<td class="muted">' + esc(sanitizeUiText(r.ref)) + '</td>' +
                  '<td><span class="pill-tag ok">' + esc(tier.label) + '</span></td>' +
                '</tr>';
              }).join('') : '<tr><td colspan="6" class="muted" style="text-align:center;padding:18px">当前筛选条件下暂无匹配文献出处</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
        renderAdminPagerHtml(state.sourcePage, srcTotalPages, filteredSources.length, '条', 'data-src-page');
    }

    pane.innerHTML =
      '<div class="adm-sheet">' +
        '<header class="adm-top">' +
          '<div style="display:flex;align-items:center;gap:10px;min-width:0">' +
            '<strong style="font-size:14px;color:var(--strong)">江岸老街史实核验与巴公邸礼宾管理台</strong>' +
            '<div class="adm-subtabs" role="tablist" aria-label="后台管理子页">' +
              '<button type="button" role="tab" aria-selected="' + (state.adminTab === 'tickets') + '" class="adm-subtab ' + (state.adminTab === 'tickets' ? 'on' : '') + '" data-admin-tab="tickets">' +
                kicon('file-check:duotone', 13) +
                '<span>前台礼宾工单台账</span>' +
                '<span class="num muted">' + allTickets.length + '</span>' +
              '</button>' +
              '<button type="button" role="tab" aria-selected="' + (state.adminTab === 'sources') + '" class="adm-subtab ' + (state.adminTab === 'sources' ? 'on' : '') + '" data-admin-tab="sources">' +
                kicon('file-text:duotone', 13) +
                '<span>官方文献出处库</span>' +
                '<span class="num muted">' + totalSourcesCnt + '</span>' +
              '</button>' +
            '</div>' +
            '<span class="pill-tag ok">证件零留存</span>' +
          '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;flex:none">' +
            '<a class="ghost sm" href="/api/sources?format=csv" download>' + kicon('download:line', 12) + '<span>全量出处 CSV</span></a>' +
            '<button type="button" class="ghost sm" data-action="toggle-view">' + kicon('map:duotone', 12) + '<span>返回实景导览</span></button>' +
          '</div>' +
        '</header>' +
        '<div class="adm-body">' +
          '<div class="adm-kpis">' +
            '<div class="adm-kpi"><div class="muted" style="font-size:11.5px">核验老建筑</div><div style="display:flex;align-items:baseline;margin-top:4px"><span class="adm-kpi-v num">' + bList.length + '</span><span class="adm-kpi-u">栋实拍</span></div></div>' +
            '<button type="button" class="adm-kpi is-clickable ' + (state.adminTab === 'sources' ? 'is-active' : '') + '" data-admin-tab="sources" title="点击查看 27 条官方文献出处分页库"><div class="muted" style="font-size:11.5px">官方文献出处</div><div style="display:flex;align-items:baseline;margin-top:4px"><span class="adm-kpi-v num">' + totalSourcesCnt + '</span><span class="adm-kpi-u">条权威档案</span></div></button>' +
            '<button type="button" class="adm-kpi is-clickable ' + (state.adminTab === 'tickets' ? 'is-active' : '') + '" data-admin-tab="tickets" title="点击查看前台礼宾工单分页台账"><div class="muted" style="font-size:11.5px">前台礼宾工单</div><div style="display:flex;align-items:baseline;margin-top:4px"><span class="adm-kpi-v num">' + allTickets.length + '</span><span class="adm-kpi-u">单（待办 ' + pendingCnt + '）</span></div></button>' +
            '<div class="adm-kpi"><div class="muted" style="font-size:11.5px">证件隐私拦截</div><div style="display:flex;align-items:baseline;margin-top:4px"><span class="adm-kpi-v num">100%</span><span class="adm-kpi-u">本地阻断</span></div></div>' +
          '</div>' +
          subViewHtml +
        '</div>' +
      '</div>';

    syncUrlState();

    if (activeId) {
      var nextInput = document.getElementById(activeId);
      if (nextInput && typeof nextInput.focus === 'function') {
        nextInput.focus();
        if (selStart !== null && typeof nextInput.setSelectionRange === 'function') {
          try { nextInput.setSelectionRange(selStart, selEnd); } catch (_) {}
        }
      }
    }
  }

  function initSplitResizer() {
    var handle = document.getElementById('splitHandle');
    if (!handle || handle._bound) return;
    handle._bound = true;
    handle.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      var startX = e.clientX;
      var startW = state.streamWidth;
      handle.classList.add('dragging');
      document.body.classList.add('resizing-split');
      function onMove(ev) {
        var nextW = Math.max(300, Math.min(560, Math.round(startW + (ev.clientX - startX))));
        state.streamWidth = nextW;
        document.documentElement.style.setProperty('--stream-w', nextW + 'px');
        if (leafletMap) leafletMap.invalidateSize();
      }
      function onUp(ev) {
        try { handle.releasePointerCapture(ev.pointerId); } catch (_) {}
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-split');
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        if (leafletMap) leafletMap.invalidateSize();
      }
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
  }

  function render() {
    document.documentElement.style.setProperty('--stream-w', state.streamWidth + 'px');
    var splitEl = document.getElementById('splitHandle');
    if (splitEl) splitEl.classList.toggle('hidden', state.view === 'admin');
    renderMobileTop();
    renderSidebar();
    renderStream();
    renderViewer();
    renderAdmin();
    renderDeskDrawer();
    initSplitResizer();
  }

  function jumpToCitationCard(entityId, citeTitle, citeIdx) {
    var knownBid = (entityId && (LOCAL_WEBP_PHOTOS[entityId] || (state.buildings || []).some(function (x) { return x.id === entityId; })))
      ? entityId
      : state.selectedBuildingId;
    var needRender = false;
    if (state.view !== 'studio') {
      state.view = 'studio';
      needRender = true;
    }
    if (state.tab === 'sources') {
      state.tab = 'map';
      needRender = true;
    }
    if (needRender) {
      state.selectedBuildingId = knownBid;
      render();
    } else if (knownBid && knownBid !== state.selectedBuildingId) {
      selectBuilding(knownBid, true);
    }

    var cards = Array.prototype.slice.call(document.querySelectorAll('#viewerPane .hfact-item'));
    var target = null;
    if (citeTitle) {
      var low = String(citeTitle).toLowerCase();
      target = cards.find(function (el) {
        var ft = (el.getAttribute('data-fact-title') || '').toLowerCase();
        return ft && (ft.indexOf(low) >= 0 || low.indexOf(ft) >= 0);
      }) || null;
    }
    if (!target && citeIdx != null && !isNaN(Number(citeIdx)) && cards[Number(citeIdx)]) {
      target = cards[Number(citeIdx)];
    }
    if (!target) {
      target = cards[0] || document.getElementById('selectedShowcaseCard');
    }
    if (!target) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (target.scrollIntoView) {
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    }
    target.classList.remove('is-cite-pulsing');
    void target.offsetWidth;
    target.classList.add('is-cite-pulsing');
    clearTimeout(target._pulseT);
    target._pulseT = setTimeout(function () {
      target.classList.remove('is-cite-pulsing');
    }, 740);
  }

  function submitComposerInput() {
    var input = document.getElementById('chatInput');
    if (!input) return;
    var v = input.value;
    if (!v.trim()) {
      toast(state.lang === 'en' ? 'Please enter a question first' : '请先输入想了解的问题');
      input.focus();
      return;
    }
    var hits = detectLocalPii(v);
    if (hits.length) {
      state.composerDraft = v;
      state.piiHits = hits;
      renderPrivacyBarInPlace();
      toastShield(state.lang === 'en'
        ? 'Passport / ID blocked in browser · 0 bytes sent to server'
        : '本机已拦截，零外发 · 检测到证件号，请点「一键隐去并发送」');
      return;
    }
    input.value = '';
    state.composerDraft = '';
    state.piiHits = [];
    renderPrivacyBarInPlace();
    askServer(v);
  }

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (String(e.key || '').toLowerCase() === 'b' || e.code === 'KeyB')) {
      e.preventDefault();
      toggleSidebarCollapsed();
      return;
    }
    if (e.key === 'Escape') {
      document.querySelectorAll('.csel.open').forEach(function (box) { box.classList.remove('open'); });
      if (state.deskDrawerOpen) {
        state.deskDrawerOpen = false;
        renderDeskDrawer();
        return;
      }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('kems-card')) {
      e.preventDefault();
      e.target.click();
      return;
    }
    var inp = e.target && e.target.id === 'chatInput' ? e.target : null;
    if (inp && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submitComposerInput();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'chatInput') {
      state.composerDraft = e.target.value;
      var prevHad = state.piiHits.length > 0;
      var hits = detectLocalPii(state.composerDraft);
      var changed = hits.join(',') !== state.piiHits.join(',');
      state.piiHits = hits;
      if (changed) {
        renderPrivacyBarInPlace();
        if (!prevHad && hits.length > 0) {
          toastShield(state.lang === 'en'
            ? 'Detected Passport / ID · Intercepted locally, 0 bytes uploaded'
            : '检测到护照/身份证号 · 本机已拦截，零外发');
        }
      }
      return;
    }
    if (e.target && (e.target.id === 'hfGuest' || e.target.id === 'hfRoom' || e.target.id === 'hfNote')) {
      state.handoffForm.guest_label = (document.getElementById('hfGuest') || {}).value || '';
      state.handoffForm.room_number = (document.getElementById('hfRoom') || {}).value || '';
      state.handoffForm.note = (document.getElementById('hfNote') || {}).value || '';
      var prevDeskHad = state.deskPiiHits.length > 0;
      var dHits = detectLocalPii(state.handoffForm.guest_label + ' ' + state.handoffForm.room_number + ' ' + state.handoffForm.note);
      if (dHits.length !== state.deskPiiHits.length) {
        state.deskPiiHits = dHits;
        renderDeskDrawer();
        if (!prevDeskHad && dHits.length > 0) {
          toastShield(state.lang === 'en'
            ? 'Concierge Form: Passport / ID blocked locally, 0 uploaded'
            : '礼宾工单检测到证件号 · 本机已拦截，零外发');
        }
      }
      return;
    }
    if (e.target && e.target.id === 'adminTicketSearchIn') {
      state.ticketSearch = e.target.value;
      state.ticketPage = 1;
      renderAdmin();
      return;
    }
    if (e.target && e.target.id === 'adminSourceSearchIn') {
      state.sourceSearch = e.target.value;
      state.sourcePage = 1;
      renderAdmin();
    }
  });

  document.addEventListener('click', function (e) {
    var sortTh = e.target.closest('[data-sort-table]');
    if (sortTh) {
      var tbl = sortTh.getAttribute('data-sort-table');
      var col = sortTh.getAttribute('data-sort-key');
      if (tbl === 'tickets') {
        state.ticketSort = cycleSortState(state.ticketSort, col);
        state.ticketPage = 1;
        renderAdmin();
      } else if (tbl === 'sources') {
        state.sourceSort = cycleSortState(state.sourceSort, col);
        state.sourcePage = 1;
        renderAdmin();
      } else if (tbl === 'viewerSources') {
        state.viewerSourceSort = cycleSortState(state.viewerSourceSort, col);
        renderViewer();
      } else if (tbl === 'deskTickets') {
        state.deskTicketSort = cycleSortState(state.deskTicketSort, col);
        renderDeskDrawer();
      }
      return;
    }

    if (e.target.closest('#sendBtn')) {
      submitComposerInput();
      return;
    }
    if (e.target.closest('#submitHandoffBtn')) {
      state.handoffForm.guest_label = (document.getElementById('hfGuest') || {}).value || '';
      state.handoffForm.room_number = (document.getElementById('hfRoom') || {}).value || '';
      state.handoffForm.note = (document.getElementById('hfNote') || {}).value || '';
      submitHandoff();
      return;
    }

    var cselToggle = e.target.closest('[data-csel-toggle]');
    if (cselToggle) {
      var id = cselToggle.getAttribute('data-csel-toggle');
      document.querySelectorAll('.csel.open').forEach(function (box) { if (box.getAttribute('data-csel-box') !== id) box.classList.remove('open'); });
      var target = document.querySelector('[data-csel-box="' + id + '"]');
      if (target) target.classList.toggle('open');
      return;
    }
    var cselOpt = e.target.closest('[data-csel]');
    if (cselOpt) {
      var cid = cselOpt.getAttribute('data-csel');
      var val = cselOpt.getAttribute('data-val');
      if (cid === 'hfCat') {
        state.handoffForm.category = val;
        renderDeskDrawer();
      } else if (cid === 'srcEntity') {
        state.sourceEntity = val;
        state.sourcePage = 1;
        renderAdmin();
      }
      return;
    }
    document.querySelectorAll('.csel.open').forEach(function (box) { box.classList.remove('open'); });

    var openAdmBtn = e.target.closest('[data-open-admin]');
    if (openAdmBtn) {
      var nextAdmTab = openAdmBtn.getAttribute('data-open-admin') || 'tickets';
      state.view = 'admin';
      state.adminTab = nextAdmTab;
      Promise.all([loadHandoffs(), loadSources()]).then(render);
      return;
    }

    var admTabBtn = e.target.closest('[data-admin-tab]');
    if (admTabBtn) {
      state.adminTab = admTabBtn.getAttribute('data-admin-tab');
      state.view = 'admin';
      renderSidebar();
      renderAdmin();
      return;
    }

    var tktStBtn = e.target.closest('[data-tkt-status]');
    if (tktStBtn) {
      state.ticketStatus = tktStBtn.getAttribute('data-tkt-status');
      state.ticketPage = 1;
      renderAdmin();
      return;
    }

    var tktPageBtn = e.target.closest('[data-tkt-page]');
    if (tktPageBtn && !tktPageBtn.disabled) {
      var nextTP = Number(tktPageBtn.getAttribute('data-tkt-page'));
      var tktTotal = Math.max(1, Math.ceil(getFilteredTickets().length / TICKET_PAGE_SIZE));
      if (nextTP >= 1 && nextTP <= tktTotal && nextTP !== state.ticketPage) {
        state.ticketPage = nextTP;
        renderAdmin();
      }
      return;
    }

    var srcPageBtn = e.target.closest('[data-src-page]');
    if (srcPageBtn && !srcPageBtn.disabled) {
      var nextSP = Number(srcPageBtn.getAttribute('data-src-page'));
      var srcTotal = Math.max(1, Math.ceil(getFilteredSources().length / SOURCE_PAGE_SIZE));
      if (nextSP >= 1 && nextSP <= srcTotal && nextSP !== state.sourcePage) {
        state.sourcePage = nextSP;
        renderAdmin();
      }
      return;
    }

    var langBtn = e.target.closest('[data-set-lang]');
    if (langBtn) {
      state.lang = langBtn.getAttribute('data-set-lang');
      render();
      toast(state.lang === 'en' ? 'Switched to English Bilingual Mode' : '已切换至中文导览与礼宾界面');
      return;
    }

    var modeBtn = e.target.closest('[data-set-mode]');
    if (modeBtn) {
      state.mode = modeBtn.getAttribute('data-set-mode');
      state.view = 'studio';
      if (state.mode === 'bagong_house') selectBuilding('bagong_house', true);
      render();
      return;
    }

    var pinEl = e.target.closest('[data-pin-id]');
    if (pinEl) {
      selectBuilding(pinEl.getAttribute('data-pin-id'), true);
      return;
    }

    var bEl = e.target.closest('[data-building]');
    if (bEl) {
      var chosen = bEl.getAttribute('data-building');
      if (state.view !== 'studio') {
        state.view = 'studio';
        state.selectedBuildingId = chosen;
        render();
      } else {
        selectBuilding(chosen, true);
      }
      return;
    }

    var accToggle = e.target.closest('[data-acc-toggle]');
    if (accToggle) {
      var nextIdx = Number(accToggle.getAttribute('data-acc-toggle'));
      state.welcomeAccIdx = state.welcomeAccIdx === nextIdx ? -1 : nextIdx;
      document.querySelectorAll('.acc-item').forEach(function (el) {
        el.classList.toggle('open', Number(el.getAttribute('data-acc-idx')) === state.welcomeAccIdx);
      });
      var accBid = accToggle.getAttribute('data-acc-bid');
      if (accBid && state.welcomeAccIdx >= 0) selectBuilding(accBid, true);
      return;
    }

    var quickChip = e.target.closest('[data-quick-ask]');
    if (quickChip) {
      var qq = quickChip.getAttribute('data-quick-ask');
      var qbid = quickChip.getAttribute('data-quick-bid') || null;
      if (qbid) selectBuilding(qbid, true);
      askServer(qq, { explicitBuildingId: qbid });
      return;
    }

    var citeChip = e.target.closest('[data-cite-jump]');
    if (citeChip) {
      jumpToCitationCard(
        citeChip.getAttribute('data-cite-jump'),
        citeChip.getAttribute('data-cite-title') || '',
        citeChip.getAttribute('data-cite-idx')
      );
      return;
    }

    var accAsk = e.target.closest('[data-acc-ask]');
    if (accAsk) {
      var aq = accAsk.getAttribute('data-acc-ask');
      var abid = accAsk.getAttribute('data-acc-bid') || null;
      if (abid) selectBuilding(abid, true);
      askServer(aq, { explicitBuildingId: abid });
      return;
    }

    var askB = e.target.closest('[data-ask-building]');
    if (askB) {
      var bid = askB.getAttribute('data-ask-building');
      selectBuilding(bid, true);
      var targetB = currentBuilding();
      var qText = state.lang === 'en'
        ? ('Please introduce the construction history, architectural highlights, and heritage status of ' + shortBuildingName(targetB) + '.')
        : ('请结合官方文保档案介绍' + shortBuildingName(targetB) + '的建造年代、历史故事、保护级别与现状。');
      askServer(qText, { explicitBuildingId: bid });
      return;
    }

    var tEl = e.target.closest('[data-topic]');
    if (tEl) {
      state.selectedTopicId = tEl.getAttribute('data-topic');
      state.view = 'studio';
      var found = QUICK_GUIDE_PANOFF.find(function (x) { return x.id === state.selectedTopicId; });
      render();
      if (found) {
        var inp2 = document.getElementById('chatInput');
        if (inp2) { inp2.value = state.lang === 'en' ? found.q_en : found.q_zh; inp2.focus(); }
      }
      return;
    }

    var sessEl = e.target.closest('[data-session]');
    if (sessEl) {
      state.activeSessionId[state.mode] = sessEl.getAttribute('data-session');
      var foundS = getActiveSession();
      if (foundS && foundS.buildingId) state.selectedBuildingId = foundS.buildingId;
      state.view = 'studio';
      render();
      return;
    }

    var tabEl = e.target.closest('[data-tab]');
    if (tabEl) {
      state.tab = tabEl.getAttribute('data-tab');
      state.view = 'studio';
      render();
      return;
    }

    var retryEl = e.target.closest('[data-retry-q]');
    if (retryEl) {
      var rq = retryEl.getAttribute('data-retry-q');
      var curS = getActiveSession();
      if (curS && curS.turns.length && curS.turns[curS.turns.length - 1].failed) curS.turns.pop();
      askServer(rq);
      return;
    }

    var spkTurn = e.target.closest('[data-speak-turn]');
    if (spkTurn) {
      var stid = spkTurn.getAttribute('data-speak-turn');
      var tObj = getActiveTurns().find(function (x) { return String(x.id) === String(stid); });
      if (tObj) speakText(tObj.answer, tObj.id);
      return;
    }

    var trToggle = e.target.closest('[data-toggle-trace]');
    if (trToggle) {
      var tid = String(trToggle.getAttribute('data-toggle-trace'));
      var foundTurn = getActiveTurns().find(function (x) { return String(x.id) === tid; });
      if (foundTurn) {
        foundTurn.stepsOpen = !foundTurn.stepsOpen;
        var tEl2 = document.querySelector('[data-turn-id="' + tid + '"]');
        if (tEl2) tEl2.outerHTML = renderTurnHtml(foundTurn, state.mode === 'old_street');
      }
      return;
    }

    var pBtn = e.target.closest('[data-patch-id]');
    if (pBtn) { patchHandoff(Number(pBtn.getAttribute('data-patch-id')), pBtn.getAttribute('data-patch-st')); return; }

    var act = e.target.closest('[data-action]');
    if (act) {
      var a = act.getAttribute('data-action');
      if (a === 'toggle-sidebar') {
        toggleSidebarCollapsed();
      } else if (a === 'toggle-lang') {
        state.lang = state.lang === 'en' ? 'zh' : 'en';
        render();
      } else if (a === 'new-chat') {
        state.activeSessionId[state.mode] = null;
        state.view = 'studio';
        render();
        document.getElementById('chatInput')?.focus();
      } else if (a === 'toggle-view') {
        state.view = state.view === 'admin' ? 'studio' : 'admin';
        if (state.view === 'admin') Promise.all([loadHandoffs(), loadSources()]).then(render); else render();
      } else if (a === 'reset-source-filter') {
        state.sourceEntity = 'all';
        state.sourceSearch = '';
        state.sourcePage = 1;
        renderAdmin();
      } else if (a === 'open-desk-drawer') {
        state.deskDrawerOpen = true;
        renderDeskDrawer();
      } else if (a === 'close-desk-drawer') {
        state.deskDrawerOpen = false;
        renderDeskDrawer();
      } else if (a === 'open-handoff-admin') {
        state.deskDrawerOpen = false;
        state.view = 'admin';
        state.adminTab = 'tickets';
        loadHandoffs().then(render);
      } else if (a === 'fit-map') {
        fitAllMarkers();
      } else if (a === 'speak-current-building') {
        var cb = currentBuilding();
        var intro = state.lang === 'en'
          ? (shortBuildingName(cb) + ', built in ' + cb.year + ', located at ' + (cb.address_en || cb.address_zh))
          : (cb.name_zh + '，建于' + cb.year + '，原为' + (cb.original_use_zh || '近代历史建筑') + '，现为' + (cb.current_use_zh || '历史保护地标'));
        speakText(intro, null);
      } else if (a === 'test-pii-shield') {
        var sample = state.lang === 'en'
          ? 'Hi, I want late check-out until 14:00, my passport is E12345678.'
          : '你好，我想预约下午两点延迟退房，我的身份证号是 420102199208153419。';
        state.composerDraft = sample;
        state.piiHits = detectLocalPii(sample);
        var inpEl = document.getElementById('chatInput');
        if (inpEl) { inpEl.value = sample; inpEl.focus(); }
        renderPrivacyBarInPlace();
        toastShield(state.lang === 'en'
          ? 'Passport E12345678 intercepted locally · 0 bytes uploaded'
          : '护照/身份证号本机已拦截，零外发（浏览器端实时阻断）');
      } else if (a === 'mask-and-send') {
        var masked = redactLocalPii(state.composerDraft);
        state.composerDraft = '';
        state.piiHits = [];
        var inpEl2 = document.getElementById('chatInput');
        if (inpEl2) inpEl2.value = '';
        renderPrivacyBarInPlace();
        toast(state.lang === 'en' ? 'Sensitive ID masked locally, sending safe query…' : '已在本地隐去证件号，安全发送需求…');
        askServer(masked);
      } else if (a === 'mask-desk-pii') {
        state.handoffForm.guest_label = redactLocalPii(state.handoffForm.guest_label);
        state.handoffForm.room_number = redactLocalPii(state.handoffForm.room_number);
        state.handoffForm.note = redactLocalPii(state.handoffForm.note);
        state.deskPiiHits = [];
        state.handoffErr = '';
        renderDeskDrawer();
        toast(state.lang === 'en' ? 'Passport/ID masked locally' : '已隐去工单中的证件号');
      }
    }
  });

  function mergeSessions(corpus, remoteList) {
    var localList = state.sessions[corpus] || [];
    var byId = {};
    var merged = [];
    (remoteList || []).forEach(function (s) {
      if (!s || !s.id || byId[s.id]) return;
      byId[s.id] = true;
      merged.push(s);
    });
    localList.forEach(function (s) {
      if (!s || !s.id || byId[s.id]) return;
      byId[s.id] = true;
      merged.push(s);
    });
    state.sessions[corpus] = merged.slice(0, 15);
  }

  async function init() {
    render();
    try {
      var [hRes, bRes, sRes, cRes, sess23Res, sess32Res] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/buildings'),
        fetch('/api/sources'),
        fetch('static/assets/photos/credits.json'),
        fetch('/api/sessions?corpus=old_street'),
        fetch('/api/sessions?corpus=bagong_house'),
      ]);
      if (hRes.ok) state.voiceEnabled = (await hRes.json()).voice_enabled !== false;
      if (bRes.ok) {
        var bData = await bRes.json();
        if (bData.items && bData.items.length) state.buildings = bData.items;
        if (bData.map_attribution) state.mapAttribution = bData.map_attribution;
      }
      if (sRes.ok) state.sources = (await sRes.json()).items || [];
      if (cRes.ok) state.credits = await cRes.json();
      if (sess23Res.ok) mergeSessions('old_street', ((await sess23Res.json()).items || []));
      if (sess32Res.ok) mergeSessions('bagong_house', ((await sess32Res.json()).items || []));
      await loadHandoffs();
    } catch (_) {}
    render();
  }

  init();
})();
