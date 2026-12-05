/**
 * tests/i18n-audit.test.mjs — P0 + P1 Localization Engine, Hygiene, Anti-Mistranslation & Swarm Board Tests
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const I18N_DICT = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'core', 'i18n.json'), 'utf8'));
const RUNTIME_CODE = ['00-head.js', '60-i18n-engine.js', '90-tail.js']
  .map((f) => fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', f), 'utf8'))
  .join('\n');

function mkEl({ tagName = 'SPAN', attrs = {}, closestMatchers = [], textContent = '', parentElement = null } = {}) {
  const attrMap = new Map(Object.entries(attrs));
  const matchList = Array.isArray(closestMatchers) ? closestMatchers : [closestMatchers];
  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    textContent,
    parentElement,
    parentNode: parentElement,
    isConnected: true,
    closest(sel) {
      const s = String(sel || '');
      for (const m of matchList) {
        if (typeof m === 'function' && m(s, el)) return el;
        if (typeof m === 'string' && s.includes(m)) return el;
      }
      return parentElement && parentElement.closest ? parentElement.closest(sel) : null;
    },
    matches(sel) {
      const s = String(sel || '');
      for (const m of matchList) {
        if (typeof m === 'function' && m(s, el)) return true;
      }
      return false;
    },
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
    },
    removeAttribute(k) {
      attrMap.delete(k);
    },
    hasAttribute(k) {
      return attrMap.has(k);
    },
    querySelectorAll() {
      return [];
    }
  };
  return el;
}

function runI18nHarness({
  nodes = [],
  attrEls = [],
  swarmFrame = false,
  bodyInitiallyNull = false,
  modules = { theme: false, i18n: true, metrics: false, promptSuggestions: false, deadlockHealer: false, zoomShortcuts: false }
} = {}) {
  const allNodes = [...attrEls, ...nodes];
  let treeWalkerCalls = 0;
  let observeCalls = 0;
  let disconnectCalls = 0;
  const observerInstances = [];
  const headChildren = [];
  const headEl = {
    appendChild(el) {
      el.parentNode = headEl;
      headChildren.push(el);
    }
  };
  const bodyEl = {
    nodeType: 1,
    tagName: 'BODY',
    isConnected: true,
    classList: { contains: () => false },
    style: { removeProperty() {} },
    closest: () => null,
    matches: () => false,
    hasAttribute: () => false,
    getAttribute: () => null,
    querySelectorAll: () => attrEls
  };

  let nextRafId = 1;
  const pendingRafs = new Map();
  const canceledRafs = [];
  let nextTimerId = 1;
  const pendingTimers = new Map();
  const clearedTimers = [];
  const winListeners = new Map();

  const fakeDoc = {
    head: headEl,
    body: bodyInitiallyNull ? null : bodyEl,
    hidden: false,
    documentElement: {
      style: { removeProperty() {} },
      setAttribute() {},
      getAttribute: () => null,
      removeAttribute() {}
    },
    getElementById: (id) => headChildren.find((e) => e.id === id) || null,
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      id: '',
      textContent: '',
      style: {},
      setAttribute() {},
      removeAttribute() {},
      remove() {}
    }),
    getElementsByTagName: (t) => (t === 'head' ? [headEl] : []),
    querySelector: () => null,
    querySelectorAll: () => [],
    createTreeWalker: (root, whatToShow, filter) => {
      treeWalkerCalls += 1;
      const walkList = root === bodyEl ? allNodes : [root];
      let idx = -1;
      return {
        currentNode: null,
        nextNode() {
          while (idx + 1 < walkList.length) {
            idx += 1;
            const n = walkList[idx];
            if (whatToShow === 4 && n.nodeType !== 3) continue;
            const verdict = filter && filter.acceptNode ? filter.acceptNode(n) : 1;
            if (verdict === 1) {
              this.currentNode = n;
              return true;
            }
          }
          return false;
        }
      };
    },
    addEventListener() {},
    removeEventListener() {}
  };

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observerInstances.push(this);
    }
    observe() {
      observeCalls += 1;
    }
    disconnect() {
      this.disconnected = true;
      disconnectCalls += 1;
    }
    trigger(mutations) {
      this.cb(mutations);
    }
  }

  const sandbox = {
    location: swarmFrame
      ? { protocol: 'plugin:', hostname: 'swarm--swarm_board-123', pathname: '/', href: 'plugin://swarm--swarm_board-123/', search: '' }
      : { protocol: 'http:', hostname: '127.0.0.1', pathname: '/', href: 'http://127.0.0.1/', search: '' },
    navigator: { platform: 'MacIntel', onLine: true },
    history: { pushState() {}, replaceState() {} },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      pendingTimers.set(id, { id, fn, ms });
      return id;
    },
    clearTimeout(id) {
      if (pendingTimers.has(id)) {
        clearedTimers.push(id);
        pendingTimers.delete(id);
      }
    },
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      pendingRafs.set(id, { id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      if (pendingRafs.has(id)) {
        canceledRafs.push(id);
        pendingRafs.delete(id);
      }
    },
    document: fakeDoc,
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    MutationObserver: MockMutationObserver,
    __AG_BOOT_PAYLOAD__: {
      version: '1.4.2-audit',
      platform: 'darwin',
      enabled: true,
      cssText: '',
      customCss: '',
      themeVars: {},
      i18nDict: I18N_DICT,
      modules,
      selectors: {},
      userConfig: { modules },
      customJs: ''
    }
  };
  sandbox.window = sandbox;
  sandbox.top = swarmFrame ? {} : sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`(() => { const __AG_BOOT_PAYLOAD__ = globalThis.__AG_BOOT_PAYLOAD__;\n${RUNTIME_CODE}\n})();`, sandbox);

  return {
    sandbox,
    bodyEl,
    fakeDoc,
    observerInstances,
    pendingRafs,
    canceledRafs,
    pendingTimers,
    clearedTimers,
    winListeners,
    getTreeWalkerCalls: () => treeWalkerCalls,
    getObserveCalls: () => observeCalls,
    getDisconnectCalls: () => disconnectCalls,
    reinject(overrideBoot) {
      sandbox.__AG_BOOT_PAYLOAD__ = Object.assign({}, sandbox.__AG_BOOT_PAYLOAD__, overrideBoot);
      vm.runInContext(`(() => { const __AG_BOOT_PAYLOAD__ = globalThis.__AG_BOOT_PAYLOAD__;\n${RUNTIME_CODE}\n})();`, sandbox);
    },
    cleanup() {
      const fns = (sandbox.__ag_cleanup_fns || []).splice(0);
      for (const fn of fns) fn();
    }
  };
}

test('core/i18n.json has zero case-insensitive duplicates, zero identity keys, and unified terminology', () => {
  const keys = Object.keys(I18N_DICT);
  assert.ok(keys.length >= 800, `Expected >= 800 i18n entries, found ${keys.length}`);

  const lowerSeen = new Map();
  const lowerCollisions = [];
  const identityKeys = [];
  for (const k of keys) {
    const low = k.toLowerCase();
    if (lowerSeen.has(low)) {
      lowerCollisions.push([lowerSeen.get(low), k]);
    } else {
      lowerSeen.set(low, k);
    }
    if (I18N_DICT[k] === k) {
      identityKeys.push(k);
    }
  }
  assert.deepEqual(lowerCollisions, [], `Case-insensitive duplicate keys found: ${JSON.stringify(lowerCollisions)}`);
  assert.deepEqual(identityKeys, [], `Identity key-value entries found: ${JSON.stringify(identityKeys)}`);
  assert.equal(Object.prototype.hasOwnProperty.call(I18N_DICT, 'Worktree'), false);

  // Reconciled duplicate & punctuation conflicts
  assert.equal(I18N_DICT['Enable Sandbox Mode'], '啟用沙盒模式');
  assert.equal(I18N_DICT['Custom Context Menus'], '自訂右鍵選單');
  assert.equal(I18N_DICT['Delete All Remote Agents Data'], '刪除所有遠端代理資料');
  assert.equal(I18N_DICT['Delete All Remote Agents Data?'], '刪除所有遠端代理資料？');
  assert.equal(I18N_DICT['Your Plan'], '目前套餐');
  assert.equal(I18N_DICT['Your Plan:'], '目前套餐：');
  assert.equal(I18N_DICT['Side Question'], '旁路提問');
  assert.equal(I18N_DICT['Side Question:'], '旁路提問：');
  assert.equal(I18N_DICT['Worktree Name'], 'Worktree 名稱');
  assert.equal(I18N_DICT['AI Credits Used to Generate Response'], '生成此回覆消耗的 AI 點數');

  // Terminology uniformity checks across all values
  for (const [k, v] of Object.entries(I18N_DICT)) {
    assert.equal(v.includes('支線提問'), false, `Legacy term 支線提問 in "${k}": "${v}"`);
    assert.equal(v.includes('沙箱'), false, `Legacy term 沙箱 in "${k}": "${v}"`);
    assert.equal(v.includes('工作樹'), false, `Legacy term 工作樹 in "${k}": "${v}"`);
    assert.equal(v.includes('子智能体'), false, `Legacy term 子智能体 in "${k}": "${v}"`);
    assert.equal(/子\s*Agent/i.test(v), false, `Legacy term 子 Agent in "${k}": "${v}"`);
    assert.equal(/AI\s*(?:積分|額度)/i.test(v), false, `Legacy AI Credits term in "${k}": "${v}"`);
    assert.equal(/\bArtifact\b/i.test(v), false, `Untranslated Artifact in "${k}": "${v}"`);
  }
});

test('60-i18n-engine translates all dynamic regexes reliably with leading and trailing whitespace', () => {
  const cases = [
    ['  50% left  ', '  50% 剩餘  '],
    ['\n 3 updates \n', '\n 3 條進展 \n'],
    ['  2/5 steps  ', '  2/5 步  '],
    ['  7 days ', '  7 天 '],
    [' 15 seconds  ', ' 15 秒  '],
    ['  4 files changed ', '  4 個檔案變更 '],
    ['  12 tools  ', '  12 個工具  '],
    ['  2 demoted ', '  2 項已降級 '],
    ['  3 excluded ', '  3 項已排除 '],
    ['  4 tools excluded ', '  4 個工具已排除 '],
    ['  5 active conversations  ', '  5 個進行中的會話  '],
    ['  6 projects ', '  6 個專案 '],
    ['  3 calls · 1.2 MB  ', '  3 次通話 · 1.2 MB  '],
    ['  See all (9) ', '  檢視全部 (9) '],
    ['  Show 4 breakdowns  ', '  展開明細 (4 項)  '],
    ['  Show 2 more subagents  ', '  顯示另外 2 個子代理  '],
    ['  Search Google for "antigravity $1"  ', '  使用 Google 搜尋“antigravity $1”  '],
    ['  Permanently delete demo including 2 active conversations.  ', '  永久刪除 demo 及 2 個進行中的會話。  '],
    ['  Worked for 2m · 3 updates  ', '  已工作 2m · 3 條進展  '],
    ['  Worked for 5s  ', '  已工作 5s  '],
    ['  Thought for 3s  ', '  已思考 3s  '],
    ['  Thinking for 4s  ', '  正在思考 4s  '],
    [
      "  This deletes 2 call recordings (1.5 MB) from your machine. You can't undo this.  ",
      '  這將從您的裝置中刪除 2 條通話錄音（1.5 MB），此操作無法撤銷。  '
    ],
    ['  Running for 10s  ', '  已執行 10s  '],
    ['  Running npm test  ', '  正在執行 npm test  '],
    ['  Deleted 3 recordings (2.1 MB)  ', '  已刪除 3 條錄音 (2.1 MB)  '],
    ['  Zipping src...  ', '  正在打包 src…  '],
    ['  Available AI Credits: 250  ', '  可用 AI 點數：250  '],
    [
      '  You can upgrade to a Google AI Pro plan to receive higher rate limits.  ',
      '  您可以升級到 Google AI Pro 方案以獲得更高的配額速率限制。  '
    ],
    [
      '  You have used some of your weekly limit, it will fully refresh in 2 days.  ',
      '  您已消耗部分每週額度，將在 2 天 後完全重置。  '
    ],
    [
      '  You have not used any of your daily limit.  ',
      '  您尚未消耗任何每日額度。  '
    ],
    ['  Side Panel (default)  ', '  右側邊欄（預設）  '],
    ['  Side Panel (Default)  ', '  右側邊欄（預設）  '],
    ['  Beta Mode (Experimental)  ', '  Beta Mode（實驗性）  '],
    ['  Beta Mode (experimental)  ', '  Beta Mode（實驗性）  ']
  ];

  const nodes = cases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const h = runI18nHarness({ nodes });
  try {
    for (let i = 0; i < cases.length; i++) {
      assert.equal(nodes[i].nodeValue, cases[i][1], `Whitespace regex mismatch for input ${JSON.stringify(cases[i][0])}`);
    }
  } finally {
    h.cleanup();
  }
});

test('60-i18n-engine cancels pending rAF and fallbackTimer on disable/hot-reload and ignores stale flushes', () => {
  const initialNode = { nodeType: 3, nodeValue: 'Settings', parentElement: mkEl() };
  const h = runI18nHarness({ nodes: [initialNode] });
  assert.equal(initialNode.nodeValue, '系統設定');

  // Queue a dirty mutation via MutationObserver
  const dynamicNode = { nodeType: 3, nodeValue: 'New Conversation', isConnected: true, parentNode: h.bodyEl, parentElement: mkEl() };
  assert.equal(h.observerInstances.length, 1);
  h.observerInstances[0].trigger([{ type: 'childList', target: h.bodyEl, addedNodes: [dynamicNode] }]);

  assert.equal(h.pendingRafs.size, 1, 'Mutation must schedule requestAnimationFrame');
  assert.equal(h.pendingTimers.size, 1, 'Mutation must schedule fallback setTimeout');
  const staleRafCb = Array.from(h.pendingRafs.values())[0].fn;
  const staleTimerCb = Array.from(h.pendingTimers.values())[0].fn;

  // Disable plugin (runs cleanup_fns + restoreAllTranslations)
  h.reinject({ enabled: false });
  assert.equal(initialNode.nodeValue, 'Settings', 'Disabling must restore original English text');
  assert.equal(h.pendingRafs.size, 0, 'Cleanup must cancel pending rAF');
  assert.equal(h.canceledRafs.length, 1, 'cancelAnimationFrame must be called');
  assert.equal(h.pendingTimers.size, 0, 'Cleanup must clear pending fallbackTimer');
  assert.equal(h.clearedTimers.length, 1, 'clearTimeout must be called');
  assert.equal(h.observerInstances[0].disconnected, true, 'Cleanup must disconnect observer');

  // Even if stale callbacks still fire after disposal, they must be no-ops
  staleRafCb();
  staleTimerCb();
  assert.equal(initialNode.nodeValue, 'Settings', 'Stale rAF/timer callback must not re-translate restored node');
  assert.equal(dynamicNode.nodeValue, 'New Conversation', 'Stale rAF/timer callback must not translate queued dirty node');
});

test('60-i18n-engine translates dual-count ephemeral summaries and guards RE_EPHEMERAL_ACTIVE against half-translated prose', () => {
  const cases = [
    ['Explored 3 files, edited 2 files and 1 artifact', '已探索 3 個檔案、已編輯 2 個檔案和 1 個交付工件'],
    ['  Explored 2 files and 3 artifacts, ran 1 command  ', '  已探索 2 個檔案和 3 個交付工件、已執行 1 條命令  '],
    ['Edited 1 file and 1 artifact', '已編輯 1 個檔案和 1 個交付工件'],
    ['Reading Browser Page in Browser', '正在瀏覽器中讀取網頁'],
    ['Reading page', '正在讀取頁面'],
    ['Searching older messages', '正在搜尋更早的訊息'],
    ['Editing src/app.tsx', '正在編輯 src/app.tsx'],
    ['Reading package.json', '正在讀取 package.json'],
    ['Listing core/runtime/', '正在列出 core/runtime/'],
    ['Searching handleAuth', '正在搜尋 handleAuth'],
    ['Searching "quota limit"', '正在搜尋 "quota limit"'],
    ['Reading files', '正在讀取檔案'],
    // Arbitrary English UI phrases must NOT be half-translated by RE_EPHEMERAL_ACTIVE
    ['Reading high-level overview', 'Reading high-level overview'],
    ['Searching available workspaces', 'Searching available workspaces'],
    ['Editing permission rules for team.', 'Editing permission rules for team.'],
    ['Listing active connections', 'Listing active connections']
  ];

  const nodes = cases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const h = runI18nHarness({ nodes });
  try {
    for (let i = 0; i < cases.length; i++) {
      assert.equal(nodes[i].nodeValue, cases[i][1], `Ephemeral mismatch for ${JSON.stringify(cases[i][0])}`);
    }
  } finally {
    h.cleanup();
  }
});

test('60-i18n-engine applies contextual guards to withoutDot, multi-word project/group/breadcrumb names, and removes dead PR #11 selectors', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '60-i18n-engine.js'), 'utf8');
  assert.equal(engineSrc.includes('[data-testid="workspace-name"]'), false, 'Dead selector workspace-name must be removed');
  assert.equal(engineSrc.includes('[data-testid="sidebar-project-title"]'), false, 'Dead selector sidebar-project-title must be removed');

  const projHeaderEl = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="project-header"]:not([data-project-icon="archived"])'] });
  const projTitleSpan = mkEl({ tagName: 'SPAN', parentElement: projHeaderEl, textContent: 'New Project', attrs: { title: 'New Project' } });
  const projNewConvBtn = mkEl({ tagName: 'BUTTON', parentElement: projHeaderEl, attrs: { 'aria-label': 'New conversation' } });
  const archivedHeaderEl = mkEl({
    tagName: 'DIV',
    closestMatchers: [(s) => s.includes('project-header') && !s.includes(':not([data-project-icon="archived"])')]
  });
  const groupHeaderEl = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="conversation-group-header"]'] });
  const groupBtn = mkEl({ tagName: 'BUTTON', parentElement: groupHeaderEl, attrs: { 'aria-label': 'Rename' } });
  const spanBreadcrumbEl = mkEl({ tagName: 'SPAN', closestMatchers: ['span[data-testid="breadcrumb-segment"]'] });
  const linkProjectBreadcrumbEl = mkEl({ tagName: 'A', closestMatchers: ['a[data-testid="breadcrumb-segment"][href*="project="]'] });
  const branchPillEl = mkEl({ tagName: 'BUTTON', closestMatchers: ['[data-testid="branch-pill-trigger"]'] });
  const dialogEl = mkEl({ tagName: 'DIV', closestMatchers: ['[role="dialog"]'] });

  const nodes = [
    // withoutDot context guard
    { nodeType: 3, nodeValue: 'Active.', parentElement: branchPillEl },
    { nodeType: 3, nodeValue: 'Plan.', parentElement: dialogEl },
    { nodeType: 3, nodeValue: 'Settings.', parentElement: mkEl() },
    // project-header multi-word protection + built-in exemptions
    { nodeType: 3, nodeValue: 'New Project', parentElement: projTitleSpan },
    { nodeType: 3, nodeValue: 'Running app', parentElement: projTitleSpan },
    { nodeType: 3, nodeValue: 'Standalone', parentElement: projHeaderEl },
    { nodeType: 3, nodeValue: 'Archived', parentElement: archivedHeaderEl },
    // conversation-group-header custom group names
    { nodeType: 3, nodeValue: 'New Project', parentElement: groupHeaderEl },
    { nodeType: 3, nodeValue: 'Active', parentElement: groupHeaderEl },
    // non-link span[data-testid="breadcrumb-segment"] & project link breadcrumb
    { nodeType: 3, nodeValue: 'New Project', parentElement: spanBreadcrumbEl },
    { nodeType: 3, nodeValue: 'Share', parentElement: spanBreadcrumbEl },
    { nodeType: 3, nodeValue: 'Standalone', parentElement: spanBreadcrumbEl },
    { nodeType: 3, nodeValue: 'Code Review', parentElement: linkProjectBreadcrumbEl }
  ];

  const attrEls = [projTitleSpan, projNewConvBtn, groupBtn];
  const h = runI18nHarness({ nodes, attrEls });
  try {
    assert.equal(nodes[0].nodeValue, 'Active.', 'Active. in branch pill must not bypass contextual guard via withoutDot');
    assert.equal(nodes[1].nodeValue, '方案套餐。', 'Plan. inside dialog must use dialog contextual translation');
    assert.equal(nodes[2].nodeValue, '系統設定。', 'Settings. in regular DOM should translate via withoutDot');

    assert.equal(nodes[3].nodeValue, 'New Project', 'Multi-word custom project name inside project-header must stay untranslated');
    assert.equal(nodes[4].nodeValue, 'Running app', 'Dynamic-like custom project name inside project-header must stay untranslated');
    assert.equal(nodes[5].nodeValue, '獨立會話', 'Built-in Standalone inside project-header must still translate');
    assert.equal(nodes[6].nodeValue, '已封存', 'Built-in Archived inside archived project-header must still translate');
    assert.equal(projTitleSpan.getAttribute('title'), 'New Project', 'Truncated project title tooltip must not be mistranslated');
    assert.equal(projNewConvBtn.getAttribute('aria-label'), '新建對話', 'Action button aria-label inside project-header must still translate');

    assert.equal(nodes[7].nodeValue, 'New Project', 'Multi-word custom group name must stay untranslated');
    assert.equal(nodes[8].nodeValue, 'Active', 'Single-word custom group name must stay untranslated');
    assert.equal(groupBtn.getAttribute('aria-label'), '重新命名', 'Action button aria-label inside group-header must still translate');

    assert.equal(nodes[9].nodeValue, 'New Project', 'Multi-word name in span breadcrumb must stay untranslated');
    assert.equal(nodes[10].nodeValue, 'Share', 'Single-word name in span breadcrumb must stay untranslated');
    assert.equal(nodes[11].nodeValue, '獨立會話', 'Built-in Standalone in span breadcrumb must still translate');
    assert.equal(nodes[12].nodeValue, 'Code Review', 'Multi-word project name in project link breadcrumb must stay untranslated');
  } finally {
    h.cleanup();
  }
});

test('60-i18n-engine translates PR #11 Worktree/Media menus and Antigravity 2.35.2 UI entries', () => {
  const uiCases = [
    ['Pin Project', '釘選專案'],
    ['Pin Workspace', '釘選工作區'],
    ['Copy Project Name', '複製專案名稱'],
    ['Copy Workspace Name', '複製工作區名稱'],
    ['Pin Worktree', '釘選 Worktree'],
    ['Unpin Worktree', '取消釘選 Worktree'],
    ['Copy Worktree Name', '複製 Worktree 名稱'],
    ['Worktree Settings', 'Worktree 設定'],
    ['Archive Worktree', '封存 Worktree'],
    ['Delete Worktree', '刪除 Worktree'],
    ['Save Image', '儲存圖片'],
    ['Save Video', '儲存影片'],
    ['Back 5s (←)', '快退 5 秒 (←)'],
    ['Forward 5s (→)', '快進 5 秒 (→)'],
    ['Previous (←)', '上一個 (←)'],
    ['Next (→)', '下一個 (→)'],
    ['Previous', '上一個'],
    ['Next', '下一個'],
    ['Unsent draft', '未傳送草稿'],
    ['Pinned', '已釘選'],
    ['Last Activity', '最近活躍'],
    ['Alphabetical', '按字母排序'],
    ['Customize Sidebar', '自訂側邊欄'],
    ['Inbox Mode', '收件箱模式'],
    ['Continue as a new conversation', '作為新對話繼續'],
    ['Group name', '分組名稱'],
    ['Clear Browsing Data?', '清除瀏覽資料？'],
    ['SSH Host', 'SSH 遠端主機'],
    ['Clone from Remote', '從遠端克隆'],
    ['Clone from This Computer', '從本機克隆'],
    ['Auto-Resolve', '自動解決'],
    ['Preview unavailable', '無法預覽'],
    ['Loading...', '正在載入...'],
    ['Creating...', '正在建立...'],
    ['Timeout:', '逾時：'],
    ['Command:', '命令：'],
    ['Matcher:', '匹配器：'],
    ['Create a project first.', '請先建立一個專案。'],
    ['Something went wrong', '出了點問題'],
    ['View could not be opened', '無法開啟該檢視'],
    ["This chat's environment is paused", '此對話的執行環境已暫停'],
    ['Your connection is not private', '您的連線不是私密連線'],
    ['Back to safety', '返回安全頁面'],
    ['Having trouble signing in?', '登入遇到問題？'],
    ['Terms of Service & Data Use', '服務條款與資料使用'],
    ['Google Privacy Policy', 'Google 隱私權政策'],
    ['Choose Region', '選擇區域'],
    ['Unknown Notebook', '未知筆記本'],
    ['For Turn', '針對此輪'],
    ['Runs as', '執行身份']
  ];

  const placeholderCases = [
    ['Search Hosts…', '搜尋主機…'],
    ['Search Repositories…', '搜尋倉庫…'],
    ['Search filters…', '搜尋篩選條件…'],
    ['Search triggers…', '搜尋觸發器…'],
    ['Search flags', '搜尋標誌'],
    ['Type your own answer', '輸入您自己的回答'],
    ['Search languages to add (e.g. English, Spanish, 中文, yue)...', '搜尋要新增的語言（例如 English、Spanish、中文、yue）...']
  ];

  const nodes = uiCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const attrEls = placeholderCases.map(([ph]) => mkEl({ tagName: 'INPUT', attrs: { placeholder: ph } }));
  const h = runI18nHarness({ nodes, attrEls });
  try {
    for (let i = 0; i < uiCases.length; i++) {
      assert.equal(nodes[i].nodeValue, uiCases[i][1], `UI translation mismatch for ${uiCases[i][0]}`);
    }
    for (let i = 0; i < placeholderCases.length; i++) {
      assert.equal(attrEls[i].getAttribute('placeholder'), placeholderCases[i][1], `Placeholder mismatch for ${placeholderCases[i][0]}`);
    }

    // Native Electron context menu translation for PR #11 Worktree & Media items
    const menuRes = vm.runInContext(
      `[
        { id: 'pin-wt', label: 'Pin Worktree', accelerator: '', checked: false, disabled: false },
        { id: 'save-img', label: 'Save Image', accelerator: '', checked: false, disabled: false },
        { id: 'worktree-user1', label: 'Active', accelerator: '', checked: true, disabled: false }
      ].map((x) => Object.assign({}, x))`,
      h.sandbox
    );
    assert.equal(menuRes[0].label, '釘選 Worktree');
    assert.equal(menuRes[1].label, '儲存圖片');
    assert.equal(menuRes[2].label, 'Active', 'User worktree entry in submenu must stay untranslated');
  } finally {
    h.cleanup();
  }
});

test('60-i18n-engine translates Swarm Board static & dynamic templates and guards From/To outside Swarm frames', () => {
  const swarmCases = [
    ['Narrator\u2019s page', '紀要員頁面'],
    ['overview · from the narrator\u2019s notes', '概覽 · 來自紀要員記錄'],
    ['Goal', '目標'],
    ['Threads', '話題'],
    ['Tasks done', '已完成任務'],
    ['Coordinator', '協調器'],
    ['All', '全部'],
    ['Moving', '進行中'],
    ['Now', '目前'],
    ['Retired', '已退役'],
    ['Waiting', '等待中'],
    ['Waiting on', '正在等待'],
    ['Hive', '蜂巢'],
    ['Graph view', '關係圖檢視'],
    ['Export GIF', '匯出 GIF'],
    ['Export graph replay as an animated GIF', '將關係圖回放匯出為 GIF 動圖'],
    ['Exporting…', '正在匯出…'],
    ['Close preview', '關閉預覽'],
    ['Fit the whole swarm', '適配整個蜂群'],
    ['Show or hide each member', '顯示或隱藏各成員'],
    ['Threads as cells, with each worker where it works', '以蜂房呈現各話題，展示每位協作者所在位置'],
    ['Where each worker is, by thread', '按話題檢視每位協作者所在位置'],
    ['Swarm stalled — no agents working', '蜂群已停滯 — 目前無代理工作'],
    ['No loaded posts match', '已載入發言中無匹配項'],
    ['No one is on this thread yet.', '此話題中尚無成員。'],
    ['Retry loading earlier posts', '重試載入更早發言'],
    ['Right-click image to save, or open in a new tab.', '右鍵點選圖片即可儲存，或在新分頁中開啟。'],
    ['Message just sent', '訊息已傳送'],
    // Dynamic Swarm Board patterns (including leading/trailing whitespace)
    ['  From coordinator  ', '  來自 coordinator  '],
    ['To qa-verifier', '發給 qa-verifier'],
    ['From @i18n-audit', '來自 @i18n-audit'],
    ['To @qa-verifier', '發給 @qa-verifier'],
    [' 3 of 5 done ', ' 已完成 3 / 5 '],
    [' 4 of 7 tasks done ', ' 已完成 4 / 7 項任務 '],
    [' 2 threads open ', ' 2 個進行中的話題 '],
    ['Waiting on @i18n-audit', '等待 @i18n-audit'],
    ['Working for @coordinator', '正在為 @coordinator 工作'],
    ['Up next · qa-verifier', '接下來 · qa-verifier'],
    ['Exporting 42%', '正在匯出 42%'],
    ['Rendering swarm-replay.gif…', '正在渲染 swarm-replay.gif…'],
    ['Download swarm-replay.gif', '下載 swarm-replay.gif'],
    ['Show 10 earlier posts (25 older)', '顯示更早的 10 條發言（還有 25 條更早）'],
    ['Loading earlier posts… (25 older)', '正在載入更早的發言…（還有 25 條更早）'],
    ['Open @qa-verifier', '開啟 @qa-verifier'],
    ['Go to #16 on the Board', '跳轉到看板中的 #16'],
    // Prose starting with From/To inside Swarm frame must stay untouched
    ['From the board history', 'From the board history'],
    ['To continue working on this', 'To continue working on this']
  ];

  const swarmNodes = swarmCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const hSwarm = runI18nHarness({ nodes: swarmNodes, swarmFrame: true });
  try {
    for (let i = 0; i < swarmCases.length; i++) {
      assert.equal(swarmNodes[i].nodeValue, swarmCases[i][1], `Swarm frame mismatch for ${JSON.stringify(swarmCases[i][0])}`);
    }
  } finally {
    hSwarm.cleanup();
  }

  // Outside Swarm iframe: bare From/To without @ and non-filename Download must NOT break main UI prose
  const mainCases = [
    ['From GitHub', 'From GitHub'],
    ['To clipboard', 'To clipboard'],
    ['Download updates', 'Download updates'],
    ['From @i18n-audit', '來自 @i18n-audit'],
    ['To @qa-verifier', '發給 @qa-verifier']
  ];
  const mainNodes = mainCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const hMain = runI18nHarness({ nodes: mainNodes, swarmFrame: false });
  try {
    for (let i = 0; i < mainCases.length; i++) {
      assert.equal(mainNodes[i].nodeValue, mainCases[i][1], `Main frame guard mismatch for ${JSON.stringify(mainCases[i][0])}`);
    }
  } finally {
    hMain.cleanup();
  }
});

test('startup performs a single synchronous scan when document.body exists and defers cleanly when document.body is null', () => {
  const n1 = { nodeType: 3, nodeValue: 'Settings', parentElement: mkEl() };
  const hReady = runI18nHarness({ nodes: [n1], bodyInitiallyNull: false });
  try {
    assert.equal(n1.nodeValue, '系統設定');
    assert.equal(hReady.getTreeWalkerCalls(), 1, 'Startup must scan document.body exactly once (no redundant second scan in 90-tail.js)');
    assert.equal(hReady.getObserveCalls(), 1, 'Startup must observe document.body once');
  } finally {
    hReady.cleanup();
  }

  const n2 = { nodeType: 3, nodeValue: 'Settings', parentElement: mkEl() };
  const hDeferred = runI18nHarness({ nodes: [n2], bodyInitiallyNull: true });
  try {
    assert.equal(hDeferred.getTreeWalkerCalls(), 0, 'Must not scan before document.body exists');
    assert.equal(n2.nodeValue, 'Settings');
    hDeferred.fakeDoc.body = hDeferred.bodyEl;
    const dclFns = hDeferred.winListeners.get('DOMContentLoaded') || [];
    assert.equal(dclFns.length, 1, 'Must register DOMContentLoaded listener when document.body is null');
    dclFns[0]();
    assert.equal(n2.nodeValue, '系統設定', 'Deferred DOMContentLoaded must scan and translate document.body');
    assert.equal(hDeferred.getTreeWalkerCalls(), 1, 'Deferred startup must scan document.body exactly once');
    assert.equal(hDeferred.getObserveCalls(), 1, 'Deferred startup must observe document.body once');
  } finally {
    hDeferred.cleanup();
  }
});

test('60-i18n-engine translates Antigravity 2.36.0 UI strings, native menu items, and period-separated model aria-label notes', () => {
  const uiCases = [
    ['Hide from Sidebar', '從側邊欄隱藏'],
    ['Reply in Thread', '在話題中回覆'],
    ['Applies to /btw and messages sent after this turn', '適用於 /btw 及本輪之後傳送的訊息'],
    ['Applies to messages sent after this turn', '適用於本輪之後傳送的訊息'],
    ['Default Cog repository', '預設 Cog 倉庫'],
    ['Default Cog branch / ref', '預設 Cog 分支 / 引用'],
    ['e.g., chromium/chromium/src', '例如：chromium/chromium/src'],
    ['e.g., main or refs/heads/main', '例如：main 或 refs/heads/main'],
    ['Download location', '下載位置'],
    ['Context and quota indicator', '上下文與配額指示器'],
    ['Queued messages', '排隊訊息'],
    ['Conversation steps', '對話執行步驟'],
    [
      'Let the agent open URLs, read web pages, and interact with browser content. This gives the agent access to important (and often critical) knowledge and methods of validation, but any browser integration does increase exposure to external malicious parties for security exploits.',
      '允許代理開啟網址、閱讀網頁並與瀏覽器內容互動。這能讓代理獲取關鍵知識與驗證手段，但任何瀏覽器整合都會增加暴露於外部惡意安全攻擊的風險。'
    ],
    [
      'Give each Best of N fork a full clone of your workspace, including its local commit history. Choosing a winner then gives your workspace that fork\'s state, so the commits it made are kept. Forks take longer to create than the default CitC clone.',
      '為每個多方案擇優 (Best of N) 分支提供工作區的完整克隆（含本機提交歷史）。選定勝出方案後，工作區將直接採用該分支狀態並保留其提交。相比預設 CitC 克隆，建立分支耗時更長。'
    ],
    [
      'Give each Best of N fork its own clone of your Git repository instead of a copy-on-write overlay. Each fork is then a real repository, so commits it makes are kept when you choose it as the winner. Forks take longer to create, and the wait grows with the size of your repository.',
      '為每個多方案擇優 (Best of N) 分支建立獨立的 Git 倉庫克隆，而非寫時複製疊層。每個分支都是真實倉庫，選定為勝出方案後其提交將被保留。分支建立耗時更長，且等待時間會隨倉庫體積增大而增加。'
    ]
  ];

  const modelBtnBtw = mkEl({
    tagName: 'BUTTON',
    attrs: {
      'data-testid': 'model-selector-trigger',
      'data-model-label': 'Gemini 4 Neon Extra High',
      'aria-label': 'Select model, current: Gemini 4 Neon Extra High. Applies to /btw and messages sent after this turn'
    }
  });
  const modelBtnAfter = mkEl({
    tagName: 'BUTTON',
    attrs: {
      'data-testid': 'model-selector-trigger',
      'data-model-label': 'Gemini 3.8 Flash',
      'aria-label': 'Select model, current: Gemini 3.8 Flash. Applies to messages sent after this turn.'
    }
  });
  const modelBtnLocked = mkEl({
    tagName: 'BUTTON',
    attrs: {
      'data-testid': 'model-selector-trigger',
      'data-model-label': 'Gemini 4 Carbon Medium',
      'aria-label': 'Model: Gemini 4 Carbon Medium. Model cannot be changed while the agent is running'
    }
  });

  const nodes = uiCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));
  const attrEls = [modelBtnBtw, modelBtnAfter, modelBtnLocked];
  const h = runI18nHarness({ nodes, attrEls });
  try {
    for (let i = 0; i < uiCases.length; i++) {
      assert.equal(nodes[i].nodeValue, uiCases[i][1], `2.36.0 UI translation mismatch for ${uiCases[i][0]}`);
    }
    assert.equal(
      modelBtnBtw.getAttribute('aria-label'),
      '模型，目前：Gemini 4 Neon Extra High（適用於 /btw 及本輪之後傳送的訊息）'
    );
    assert.equal(
      modelBtnAfter.getAttribute('aria-label'),
      '模型，目前：Gemini 3.8 Flash（適用於本輪之後傳送的訊息）'
    );
    assert.equal(
      modelBtnLocked.getAttribute('aria-label'),
      '模型，目前：Gemini 4 Carbon Medium（代理執行期間無法切換模型）'
    );

    const menuRes = vm.runInContext(
      `[
        { id: 'hide-sidebar', label: 'Hide from Sidebar', accelerator: '', checked: false, disabled: false },
        { id: 'reply-thread', label: 'Reply in Thread', accelerator: '', checked: false, disabled: false }
      ].map((x) => Object.assign({}, x))`,
      h.sandbox
    );
    assert.equal(menuRes[0].label, '從側邊欄隱藏');
    assert.equal(menuRes[1].label, '在話題中回覆');
  } finally {
    h.cleanup();
  }
});

test('Antigravity 2.37.0: localizes connectors popover, remote automation chat card, shared session strings, and scopes short words safely', () => {
  const staticAndDynamicCases = [
    ['Sign In', '登入'],
    ['Sign in', '登入'],
    ['No connectors available in this project', '此專案中沒有可用的連線器'],
    ['Loading connectors…', '正在載入連線器…'],
    ['Turned off by your admin', '已被管理員停用'],
    ['Needs sign-in', '需要登入'],
    ['Not responding', '無響應'],
    ['Starting…', '正在啟動…'],
    ['Paste a code instead', '改為貼上授權碼'],
    [' on for this conversation', ' 個已在此對話啟用'],
    ['3 tools · sign in for more', '3 個工具 · 登入以啟用更多'],
    ['1 tool · sign in for more', '1 個工具 · 登入以啟用更多'],
    ['No connectors match “github”', '沒有匹配“github”的連線器'],
    ['Create with Prompt', '用提示詞建立'],
    ['Set up remote automation in chat', '在對話中設定遠端自動化'],
    ['Set up or change a remote automation in chat', '在對話中設定或修改遠端自動化'],
    [
      'Describe what should run and when — the agent will ask any follow-up questions and configure the schedule for you.',
      '描述需要執行的任務與時間，代理會補充詢問細節併為您配置計劃任務。'
    ],
    ['Set up in chat', '在對話中設定'],
    ['Edit in chat', '在對話中編輯'],
    ['Copy thread link', '複製話題連結'],
    ['Copied thread link', '已複製話題連結'],
    ['Thread link copied', '話題連結已複製'],
    ['Quoted message', '引用的訊息'],
    ['Accept all', '全部接受'],
    ['Accept All', '全部接受'],
    ['Reject all', '全部拒絕'],
    ['Reject All', '全部拒絕'],
    ['Thinking for 12s…', '正在思考 12s…'],
    ['Thinking for 4s', '正在思考 4s']
  ];

  const nodes = staticAndDynamicCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));

  // Scoped 2.37.0 single words & split sign-in nodes must translate ONLY inside their target containers
  const manageBtn = mkEl({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'composer-connectors-manage' },
    closestMatchers: ['[data-testid="composer-connectors-manage"]']
  });
  const manageNode = { nodeType: 3, nodeValue: 'Manage', parentElement: manageBtn };

  const mentionHdr = mkEl({
    tagName: 'DIV',
    attrs: { 'data-testid': 'chat-mention-section-header' },
    closestMatchers: ['[data-testid="chat-mention-section-header"]']
  });
  const agentsNode = { nodeType: 3, nodeValue: 'Agents', parentElement: mentionHdr };
  const peopleNode = { nodeType: 3, nodeValue: 'People', parentElement: mentionHdr };

  const signInBox = mkEl({
    tagName: 'DIV',
    attrs: { 'data-testid': 'composer-connector-sign-in' },
    closestMatchers: ['[data-testid="composer-connector-sign-in"]']
  });
  const signInPre = { nodeType: 3, nodeValue: 'Finish signing in to ', parentElement: signInBox };
  const signInPost = { nodeType: 3, nodeValue: ' in your browser.', parentElement: signInBox };

  // Unscoped generic nodes must NOT be translated to prevent false positives on repo/folder/branch labels
  const plainManage = { nodeType: 3, nodeValue: 'Manage', parentElement: mkEl() };
  const plainAgents = { nodeType: 3, nodeValue: 'Agents', parentElement: mkEl() };
  const plainPeople = { nodeType: 3, nodeValue: 'People', parentElement: mkEl() };

  const h = runI18nHarness({
    nodes: [...nodes, manageNode, agentsNode, peopleNode, signInPre, signInPost, plainManage, plainAgents, plainPeople]
  });
  try {
    for (let i = 0; i < staticAndDynamicCases.length; i++) {
      assert.equal(
        nodes[i].nodeValue,
        staticAndDynamicCases[i][1],
        `2.37.0 translation mismatch for ${staticAndDynamicCases[i][0]}`
      );
    }
    assert.equal(manageNode.nodeValue, '管理');
    assert.equal(agentsNode.nodeValue, '代理');
    assert.equal(peopleNode.nodeValue, '成員');
    assert.equal(signInPre.nodeValue, '請在瀏覽器中完成 ');
    assert.equal(signInPost.nodeValue, ' 的登入。');
    assert.equal(plainManage.nodeValue, 'Manage', 'Unscoped Manage must stay untranslated');
    assert.equal(plainAgents.nodeValue, 'Agents', 'Unscoped Agents must stay untranslated');
    assert.equal(plainPeople.nodeValue, 'People', 'Unscoped People must stay untranslated');
  } finally {
    h.cleanup();
  }
});

test('Antigravity 2.38.0: localizes context indicator, model selector effort header/API key, banked resets, trust, computer use & live browser while preserving effort tiers', () => {
  const staticAndDynamicCases = [
    ['Context Window', '上下文視窗'],
    ['Instructions and tools', '指令與工具'],
    ['Compacted since the last response; counts update after the next one.', '上次回覆後已執行壓縮；計數將在下一次回覆後更新。'],
    ['Context window 31% full', '上下文視窗已佔用 31%'],
    [
      'Context window about 82% full, compacted since the last response',
      '上下文視窗約已佔用 82%，上次回覆後已壓縮'
    ],
    ['31% of the context window used', '上下文視窗已佔用 31%'],
    ['Thinking effort', '思考強度'],
    [
      'Controls how much time and quota the model spends reasoning before responding. Higher effort improves accuracy on hard problems, at the cost of slower responses and higher quota use.',
      '控制模型在回覆前用於推理的時間與額度。更高的強度可提升難題準確度，但響應更慢且消耗更多額度。'
    ],
    ['Using your Gemini API key', '正在使用您的 Gemini API 金鑰'],
    ['Manage API Key', '管理 API 金鑰'],
    ['Upgrade for highest rate limits', '升級以獲得最高速率限額'],
    ['For most deep reasoning and complex problems', '適用於大多數深度推理與複雜任務'],
    ['For your hardest, long-horizon tasks', '適用於最具挑戰性的長週期任務'],
    ['For speed and efficiency in execution tasks', '兼顧執行速度與效率的任務'],
    [
      'Neon that may offload routine steps to Hydrogen. Same Neon-level quality, fewer tokens used.',
      '可將常規步驟分流至 Hydrogen 執行的 Neon 編排模型。保持 Neon 同等質量，消耗更少 Token。'
    ],
    ['Cloud Agents Data', '雲端代理資料'],
    ['Cloud', '雲端'],
    ['Controls permissions for cloud conversations.', '控制代理在雲端對話中的操作許可權。'],
    ['Your Cloud setting', '目前為您的雲端預設設定'],
    ['Clone from Cloud', '從雲端克隆'],
    ['Open in Cloud', '在雲端開啟'],
    ['Search Cloud…', '搜尋雲端…'],
    ['The cloud workspace is not running', '雲端工作區未執行'],
    [
      'No server is listening on port 3000 inside the cloud workspace. Start it, or ask the agent to, then retry.',
      '雲端工作區內的 3000 埠目前沒有服務在監聽。請先啟動服務（或讓代理啟動），然後重試。'
    ],
    ['Cloud Project (main)', '雲端專案 (main)'],
    ['Sign in to GitHub (Cloud)', '登入 GitHub（雲端）'],
    ['Uses your local files and tools. Schedules only.', '使用您的本機檔案與工具，僅支援定時計劃。'],
    ['Runs even when your computer is off. Schedules and events.', '即使電腦關機也能執行，支援定時計劃與事件觸發。'],
    ['Delete all Cloud Agents data', '刪除所有雲端代理資料'],
    ['Delete All Cloud Agents Data?', '刪除所有雲端代理資料？'],
    [
      'Permanently delete your cloud conversations, projects, scheduled tasks, connected plugins and settings. Data in the desktop app and your Google account are not affected.',
      '永久刪除您的雲端對話、專案、定時自動化任務、已連線外掛及設定。桌面用戶端及 Google 帳號中的資料不受影響。'
    ],
    [
      'Configure global network secrets and environment variables for your cloud environments.',
      '配置雲端執行環境的全域網路金鑰與環境變數。'
    ],
    ['Network secrets', '網路金鑰'],
    ['+ Add secret', '+ 新增金鑰'],
    ['No global network secrets saved yet.', '尚未儲存全域網路金鑰。'],
    ['Environment variables', '環境變數'],
    ['+ Add variable', '+ 新增變數'],
    ['No global environment variables saved yet.', '尚未儲存全域環境變數。'],
    ['Add Network Secret', '新增網路金鑰'],
    ['Add Environment Variable', '新增環境變數'],
    ['Replace secret: GITHUB_TOKEN', '替換金鑰：GITHUB_TOKEN'],
    ['Add environment variable: NODE_ENV', '新增環境變數：NODE_ENV'],
    ['Allowed hosts', '允許的主機'],
    ['Auth format', '認證格式'],
    ['Banked Resets', '儲存重置次數'],
    ['Covered by Banked Resets', '支援使用儲存重置'],
    ['Use reset', '使用重置'],
    ['Use 1 banked reset?', '使用 1 次儲存重置？'],
    ['Reset Gemini usage', '重置 Gemini 額度'],
    ['2 banked resets available', '2 次可用'],
    ['Use banked reset (2 left)', '使用儲存重置（剩餘 2 次）'],
    [' · Expires Mar 12 (5d left)', ' · 過期時間：Mar 12（剩餘 5 天）'],
    ['API Keys', 'API 金鑰'],
    ['Gemini API Key', 'Gemini API 金鑰'],
    ['Changes take effect after restarting Antigravity.', '重新啟動 Antigravity 後生效。'],
    ['Saved Gemini API key ending in ABCD', '已儲存尾號為 ABCD 的 Gemini API 金鑰'],
    ['Hide name and email', '隱藏姓名和郵箱'],
    ['Seasonal touches', '節日裝飾效果'],
    ['Hide snow', '隱藏雪花'],
    ['Import from Chrome', '從 Chrome 匯入'],
    ['Import cookies from Chrome (', '從 Chrome 匯入 Cookie ('],
    ['Could not import cookies for github.com.', '無法匯入 github.com 的 Cookie。'],
    ['This project is in Restricted Mode', '此專案處於受限模式'],
    ['Trust folders in antigravity-codex-theme?', '信任 antigravity-codex-theme 中的資料夾？'],
    ['Trusted through /Users/dev', '通過 /Users/dev 繼承信任'],
    ['Stay restricted', '保持受限'],
    ['Computer use: app permissions', '桌面操控：應用許可權'],
    ['Always allow Safari (still asks before deleting or sending)', '始終允許 Safari（刪除或傳送前仍會詢問）'],
    ['Manage Safari app settings.', '管理 Safari 的應用設定。'],
    ['Confirm before the agent continues', '繼續前請確認'],
    ['Take over myself', '由我接管'],
    ['Deny & Stop', '拒絕並停止'],
    ['Live browser', '即時瀏覽器'],
    ['You’re in control', '目前由您控制'],
    ['Take control', '接管控制'],
    ['Upload all local (4)', '上傳全部本機技能 (4)'],
    ['Show 200 more (540 remaining)', '再顯示 200 項（剩餘 540 項）'],
    ['Show 12 more', '再顯示 12 項'],
    ['Enter your domain to continue to OAuth sign-in.', '請輸入您的 domain 以繼續 OAuth 登入。'],
    ['Queued for delivery to the agent', '已排隊等待發送給代理'],
    ['Delivered to agent', '已送達代理'],
    ['Finalizing transcription…', '正在整理轉寫文本…'],
    ['Rate call', '評價本次通話'],
    ['Thanks for the feedback', '感謝您的意見回饋'],
    // Model effort tiers & badges must remain untouched English
    ['Low', 'Low'],
    ['Medium', 'Medium'],
    ['High', 'High'],
    ['Extra High', 'Extra High'],
    ['Max', 'Max'],
    ['New', 'New']
  ];

  const nodes = staticAndDynamicCases.map(([input]) => ({ nodeType: 3, nodeValue: input, parentElement: mkEl() }));

  // Container-scoped 2.38.0 short words & split JSX nodes
  const ctxPanel = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="context-usage-panel"]'] });
  const ctxPctUsed = { nodeType: 3, nodeValue: '% used', parentElement: ctxPanel };
  const ctxOf = { nodeType: 3, nodeValue: ' of', parentElement: ctxPanel };
  const ctxFree = { nodeType: 3, nodeValue: 'Free', parentElement: ctxPanel };

  const bankedCount = mkEl({ tagName: 'SPAN', closestMatchers: ['[data-testid="banked-resets-count"]'] });
  const bankedAvail = { nodeType: 3, nodeValue: ' available', parentElement: bankedCount };

  const bankedSec = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="banked-resets-section"]'] });
  const bankedLeft = { nodeType: 3, nodeValue: '3 left', parentElement: bankedSec };

  const apiSec = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="api-keys-section"]'] });
  const apiAdd = { nodeType: 3, nodeValue: 'Add ', parentElement: apiSec };
  const apiSuffix = { nodeType: 3, nodeValue: ' to use Gemini models at API pricing for chats on this computer.', parentElement: apiSec };

  const trustCtrl = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="folder-trust-control"]'] });
  const trustBtn = { nodeType: 3, nodeValue: 'Trust', parentElement: trustCtrl };
  const untrustBtn = { nodeType: 3, nodeValue: 'Untrust', parentElement: trustCtrl };
  const trustedBadge = { nodeType: 3, nodeValue: 'Trusted', parentElement: trustCtrl };

  const compCard = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="computer-confirmation-card"]'] });
  const compApprove = { nodeType: 3, nodeValue: 'Approve', parentElement: compCard };
  const compAction = { nodeType: 3, nodeValue: 'Action', parentElement: compCard };
  const compApp = { nodeType: 3, nodeValue: 'App', parentElement: compCard };
  const compVerifiedBy = { nodeType: 3, nodeValue: 'Verified by Antigravity', parentElement: compCard };

  const liveStatus = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="live-browser-status"]'] });
  const liveWord = { nodeType: 3, nodeValue: 'Live', parentElement: liveStatus };
  const idleWord = { nodeType: 3, nodeValue: 'Idle', parentElement: liveStatus };

  const replaceModal = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="replace-skill-modal"]'] });
  const replaceBtn = { nodeType: 3, nodeValue: 'Replace', parentElement: replaceModal };

  const deliveryChip = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="session-delivery-chip"]'] });
  const queuedWord = { nodeType: 3, nodeValue: 'Queued', parentElement: deliveryChip };

  const voiceFb = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="voice-call-feedback"]'] });
  const accurateWord = { nodeType: 3, nodeValue: 'Accurate', parentElement: voiceFb };
  const skipWord = { nodeType: 3, nodeValue: 'Skip', parentElement: voiceFb };

  const ctxIndBtn = mkEl({
    tagName: 'BUTTON',
    attrs: { 'aria-label': 'Context window 31% full' }
  });
  const settingsSearchInput = mkEl({
    tagName: 'INPUT',
    attrs: { placeholder: 'Search settings', 'aria-label': 'Search settings' }
  });
  const cloudLocBtn = mkEl({
    tagName: 'BUTTON',
    attrs: { 'aria-label': 'Where the agent runs, current: Cloud' }
  });
  const cloudProjHdr = mkEl({
    tagName: 'DIV',
    closestMatchers: ['[data-testid="project-header"]:not([data-project-icon="archived"])']
  });
  const cloudProjectName = { nodeType: 3, nodeValue: 'Cloud', parentElement: cloudProjHdr };
  const credModal = mkEl({ tagName: 'DIV', closestMatchers: ['[data-testid="credential-modal"]'] });
  const credKey = { nodeType: 3, nodeValue: 'Key', parentElement: credModal };
  const credVal = { nodeType: 3, nodeValue: 'Value', parentElement: credModal };
  const credScope = { nodeType: 3, nodeValue: 'Scope', parentElement: credModal };
  const pluginPill = mkEl({ tagName: 'SPAN', closestMatchers: ['[data-testid="credential-plugin-pill"]'] });
  const pluginPillTxt = { nodeType: 3, nodeValue: 'Plugin: github', parentElement: pluginPill };

  // Unscoped bare single words must stay untranslated outside their containers
  const unscopedBare = ['Free', 'Trust', 'Untrust', 'Trusted', 'Approve', 'Action', 'App', 'Replace', 'Queued', 'Accurate', 'Skip', 'Add', 'Key', 'Value', 'Scope'].map(
    (w) => ({ nodeType: 3, nodeValue: w, parentElement: mkEl() })
  );

  const h = runI18nHarness({
    nodes: [
      ...nodes,
      ctxPctUsed,
      ctxOf,
      ctxFree,
      bankedAvail,
      bankedLeft,
      apiAdd,
      apiSuffix,
      trustBtn,
      untrustBtn,
      trustedBadge,
      compApprove,
      compAction,
      compApp,
      compVerifiedBy,
      liveWord,
      idleWord,
      replaceBtn,
      queuedWord,
      accurateWord,
      skipWord,
      credKey,
      credVal,
      credScope,
      pluginPillTxt,
      cloudProjectName,
      ...unscopedBare
    ],
    attrEls: [ctxIndBtn, settingsSearchInput, cloudLocBtn]
  });
  try {
    for (let i = 0; i < staticAndDynamicCases.length; i++) {
      assert.equal(
        nodes[i].nodeValue,
        staticAndDynamicCases[i][1],
        `2.38.0 translation mismatch for ${staticAndDynamicCases[i][0]}`
      );
    }
    assert.equal(ctxIndBtn.getAttribute('aria-label'), '上下文視窗已佔用 31%');
    assert.equal(settingsSearchInput.getAttribute('placeholder'), '搜尋設定');
    assert.equal(settingsSearchInput.getAttribute('aria-label'), '搜尋設定');
    assert.equal(cloudLocBtn.getAttribute('aria-label'), '代理執行位置，目前：雲端');
    assert.equal(cloudProjectName.nodeValue, 'Cloud', 'Project named Cloud must stay untranslated');
    assert.equal(credKey.nodeValue, '鍵名');
    assert.equal(credVal.nodeValue, '值');
    assert.equal(credScope.nodeValue, '作用域');
    assert.equal(pluginPillTxt.nodeValue, '外掛：github');
    assert.equal(ctxPctUsed.nodeValue, '% 已用');
    assert.equal(ctxOf.nodeValue, ' /');
    assert.equal(ctxFree.nodeValue, '可用');
    assert.equal(bankedAvail.nodeValue, ' 次可用');
    assert.equal(bankedLeft.nodeValue, '剩餘 3 次');
    assert.equal(apiAdd.nodeValue, '新增');
    assert.equal(apiSuffix.nodeValue, ' 即可在本機對話中按 API 定價使用 Gemini 模型。');
    assert.equal(trustBtn.nodeValue, '信任');
    assert.equal(untrustBtn.nodeValue, '取消信任');
    assert.equal(trustedBadge.nodeValue, '已信任');
    assert.equal(compApprove.nodeValue, '批准');
    assert.equal(compAction.nodeValue, '操作');
    assert.equal(compApp.nodeValue, '應用');
    assert.equal(compVerifiedBy.nodeValue, '已由 Antigravity 核驗');
    assert.equal(liveWord.nodeValue, '即時');
    assert.equal(idleWord.nodeValue, '空閒');
    assert.equal(replaceBtn.nodeValue, '替換');
    assert.equal(queuedWord.nodeValue, '排隊中');
    assert.equal(accurateWord.nodeValue, '內容準確');
    assert.equal(skipWord.nodeValue, '跳過');
    for (const n of unscopedBare) {
      assert.equal(n.nodeValue, n.nodeValue.match(/^[A-Za-z]+$/)?.[0], `Unscoped ${n.nodeValue} must stay untranslated`);
    }
  } finally {
    h.cleanup();
  }
});
