/* R12 · #23 墨以·江岸老街讲解 (/) & #32 Hotel Panoff 巴公邸住客助手 (/hotel)
   - 双独立入口：/（墨以品牌，中文优先）与 /hotel（巴公邸酒店品牌，英文优先），左上品牌固定不跳变
   - 左栏 Kubai 双色语义图标导航（地图=青、礼宾=紫、工单=橙、出处=蓝），无徽章与页脚口号
   - 中间 Claude 式纯净对话 + 底部推荐问题芯片 + 本地零上传证件号隐私拦截
   - 右侧整块实景地图（10 栋老建筑照片小头像标点）+ 从标点原位空间连续生长/缩回弹窗
   - /api/stream?topic=frontdesk SSE 双窗口 1 秒内转前台实时同步与整行高亮 */
(function () {
  var qs = new URLSearchParams(window.location.search);
  var IS_HOTEL = /^\/hotel(?:\/|$)/.test(window.location.pathname);
  var CORPUS = IS_HOTEL ? 'bagong_house' : 'old_street';
  var STORE_KEY = IS_HOTEL ? 'saig_panoff_concierge_r12' : 'saig_jiangan_heritage_r12';
  var SB_KEY = 'saig_heritage_sb_r12';
  var THEME_KEY = 'heritage-3052-theme';
  var TICKET_PAGE_SIZE = 8;
  var SOURCE_PAGE_SIZE = 10;

  document.body.dataset.entry = IS_HOTEL ? 'hotel' : 'heritage';

  function getTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  var leafletMap = null;
  var leafletPolyline = null;
  var leafletMarkers = {};

  function applyTheme(nextTheme) {
    var safe = nextTheme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = safe;
    try { localStorage.setItem(THEME_KEY, safe); } catch (_) {}
    if (leafletPolyline && typeof leafletPolyline.setStyle === 'function') {
      leafletPolyline.setStyle({ color: safe === 'dark' ? '#22D3EE' : '#0891B2' });
    }
  }

  try {
    applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');
  } catch (_) {
    applyTheme('light');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function sanitizeUiText(raw) {
    if (raw == null) return '';
    var s = String(raw);
    s = s.replace(/\/Users\/[^\s"'<>]+/g, '资料库');
    s = s.replace(/(?:deepseek|gemini|gpt|claude)-[a-z0-9._-]+/gi, '');
    return s.trim();
  }

  // 统一年代格式化：保留完整区间（如 1901–1910、1913–1920），仅去掉括号注释，确保全站数据源唯一
  function formatBuildingYear(b) {
    var raw = String((b && b.year) || '1901–1910').trim();
    var cleaned = raw.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();
    return cleaned || raw;
  }

  var ENTITY_LABELS_ZH = {
    bagong_house: '巴公房子',
    song_qingling: '宋庆龄汉口旧居',
    august_7: '八七会议会址',
    zhan_tianyou: '詹天佑故居',
    pinghe_packing: '平和打包厂旧址',
    new_fourth_army: '汉口新四军军部旧址',
    cpc_central: '武汉中共中央机关旧址',
    hsbc_hankou: '汉口汇丰银行大楼',
    orthodox_church: '汉口东正教堂',
    us_navy_ymca: '美国海军青年会旧址',
    lihuangpi_road: '黎黄陂路街头博物馆',
    xiananfang: '咸安坊历史里份',
  };

  var ENTITY_LABELS_EN = {
    bagong_house: 'Bagong House',
    song_qingling: 'Soong Ching Ling Residence',
    august_7: 'August 7th Conference Site',
    zhan_tianyou: 'Zhan Tianyou Residence',
    pinghe_packing: 'Pinghe Packing Plant',
    new_fourth_army: 'New Fourth Army HQ Site',
    cpc_central: 'CPC Central Organs Site',
    hsbc_hankou: 'HSBC Building Hankou',
    orthodox_church: 'Hankou Orthodox Church',
    us_navy_ymca: 'Former U.S. Navy YMCA',
    lihuangpi_road: 'Lihuangpi Road Street Museum',
    xiananfang: 'Xian\'anfang Historic Quarter',
  };

  var BUILDING_MATCH_KEYWORDS = [
    { id: 'bagong_house', terms: ['巴公房子', '大巴公', '小巴公', '巴公邸', '巴诺夫', 'bagong', 'panoff'] },
    { id: 'pinghe_packing', terms: ['平和打包厂', '平和洋行', '青岛路10号', 'pinghe', 'packing plant', 'liddell'] },
    { id: 'august_7', terms: ['八七会议', '怡和新房', '鄱阳街139号', 'august 7', 'august seventh'] },
    { id: 'song_qingling', terms: ['宋庆龄', '华俄道胜银行', '黎黄陂路1号', 'soong ching ling', 'russo-chinese'] },
    { id: 'zhan_tianyou', terms: ['詹天佑', '洞庭街65号', 'zhan tianyou', 'jeme tien yow'] },
    { id: 'orthodox_church', terms: ['东正教堂', '阿列克桑德涅夫堂', '鄱阳街38号', 'orthodox church', 'alexander nevsky'] },
    { id: 'hsbc_hankou', terms: ['汇丰银行', '沿江大道143', 'hsbc'] },
    { id: 'us_navy_ymca', terms: ['海军青年会', '黎黄陂路10号', 'ymca'] },
    { id: 'cpc_central', terms: ['中共中央机关旧址', '四民街', '胜利街163', 'cpc central'] },
    { id: 'new_fourth_army', terms: ['新四军军部', '新四军', '胜利街332', 'new fourth army'] },
  ];

  var LOCAL_WEBP_PHOTOS = {
    bagong_house: { file: '/static/photos/01-bagong.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240526-%E5%B7%B4%E5%85%AC%E6%88%BF%E5%AD%90-%E6%AD%A3%E9%9D%A2.png' },
    song_qingling: { file: '/static/photos/02-soong-ching-ling.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Russo-Chinese_Bank_Building_in_Hankou.jpg' },
    august_7: { file: '/static/photos/03-august-7.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240526-%E5%85%AB%E4%B8%83%E4%BC%9A%E8%AE%AE%E4%BC%9A%E5%9D%80-%E6%AD%A3%E9%9D%A2%E4%BF%AF%E7%9E%B0.png' },
    zhan_tianyou: { file: '/static/photos/04-zhan-tianyou.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Residence_of_Jeme_Tien_Yow_01.jpg' },
    pinghe_packing: { file: '/static/photos/05-pinghe.webp', author: 'Windmemories', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240622_Former_Site_of_Ping_He_Packaging_Factory_01.jpg' },
    new_fourth_army: { file: '/static/photos/06-new-fourth-army.webp', author: 'Time-137', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%B1%89%E5%8F%A3%E6%96%B0%E5%9B%9B%E5%86%9B%E5%86%9B%E9%83%A8%E6%97%A7%E5%9D%80%E4%B8%BB%E4%BD%93.jpg' },
    cpc_central: { file: '/static/photos/07-cpc-central.webp', author: '霧島聖', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%AD%A6%E6%B1%89%E4%B8%AD%E5%85%B1%E4%B8%AD%E5%A4%AE%E6%9C%BA%E5%85%B3%E6%97%A7%E5%9D%80.jpg' },
    hsbc_hankou: { file: '/static/photos/08-hsbc.webp', author: 'Howchou', license: 'CC BY-SA 3.0', source_page: 'https://commons.wikimedia.org/wiki/File:HSBC_building_in_Hankou.jpg' },
    orthodox_church: { file: '/static/photos/09-orthodox-church.webp', author: 'Chen Huang', license: 'CC BY 3.0', source_page: 'https://commons.wikimedia.org/wiki/File:%E6%B1%89%E5%8F%A3%E4%B8%9C%E6%AD%A3%E6%95%99%E5%A0%82_-_Hankou_Orthodox_Church_-_2016.04_-_panoramio.jpg' },
    us_navy_ymca: { file: '/static/photos/10-american-navy-ymca.webp', author: 'Saigyouji-Noriko', license: 'CC BY-SA 4.0', source_page: 'https://commons.wikimedia.org/wiki/File:20240719-%E6%B1%89%E5%8F%A3%E7%BE%8E%E5%9B%BD%E6%B5%B7%E5%86%9B%E9%9D%92%E5%B9%B4%E4%BC%9A%E6%97%A7%E5%9D%80.jpg' },
  };

  var DEFAULT_BUILDINGS = [
    {
      id: 'bagong_house',
      walk_order: 1,
      name_zh: '巴公房子',
      name_en: 'Bagong House (Panoff Building)',
      year: '1901–1910',
      address_zh: '武汉市江岸区鄱阳街、洞庭街、兰陵路与黎黄陂路交会处',
      address_en: 'Junction of Poyang St, Dongting St, Lanling Rd & Lihuangpi Rd, Jiang\'an, Wuhan',
      protection_zh: '湖北省文物保护单位 / 中国世界文化遗产预备名单（万里茶道）',
      protection_en: 'Hubei Provincial Cultural Heritage Site / China World Heritage Tentative List',
      original_use_zh: '俄国茶商巴诺夫出资兴建的汉口首座多层高端公寓',
      current_use_zh: '武汉风貌巴公邸酒店（含一楼万里茶道展览馆）',
      lat: 30.58962,
      lng: 114.29528,
      facts: [
        { text: '始建于1901年、1910年（清宣统二年）建成，由俄国茶商 J.K.巴诺夫出资兴建，是汉口首座多层高端公寓。', source_title: '《武汉市优秀历史建筑保护图录》与武汉市人民政府公开资料', source_org: '武汉市人民政府', source_url: 'https://www.wuhan.gov.cn/' },
        { text: '平面呈锐角三角形，分为大巴公与小巴公两部分，修缮时逐一甄别修复约56万块清水老红砖。', source_title: '巴公房子保护修缮工程公开技术报道', source_org: '中信建筑设计研究总院', source_url: 'https://www.wuhan.gov.cn/' },
        { text: '2019年列入《中国世界文化遗产预备名单》，2021年12月9日列为第八批湖北省文物保护单位。', source_title: '湖北省人民政府关于公布第八批湖北省文物保护单位的通知', source_org: '湖北省人民政府', source_url: 'https://www.hubei.gov.cn/' },
      ],
    },
  ];

  // 本地零外发证件隐私拦截正则
  var LOCAL_PII_REGEX = /(?:\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b|\b[A-Z]{1,2}\d{7,8}\b|(?:passport|护照号?|身份证号?)\s*[:：#]?\s*[A-Za-z0-9]{7,18})/gi;

  function detectLocalPii(text) {
    var matches = String(text || '').match(LOCAL_PII_REGEX);
    return matches ? Array.from(new Set(matches)) : [];
  }

  function redactLocalPii(text) {
    return String(text || '').replace(LOCAL_PII_REGEX, '[证件号已隐藏]');
  }

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (_) { return {}; }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        sessions: state.sessions,
        activeSessionId: state.activeSessionId,
        quickRoom: state.quickRoom,
      }));
    } catch (_) {}
  }

  var saved = loadStore();
  var rawSb = localStorage.getItem(SB_KEY);

  function resolveInitialPage() {
    var p = qs.get('page') || qs.get('view') || '';
    var adm = qs.get('adminTab') || '';
    if (p === 'sources' || (p === 'admin' && adm === 'sources')) return 'sources';
    if (p === 'tickets' || (p === 'admin' && adm !== 'sources')) return 'tickets';
    return 'studio';
  }

  var state = {
    page: resolveInitialPage(), // 'studio' | 'tickets' | 'sources'
    lang: IS_HOTEL ? (qs.get('lang') === 'zh' ? 'zh' : 'en') : (qs.get('lang') === 'en' ? 'en' : 'zh'),
    sidebarCollapsed: rawSb === '1' || rawSb === 'true',
    streamWidth: 396,
    ttsVoice: 'stella',
    buildings: DEFAULT_BUILDINGS,
    mapAttribution: '© OpenStreetMap contributors · 江岸历史风貌地图',
    sources: [],
    handoffs: [],
    selectedBuildingId: 'bagong_house',
    popupOpen: false,
    popupClosing: false,
    popupBuildingId: 'bagong_house',
    popupTab: 'overview', // 'overview' | 'archive' | 'sources'
    popupPulseIdx: -1,
    quickRoom: /^[2-6]0[1-9]$/.test(saved.quickRoom) ? saved.quickRoom : '306',
    composerDraft: '',
    piiHits: [],
    deskDrawerOpen: false,
    deskPiiHits: [],
    handoffForm: { guest_label: '', room_number: '306', category: 'Late Check-out / 延迟退房', note: '' },
    handoffErr: '',
    busy: false,
    recording: false,
    speakingText: '',
    speakingTurnId: null,
    speakingBuildingId: null,
    sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
    activeSessionId: saved.activeSessionId || null,
    myTicketIds: {},
    sseConnected: false,
    highlightTicketId: null,
    ticketStatus: 'all',
    ticketSearch: '',
    ticketPage: 1,
    ticketSort: { key: '', dir: 'none' },
    sourceEntity: 'all',
    sourceSearch: '',
    sourcePage: 1,
    sourceSort: { key: '', dir: 'none' },
  };

  var activeSpeechRec = null;
  var sseSource = null;

  function syncDocumentMeta() {
    var en = state.lang === 'en';
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    if (IS_HOTEL) {
      document.title = en ? 'Hotel Panoff · Guest Concierge' : '巴公邸 · 住客双语助手';
    } else {
      document.title = en ? 'Moyi · Jiang\'an Heritage Guide' : '墨以 · 江岸老街讲解';
    }
  }

  function syncUrlState() {
    try {
      var u = new URL(window.location.href);
      u.searchParams.delete('view');
      u.searchParams.delete('adminTab');
      u.searchParams.delete('mode');
      if (state.page === 'tickets' || state.page === 'sources') {
        u.searchParams.set('page', state.page);
      } else {
        u.searchParams.delete('page');
      }
      var defaultLang = IS_HOTEL ? 'en' : 'zh';
      if (state.lang !== defaultLang) {
        u.searchParams.set('lang', state.lang);
      } else {
        u.searchParams.delete('lang');
      }
      window.history.replaceState(null, '', u.toString());
    } catch (_) {}
  }

  function toast(msg, isShield) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.classList.toggle('is-shield', !!isShield);
    el.textContent = sanitizeUiText(msg);
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, isShield ? 3400 : 2600);
  }

  function renderThemeBtnHtml(en) {
    var isDark = getTheme() === 'dark';
    var lbl = isDark
      ? (en ? 'Switch to light theme' : '切换为浅色主题')
      : (en ? 'Switch to dark theme' : '切换为深色主题');
    return '<button type="button" class="theme-toggle-btn" data-action="toggle-theme" aria-label="' + esc(lbl) + '" title="' + esc(lbl) + '">' +
      kicon(isDark ? 'sun:line' : 'moon:line', 15) +
    '</button>';
  }

  function renderLangSegHtml() {
    var en = state.lang === 'en';
    return '<div class="lang-seg" role="group" aria-label="Language">' +
      (IS_HOTEL
        ? '<button type="button" class="' + (en ? 'on' : '') + '" data-set-lang="en">EN</button><button type="button" class="' + (!en ? 'on' : '') + '" data-set-lang="zh">中文</button>'
        : '<button type="button" class="' + (!en ? 'on' : '') + '" data-set-lang="zh">中文</button><button type="button" class="' + (en ? 'on' : '') + '" data-set-lang="en">EN</button>') +
    '</div>';
  }

  function sortedBuildings() {
    return (state.buildings || DEFAULT_BUILDINGS).slice().sort(function (a, b) {
      return (a.walk_order || 99) - (b.walk_order || 99);
    });
  }

  function getBuildingById(bid) {
    var list = state.buildings && state.buildings.length ? state.buildings : DEFAULT_BUILDINGS;
    return list.find(function (b) { return b.id === bid; }) || null;
  }

  function currentPopupBuilding() {
    return getBuildingById(state.popupBuildingId) || getBuildingById(state.selectedBuildingId) || sortedBuildings()[0] || DEFAULT_BUILDINGS[0];
  }

  function photoOf(bid) {
    return LOCAL_WEBP_PHOTOS[bid] || LOCAL_WEBP_PHOTOS.bagong_house;
  }

  function shortBuildingName(b) {
    if (!b) return '';
    if (state.lang === 'en' && b.name_en) {
      return b.name_en.split('(')[0].trim();
    }
    return (b.name_zh || '').split('（')[0].trim();
  }

  function detectMentionedBuildingId(text, metaEntityId) {
    if (metaEntityId && getBuildingById(metaEntityId)) return metaEntityId;
    var low = String(text || '').toLowerCase();
    if (!low) return null;
    for (var i = 0; i < BUILDING_MATCH_KEYWORDS.length; i++) {
      var item = BUILDING_MATCH_KEYWORDS[i];
      for (var j = 0; j < item.terms.length; j++) {
        if (low.indexOf(item.terms[j].toLowerCase()) >= 0 && getBuildingById(item.id)) {
          return item.id;
        }
      }
    }
    return null;
  }

  // === 排序辅助 ===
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
      return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5V2.5M3.25 5.25L6 2.5L8.75 5.25"/></svg>';
    }
    if (dir === 'desc') {
      return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2.5V9.5M3.25 6.75L6 9.5L8.75 6.75"/></svg>';
    }
    return '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M3.75 4.5L6 2.25L8.25 4.5M3.75 7.5L6 9.75L8.25 7.5"/></svg>';
  }

  function renderSortTh(tableId, colKey, label, sortState) {
    var active = Boolean(sortState && sortState.key === colKey && sortState.dir !== 'none');
    var dir = active ? sortState.dir : 'none';
    var ariaSort = dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';
    return '<th scope="col" aria-sort="' + ariaSort + '" class="th-sortable ' + (active ? 'is-sorted' : '') + '" data-sort-table="' + esc(tableId) + '" data-sort-key="' + esc(colKey) + '">' +
      '<button type="button" class="th-sort-btn">' +
        '<span>' + esc(label) + '</span>' +
        '<span class="th-sort-ic">' + sortArrowSvg(dir) + '</span>' +
      '</button>' +
    '</th>';
  }

  function cselHtml(id, label, options, currentVal) {
    var items = options.map(function (o) {
      return '<button type="button" class="csel-opt ' + (o.value === currentVal ? 'on' : '') + '" data-csel="' + id + '" data-val="' + esc(o.value) + '"><span>' + esc(o.label) + '</span>' + (o.value === currentVal ? kicon('check:line', 12) : '') + '</button>';
    }).join('');
    return '<div class="csel" data-csel-box="' + id + '">' +
      '<button type="button" class="csel-btn" data-csel-toggle="' + id + '"><span>' + esc(label) + '</span>' + kicon('chevron-down:line', 11) + '</button>' +
      '<div class="csel-menu">' + items + '</div></div>';
  }

  function resolveSourceEntityMeta(r) {
    var eid = String((r && r.entity_id) || '').trim();
    var cid = String((r && r.corpus_id) || '').trim();
    var en = state.lang === 'en';
    if (en && ENTITY_LABELS_EN[eid]) return { key: eid, label: ENTITY_LABELS_EN[eid] };
    if (!en && ENTITY_LABELS_ZH[eid]) return { key: eid, label: ENTITY_LABELS_ZH[eid] };
    var bHit = getBuildingById(eid);
    if (bHit) return { key: eid, label: shortBuildingName(bHit) };
    if (cid === 'bagong_house') {
      return { key: 'hotel_policy', label: en ? 'Hotel Panoff Service' : '巴公邸住客礼宾' };
    }
    return { key: eid || 'other', label: en ? (ENTITY_LABELS_EN[eid] || 'Jiang\'an Archive') : (ENTITY_LABELS_ZH[eid] || '江岸老街档案') };
  }

  function formatTicketTime(isoStr) {
    if (!isoStr) return state.lang === 'en' ? 'Just now' : '刚刚';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(0, 16).replace('T', ' ');
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  var TICKET_COMPARATORS = {
    ticket_code: function (a, b) { return ZH_COLLATOR.compare(a.ticket_code || '', b.ticket_code || ''); },
    guest: function (a, b) { return ZH_COLLATOR.compare((a.guest_label || '') + (a.room_number || ''), (b.guest_label || '') + (b.room_number || '')); },
    category: function (a, b) { return ZH_COLLATOR.compare(a.category || '', b.category || ''); },
    note: function (a, b) { return ZH_COLLATOR.compare(a.note || '', b.note || ''); },
    created_at: function (a, b) { return (Date.parse(a.created_at || '') || 0) - (Date.parse(b.created_at || '') || 0); },
    status: function (a, b) { return Number(a.status === 'resolved') - Number(b.status === 'resolved'); },
  };

  var SOURCE_COMPARATORS = {
    seq: function (a, b) { return (a._seqNum || 0) - (b._seqNum || 0); },
    entity: function (a, b) { return ZH_COLLATOR.compare(resolveSourceEntityMeta(a).label, resolveSourceEntityMeta(b).label); },
    title: function (a, b) { return ZH_COLLATOR.compare(a.title || '', b.title || ''); },
    org: function (a, b) { return ZH_COLLATOR.compare(a.org || '', b.org || ''); },
    ref: function (a, b) { return ZH_COLLATOR.compare(a.ref || '', b.ref || ''); },
  };

  function getScopedSources() {
    if (IS_HOTEL) return state.sources.slice();
    return state.sources.filter(function (r) { return !r.corpus_id || r.corpus_id === 'old_street'; });
  }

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
    var base = getScopedSources().map(function (r, idx) {
      var seqNum = idx + 1;
      return Object.assign({}, r, {
        _seqNum: seqNum,
        _seqCode: 'S-' + String(seqNum).padStart(2, '0'),
      });
    });
    var matched = base.filter(function (r) {
      var meta = resolveSourceEntityMeta(r);
      if (state.sourceEntity !== 'all' && meta.key !== state.sourceEntity) return false;
      if (q) {
        var hay = (r._seqCode + ' ' + meta.label + ' ' + (r.title || '') + ' ' + (r.org || '') + ' ' + (r.ref || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    return stableSortRows(matched, state.sourceSort, SOURCE_COMPARATORS);
  }

  // === 会话管理与去重 ===
  function dedupeSessions(list) {
    var out = [];
    var seenId = {};
    var seenTitle = {};
    (list || []).forEach(function (s) {
      if (!s || !s.id || seenId[s.id]) return;
      var key = sanitizeUiText(s.title || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!key || (!IS_HOTEL && seenTitle[key])) return;
      seenId[s.id] = true;
      seenTitle[key] = true;
      out.push(s);
    });
    return out;
  }

  function getActiveSession() {
    if (!state.activeSessionId) return null;
    return state.sessions.find(function (s) { return s.id === state.activeSessionId; }) || null;
  }

  function getActiveTurns() {
    var s = getActiveSession();
    return s ? (s.turns || []) : [];
  }

  function ensureOrCreateSession(firstQuery) {
    var cur = getActiveSession();
    if (cur) return cur;
    var sess = {
      id: 's_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title: sanitizeUiText(firstQuery).slice(0, 30),
      buildingId: state.selectedBuildingId,
      turns: [],
    };
    state.sessions.unshift(sess);
    state.sessions = dedupeSessions(state.sessions).slice(0, 12);
    state.activeSessionId = sess.id;
    saveStore();
    return sess;
  }

  function persistSessionBackend(sess) {
    if (!sess || !sess.id || !sess.turns || !sess.turns.length) return;
    fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: sess.id,
        corpus: CORPUS,
        title: sess.title,
        building_id: sess.buildingId || null,
        turns: sess.turns,
        is_demo: false,
      }),
    }).catch(function () {});
  }

  // === Markdown 与 TTS 语音导览 ===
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

  function formatAnswerHtml(text, streaming) {
    var body = stripSourcesSection(text || '');
    var lines = body.split('\n');
    var html = [];
    var inUl = false;
    var inOl = false;
    function closeLists() {
      if (inUl) { html.push('</ul>'); inUl = false; }
      if (inOl) { html.push('</ol>'); inOl = false; }
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) { closeLists(); continue; }
      var hMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) { closeLists(); html.push('<h4 class="og-md-h">' + renderInlineMd(hMatch[1]) + '</h4>'); continue; }
      var ulMatch = line.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) { html.push('</ol>'); inOl = false; }
        if (!inUl) { html.push('<ul class="og-md-ul">'); inUl = true; }
        html.push('<li>' + renderInlineMd(ulMatch[1]) + '</li>');
        continue;
      }
      var olMatch = line.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) { html.push('</ul>'); inUl = false; }
        if (!inOl) { html.push('<ol class="og-md-ol">'); inOl = true; }
        html.push('<li>' + renderInlineMd(olMatch[1]) + '</li>');
        continue;
      }
      closeLists();
      html.push('<p class="og-md-p">' + renderInlineMd(line) + '</p>');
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

  function detectLangOfText(text) {
    var s = String(text || '');
    var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    var latin = (s.match(/[A-Za-z]/g) || []).length;
    return (latin >= 18 && latin > cjk * 2) ? 'en' : 'zh';
  }

  function cleanForSpeech(raw) {
    return stripSourcesSection(raw || '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/^\s{0,3}#{1,6}\s*/gm, '')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // One player owns both map narration and conversation audio.
  var speech = null;
  var clips = [];
  var voiceIndex = fetch('/static/voice/index.json').then(function (r) {
    if (!r.ok) throw new Error('no library');
    return r.json();
  }).then(function (rows) { clips = rows; }).catch(function () {});

  function timeLabel(seconds) {
    var s = Math.floor(seconds || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function updateSpeech() {
    document.querySelectorAll('[data-voice-key]').forEach(function (btn) {
      var s = speech && speech.key === btn.dataset.voiceKey ? speech : null;
      var en = state.lang === 'en';
      var label = !s ? btn.dataset.idle : s.paused ? (en ? 'Resume' : '继续') : (en ? 'Pause' : '暂停');
      btn.querySelector('span:last-child').textContent = label;
      var meter = btn.parentNode.querySelector('.voice-progress');
      if (!meter) return;
      meter.hidden = !s;
      if (!s) return;
      var bar = meter.querySelector('progress');
      var text = meter.querySelector('small');
      if (s.done < s.total) {
        bar.max = s.total;
        if (s.done) bar.value = s.done; else bar.removeAttribute('value');
        text.textContent = (s.paused ? (en ? 'Paused ' : '已暂停 ') : (en ? 'Preparing ' : '合成中 ')) + s.done + '/' + s.total;
      } else {
        bar.max = s.duration || 1;
        bar.value = s.elapsed + s.audio.currentTime;
        text.textContent = timeLabel(bar.value) + ' / ' + timeLabel(s.duration);
      }
    });
  }

  function pauseSpeech() {
    if (!speech) return;
    speech.paused = true;
    if (speech.audio) speech.audio.pause();
    updateSpeech();
  }
  window.addEventListener('pagehide', pauseSpeech);
  window.addEventListener('blur', pauseSpeech);
  window.addEventListener('popstate', pauseSpeech);
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseSpeech(); });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-nav-page],[data-session],[data-set-lang],[data-popup-tab],[data-popup-sup],[data-action="new-chat"],[data-action="open-desk-drawer"],[data-action="quick-frontdesk"],a[href]')) pauseSpeech();
  }, true);

  function clearSpeech(s, failed) {
    if (speech !== s) return;
    speech = null;
    s.controller.abort();
    s.parts.forEach(function (a) {
      a.pause();
      if (a.src.startsWith('blob:')) URL.revokeObjectURL(a.src);
    });
    updateSpeech();
    if (failed) toast(state.lang === 'en' ? 'Audio unavailable. Try again.' : '讲解暂不可用，请重试');
  }

  function playSpeech(s) {
    if (speech !== s || s.paused || !s.audio) return;
    if (document.hidden) return pauseSpeech();
    s.audio.play().catch(function () { if (!s.paused) clearSpeech(s, true); });
  }

  async function speakText(text, opts) {
    var key = opts.turnId != null ? 't:' + opts.turnId : 'b:' + opts.buildingId + ':' + state.lang;
    if (speech && speech.key === key) {
      if (!speech.paused) return pauseSpeech();
      speech.paused = false;
      updateSpeech();
      return playSpeech(speech);
    }
    if (speech) clearSpeech(speech);
    var clean = cleanForSpeech(text);
    if (!clean) return;
    var s = speech = { key:key, controller:new AbortController(), parts:[], paused:false, done:0, total:1, elapsed:0, duration:0 };
    updateSpeech();
    try {
      await voiceIndex;
      if (speech !== s) return;
      var preset = opts.buildingId ? clips.find(function (c) {
        return c.lang === state.lang && c.building === opts.buildingId && c.id.startsWith('os_');
      }) : clips.find(function (c) { return cleanForSpeech(c.text) === clean; });
      var lines = preset ? [preset.text] : clean.match(/[\s\S]{1,240}(?:[。！？.!?]\s*|$)|[\s\S]{1,240}/gu);
      s.total = lines.length;
      updateSpeech();
      for (var line of lines) {
        var url;
        if (preset) url = '/static/voice/' + encodeURIComponent(preset.file);
        else {
          var resp = await fetch('/api/tts', {method:'POST', signal:s.controller.signal, headers:{'Content-Type':'application/json'},body:JSON.stringify({text:line,lang:detectLangOfText(clean),voice:'stella'})});
          if (!resp.ok || resp.headers.get('X-TTS-Engine') !== 'deepseek-tts') throw new Error('tts_unavailable');
          var blob = await resp.blob();
          if (speech !== s) return;
          url = URL.createObjectURL(blob);
        }
        var audio = new Audio();
        s.parts.push(audio);
        await new Promise(function (resolve, reject) {
          audio.onloadedmetadata = resolve;
          audio.onerror = reject;
          audio.src = url;
          audio.preload = 'auto';
        });
        if (speech !== s) return;
        s.duration += audio.duration;
        s.done++;
        if (s.done < s.total) updateSpeech();
      }
      s.parts.forEach(function (a, i) {
        a.ontimeupdate = updateSpeech;
        a.onerror = function () { clearSpeech(s, true); };
        a.onended = function () {
          if (speech !== s) return;
          s.elapsed += a.duration;
          s.audio = s.parts[i + 1];
          if (!s.audio) return clearSpeech(s);
          playSpeech(s);
        };
      });
      s.audio = s.parts[0];
      updateSpeech();
      playSpeech(s);
    } catch (_) { clearSpeech(s, true); }
  }

  function voiceMeter() {
    return '<div class="voice-progress" hidden><progress aria-label="' + (state.lang === 'en' ? 'Audio progress' : '语音进度') + '"></progress><small></small></div>';
  }

  function speakBuildingOverview(b) {
    if (!b) return;
    var yr = formatBuildingYear(b);
    var facts = (b.facts || []).slice(0, 2).map(function (f) { return f.text; }).join(' ');
    var passage = state.lang === 'en'
      ? (shortBuildingName(b) + ', built in ' + yr + ', located at ' + (b.address_en || b.address_zh) + '. Protected as ' + (b.protection_en || b.protection_zh) + '.')
      : (shortBuildingName(b) + '，年代 ' + yr + '。' + (facts || ((b.original_use_zh || '') + '，现为' + (b.current_use_zh || ''))));
    speakText(passage, { buildingId: b.id });
  }

  function toggleVoiceDictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      // 无浏览器语音识别时回退到朗读当前选中老建筑导览
      speakBuildingOverview(currentPopupBuilding());
      return;
    }
    if (state.recording && activeSpeechRec) {
      try { activeSpeechRec.stop(); } catch (_) {}
      state.recording = false;
      renderStream();
      return;
    }
    var rec = new SR();
    activeSpeechRec = rec;
    rec.lang = state.lang === 'en' ? 'en-US' : 'zh-CN';
    rec.interimResults = false;
    state.recording = true;
    renderStream();
    toast(state.lang === 'en' ? 'Listening… speak your question' : '正在倾听，请说出您的问题…');
    rec.onresult = function (ev) {
      var transcript = (ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || '';
      state.recording = false;
      if (transcript.trim()) {
        askServer(transcript.trim());
      } else {
        renderStream();
      }
    };
    rec.onerror = function () {
      state.recording = false;
      renderStream();
      speakBuildingOverview(currentPopupBuilding());
    };
    rec.onend = function () {
      state.recording = false;
      renderStream();
    };
    try { rec.start(); } catch (_) { state.recording = false; renderStream(); }
  }

  // === 地图与空间连续标点弹窗 ===
  function syncMapMarkers() {
    Object.keys(leafletMarkers).forEach(function (bid) {
      var m = leafletMarkers[bid];
      var el = m && m.getElement ? m.getElement() : null;
      if (!el) return;
      var pin = el.querySelector('.hpin');
      if (pin) pin.classList.toggle('active', state.popupOpen && bid === state.popupBuildingId);
    });
  }

  function positionPopupAtPin() {
    var popEl = document.getElementById('mapPopupCard');
    var stageEl = document.getElementById('hmapStage');
    if (!popEl || !stageEl || !leafletMap || !state.popupOpen) return;
    var b = currentPopupBuilding();
    if (!b || typeof b.lat !== 'number' || typeof b.lng !== 'number') return;

    var W = stageEl.clientWidth || 800;
    var H = stageEl.clientHeight || 720;
    var pt = leafletMap.latLngToContainerPoint([b.lat, b.lng]);
    var popW = popEl.offsetWidth || Math.min(376, W - 28);
    var popH = popEl.offsetHeight || 436;

    var left;
    if (pt.x + 22 + popW <= W - 14) {
      left = pt.x + 22;
    } else if (pt.x - 22 - popW >= 14) {
      left = pt.x - popW - 22;
    } else {
      left = Math.max(14, Math.min(W - popW - 14, Math.round(pt.x - popW / 2)));
    }
    var top = Math.round(pt.y - popH * 0.42);
    top = Math.max(14, Math.min(Math.max(14, H - popH - 14), top));

    var ox = Math.round(pt.x - left) + 'px';
    var oy = Math.round(pt.y - top) + 'px';
    popEl.style.left = left + 'px';
    popEl.style.top = top + 'px';
    popEl.style.setProperty('--pop-ox', ox);
    popEl.style.setProperty('--pop-oy', oy);
  }

  function renderPopupInnerHtml(b) {
    var en = state.lang === 'en';
    var ph = photoOf(b.id);
    var yr = formatBuildingYear(b);
    var facts = (b.facts && b.facts.length) ? b.facts : DEFAULT_BUILDINGS[0].facts;
    var stationCode = 'NO.' + String(b.walk_order || 1).padStart(2, '0');
    var displayName = shortBuildingName(b);
    var protFull = en ? (b.protection_en || b.protection_zh) : (b.protection_zh || '优秀历史建筑');
    var protShort = protFull.split('/')[0].trim();
    var listenLabel = en ? 'Listen' : '听讲解';

    var tabBody = '';
    if (state.popupTab === 'overview') {
      tabBody = facts.slice(0, 3).map(function (f, idx) {
        return '<div class="bpop-fact">' +
          '<span>' + esc(sanitizeUiText(f.text)) + '</span>' +
          '<button type="button" class="bpop-sup num" data-popup-sup="' + idx + '" title="' + esc(sanitizeUiText(f.source_title || '')) + '">[' + (idx + 1) + ']</button>' +
        '</div>';
      }).join('');
    } else if (state.popupTab === 'archive') {
      tabBody =
        '<div class="bpop-specs">' +
          '<div class="bpop-spec"><div class="bpop-spec-k">' + (en ? 'Built Era' : '建造年代') + '</div><div class="bpop-spec-v num">' + esc(yr) + '</div></div>' +
          '<div class="bpop-spec"><div class="bpop-spec-k">' + (en ? 'Heritage Level' : '文保级别') + '</div><div class="bpop-spec-v">' + esc(protShort) + '</div></div>' +
          '<div class="bpop-spec"><div class="bpop-spec-k">' + (en ? 'Original Use' : '历史原貌') + '</div><div class="bpop-spec-v">' + esc(b.original_use_zh || '近代历史建筑') + '</div></div>' +
          '<div class="bpop-spec"><div class="bpop-spec-k">' + (en ? 'Today' : '活化现状') + '</div><div class="bpop-spec-v">' + esc(b.current_use_zh || '历史保护开放地标') + '</div></div>' +
        '</div>' +
        '<div class="bpop-fact">' +
          '<strong style="color:var(--strong)">' + (en ? 'Location: ' : '详细地址：') + '</strong>' +
          '<span>' + esc(en ? (b.address_en || b.address_zh) : b.address_zh) + '</span>' +
        '</div>';
    } else {
      tabBody = facts.map(function (f, idx) {
        var pulsing = state.popupPulseIdx === idx ? ' is-pulsing' : '';
        return '<div class="bpop-src-item' + pulsing + '">' +
          '<div style="display:flex;align-items:center;gap:6px">' +
            '<span class="bpop-sup num" style="margin-left:0">[' + (idx + 1) + ']</span>' +
            '<a class="bpop-src-link" href="' + esc(f.source_url || 'https://www.wuhan.gov.cn/') + '" target="_blank" rel="noopener">' + esc(sanitizeUiText(f.source_title || '官方文保档案')) + '</a>' +
          '</div>' +
          '<div class="muted">' + esc(sanitizeUiText(f.source_org || '武汉市文化和旅游局')) + '</div>' +
        '</div>';
      }).join('') +
      '<div class="bpop-src-item">' +
        '<div style="display:flex;align-items:center;gap:6px">' +
          kicon('image:duotone', 13) +
          '<a class="bpop-src-link" href="' + esc(ph.source_page) + '" target="_blank" rel="noopener">Wikimedia Commons · ' + esc(ph.author) + '</a>' +
        '</div>' +
        '<div class="muted">' + esc(ph.license) + '</div>' +
      '</div>';
    }

    return (
      '<div class="bpop-hero">' +
        '<img src="' + esc(ph.file) + '" alt="' + esc(displayName) + '" />' +
        '<div class="bpop-scrim">' +
          '<div class="bpop-top-row">' +
            '<span class="bpop-station num">' + esc(stationCode) + '</span>' +
            '<button type="button" class="bpop-close" data-action="close-popup" aria-label="' + (en ? 'Close popup' : '关闭建筑弹窗') + '">' + kicon('x:line', 14) + '</button>' +
          '</div>' +
          '<div>' +
            '<div class="bpop-name">' + esc(displayName) + '</div>' +
            '<div class="bpop-sub">' +
              '<span class="bpop-year-pill num">' + esc(yr) + '</span>' +
              '<span>' + esc(protShort) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="bpop-tabs" role="tablist">' +
        '<button type="button" role="tab" class="bpop-tab ' + (state.popupTab === 'overview' ? 'on' : '') + '" data-popup-tab="overview">' + (en ? 'Overview' : '概览') + '</button>' +
        '<button type="button" role="tab" class="bpop-tab ' + (state.popupTab === 'archive' ? 'on' : '') + '" data-popup-tab="archive">' + (en ? 'Deep Archive' : '深度档案') + '</button>' +
        '<button type="button" role="tab" class="bpop-tab ' + (state.popupTab === 'sources' ? 'on' : '') + '" data-popup-tab="sources">' + (en ? ('Sources (' + facts.length + ')') : ('出处 (' + facts.length + ')')) + '</button>' +
      '</div>' +
      '<div class="bpop-body">' + tabBody + '</div>' +
      '<div class="bpop-foot">' +
        '<button type="button" class="bpop-btn" data-voice-key="b:' + esc(b.id) + ':' + state.lang + '" data-idle="' + listenLabel + '" data-action="popup-listen">' +
          kicon('volume-2:line', 14) +
          '<span>' + listenLabel + '</span>' +
        '</button>' +
        voiceMeter() +
        '<button type="button" class="bpop-btn is-ask" data-ask-building="' + esc(b.id) + '">' +
          kicon('sparkles:line', 14) +
          '<span>' + (en ? 'Ask Qingqing' : '问晴晴') + '</span>' +
        '</button>' +
      '</div>'
    );
  }

  function renderPopupInPlace() {
    var slot = document.getElementById('mapPopupSlot');
    if (!slot) return;
    if (!state.popupOpen) {
      slot.innerHTML = '';
      syncMapMarkers();
      return;
    }
    var b = currentPopupBuilding();
    var existing = document.getElementById('mapPopupCard');
    if (existing && existing.getAttribute('data-bpop-id') === b.id && !state.popupClosing) {
      existing.innerHTML = renderPopupInnerHtml(b);
      positionPopupAtPin();
      syncMapMarkers();
      return;
    }
    slot.innerHTML =
      '<article id="mapPopupCard" class="bpop-card' + (state.popupClosing ? ' is-closing' : '') + '" data-bpop-id="' + esc(b.id) + '" role="dialog" aria-label="' + esc(shortBuildingName(b)) + '">' +
        renderPopupInnerHtml(b) +
      '</article>';
    updateSpeech();
    positionPopupAtPin();
    syncMapMarkers();
  }

  function openBuildingPopup(bid, opts) {
    opts = opts || {};
    var b = getBuildingById(bid);
    if (!b) return;
    if (state.popupBuildingId !== b.id) pauseSpeech();
    clearTimeout(closeBuildingPopup._t);
    state.selectedBuildingId = b.id;
    state.popupBuildingId = b.id;
    state.popupTab = opts.tab || 'overview';
    state.popupPulseIdx = typeof opts.pulseIdx === 'number' ? opts.pulseIdx : -1;
    state.popupClosing = false;
    state.popupOpen = true;

    if (state.page !== 'studio') {
      state.page = 'studio';
      render();
    }

    if (leafletMap && typeof b.lat === 'number' && typeof b.lng === 'number') {
      var stageEl = document.getElementById('hmapStage');
      var pt = leafletMap.latLngToContainerPoint([b.lat, b.lng]);
      var W = (stageEl && stageEl.clientWidth) || 800;
      var H = (stageEl && stageEl.clientHeight) || 700;
      var outOfComfort = pt.x < 72 || pt.x > W - 72 || pt.y < 72 || pt.y > H - 72;
      if (opts.fly || outOfComfort) {
        var targetZoom = Math.max(leafletMap.getZoom() || 16, opts.fly ? 16 : 15);
        leafletMap.flyTo([b.lat, b.lng], targetZoom, { duration: 0.55 });
      }
    }
    renderPopupInPlace();
  }

  function closeBuildingPopup() {
    if (!state.popupOpen || state.popupClosing) return;
    positionPopupAtPin();
    pauseSpeech();
    state.popupClosing = true;
    var popEl = document.getElementById('mapPopupCard');
    if (popEl) popEl.classList.add('is-closing');
    syncMapMarkers();
    clearTimeout(closeBuildingPopup._t);
    closeBuildingPopup._t = setTimeout(function () {
      state.popupOpen = false;
      state.popupClosing = false;
      renderPopupInPlace();
    }, 175);
  }

  function fitAllMarkers() {
    if (!leafletMap) return;
    var pts = sortedBuildings()
      .filter(function (b) { return typeof b.lat === 'number' && typeof b.lng === 'number'; })
      .map(function (b) { return [b.lat, b.lng]; });
    if (pts.length) leafletMap.fitBounds(pts, { padding: [46, 46] });
  }

  function initLeafletMap() {
    var el = document.getElementById('heritageMap');
    if (!el || typeof window.L === 'undefined') return;
    if (leafletMap) {
      try { leafletMap.remove(); } catch (_) {}
      leafletMap = null;
      leafletPolyline = null;
      leafletMarkers = {};
    }
    var centerLat = IS_HOTEL ? 30.5892 : 30.5878;
    var centerLng = IS_HOTEL ? 114.2953 : 114.2948;
    leafletMap = window.L.map(el, {
      center: [centerLat, centerLng],
      zoom: 16,
      minZoom: 14,
      maxZoom: 17,
      zoomControl: false,
      attributionControl: false,
    });
    window.L.control.zoom({ position: 'bottomright' }).addTo(leafletMap);

    var tileLayer = window.L.tileLayer('/static/assets/tiles/{z}/{x}/{y}.png?v=osm1', {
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
      leafletPolyline = window.L.polyline(routePts, {
        color: getTheme() === 'dark' ? '#22D3EE' : '#0891B2',
        weight: 2.2,
        opacity: 0.65,
        dashArray: '6 6',
      }).addTo(leafletMap);
    }

    sorted.forEach(function (b) {
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number') return;
      var ph = photoOf(b.id);
      var idxStr = String(b.walk_order || 1).padStart(2, '0');
      var isAct = state.popupOpen && b.id === state.popupBuildingId;
      var icon = window.L.divIcon({
        className: 'hpin-wrap',
        html: '<div class="hpin ' + (isAct ? 'active' : '') + '" role="button" tabindex="0" data-pin-id="' + esc(b.id) + '" aria-label="' + esc(shortBuildingName(b) + ' ' + formatBuildingYear(b)) + '">' +
          '<img class="hpin-img" src="' + esc(ph.file) + '" alt="" />' +
          '<span class="hpin-idx">' + esc(idxStr) + '</span>' +
          '<span class="hpin-lbl">' + esc(shortBuildingName(b)) + '</span>' +
        '</div>',
        iconSize: [0, 0],
      });
      var marker = window.L.marker([b.lat, b.lng], { icon: icon }).addTo(leafletMap);
      marker.on('click', function (ev) {
        if (ev && ev.originalEvent) ev.originalEvent.stopPropagation();
        openBuildingPopup(b.id, { fly: false });
      });
      leafletMarkers[b.id] = marker;
    });

    leafletMap.on('move', function () {
      if (state.popupOpen && !state.popupClosing) positionPopupAtPin();
    });
    leafletMap.on('click', function () {
      if (state.popupOpen) closeBuildingPopup();
    });

    setTimeout(function () {
      if (leafletMap) {
        leafletMap.invalidateSize();
        if (state.popupOpen) positionPopupAtPin();
      }
    }, 80);
  }

  // === 流式问答请求 ===
  async function runStreamRequest(opts, onMeta, onDelta) {
    var t0 = performance.now();
    if (opts.clipId) {
      await voiceIndex;
      var clip = clips.find(function (c) { return c.id === opts.clipId && c.lang === opts.lang; });
      if (clip) {
        var ready = {answer:clip.text, citations:clip.citations, entityId:clip.building, elapsed:Math.round(performance.now()-t0), failed:false, refused:false, prepared:true};
        onMeta({citations:clip.citations,entity_id:clip.building,answered:true}, ready.elapsed);
        return ready;
      }
    }
    var res = await fetch('/api/qa/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        corpus: CORPUS,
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
            out.answer = sanitizeUiText(payload.message || '服务暂忙，请稍后重试');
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
    if (dist < 220) box.scrollTop = box.scrollHeight;
  }

  function update_canvas(query) {
    if(!IS_HOTEL)return false;
    const room = /(?:^|[^0-9])([2-6]0[1-9])(?:房|室|号|\b)/i.exec(query);
    const floor = /([2-6])\s*(?:层|楼|F)/i.exec(query);
    if(!room&&!floor&&!/房态|查看客房|show rooms|room status/i.test(query))return false;
    state.quickRoom=room?room[1]:floor?floor[1]+'01':state.quickRoom;
    showHotelMap=false;renderViewer();
    const pane=document.querySelector('hotel-rooms');
    const detail=pane?.shadowRoot?.querySelector('footer')?.textContent;
    if(!detail)return false;
    const session=ensureOrCreateSession(query);
    session.turns.push({id:'room_'+Date.now(),query,answer:(state.lang==='en'?'Sample room status: ':'示例房态：')+detail,citations:[],steps:[]});
    state.composerDraft='';saveStore();renderStream();renderSidebar();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)pane.animate([{opacity:0.45,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:600});
    return true;
  }
  async function askServer(queryText, opts) {
    opts = opts || {};
    var q = (queryText || '').trim();
    if (!q) {
      toast(state.lang === 'en' ? 'Please enter a question' : '请输入您想了解的问题');
      return;
    }
    var hits = detectLocalPii(q);
    if (hits.length) {
      state.composerDraft = q;
      state.piiHits = hits;
      renderPrivacyBarInPlace();
      var inp = document.getElementById('chatInput');
      if (inp) { inp.value = q; inp.focus(); }
      toast(state.lang === 'en'
        ? 'Passport / ID blocked · not uploaded'
        : '已拦截证件号，不会发送 · 可点一键隐去后发送', true);
      return;
    }
    if (state.busy) {
      toast(state.lang === 'en' ? 'Answering current question…' : '正在生成回答，请稍候');
      return;
    }

    if (state.page !== 'studio') {
      state.page = 'studio';
      render();
    }

    state.composerDraft = '';
    state.piiHits = [];
    if(IS_HOTEL && !/报修|退房|投诉|前台|叫车|延迟|清洁|发票|receipt|checkout|check.out|service|repair/i.test(q) && update_canvas(q))return;
    pauseSpeech();
    var sess = ensureOrCreateSession(q);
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
      entityId: opts.explicitBuildingId || null,
      failed: false,
      stepsOpen: false,
      steps: [],
    };
    sess.turns.push(turn);
    const qaStep=window.startTask('检索文献','生成讲解','核对出处');let startedAnswer=false;
    state.busy = true;
    saveStore();
    renderStream();
    renderSidebar();

    var streamRaf = 0;
    var latestFull = '';
    var flewDuringTurn = false;

    function flushStreamingDelta() {
      streamRaf = 0;
      var ansEl = document.querySelector('[data-turn-ans="' + turn.id + '"]');
      if (ansEl) {
        ansEl.innerHTML = formatAnswerHtml(latestFull, true);
        smartScrollBottom(document.getElementById('msgScroll'));
      }
    }

    try {
      var res = await runStreamRequest(
        {
          query: q,
          clipId: opts.clipId,
          lang: state.lang || 'auto',
          building_id: !IS_HOTEL ? (opts.explicitBuildingId || null) : null,
          history: history,
        },
        function (payload, metaMs) {
          if(!startedAnswer){qaStep();startedAnswer=true}
          turn.loading = false;
          turn.citations = payload.citations || [];
          turn.privacyBlocked = !!payload.privacy_warning;
          turn.handoffSuggested = !!payload.suggest_handoff;
          var hitBid = (!payload.privacy_warning)
            ? detectMentionedBuildingId(q, opts.explicitBuildingId || payload.entity_id)
            : null;
          if (hitBid) {
            turn.entityId = hitBid;
            sess.buildingId = hitBid;
          }
          turn.steps = [
            { title: state.lang === 'en' ? 'Archive Retrieval' : '官方档案检索', ms: metaMs },
            { title: state.lang === 'en' ? 'Grounded Synthesis' : '有据回答生成', ms: 0 },
          ];
          var curEl = document.querySelector('[data-turn-id="' + turn.id + '"]');
          if (curEl) {
            curEl.outerHTML = renderTurnHtml(turn);
            smartScrollBottom(document.getElementById('msgScroll'));
          }
          if (hitBid && payload.answered !== false && !IS_HOTEL) {
            flewDuringTurn = true;
            openBuildingPopup(hitBid, { fly: true });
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
      if(!res.failed)qaStep();turn.failed = res.failed;
      turn.answer = sanitizeUiText(res.answer);
      turn.elapsed = res.elapsed;
      turn.refusal = res.refused;
      turn.citations = res.citations || turn.citations;
      turn.handoffSuggested = res.handoffSuggested;
      if (res.prepared) turn.steps = [{title:state.lang === 'en' ? 'Saved guide' : '预制讲解',ms:res.elapsed}];
      if (turn.steps[1]) {
        turn.steps[1].ms = Math.max(12, turn.elapsed - (turn.steps[0] ? turn.steps[0].ms : 10));
      }

      // 对话回答里提到某栋老建筑 -> 地图自动飞过去并打开该建筑弹窗
      if (!turn.failed && !turn.refusal && !turn.privacyBlocked) {
        var ansMention = detectMentionedBuildingId(turn.answer + ' ' + q, turn.entityId);
        if (ansMention) {
          turn.entityId = ansMention;
          sess.buildingId = ansMention;
          if (!flewDuringTurn || state.popupBuildingId !== ansMention || !state.popupOpen) {
            openBuildingPopup(ansMention, { fly: true });
          }
        }
      } else if (turn.refusal && flewDuringTurn) {
        closeBuildingPopup();
      }
    } catch (_) {
      if (streamRaf) { cancelAnimationFrame(streamRaf); streamRaf = 0; }
      turn.loading = false;
      turn.streaming = false;
      turn.failed = true;
      turn.answer = state.lang === 'en' ? 'Service temporarily busy, please tap Retry.' : '讲解服务暂忙，请点击重试';
    }

    qaStep(turn.failed);state.busy = false;
    // The streamed turn is replaced in place, so the composer does not remount.
    const sendButton = document.getElementById('sendBtn');
    if (sendButton) sendButton.disabled = false;
    saveStore();
    if (!turn.failed) persistSessionBackend(sess);

    var doneEl = document.querySelector('[data-turn-id="' + turn.id + '"]');
    if (doneEl) {
      doneEl.outerHTML = renderTurnHtml(turn);
      smartScrollBottom(document.getElementById('msgScroll'));
    } else {
      renderStream();
    }
    renderSidebar();
  }

  // === 前台转接（1 键即刻生成工单 + SSE 双端 1 秒内同步） ===
  function inferHandoffContext() {
    var turns = getActiveTurns();
    var lastTurn = turns.length ? turns[turns.length - 1] : null;
    var lastQ = (lastTurn && lastTurn.query) ? sanitizeUiText(lastTurn.query) : '';
    var draft = (document.getElementById('chatInput') || {}).value || state.composerDraft || '';
    var note = (draft.trim() || lastQ || (state.lang === 'en' ? 'Guest requested front desk assistance' : '住客请求一楼前台协助')).slice(0, 240);
    var low = note.toLowerCase();
    var cat = state.lang === 'en' ? 'Front Desk Assistance' : '前台礼宾协助';
    if (/late check|延迟退房|退房|check-out/.test(low)) cat = 'Late Check-out / 延迟退房';
    else if (/taxi|metro|airport|train|叫车|接机|地铁|交通/.test(low)) cat = 'Transit & Taxi / 路线与叫车';
    else if (/luggage|baggage|行李|寄存/.test(low)) cat = 'Luggage / 行李寄存';
    else if (/walk|tour|guide|导览|讲解|漫步/.test(low)) cat = 'Heritage Walk / 老街导览预约';
    else if (/breakfast|dining|早餐|餐/.test(low)) cat = 'Dining / 早餐与餐饮';
    return { category: cat, note: note };
  }

  async function quickTransferToFrontDesk(customPayload) {
    if (state.sendingTicket) return false;
    var en = state.lang === 'en';
    var roomInputEl = document.getElementById('quickRoomIn');
    if (roomInputEl && roomInputEl.value.trim()) {
      state.quickRoom = roomInputEl.value.trim();
    }
    var ctx = customPayload || inferHandoffContext();
    var guestLabel = (customPayload && customPayload.guest_label) || (en ? 'Hotel Guest' : '住客');
    var roomNum = (customPayload && customPayload.room_number) || state.quickRoom || '306';
    var note = (customPayload && customPayload.note != null) ? customPayload.note : ctx.note;
    var category = (customPayload && customPayload.category) || ctx.category;

    var pii = detectLocalPii(guestLabel + ' ' + roomNum + ' ' + note);
    if (pii.length) {
      toast(en ? 'Passport/ID blocked · not sent' : '检测到证件号，已拦截，不会发送', true);
      return false;
    }

    try {
      state.sendingTicket = true;
      var res = await fetch('/api/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_label: guestLabel,
          room_number: roomNum,
          category: category,
          lang: en ? 'en' : 'zh',
          note: note,
        }),
      });
      var data = await res.json();
      if (!res.ok || !data.ticket) {
        var msg = (data.detail && data.detail.message) || (en ? 'Unable to submit request' : '工单提交未通过');
        toast(msg, true);
        return false;
      }
      var tkt = data.ticket;
      state.myTicketIds[tkt.id] = true;
      upsertHandoffLocal(tkt, false);

      // 在当前对话流插入实时工单状态卡，前台办结时自动变绿回传
      var sess = ensureOrCreateSession(note || (en ? 'Front Desk Request' : '转接一楼前台'));
      sess.turns.push({
        id: 'tkt_turn_' + tkt.id,
        isTicketReceipt: true,
        ticketId: tkt.id,
        ticketCode: tkt.ticket_code,
        roomNumber: tkt.room_number,
        category: tkt.category,
        note: tkt.note,
        status: tkt.status,
        staffReply: tkt.staff_reply || '',
      });
      saveStore();
      renderStream();
      renderSidebar();

      toast(en
        ? ('Transferred to Front Desk · ' + tkt.ticket_code)
        : ('已转前台 · 工单 ' + tkt.ticket_code));
      return true;
    } catch (_) {
      toast(en ? 'Network error, please retry' : '网络异常，请重试', true);
      return false;
    } finally { state.sendingTicket = false; }
  }

  function upsertHandoffLocal(ticket, highlightRow) {
    if (!ticket || !ticket.id) return;
    var idx = state.handoffs.findIndex(function (h) { return Number(h.id) === Number(ticket.id); });
    if (idx >= 0) {
      state.handoffs[idx] = ticket;
    } else {
      state.handoffs.unshift(ticket);
    }
    // 同步更新住客对话流内的工单回执卡
    var changedTurn = false;
    state.sessions.forEach(function (s) {
      (s.turns || []).forEach(function (t) {
        if (t.isTicketReceipt && Number(t.ticketId) === Number(ticket.id)) {
          t.status = ticket.status;
          t.staffReply = ticket.staff_reply || '';
          changedTurn = true;
        }
      });
    });
    if (changedTurn) {
      saveStore();
      if (state.page === 'studio') renderStream();
    }
    if (highlightRow) {
      state.highlightTicketId = ticket.id;
      clearTimeout(upsertHandoffLocal._ht);
      upsertHandoffLocal._ht = setTimeout(function () {
        if (state.highlightTicketId === ticket.id) {
          state.highlightTicketId = null;
        }
      }, 4500);
    }
    renderSidebar();
    if (state.page === 'tickets') renderAdmin();
  }

  async function patchHandoff(id, nextStatus) {
    var target = state.handoffs.find(function (h) { return Number(h.id) === Number(id); });
    var isLate = target && /late check|延迟退房/i.test((target.category || '') + ' ' + (target.note || ''));
    var replyText = nextStatus === 'resolved'
      ? (isLate
        ? (target && target.lang === 'en' ? 'Approved late check-out until 13:30' : '已为您协调延迟退房至 13:30')
        : (target && target.lang === 'en' ? 'Confirmed by 24h Front Desk' : '一楼礼宾前台已为您安排妥当'))
      : '已受理';

    try {
    var res = await fetch('/api/handoff/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus, staff_reply: replyText }),
    });
    if (res.ok) {
      var data = await res.json();
      if (data.ticket) upsertHandoffLocal(data.ticket, false);
      toast((nextStatus==='resolved' ? (state.lang==='en'?'Resolved':'已办结') : (state.lang==='en'?'Accepted':'已受理')) + ' · ' + target.ticket_code);
    } else throw Error();
    } catch (_) { toast(state.lang==='en'?'Update failed. Please retry.':'更新失败，请重试',true); await loadHandoffs();render(); }
  }

  function initSSE() {
    if (typeof window.EventSource === 'undefined') return;
    if (sseSource) {
      try { sseSource.close(); } catch (_) {}
    }
    var es = new window.EventSource('/api/stream?topic=frontdesk');
    sseSource = es;

    es.addEventListener('connected', function () {
      state.sseConnected = true;
      loadHandoffs().then(()=>{if(state.page==='tickets')renderAdmin()});
      if (state.page === 'tickets') renderAdmin();
    });

    es.addEventListener('handoff_created', function (ev) {
      try {
        var payload = JSON.parse(ev.data || '{}');
        if (payload.ticket) {
          var isMine = !!state.myTicketIds[payload.ticket.id];
          upsertHandoffLocal(payload.ticket, true);
          if (!isMine && (state.page === 'tickets' || IS_HOTEL)) {
            toast((state.lang === 'en' ? 'New Front Desk Request · ' : '新转前台工单 · ') + payload.ticket.ticket_code);
          }
        }
      } catch (_) {}
    });

    es.addEventListener('handoff_updated', function (ev) {
      try {
        var payload = JSON.parse(ev.data || '{}');
        if (payload.ticket) {
          var isMine = !!state.myTicketIds[payload.ticket.id];
          upsertHandoffLocal(payload.ticket, false);
          if (isMine && payload.ticket.status === 'resolved') {
            toast((state.lang === 'en' ? 'Front Desk: ' : '前台回复：') + (payload.ticket.staff_reply || 'Resolved'));
          }
        }
      } catch (_) {}
    });

    es.addEventListener('demo_reset', function () {
      Promise.all([loadHandoffs(), loadSessionsFromServer()]).then(render);
    });

    es.onerror = function () {
      state.sseConnected = false;
    };
  }

  // === 界面渲染 ===
  function renderMobileTop() {
    var en = state.lang === 'en';
    var brandName = IS_HOTEL ? (en ? 'Hotel Panoff' : '巴公邸') : (en ? 'Moyi · Jiang\'an Guide' : '墨以 · 江岸老街讲解');
    document.getElementById('mobileTop').innerHTML =
      '<div style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px;color:var(--strong)">' +
        '<span style="color:var(--brand)">' + kicon(IS_HOTEL ? 'home:duotone' : 'landmark:duotone', 16) + '</span>' +
        '<span>' + esc(brandName) + '</span>' +
      '</div>' +
      '<div style="display:flex;gap:6px;align-items:center">' +
        (IS_HOTEL ? '<button type="button" class="seal sm orange-seal" data-action="quick-frontdesk">' + kicon('phone:line', 12) + '<span>' + (en ? 'Front Desk' : '转前台') + '</span></button>' : '') +
        (!IS_HOTEL ? '<button type="button" class="seal sm" data-nav-page="' + (state.page==='sources'?'studio':'sources') + '">' + (state.page==='sources'?(en?'Map':'地图'):(en?'Sources':'出处')) + '</button>' : '') +
        renderLangSegHtml() +
        renderThemeBtnHtml(en) +
      '</div>';
  }

  function renderSidebar() {
    var sbEl = document.getElementById('sidebar');
    sbEl.setAttribute('data-collapsed', state.sidebarCollapsed ? 'true' : 'false');
    var en = state.lang === 'en';
    var pendingCnt = state.handoffs.filter(function (h) { return h.status !== 'resolved'; }).length;
    var srcCnt = getScopedSources().length || (IS_HOTEL ? 24 : 15);

    var brandTitle = IS_HOTEL
      ? (en ? 'Hotel Panoff' : '巴公邸 · 住客助手')
      : (en ? 'Moyi · Jiang\'an' : '墨以 · 江岸老街讲解');
    var brandIcon = IS_HOTEL ? 'home:duotone' : 'landmark:duotone';

    var navHtml = '';
    if (!IS_HOTEL) {
      navHtml =
        '<button type="button" class="og-sb-item ' + (state.page === 'studio' ? 'on' : '') + '" data-sem="cyan" data-nav-page="studio" title="' + (en ? 'Heritage Map & Guide' : '老街地图与晴晴讲解') + '">' +
          '<span class="sb-ic">' + kicon('map:duotone', 17) + '</span>' +
          '<span class="lbl">' + (en ? 'Heritage Map' : '老街地图') + '</span>' +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (state.page === 'sources' ? 'on' : '') + '" data-sem="blue" data-nav-page="sources" title="' + (en ? 'Official Sources Registry' : '官方出处表') + '">' +
          '<span class="sb-ic">' + kicon('file-text:duotone', 17) + '</span>' +
          '<span class="lbl">' + (en ? 'Official Sources' : '官方出处表') + '</span>' +
          '<span class="cnt num">' + srcCnt + '</span>' +
        '</button>';
    } else {
      navHtml =
        '<button type="button" class="og-sb-item ' + (state.page === 'studio' ? 'on' : '') + '" data-sem="purple" data-nav-page="studio" title="' + (en ? 'Concierge & Rooms' : '住客礼宾与客房') + '">' +
          '<span class="sb-ic">' + kicon('compass:duotone', 17) + '</span>' +
          '<span class="lbl">' + (en ? 'Concierge' : '住客礼宾') + '</span>' +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (state.page === 'tickets' ? 'on' : '') + '" data-sem="orange" data-nav-page="tickets" title="' + (en ? 'Front Desk Live Tickets' : '前台工单台账') + '">' +
          '<span class="sb-ic">' + kicon('bell:duotone', 17) + '</span>' +
          '<span class="lbl">' + (en ? 'Front Desk' : '前台工单') + '</span>' +
          (pendingCnt > 0 ? '<span class="cnt num">' + pendingCnt + '</span>' : '') +
        '</button>' +
        '<button type="button" class="og-sb-item ' + (state.page === 'sources' ? 'on' : '') + '" data-sem="blue" data-nav-page="sources" title="' + (en ? 'Official Sources' : '官方出处表') + '">' +
          '<span class="sb-ic">' + kicon('file-text:duotone', 17) + '</span>' +
          '<span class="lbl">' + (en ? 'Sources' : '官方出处表') + '</span>' +
          '<span class="cnt num">' + srcCnt + '</span>' +
        '</button>';
    }

    var uniqueSessions = dedupeSessions(state.sessions);
    var recentHtml = uniqueSessions.length
      ? ('<div class="og-sb-sec">' + (en ? 'Recent Chats' : '近期对话') + '</div>' +
          uniqueSessions.slice(0, 5).map(function (s) {
            return '<button type="button" class="og-sb-item ' + (s.id === state.activeSessionId && state.page === 'studio' ? 'on' : '') + '" data-sem="amber" data-session="' + esc(s.id) + '" title="' + esc(sanitizeUiText(s.title)) + '">' +
              '<span class="sb-ic">' + kicon('book-open:duotone', 16) + '</span>' +
              '<span class="lbl">' + esc((s.isDemo?(en?'Example · ':'示例 · '):'')+sanitizeUiText(s.title)) + '</span>' +
            '</button>';
          }).join(''))
      : '';

    var avatarLetter = IS_HOTEL ? 'P' : '墨';
    if (IS_HOTEL && window.self === window.top) navHtml += '<a class="og-sb-item" target="_top" href="' + (location.hostname.endsWith('.citygenius.top')?'https://hub.citygenius.top':'http://'+location.hostname+':4180') + '/tool?id=house&lang='+state.lang+'"><span class="sb-ic">'+kicon('home:duotone',16)+'</span><span class="lbl">'+(en?'Workspace':'总台工作区')+'</span></a>';
    var avatarName = IS_HOTEL ? (en ? 'Panoff Guest' : '巴公邸礼宾') : (en ? 'Moyi Guide' : '墨以导览员');

    sbEl.innerHTML =
      '<div class="og-sb-head">' +
        '<div class="og-sb-brand" title="' + esc(brandTitle) + '">' +
          '<span class="sb-ic">' + kicon(brandIcon, 17) + '</span>' +
          '<span class="og-sb-brand-txt">' + esc(brandTitle) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="og-sb-body">' +
        navHtml +
        recentHtml +
      '</div>' +
      '<div class="og-sb-bottom">' +
        '<button type="button" class="og-sb-item" data-sem="neutral" data-action="toggle-sidebar" title="' + (state.sidebarCollapsed ? '展开侧栏 (⌘B)' : '收起侧栏 (⌘B)') + '">' +
          '<span class="sb-ic">' + kicon('panel-left:line', 16) + '</span>' +
          '<span class="lbl">' + (state.sidebarCollapsed ? (en ? 'Expand' : '展开侧栏') : (en ? 'Collapse' : '收起侧栏')) + '</span>' +
        '</button>' +
        '<div class="og-sb-account">' +
          '<span class="sb-user-avatar">' + esc(avatarLetter) + '</span>' +
          '<span class="sb-user-name">' + esc(avatarName) + '</span>' +
        '</div>' +
      '</div>';
  }

  function renderClaudeEmptyState() {
    var en = state.lang === 'en';
    if (IS_HOTEL) {
      return (
        '<div class="claude-empty hotel-welcome">' +
          '<button type="button" class="panoff-history" data-quick-bid="bagong_house" data-quick-ask="' + (en ? 'When was Bagong House built and who commissioned it?' : '巴公房子是什么时候建成的？谁出资建造的？') + '">' +
          '<img src="/static/photos/01-bagong.webp" alt=""/><span>' + (en ? 'Explore Bagong House →' : '了解巴公房子的故事 →') + '</span></button>' +
        '</div>'
      );
    }
    return (
      '<div class="claude-empty street-intro">' +
        '<div class="claude-empty-av"><img src="/static/assets/mascot/idle.png" alt="晴晴" /></div>' +
        '<h2>' + (en ? 'Hi, I\'m Qingqing' : '你好，我是晴晴') + '</h2>' +
        '<p>' + (en ? 'Click any historic building pin on the map or ask below—every historical fact cites official records.' : '点地图上的建筑，听一段老街故事。') + '</p>' +
        '<div class="step-123-bar">' +
          '<span class="step-123-node"><span class="step-123-num">1</span><span>' + (en ? 'Tap Pin' : '点老建筑') + '</span></span>' +
          '<span class="step-123-sep">→</span>' +
          '<span class="step-123-node"><span class="step-123-num">2</span><span>' + (en ? 'Listen & Ask' : '听晴晴讲解') + '</span></span>' +
          '<span class="step-123-sep">→</span>' +
          '<span class="step-123-node"><span class="step-123-num">3</span><span>' + (en ? 'Check Sources' : '查官方出处') + '</span></span>' +
        '</div>' +
      '</div>'
    );
  }

  function renderQuickChipsHtml() {
    var en = state.lang === 'en';
    var chips = IS_HOTEL
      ? [
          { bid: 'bagong_house', lbl: en ? 'Check-in & Out' : '入住与退房', q: en ? 'What are the check-in and check-out times, and can I request late check-out?' : '酒店入住和退房时间是几点？可以申请延迟退房吗？' },
          { bid: 'bagong_house', lbl: en ? 'Breakfast' : '早餐时段', q: en ? 'Is breakfast served at Hotel Panoff and what options are available?' : '酒店早餐几点供应？是什么形式？' },
          { bid: 'song_qingling', lbl: en ? 'Nearby Walk' : '周边漫步', q: en ? 'What historic attractions are within walking distance of Bagong House?' : '巴公房子周边步行能逛哪些老建筑与景点？' },
          { bid: 'bagong_house', lbl: en ? 'Metro & Transit' : '地铁与交通', q: en ? 'How do I get to Hotel Panoff by metro or ferry?' : '怎么坐地铁过来巴公房子？附近有轮渡码头吗？' },
        ]
      : [
          { bid: 'bagong_house', lbl: en ? 'Bagong House 1901–1910' : '巴公房子 1901–1910', q: en ? 'When was Bagong House built and who commissioned it?' : '巴公房子是什么时候建成的？谁出资建造的？' },
          { bid: 'pinghe_packing', lbl: en ? 'Pinghe Packing Plant' : '平和打包厂旧址', q: en ? 'When was the Pinghe Packing Plant built and how is it used today?' : '平和打包厂旧址是哪一年建造的？现在活化改造成什么空间了？' },
          { bid: 'august_7', lbl: en ? 'August 7th Site' : '八七会议会址', q: en ? 'Where is the Site of the August 7th Conference located and what happened in 1927?' : '八七会议会址在哪里？1927年这里发生了什么历史事件？' },
        ];
    return (
      '<div class="og-quick-strip" role="group">' +
        chips.map(function (c, i) {
          var clipId = (IS_HOTEL ? ['bg_checkin_checkout','bg_breakfast','bg_nearby_sights','bg_address_transit'] : ['os_bagong_history','os_pinghe_history','os_aug7_history'])[i];
          return '<button type="button" class="og-quick-chip" data-clip="' + clipId + '" data-quick-ask="' + esc(c.q) + '" data-quick-bid="' + esc(c.bid) + '">' +
            kicon('sparkles:line', 11) +
            '<span>' + esc(c.lbl) + '</span>' +
          '</button>';
        }).join('') +
      '</div>'
    );
  }

  function renderPrivacyBarHtml() {
    if (!state.piiHits.length) return '';
    var en = state.lang === 'en';
    return (
      '<div class="privacy-guard-bar is-blocked" role="alert">' +
        '<span style="display:inline-flex;align-items:center;gap:5px;font-weight:600">' +
          kicon('shield:duotone', 14) +
          '<span>' + (en ? 'Passport/ID blocked (not sent)' : '已拦截证件号，不会发送') + '</span>' +
        '</span>' +
        '<button type="button" class="seal sm warn-seal" data-action="mask-and-send">' +
          '<span>' + (en ? 'Mask & Send' : '一键隐去并发送') + '</span>' +
        '</button>' +
      '</div>'
    );
  }

  function renderPrivacyBarInPlace() {
    var slot = document.getElementById('privacyGuardSlot');
    if (slot) slot.innerHTML = renderPrivacyBarHtml();
  }

  function renderTurnHtml(t) {
    var en = state.lang === 'en';
    if (t.isTicketReceipt) {
      var isRes = t.status === 'resolved';
      return (
        '<div class="og-turn" data-turn-id="' + esc(t.id) + '">' +
          '<div class="live-tkt-card ' + (isRes ? 'is-resolved' : '') + '">' +
            '<div class="live-tkt-head">' +
              '<span style="display:inline-flex;align-items:center;gap:5px">' +
                kicon('bell:duotone', 14) +
                '<span class="num">' + esc(t.ticketCode) + '</span>' +
                '<span>· ' + esc(t.roomNumber ? ('Room ' + t.roomNumber) : '') + '</span>' +
              '</span>' +
              '<span class="pill-tag ' + (isRes ? 'ok' : 'pending') + '">' +
                (isRes ? (en ? 'Resolved' : '已办结') : (en ? 'Front Desk Notified' : '前台受理中')) +
              '</span>' +
            '</div>' +
            '<div class="muted">' + esc(sanitizeUiText(t.category + (t.note ? (' · ' + t.note) : ''))) + '</div>' +
            (t.staffReply ? '<div style="font-weight:600;color:var(--ok-ink);margin-top:2px">' + (en ? 'Front Desk: ' : '前台回复：') + esc(sanitizeUiText(t.staffReply)) + '</div>' : '') +
          '</div>' +
        '</div>'
      );
    }

    var ansLang = detectLangOfText(t.answer || t.query);
    var citeCount = (t.citations || []).length;
    var statusLabel = t.loading
      ? (ansLang === 'en' ? 'Checking verified archives…' : '正在检索官方档案…')
      : t.streaming
        ? (ansLang === 'en' ? 'Writing answer…' : '正在生成讲解…')
        : (citeCount
          ? (ansLang === 'en' ? (citeCount + ' official sources') : (citeCount + ' 份官方出处'))
          : (ansLang === 'en' ? 'Archive checked' : '已完成核验'));

    var traceHtml = (t.loading || t.streaming)
      ? '<div class="og-steps-pill"><span class="og-dots"><i></i><i></i><i></i></span><span>' + esc(statusLabel) + '</span></div>'
      : '<div class="voice-row"><button type="button" class="og-steps-pill" data-toggle-trace="' + esc(t.id) + '"><i class="dot-ok"></i><span>' + esc(statusLabel) + '</span>' + kicon('chevron-down:line', 11) + '</button>' +
        (t.failed || !t.answer ? '' : '<button type="button" class="og-steps-pill voice-toggle" data-voice-key="t:' + esc(t.id) + '" data-idle="' + (en ? 'Listen' : '朗读') + '" data-speak-turn="' + esc(t.id) + '">' + kicon('volume-2:line', 12) + '<span>' + (en ? 'Listen' : '朗读') + '</span></button>' + voiceMeter()) + '</div>' +
        (t.stepsOpen ? '<div class="og-trace">' + (t.steps || []).map(function (s) {
          return '<div class="og-trace-row"><span>' + esc(s.title) + '</span><span class="num">' + (s.ms ? '已完成' : '进行中') + '</span></div>';
        }).join('') + '</div>' : '');


    var actionsRow = '';
    if (!t.loading && !t.streaming && !t.failed) {
      actionsRow =
        '<div class="og-turn-foot">' +
          (t.citations || []).slice(0, 3).map(function (c, idx) {
            var jumpBid = (c.entity_id && getBuildingById(c.entity_id)) ? c.entity_id : (t.entityId || 'bagong_house');
            return '<button type="button" class="og-cite-chip" data-cite-jump="' + esc(jumpBid) + '" data-cite-idx="' + idx + '" title="' + esc(sanitizeUiText(c.title || '')) + '">' +
              '<span class="num" style="font-weight:700">[' + (idx + 1) + ']</span>' +
              '<span>' + esc(sanitizeUiText(c.title || '')) + '</span>' +
            '</button>';
          }).join('') +
          ((IS_HOTEL || t.handoffSuggested)
            ? '<button type="button" class="seal sm orange-seal" data-action="quick-frontdesk">' +
                kicon('phone:line', 12) +
                '<span>' + (ansLang === 'en' ? 'Transfer to Front Desk' : '转前台') + '</span>' +
              '</button>'
            : '') +
        '</div>';
    }

    var bodyHtml = t.loading ? '' : (
      '<div class="og-answer">' +
        (t.failed
          ? '<div class="og-refusal" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span>' + esc(t.answer) + '</span><button type="button" class="seal sm warn-seal" data-retry-q="' + esc(t.query) + '"><span>' + (en ? 'Retry' : '重试') + '</span></button></div>'
          : (t.refusal || t.privacyBlocked
            ? '<div class="og-refusal" data-turn-ans="' + esc(t.id) + '">' + formatAnswerHtml(t.answer, t.streaming) + '</div>'
            : '<div data-turn-ans="' + esc(t.id) + '">' + formatAnswerHtml(t.answer, t.streaming) + '</div>')) +
        actionsRow +
      '</div>'
    );

    var avHtml = (t.loading || t.streaming)
      ? '<video src="/static/assets/mascot/thinking.webm" autoplay loop muted playsinline></video>'
      : '<img src="/static/assets/mascot/idle.png" alt="晴晴" />';

    return (
      '<div class="og-turn" data-turn-id="' + esc(t.id) + '">' +
        '<div class="og-user">' + esc(sanitizeUiText(t.query)) + '</div>' +
        '<div class="og-ai-row">' +
          '<div class="og-ai-av">' + avHtml + '</div>' +
          '<div class="og-ai-col">' + traceHtml + bodyHtml + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderStream() {
    var pane = document.getElementById('streamPane');
    if (state.page !== 'studio') {
      pane.classList.add('hidden');
      return;
    }
    pane.classList.remove('hidden');

    var en = state.lang === 'en';
    var turns = getActiveTurns();
    var curInput = document.getElementById('chatInput');
    var draftVal = curInput ? curInput.value : state.composerDraft;

    var headTitle = IS_HOTEL
      ? (en ? 'Qingqing · Hotel Concierge' : '晴晴 · 巴公邸住客礼宾')
      : (en ? 'Qingqing · Heritage Guide' : '晴晴 · 老街讲解');

    pane.innerHTML =
      '<header class="og-stream-top">' +
        '<div class="stream-title-row">' +
          '<i class="' + (state.busy ? 'dot-busy' : 'dot-ok') + '"></i>' +
          '<strong style="font-size:13.5px;color:var(--strong)">' + esc(headTitle) + '</strong>' +
        '</div>' +
        '<button type="button" class="ghost sm" data-action="new-chat">' +
          kicon('sparkles:line', 12) +
          '<span>' + (en ? 'New Chat' : '新对话') + '</span>' +
        '</button>' +
      '</header>' +
      '<div class="og-messages" id="msgScroll">' +
        (turns.length ? turns.map(renderTurnHtml).join('') : renderClaudeEmptyState()) +
      '</div>' +
      '<div class="og-dock">' +
        renderQuickChipsHtml() +
        '<div id="privacyGuardSlot">' + renderPrivacyBarHtml() + '</div>' +
        '<div class="og-composer">' +
          '<textarea id="chatInput" class="og-input" rows="2" placeholder="' +
            (IS_HOTEL
              ? (en ? 'Ask about check-in, breakfast, metro, or Lihuangpi walks…' : '提问入住退房、早餐、地铁交通或周边漫步…')
              : (en ? 'Ask about any of the 10 historic buildings in English or 中文…' : '问问 10 栋江岸老建筑的建造历史、建筑故事或官方出处…')) +
          '">' + esc(draftVal) + '</textarea>' +
          '<div class="og-comp-foot">' +
            '<div class="og-comp-tools">' +
              (IS_HOTEL
                ? '<button type="button" class="og-tool-pill is-frontdesk" data-action="quick-frontdesk" title="' + (en ? 'Instant 1-click handoff to 24h Front Desk' : '一键转一楼 24h 前台') + '">' +
                    kicon('phone:line', 12) +
                    '<span>' + (en ? 'Transfer to Front Desk' : '转前台') + '</span>' +
                  '</button>'
                : '') +
              '<button type="button" class="og-tool-pill ' + (state.recording ? 'is-recording' : '') + '" data-action="voice-btn" title="' + (en ? 'Voice input or audio guide' : '语音提问 / 朗读讲解') + '">' +
                kicon('mic:line', 13) +
                '<span>' + (state.recording ? (en ? 'Listening…' : '倾听中…') : (en ? 'Voice' : '语音')) + '</span>' +
              '</button>' +
            '</div>' +
            '<button type="button" class="og-send-btn" id="sendBtn" aria-label="' + (en ? 'Send' : '发送') + '"' + (state.busy ? ' disabled' : '') + '>' +
              kicon('send:line', 13) +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var sc = document.getElementById('msgScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function renderHotelConciergeCardHtml() {
    if (!IS_HOTEL) return '';
    var en = state.lang === 'en';
    var services = [
      { id: 'checkin', sem: 'purple', icon: 'clock:duotone', lbl: en ? 'Check-in' : '入住退房', sub: '15:00 / 12:00', q: en ? 'What are the check-in and check-out times?' : '酒店入住和退房时间是几点？' },
      { id: 'breakfast', sem: 'amber', icon: 'sparkles:duotone', lbl: en ? 'Breakfast' : '早餐服务', sub: '07:00–10:30', q: en ? 'Is breakfast served at Hotel Panoff and what style is it?' : '酒店提供早餐吗？早餐是什么形式？' },
      { id: 'nearby', sem: 'cyan', icon: 'map:duotone', lbl: en ? 'Nearby' : '周边漫步', sub: en ? '5-min walk' : '步行 5 分钟', q: en ? 'What attractions are within walking distance of the hotel?' : '巴公房子周边步行能逛哪些景点？' },
      { id: 'transit', sem: 'blue', icon: 'compass:duotone', lbl: en ? 'Transit' : '地铁交通', sub: en ? 'Line 1 / 2 / 6' : '大智路/江汉路', q: en ? 'How do I get to Bagong House by metro?' : '巴公房子怎么坐地铁过来？' },
    ];
    return (
      '<aside class="hotel-concierge-float" aria-label="' + (en ? 'Guest Services' : '住客礼宾快捷服务') + '">' +
        '<div class="hcf-head">' +
          '<span class="hcf-title">' + (en ? 'Bagong House · 1901–1910' : '巴公邸住客服务 · 1901–1910') + '</span>' +
          '<button type="button" class="ghost sm" style="height:24px;padding:0 7px;font-size:11px" data-action="open-desk-drawer">' + (en ? 'Custom Note' : '填备注') + '</button>' +
        '</div>' +
        '<div class="hcf-grid">' +
          services.map(function (sv) {
            return '<button type="button" class="hcf-tile" data-sem="' + sv.sem + '" data-quick-ask="' + esc(sv.q) + '" data-quick-bid="bagong_house">' +
              '<span class="hcf-tile-ic">' + kicon(sv.icon, 15) + '</span>' +
              '<span class="hcf-tile-txt">' +
                '<div class="hcf-tile-lbl">' + esc(sv.lbl) + '</div>' +
                '<div class="hcf-tile-sub num">' + esc(sv.sub) + '</div>' +
              '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div class="hcf-desk-row">' +
          '<input id="quickRoomIn" class="hcf-room-in num" value="' + esc(state.quickRoom) + '" placeholder="' + (en ? 'Room' : '房号') + '" aria-label="' + (en ? 'Room number' : '房间号') + '" />' +
          '<button type="button" class="hcf-desk-btn" data-action="quick-frontdesk">' +
            kicon('phone:line', 14) +
            '<span>' + (en ? 'Transfer to Front Desk' : '一键转前台') + '</span>' +
          '</button>' +
        '</div>' +
      '</aside>'
    );
  }

  document.addEventListener('room-selected', function(e){
    if (!IS_HOTEL || !/^[2-6]0[1-9]$/.test(e.detail)) return;
    state.quickRoom = state.handoffForm.room_number = e.detail;
    saveStore();
  });
  var showHotelMap = false;
  function renderViewer() {
    var pane = document.getElementById('viewerPane');
    if (state.page !== 'studio') {
      pane.classList.add('hidden');
      if (leafletMap) {
        try { leafletMap.remove(); } catch (_) {}
        leafletMap = null;
        leafletPolyline = null;
        leafletMarkers = {};
      }
      return;
    }
    pane.classList.remove('hidden');
    var en = state.lang === 'en';

    if (IS_HOTEL && !showHotelMap) {
      if (leafletMap) { leafletMap.remove(); leafletMap = null; leafletMarkers = {}; leafletPolyline = null; }
      pane.setAttribute('aria-label', en ? 'Guest rooms' : '客房楼层');
      pane.innerHTML = '<div class="hotel-stage"><div class="room-tools">' + renderLangSegHtml() + renderThemeBtnHtml(en) + '<button class="ghost sm" data-room-map>' + (en ? 'Map' : '地图') + '</button></div><hotel-rooms room="' + esc(state.quickRoom) + '" lang="' + (en ? 'en' : 'zh') + '"></hotel-rooms></div>';
      return;
    }
    pane.innerHTML =
      '<div class="hmap-stage" id="hmapStage">' +
        '<div id="heritageMap" class="hmap-canvas"></div>' +
        (IS_HOTEL ? '<button class="ghost sm room-back" data-room-map>' + (en ? '← Rooms' : '← 房态') + '</button>' : '') +
        '<div class="map-float-ctrls">' +
          '<button type="button" class="hmap-chip" data-action="fit-map">' +
            kicon('map:duotone', 14) +
            '<span>' + (en ? 'Fit All 10' : '全览 10 栋') + '</span>' +
          '</button>' +
          renderLangSegHtml() +
          renderThemeBtnHtml(en) +
        '</div>' +
        '<div id="mapPopupSlot"></div>' +
        '<div class="hmap-attr">' + esc(state.mapAttribution) + '</div>' +
      '</div>';

    initLeafletMap();
    if (state.popupOpen) {
      renderPopupInPlace();
    }
  }

  function renderPagerHtml(page, totalPages, totalItems, unit, attrName) {
    var en = state.lang === 'en';
    var safeTotal = Math.max(1, totalPages);
    var cur = Math.min(Math.max(1, page), safeTotal);
    var nums = [];
    for (var i = 1; i <= safeTotal; i++) nums.push(i);
    return (
      '<div class="adm-pager">' +
        '<span class="adm-pager-info num">' +
          (en ? ('Page ' + cur + ' / ' + safeTotal + ' · ' + totalItems + ' items') : ('第 ' + cur + ' / ' + safeTotal + ' 页 · 共 ' + totalItems + ' ' + unit)) +
        '</span>' +
        '<div class="adm-pager-btns">' +
          '<button type="button" class="adm-page-btn" ' + attrName + '="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>' + (en ? 'Prev' : '上一页') + '</button>' +
          nums.map(function (n) {
            return '<button type="button" class="adm-page-btn ' + (n === cur ? 'on' : '') + '" ' + attrName + '="' + n + '">' + n + '</button>';
          }).join('') +
          '<button type="button" class="adm-page-btn" ' + attrName + '="' + (cur + 1) + '"' + (cur >= safeTotal ? ' disabled' : '') + '>' + (en ? 'Next' : '下一页') + '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderAdmin() {
    var pane = document.getElementById('adminPane');
    if (state.page !== 'tickets' && state.page !== 'sources') {
      pane.classList.add('hidden');
      syncUrlState();
      return;
    }
    pane.classList.remove('hidden');

    var activeEl = document.activeElement;
    var activeId = activeEl && pane.contains(activeEl) ? activeEl.id : '';
    var selStart = activeId && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
    var selEnd = activeId && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

    var en = state.lang === 'en';

    if (state.page === 'tickets') {
      var allTickets = state.handoffs;
      var pendingCnt = allTickets.filter(function (h) { return h.status !== 'resolved'; }).length;
      var resolvedCnt = allTickets.length - pendingCnt;
      var filteredTickets = getFilteredTickets();
      var tktTotalPages = Math.max(1, Math.ceil(filteredTickets.length / TICKET_PAGE_SIZE));
      if (state.ticketPage > tktTotalPages) state.ticketPage = tktTotalPages;
      var tktStart = (state.ticketPage - 1) * TICKET_PAGE_SIZE;
      var pageTickets = filteredTickets.slice(tktStart, tktStart + TICKET_PAGE_SIZE);

      pane.innerHTML =
        '<header class="adm-top">' +
          '<div class="adm-title-group">' +
            '<strong style="font-size:15px;color:var(--strong)">' + (en ? 'Front Desk Concierge Tickets' : '巴公邸一楼前台工单台账') + '</strong>' +
            '<div class="adm-pending-hero">' +
              '<span class="adm-pending-lbl">' + (en ? 'Pending' : '待办') + '</span>' +
              '<span class="adm-pending-num num" id="pendingHeroCount">' + pendingCnt + '</span>' +
            '</div>' +
            '<span class="sse-live-indicator"><i class="dot-ok"></i><span>' + (en ? 'Live Sync' : '实时同步') + '</span></span>' +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center">' +
            renderLangSegHtml() +
            renderThemeBtnHtml(en) +
          '</div>' +
        '</header>' +
        '<div class="adm-body">' +
          '<div class="adm-toolbar">' +
            '<div class="adm-seg-group" role="group">' +
              '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'all' ? 'on' : '') + '" data-tkt-status="all"><span>' + (en ? 'All' : '全部') + '</span><span class="num muted">' + allTickets.length + '</span></button>' +
              '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'pending' ? 'on' : '') + '" data-tkt-status="pending"><span>' + (en ? 'Pending' : '待办') + '</span><span class="num muted">' + pendingCnt + '</span></button>' +
              '<button type="button" class="adm-seg-pill ' + (state.ticketStatus === 'resolved' ? 'on' : '') + '" data-tkt-status="resolved"><span>' + (en ? 'Resolved' : '已办结') + '</span><span class="num muted">' + resolvedCnt + '</span></button>' +
            '</div>' +
            '<input id="adminTicketSearchIn" class="field-in" style="width:240px" value="' + esc(state.ticketSearch) + '" placeholder="' + (en ? 'Search ticket, room, or note…' : '搜索工单号、住客、房号或事项…') + '" />' +
            '<button type="button" class="ghost sm" style="margin-left:auto" data-action="open-desk-drawer">' +
              kicon('phone:line', 12) +
              '<span>' + (en ? 'New Ticket' : '登记工单') + '</span>' +
            '</button>' +
          '</div>' +
          '<div class="adm-table-wrap">' +
            '<table class="adm-table">' +
              '<thead><tr>' +
                renderSortTh('tickets', 'ticket_code', en ? 'Ticket' : '工单编号', state.ticketSort) +
                renderSortTh('tickets', 'guest', en ? 'Guest / Room' : '住客 / 房号', state.ticketSort) +
                renderSortTh('tickets', 'category', en ? 'Category' : '礼宾事项', state.ticketSort) +
                renderSortTh('tickets', 'note', en ? 'Request Note' : '需求备注', state.ticketSort) +
                renderSortTh('tickets', 'created_at', en ? 'Time' : '提交时间', state.ticketSort) +
                renderSortTh('tickets', 'status', en ? 'Status' : '状态', state.ticketSort) +
                '<th>' + (en ? 'Action' : '操作') + '</th>' +
              '</tr></thead>' +
              '<tbody>' +
                (pageTickets.length ? pageTickets.map(function (h) {
                  var isResolved = h.status === 'resolved';
                  var isNewRow = Number(state.highlightTicketId) === Number(h.id);
                  return '<tr class="' + (isNewRow ? 'tr-live-new' : '') + '" data-ticket-row="' + esc(h.ticket_code) + '">' +
                    '<td class="num" style="font-weight:700;color:var(--strong)">' + esc(h.ticket_code) + '</td>' +
                    '<td style="font-weight:600">' + esc(sanitizeUiText(h.guest_label + ' · ' + h.room_number)) + '</td>' +
                    '<td>' + esc(sanitizeUiText(h.category)) + '</td>' +
                    '<td class="muted wrap-cell">' + esc(sanitizeUiText(h.note || '—')) + '</td>' +
                    '<td class="muted num">' + esc(formatTicketTime(h.created_at)) + '</td>' +
                    '<td><span class="pill-tag ' + (isResolved ? 'ok' : 'pending') + '">' + (isResolved ? (en ? 'Resolved' : '已办结') : (en ? 'Pending' : '待办')) + '</span></td>' +
                    '<td>' +
                      (!isResolved
                        ? '<button type="button" class="seal sm" data-patch-id="' + h.id + '" data-patch-st="resolved">' + kicon('check:line', 12) + '<span>' + (en ? 'Resolve' : '办结') + '</span></button>'
                        : '<span class="dim">' + (en ? 'Done' : '已完成') + '</span>') +
                    '</td>' +
                  '</tr>';
                }).join('') : '<tr><td colspan="7" class="muted" style="text-align:center;padding:22px">' + (en ? 'No tickets match current filter' : '暂无匹配工单') + '</td></tr>') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          renderPagerHtml(state.ticketPage, tktTotalPages, filteredTickets.length, '单', 'data-tkt-page') +
        '</div>';
    } else {
      // 官方出处表独立页（干净表格 + 导出 MD / CSV）
      var scopedSrc = getScopedSources();
      var entityCounts = {};
      var entityOrder = [];
      scopedSrc.forEach(function (r) {
        var meta = resolveSourceEntityMeta(r);
        if (!entityCounts[meta.key]) {
          entityCounts[meta.key] = { count: 0, label: meta.label };
          entityOrder.push(meta.key);
        }
        entityCounts[meta.key].count += 1;
      });
      var allLbl = en ? ('All Landmarks (' + scopedSrc.length + ')') : ('全部建筑与专题 (' + scopedSrc.length + ')');
      var entityOpts = [{ value: 'all', label: allLbl }].concat(
        entityOrder.map(function (k) {
          return { value: k, label: entityCounts[k].label + ' (' + entityCounts[k].count + ')' };
        })
      );
      var curEntityLbl = state.sourceEntity === 'all'
        ? allLbl
        : ((entityCounts[state.sourceEntity] && entityCounts[state.sourceEntity].label) || state.sourceEntity);

      var filteredSources = getFilteredSources();
      var srcTotalPages = Math.max(1, Math.ceil(filteredSources.length / SOURCE_PAGE_SIZE));
      if (state.sourcePage > srcTotalPages) state.sourcePage = srcTotalPages;
      var srcStart = (state.sourcePage - 1) * SOURCE_PAGE_SIZE;
      var pageSources = filteredSources.slice(srcStart, srcStart + SOURCE_PAGE_SIZE);
      var exportCorpusParam = IS_HOTEL ? '' : 'corpus=old_street&';

      pane.innerHTML =
        '<header class="adm-top">' +
          '<div class="adm-title-group">' +
            '<strong style="font-size:15px;color:var(--strong)">' + (en ? 'Official Historical Sources' : '官方文献与史实出处表') + '</strong>' +
            '<span class="muted num" style="font-size:12.5px">' + scopedSrc.length + (en ? ' verified records' : ' 条权威档案') + '</span>' +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center">' +
            '<a class="ghost sm" href="/api/sources?' + exportCorpusParam + 'format=md" download>' + kicon('download:line', 12) + '<span>' + (en ? 'Export MD' : '导出 MD') + '</span></a>' +
            '<a class="seal sm" href="/api/sources?' + exportCorpusParam + 'format=csv" download>' + kicon('download:line', 12) + '<span>' + (en ? 'Export CSV' : '导出 CSV') + '</span></a>' +
            renderLangSegHtml() +
            renderThemeBtnHtml(en) +
          '</div>' +
        '</header>' +
        '<div class="adm-body">' +
          '<div class="adm-toolbar">' +
            cselHtml('srcEntity', curEntityLbl, entityOpts, state.sourceEntity) +
            '<input id="adminSourceSearchIn" class="field-in" style="width:256px" value="' + esc(state.sourceSearch) + '" placeholder="' + (en ? 'Search document, authority, or landmark…' : '检索文献名称、发布机构或建筑…') + '" />' +
            (state.sourceSearch || state.sourceEntity !== 'all'
              ? '<button type="button" class="ghost sm" data-action="reset-source-filter">' + kicon('x:line', 12) + '<span>' + (en ? 'Reset' : '重置') + '</span></button>'
              : '') +
          '</div>' +
          '<div class="adm-table-wrap">' +
            '<table class="adm-table">' +
              '<thead><tr>' +
                renderSortTh('sources', 'seq', en ? 'No.' : '序号', state.sourceSort) +
                renderSortTh('sources', 'entity', en ? 'Landmark / Topic' : '关联建筑', state.sourceSort) +
                renderSortTh('sources', 'title', en ? 'Official Document' : '官方文献出处', state.sourceSort) +
                renderSortTh('sources', 'org', en ? 'Authority' : '权威发布机构', state.sourceSort) +
                renderSortTh('sources', 'ref', en ? 'Archive Index' : '档案索引', state.sourceSort) +
              '</tr></thead>' +
              '<tbody>' +
                (pageSources.length ? pageSources.map(function (r) {
                  var meta = resolveSourceEntityMeta(r);
                  return '<tr>' +
                    '<td class="num muted">' + esc(r._seqCode) + '</td>' +
                    '<td style="font-weight:600;color:var(--strong)">' + esc(meta.label) + '</td>' +
                    '<td class="wrap-cell" style="font-weight:600">' + esc(sanitizeUiText(r.title)) + '</td>' +
                    '<td class="muted">' + esc(sanitizeUiText(r.org)) + '</td>' +
                    '<td class="muted">' + esc(sanitizeUiText(r.ref)) + '</td>' +
                  '</tr>';
                }).join('') : '<tr><td colspan="5" class="muted" style="text-align:center;padding:22px">' + (en ? 'No matching sources' : '暂无匹配文献') + '</td></tr>') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          renderPagerHtml(state.sourcePage, srcTotalPages, filteredSources.length, '条', 'data-src-page') +
        '</div>';
    }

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

  function renderDeskDrawer() {
    var root = document.getElementById('deskDrawerRoot');
    if (!root) return;
    root.classList.toggle('open', !!state.deskDrawerOpen);
    root.setAttribute('aria-hidden', state.deskDrawerOpen ? 'false' : 'true');
    if (!state.deskDrawerOpen) {
      root.innerHTML = '';
      return;
    }
    var en = state.lang === 'en';
    var cats = [
      'Late Check-out / 延迟退房',
      'Transit & Taxi / 路线与叫车',
      'Luggage / 行李寄存',
      'Heritage Walk / 老街导览预约',
    ];
    root.innerHTML =
      '<div class="desk-backdrop" data-action="close-desk-drawer"></div>' +
      '<aside class="desk-panel" role="dialog" aria-modal="true">' +
        '<header class="desk-head">' +
          '<strong style="font-size:14px;color:var(--strong)">' + (en ? '24h Front Desk Request' : '巴公邸一楼前台请求') + '</strong>' +
          '<button type="button" class="ghost sm" data-action="close-desk-drawer">' + kicon('x:line', 13) + '</button>' +
        '</header>' +
        '<div class="desk-body">' +
          '<div style="display:grid;grid-template-columns:1fr 100px;gap:8px">' +
            '<div><div class="muted" style="font-size:11.5px;margin-bottom:4px">' + (en ? 'Guest Name' : '住客称呼') + '</div><input id="hfGuest" class="field-in" value="' + esc(state.handoffForm.guest_label) + '" placeholder="' + (en ? 'e.g. Ms. Clara' : '如：周先生') + '" /></div>' +
            '<div><div class="muted" style="font-size:11.5px;margin-bottom:4px">' + (en ? 'Room' : '房号') + '</div><input id="hfRoom" class="field-in num" value="' + esc(state.handoffForm.room_number) + '" placeholder="306" /></div>' +
          '</div>' +
          '<div><div class="muted" style="font-size:11.5px;margin-bottom:4px">' + (en ? 'Service Category' : '礼宾事项') + '</div>' +
            cselHtml('hfCat', state.handoffForm.category, cats.map(function (c) { return { value: c, label: c }; }), state.handoffForm.category) +
          '</div>' +
          '<div><div class="muted" style="font-size:11.5px;margin-bottom:4px">' + (en ? 'Request Note' : '需求备注') + '</div><input id="hfNote" class="field-in" value="' + esc(state.handoffForm.note) + '" placeholder="' + (en ? 'e.g. 13:30 late check-out' : '如：申请延迟至 13:30 退房') + '" /></div>' +
          (state.deskPiiHits.length
            ? '<div class="privacy-guard-bar is-blocked">' +
                '<span>' + (en ? 'ID/Passport blocked' : '已拦截证件号输入') + '</span>' +
                '<button type="button" class="seal sm warn-seal" data-action="mask-desk-pii">' + (en ? 'Mask ID' : '隐去证件号') + '</button>' +
              '</div>'
            : '') +
          '<button type="button" class="hcf-desk-btn" id="submitDrawerHandoffBtn" style="width:100%">' +
            kicon('send:line', 13) +
            '<span>' + (en ? 'Send to Front Desk' : '立即转达一楼前台') + '</span>' +
          '</button>' +
        '</div>' +
      '</aside>';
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
        var nextW = Math.max(320, Math.min(540, Math.round(startW + (ev.clientX - startX))));
        state.streamWidth = nextW;
        document.documentElement.style.setProperty('--stream-w', nextW + 'px');
        if (leafletMap) leafletMap.invalidateSize();
        if (state.popupOpen) positionPopupAtPin();
      }
      function onUp(ev) {
        try { handle.releasePointerCapture(ev.pointerId); } catch (_) {}
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-split');
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        if (leafletMap) leafletMap.invalidateSize();
        if (state.popupOpen) positionPopupAtPin();
      }
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
  }

  function render() {
    syncDocumentMeta();
    document.documentElement.style.setProperty('--stream-w', state.streamWidth + 'px');
    var splitEl = document.getElementById('splitHandle');
    if (splitEl) splitEl.classList.toggle('hidden', state.page !== 'studio');
    renderMobileTop();
    renderSidebar();
    renderStream();
    renderViewer();
    renderAdmin();
    renderDeskDrawer();
    initSplitResizer();
    syncUrlState();
  }

  // === 数据拉取 ===
  function reconcileReceipts() {
    if(!IS_HOTEL)return;
    var byCode = new Map(state.handoffs.map(h=>[h.ticket_code,h]));
    var changed = false;
    for (var s of state.sessions) for (var t of s.turns||[]) {
      if(!t.isTicketReceipt)continue;
      state.myTicketIds[t.ticketId]=true;
      var h=byCode.get(t.ticketCode);
      if (!h || h.id!==t.ticketId || t.status==='resolved' && h.status!=='resolved')continue;
      if(t.status!==h.status || t.staffReply!==(h.staff_reply||'')){
        t.status=h.status;t.staffReply=h.staff_reply||'';changed=true;
      }
    }
    if(changed){saveStore();if(state.page==='studio')renderStream()}
  }
  async function loadHandoffs() {
    try {
      var r = await fetch('/api/handoff');
      if (r.ok) {state.handoffs = (await r.json()).items || [];reconcileReceipts();}
    } catch (_) {}
  }

  async function loadSources() {
    try {
      var r = await fetch('/api/sources');
      if (r.ok) state.sources = (await r.json()).items || [];
    } catch (_) {}
  }

  async function loadSessionsFromServer() {
    try {
      var r = await fetch('/api/sessions?corpus=' + encodeURIComponent(CORPUS));
      if (r.ok) {
        var remote = (await r.json()).items || [];
        state.sessions = dedupeSessions(IS_HOTEL?state.sessions.concat(remote):remote.concat(state.sessions)).slice(0, 12);
        saveStore();
      }
    } catch (_) {}
  }

  // === 交互事件绑定 ===
  function submitComposerInput() {
    var input = document.getElementById('chatInput');
    if (!input) return;
    var v = input.value;
    if (!v.trim()) {
      toast(state.lang === 'en' ? 'Please enter a question' : '请先输入问题');
      input.focus();
      return;
    }
    var hits = detectLocalPii(v);
    if (hits.length) {
      state.composerDraft = v;
      state.piiHits = hits;
      renderPrivacyBarInPlace();
      toast(state.lang === 'en'
        ? 'Passport / ID blocked · not sent'
        : '检测到证件号，已拦截，不会发送', true);
      return;
    }
    input.value = '';
    state.composerDraft = '';
    state.piiHits = [];
    renderPrivacyBarInPlace();
    askServer(v);
  }

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && String(e.key || '').toLowerCase() === 'b') {
      e.preventDefault();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      localStorage.setItem(SB_KEY, state.sidebarCollapsed ? '1' : '0');
      renderSidebar();
      setTimeout(function () { if (leafletMap) leafletMap.invalidateSize(); }, 240);
      return;
    }
    if (e.key === 'Escape') {
      document.querySelectorAll('.csel.open').forEach(function (box) { box.classList.remove('open'); });
      if (state.deskDrawerOpen) {
        state.deskDrawerOpen = false;
        renderDeskDrawer();
        return;
      }
      if (state.popupOpen) {
        closeBuildingPopup();
        return;
      }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.hasAttribute && e.target.hasAttribute('data-pin-id')) {
      e.preventDefault();
      openBuildingPopup(e.target.getAttribute('data-pin-id'), { fly: false });
      return;
    }
    if (e.target && e.target.id === 'chatInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submitComposerInput();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'chatInput') {
      state.composerDraft = e.target.value;
      var hits = detectLocalPii(state.composerDraft);
      if (hits.join(',') !== state.piiHits.join(',')) {
        state.piiHits = hits;
        renderPrivacyBarInPlace();
      }
      return;
    }
    if (e.target && e.target.id === 'quickRoomIn') {
      state.quickRoom = e.target.value;
      return;
    }
    if (e.target && (e.target.id === 'hfGuest' || e.target.id === 'hfRoom' || e.target.id === 'hfNote')) {
      state.handoffForm.guest_label = (document.getElementById('hfGuest') || {}).value || '';
      state.handoffForm.room_number = (document.getElementById('hfRoom') || {}).value || '';
      state.handoffForm.note = (document.getElementById('hfNote') || {}).value || '';
      var dHits = detectLocalPii(state.handoffForm.guest_label + ' ' + state.handoffForm.room_number + ' ' + state.handoffForm.note);
      if (dHits.length !== state.deskPiiHits.length) {
        state.deskPiiHits = dHits;
        renderDeskDrawer();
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
      }
      return;
    }

    if (e.target.closest('#sendBtn')) {
      submitComposerInput();
      return;
    }

    if (e.target.closest('#submitDrawerHandoffBtn')) {
      var g = ((document.getElementById('hfGuest') || {}).value || '').trim() || (state.lang === 'en' ? 'Hotel Guest' : '住客');
      var rm = ((document.getElementById('hfRoom') || {}).value || '').trim() || '306';
      var nt = ((document.getElementById('hfNote') || {}).value || '').trim();
      var pii = detectLocalPii(g + ' ' + rm + ' ' + nt);
      if (pii.length) {
        state.deskPiiHits = pii;
        renderDeskDrawer();
        toast(state.lang === 'en' ? 'Passport/ID blocked' : '检测到证件号，已拦截', true);
        return;
      }
      quickTransferToFrontDesk({
        guest_label: g,
        room_number: rm,
        category: state.handoffForm.category,
        note: nt || state.handoffForm.category,
      }).then(function (ok) {
        if (ok) {
          state.deskDrawerOpen = false;
          state.handoffForm.note = '';
          renderDeskDrawer();
        }
      });
      return;
    }

    var cselToggle = e.target.closest('[data-csel-toggle]');
    if (cselToggle) {
      var cid = cselToggle.getAttribute('data-csel-toggle');
      document.querySelectorAll('.csel.open').forEach(function (box) {
        if (box.getAttribute('data-csel-box') !== cid) box.classList.remove('open');
      });
      var boxEl = document.querySelector('[data-csel-box="' + cid + '"]');
      if (boxEl) boxEl.classList.toggle('open');
      return;
    }

    var cselOpt = e.target.closest('[data-csel]');
    if (cselOpt) {
      var which = cselOpt.getAttribute('data-csel');
      var val = cselOpt.getAttribute('data-val');
      if (which === 'hfCat') {
        state.handoffForm.category = val;
        renderDeskDrawer();
      } else if (which === 'srcEntity') {
        state.sourceEntity = val;
        state.sourcePage = 1;
        renderAdmin();
      }
      return;
    }
    document.querySelectorAll('.csel.open').forEach(function (box) { box.classList.remove('open'); });

    var navBtn = e.target.closest('[data-nav-page]');
    if (navBtn) {
      var nextP = navBtn.getAttribute('data-nav-page');
      state.page = nextP;
      if (nextP === 'tickets') loadHandoffs().then(render);
      else if (nextP === 'sources') loadSources().then(render);
      else render();
      return;
    }

    var pinEl = e.target.closest('[data-pin-id]');
    if (pinEl) {
      e.stopPropagation();
      openBuildingPopup(pinEl.getAttribute('data-pin-id'), { fly: false });
      return;
    }

    var popTabBtn = e.target.closest('[data-popup-tab]');
    if (popTabBtn) {
      state.popupTab = popTabBtn.getAttribute('data-popup-tab');
      state.popupPulseIdx = -1;
      renderPopupInPlace();
      return;
    }

    var popSupBtn = e.target.closest('[data-popup-sup]');
    if (popSupBtn) {
      state.popupTab = 'sources';
      state.popupPulseIdx = Number(popSupBtn.getAttribute('data-popup-sup'));
      renderPopupInPlace();
      return;
    }

    if (IS_HOTEL && e.target.closest('[data-room-map]')) { showHotelMap = !showHotelMap; state.popupOpen=false; renderViewer(); return; }
    var quickChip = e.target.closest('[data-quick-ask]');
    if (quickChip) {
      var qq = quickChip.getAttribute('data-quick-ask');
      var qbid = quickChip.getAttribute('data-quick-bid') || null;
      askServer(qq, { explicitBuildingId: qbid, clipId:quickChip.dataset.clip });
      return;
    }

    var askB = e.target.closest('[data-ask-building]');
    if (askB) {
      var bid = askB.getAttribute('data-ask-building');
      var targetB = getBuildingById(bid) || currentPopupBuilding();
      var qText = state.lang === 'en'
        ? ('Please introduce the construction history, architectural features, and heritage status of ' + shortBuildingName(targetB) + '.')
        : ('请结合官方档案介绍' + shortBuildingName(targetB) + '的建造历史、建筑特点与文保出处。');
      askServer(qText, { explicitBuildingId: bid });
      return;
    }

    var citeChip = e.target.closest('[data-cite-jump]');
    if (citeChip) {
      var cbid = citeChip.getAttribute('data-cite-jump');
      var cidx = Number(citeChip.getAttribute('data-cite-idx') || 0);
      openBuildingPopup(cbid, { fly: true, tab: 'sources', pulseIdx: cidx });
      return;
    }

    var sessEl = e.target.closest('[data-session]');
    if (sessEl) {
      state.activeSessionId = sessEl.getAttribute('data-session');saveStore();
      var foundS = getActiveSession();
      state.page = 'studio';
      render();
      if (foundS && foundS.buildingId && getBuildingById(foundS.buildingId)) {
        openBuildingPopup(foundS.buildingId, { fly: true });
      }
      return;
    }

    var langBtn = e.target.closest('[data-set-lang]');
    if (langBtn) {
      state.lang = langBtn.getAttribute('data-set-lang');
      render();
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
      state.ticketPage = Number(tktPageBtn.getAttribute('data-tkt-page'));
      renderAdmin();
      return;
    }

    var srcPageBtn = e.target.closest('[data-src-page]');
    if (srcPageBtn && !srcPageBtn.disabled) {
      state.sourcePage = Number(srcPageBtn.getAttribute('data-src-page'));
      renderAdmin();
      return;
    }

    var patchBtn = e.target.closest('[data-patch-id]');
    if (patchBtn) {
      patchHandoff(Number(patchBtn.getAttribute('data-patch-id')), patchBtn.getAttribute('data-patch-st'));
      return;
    }

    var trToggle = e.target.closest('[data-toggle-trace]');
    if (trToggle) {
      var tid = String(trToggle.getAttribute('data-toggle-trace'));
      var foundTurn = getActiveTurns().find(function (x) { return String(x.id) === tid; });
      if (foundTurn) {
        foundTurn.stepsOpen = !foundTurn.stepsOpen;
        var tEl2 = document.querySelector('[data-turn-id="' + tid + '"]');
        if (tEl2) tEl2.outerHTML = renderTurnHtml(foundTurn);
      }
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
      if (tObj) speakText(tObj.answer, { turnId: tObj.id });
      return;
    }

    var act = e.target.closest('[data-action]');
    if (act) {
      var a = act.getAttribute('data-action');
      if (a === 'toggle-sidebar') {
        state.sidebarCollapsed = !state.sidebarCollapsed;
        localStorage.setItem(SB_KEY, state.sidebarCollapsed ? '1' : '0');
        renderSidebar();
        setTimeout(function () {
          if (leafletMap) leafletMap.invalidateSize();
          if (state.popupOpen) positionPopupAtPin();
        }, 240);
      } else if (a === 'toggle-theme') {
        applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
        render();
      } else if (a === 'new-chat') {
        state.activeSessionId = null;saveStore();
        state.page = 'studio';
        render();
        var ci = document.getElementById('chatInput');
        if (ci) ci.focus();
      } else if (a === 'close-popup') {
        closeBuildingPopup();
      } else if (a === 'popup-listen') {
        speakBuildingOverview(currentPopupBuilding());
      } else if (a === 'fit-map') {
        fitAllMarkers();
      } else if (a === 'voice-btn') {
        toggleVoiceDictation();
      } else if (a === 'quick-frontdesk') {
        quickTransferToFrontDesk(null);
      } else if (a === 'open-desk-drawer') {
        state.deskDrawerOpen = true;
        renderDeskDrawer();
      } else if (a === 'close-desk-drawer') {
        state.deskDrawerOpen = false;
        renderDeskDrawer();
      } else if (a === 'reset-source-filter') {
        state.sourceEntity = 'all';
        state.sourceSearch = '';
        state.sourcePage = 1;
        renderAdmin();
      } else if (a === 'mask-and-send') {
        var masked = redactLocalPii(state.composerDraft);
        state.composerDraft = '';
        state.piiHits = [];
        var inpEl2 = document.getElementById('chatInput');
        if (inpEl2) inpEl2.value = '';
        renderPrivacyBarInPlace();
        askServer(masked);
      } else if (a === 'mask-desk-pii') {
        state.handoffForm.guest_label = redactLocalPii(state.handoffForm.guest_label);
        state.handoffForm.room_number = redactLocalPii(state.handoffForm.room_number);
        state.handoffForm.note = redactLocalPii(state.handoffForm.note);
        state.deskPiiHits = [];
        renderDeskDrawer();
      }
    }
  });

  window.addEventListener('resize', function () {
    if (state.popupOpen && !state.popupClosing) positionPopupAtPin();
  });

  async function init() {
    render();
    initSSE();
    if(IS_HOTEL)window.addEventListener('focus',()=>loadHandoffs().then(()=>{if(state.page==='tickets')renderAdmin()}));
    try {
      var results = await Promise.all([
        fetch('/api/buildings'),
        fetch('/api/sources'),
        fetch('/api/handoff'),
        fetch('/api/sessions?corpus=' + encodeURIComponent(CORPUS)),
      ]);
      var bRes = results[0];
      var sRes = results[1];
      var hRes = results[2];
      var sessRes = results[3];

      if (bRes.ok) {
        var bData = await bRes.json();
        if (bData.items && bData.items.length) state.buildings = bData.items;
        if (bData.map_attribution) state.mapAttribution = bData.map_attribution;
      }
      if (sRes.ok) state.sources = (await sRes.json()).items || [];
      if (hRes.ok) state.handoffs = (await hRes.json()).items || [];
      if (sessRes.ok) {
        var remoteSess = (await sessRes.json()).items || [];
        state.sessions = dedupeSessions(IS_HOTEL?state.sessions.concat(remoteSess):remoteSess.concat(state.sessions)).slice(0, 12);
        saveStore();
      }
    } catch (_) {}
    reconcileReceipts();
    render();
  }

  var voiceObserver = new MutationObserver(function (changes) {
    if (speech && changes.some(function (m) { return Array.from(m.addedNodes).some(function (n) { return n.nodeType === 1 && (n.matches('[data-voice-key]') || n.querySelector('[data-voice-key]')); }); })) updateSpeech();
  });
  voiceObserver.observe(document.getElementById('appRoot'), { childList:true, subtree:true });
  init();
})();
