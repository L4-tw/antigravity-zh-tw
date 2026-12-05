/**
 * Part 40: 4-State Session Status State Machine (Pure / Testable)
 *
 * ZERO DOM/window dependencies so Node unit tests can evaluate this file directly via `node:vm`.
 * Depends optionally on `normalizeModelMatchKey` from Part 30 (provides local fallback if absent).
 *
 * Visual States:
 *   - 'idle'    : Session ready (steady blue indicator)
 *   - 'running' : Active LLM / Compact / Tool step progressing (pulsing blue indicator)
 *   - 'slow'    : Waiting >= 60s without first byte/progress, model retry, or brief disconnect (3s-11s) (pulsing yellow indicator)
 *   - 'error'   : Offline, disconnect >= 12s, API/step failure, or background service timeout (pulsing red indicator)
 */
  const WAIT_DEFAULTS = Object.freeze({
    SLOW_WAIT_SEC: 60,
    UNCONN_WARN_SEC: 3,
    UNCONN_ERROR_SEC: 12,
    HEARTBEAT_STALE_MS: 90000,
    VISIBLE_GRACE_MS: 20000
  });

  function fmtWaitDuration(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + 'm' + (r > 0 ? String(r).padStart(2, '0') + 's' : '');
  }

  function isUserCancelError(msg) {
    const s = String(msg || '').trim();
    if (!s) return false;
    return /(\bcontext\s+canceled\b|\bcancell?ed\s+by\s+user\b|\baborted\s+by\s+user\b|\buser\s+cancell?ed\b)/i.test(
      s
    );
  }

  function escapeStatusHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _fallbackCleanModelLabel(raw) {
    return String(raw || '')
      .trim()
      .replace(/^(?:Select model|Model(?:\s+selector)?)(?:,\s*current)?:\s*/i, '')
      .replace(/^模型(?:選擇器)?(?:[，,]\s*目前)?[：:]\s*/, '')
      .replace(/,\s*(?:Model\s+cannot\s+be\s+changed|Cannot\s+be\s+changed|Disabled|Locked)[\s\S]*$/i, '')
      .replace(
        /\s*[（(]\s*(?:Model\s+cannot\s+be\s+changed|Cannot\s+be\s+changed|代理執行期間無法切換模型|會話中途無法更改)[^）)]*[）)]\s*$/i,
        ''
      )
      .trim();
  }

  function _fallbackNormalizeModelKey(label) {
    return _fallbackCleanModelLabel(label)
      .toLowerCase()
      .replace(/\(\s*extra[\s_-]*high\s*\)|\bextra[\s_-]*high\b/g, 'extrahigh')
      .replace(/\(\s*x[\s_-]*high\s*\)|\bx[\s_-]*high\b/g, 'extrahigh')
      .replace(/\(\s*extra\s*\)|\bextra\b/g, 'extrahigh')
      .replace(/[^a-z0-9]+/g, '');
  }

  function _formatDisplayModelLabel(label) {
    const cleanFn = typeof cleanModelLabel === 'function' ? cleanModelLabel : _fallbackCleanModelLabel;
    return cleanFn(label)
      .replace(/\(\s*(?:x[\s_-]*high|extra[\s_-]*high)\s*\)/gi, '(Extra High)')
      .replace(/\bx[\s_-]*high\b/gi, 'Extra High');
  }

  function computeStatusSnapshot({
    now = Date.now(),
    st = null,
    live = null,
    waitSec = 0,
    unconnSec = 0,
    lastHb = 0,
    visibleSince = 0,
    documentHidden = false,
    navigatorOnline = true,
    hasConversation = true,
    curModel = '',
    limits = WAIT_DEFAULTS
  } = {}) {
    const cfg = Object.assign({}, WAIT_DEFAULTS, limits || {});
    const normModelFn =
      typeof normalizeModelMatchKey === 'function' ? normalizeModelMatchKey : _fallbackNormalizeModelKey;

    const liveUsable = Boolean(live && live.matched);
    const hasProvider = Boolean(liveUsable && live.hasProvider);
    const aspStatus = hasProvider ? Number(live.aspStatus || 0) : -1;
    const effRunStatus = hasProvider ? Number(live.effRunStatus || 0) : -1;
    const hasTrajectory = Boolean(hasProvider && live.hasTrajectory);
    const execCase = hasProvider ? String(live.execCase || '') : '';
    const loadingText = liveUsable ? String(live.loadingText || '').trim() : '';
    const loadingRetryMatch = loadingText
      ? loadingText.match(/(?:retrying|Model unavailable|attempt\s*\d+\/\d+|重試|暫不可用|不可用).*$/i)
      : null;
    const stopBtnActive = Boolean(liveUsable && live.stopBtnActive);

    // Explicitly do NOT require live.fullyIdle === true: Antigravity often leaves background flags non-idle after completion.
    const liveDefinitelyStopped = Boolean(
      hasProvider &&
        hasTrajectory &&
        effRunStatus === 1 &&
        !stopBtnActive &&
        execCase !== 'modelRequest' &&
        !loadingRetryMatch
    );

    const stKindRaw = st && st.pendingKind ? String(st.pendingKind) : 'idle';
    const stKind =
      stKindRaw === 'llm' || stKindRaw === 'compact' || stKindRaw === 'tool' ? stKindRaw : 'idle';
    const liveBusy = Boolean(
      hasProvider
        ? effRunStatus === 2 || execCase === 'modelRequest' || loadingRetryMatch || stopBtnActive
        : loadingRetryMatch || stopBtnActive
    );

    let effKind = stKind;
    if (effKind === 'idle' && liveBusy) {
      effKind = 'llm';
    }
    const isExecuting = Boolean(!liveDefinitelyStopped && (effKind === 'llm' || effKind === 'compact' || effKind === 'tool'));
    if (!isExecuting) {
      effKind = 'idle';
    }

    const liveErrRaw = hasProvider && live.lastStepErrorMsg ? String(live.lastStepErrorMsg).trim() : '';
    const isLiveNonCancelErr = Boolean(liveErrRaw && !isUserCancelError(liveErrRaw));

    const stRetrying = Boolean(st && st.pendingRetrying);
    const liveRetrying = Boolean(
      isExecuting &&
        hasProvider &&
        (execCase === 'modelRequest' || Boolean(loadingRetryMatch) || isLiveNonCancelErr)
    );
    const isRetrying = Boolean(isExecuting && !liveDefinitelyStopped && (stRetrying || liveRetrying));

    const isStreamUnconnected = Boolean(hasConversation && hasProvider && aspStatus === 0 && !hasTrajectory);
    const unconnDurSec = Math.max(0, Math.floor(Number(unconnSec) || 0));
    const waitDurSec = Math.max(0, Math.floor(Number(waitSec) || 0));

    const offlineProblem = !navigatorOnline ? '目前網路已斷開（離線），無法連線到模型服務' : '';
    const unconnProblem =
      isStreamUnconnected && unconnDurSec >= cfg.UNCONN_ERROR_SEC
        ? '會話流未連線或重連逾時（已等待 ' + fmtWaitDuration(unconnDurSec) + '）'
        : '';
    const unconnSlow = Boolean(
      isStreamUnconnected && unconnDurSec >= cfg.UNCONN_WARN_SEC && unconnDurSec < cfg.UNCONN_ERROR_SEC
    );

    const stErrRaw = st && st.lastErrorMsg ? String(st.lastErrorMsg).trim() : '';
    const stErrNonCancel = stErrRaw && !isUserCancelError(stErrRaw) ? stErrRaw : '';
    const apiErrMsg = !isExecuting ? stErrNonCancel || (isLiveNonCancelErr ? liveErrRaw : '') : '';

    const hbMs = Number(lastHb) || 0;
    const visMs = Number(visibleSince) || 0;
    const daemonProblem =
      !documentHidden &&
      hbMs > 0 &&
      now - hbMs > cfg.HEARTBEAT_STALE_MS &&
      (visMs === 0 || now - visMs >= cfg.VISIBLE_GRACE_MS)
        ? '背景統計服務響應逾時（超過 ' + fmtWaitDuration((now - hbMs) / 1000) + ' 未收到心跳）'
        : '';

    const curModelDisplay = _formatDisplayModelLabel(curModel);
    const lastModelDisplay = _formatDisplayModelLabel(st && st.lastModelLabel ? st.lastModelLabel : '');
    const curNorm = normModelFn(curModelDisplay);
    const lastNorm = lastModelDisplay ? normModelFn(lastModelDisplay) : '';
    const modelSwitched = Boolean(curNorm && lastNorm && curNorm !== lastNorm);

    const isModelWaiting = Boolean(isExecuting && waitDurSec >= cfg.SLOW_WAIT_SEC);
    const hardErrMsg = offlineProblem || unconnProblem || apiErrMsg;

    let visualState = 'idle';
    if (hardErrMsg) {
      visualState = 'error';
    } else if (unconnSlow || isRetrying || isModelWaiting) {
      visualState = 'slow';
    } else if (isExecuting) {
      visualState = 'running';
    } else if (daemonProblem) {
      visualState = 'error';
    }

    let chipText = '';
    let chipClass = '';
    let dotTitle = '會話狀態：就緒';
    let noteHtml = '';
    let noteClass = '';

    if (visualState === 'error') {
      const errDetail = hardErrMsg || daemonProblem || '請求或連接出現異常';
      chipClass = 'is-error';
      if (offlineProblem) {
        chipText = '網路離線';
      } else if (unconnProblem) {
        chipText = '未連線 · ' + fmtWaitDuration(unconnDurSec);
      } else if (apiErrMsg) {
        chipText = '執行報錯';
      } else {
        chipText = '背景斷連';
      }
      dotTitle = '會話狀態：異常 · ' + errDetail;
      noteClass = 'is-visible is-error';
      noteHtml = '<strong>連線 / 執行異常</strong><br/>' + escapeStatusHtml(errDetail);
    } else if (visualState === 'slow') {
      chipClass = 'is-slow';
      if (unconnSlow) {
        chipText = '重連中 · ' + fmtWaitDuration(unconnDurSec);
        dotTitle = '會話狀態：等待或重試 · 正在建立會話流連線（已等待 ' + fmtWaitDuration(unconnDurSec) + '）';
        noteClass = 'is-visible';
        noteHtml =
          '<strong>會話連線中 (' +
          escapeStatusHtml(fmtWaitDuration(unconnDurSec)) +
          ')</strong><br/>目前視窗暫未完成資料流同步；若網路受限將轉為紅燈脈衝提示。';
      } else if (isRetrying) {
        const retryBrief =
          (loadingRetryMatch && loadingRetryMatch[0]) ||
          (st && st.retryReason) ||
          (live && live.execAttempt && live.execMaxAttempts
            ? '正在重試連線 (attempt ' + live.execAttempt + '/' + live.execMaxAttempts + ')'
            : '正在自動重試模型連線');
        let countdownSuffix = '';
        if (hasProvider && live.execRetryAtMs && live.execRetryAtMs > now) {
          const leftSec = Math.max(1, Math.ceil((live.execRetryAtMs - now) / 1000));
          countdownSuffix = ' · ' + leftSec + 's';
        }
        chipText = '重試連線中' + countdownSuffix;
        dotTitle = '會話狀態：等待或重試 · ' + retryBrief;
        noteClass = 'is-visible';
        noteHtml = '<strong>模型自動重試中</strong><br/>' + escapeStatusHtml(retryBrief);
      } else {
        const waitStr = fmtWaitDuration(waitDurSec);
        if (effKind === 'compact') {
          chipText = '壓縮中 · ' + waitStr;
          dotTitle = '會話狀態：等待或重試 · 上下文壓縮中（已等待 ' + waitStr + '）';
          noteClass = 'is-visible';
          noteHtml =
            '<strong>正在執行 /compact 上下文壓縮（' +
            escapeStatusHtml(waitStr) +
            '）</strong>' +
            (modelSwitched
              ? '<br/>檢測到模型已從 <code>' +
                escapeStatusHtml(lastModelDisplay) +
                '</code> 切換為 <code>' +
                escapeStatusHtml(curModelDisplay) +
                '</code>，無法複用原 KV 快取，全量重算耗時較長屬正常現象。建議下次保持原模型壓縮後再切換模型。'
              : '<br/>系統正在彙總長對話歷史，生成檢查點後將自動恢復藍色常亮。');
        } else if (effKind === 'tool') {
          chipText = '工具等待 · ' + waitStr;
          dotTitle = '會話狀態：等待或重試 · 工具執行等待中（已等待 ' + waitStr + '）';
          noteClass = 'is-visible';
          noteHtml =
            '<strong>工具步執行等待中（' +
            escapeStatusHtml(waitStr) +
            '）</strong><br/>本機命令、檔案檢索或子任務尚未返回結果，請稍候。';
        } else {
          chipText = '首字等待 · ' + waitStr;
          dotTitle = '會話狀態：等待或重試 · 等待模型響應（已等待 ' + waitStr + '）';
          noteClass = 'is-visible';
          noteHtml =
            '<strong>等待模型首字輸出（' +
            escapeStatusHtml(waitStr) +
            '）</strong>' +
            (modelSwitched
              ? '<br/>模型已切換為 <code>' +
                escapeStatusHtml(curModelDisplay) +
                '</code>（原 <code>' +
                escapeStatusHtml(lastModelDisplay) +
                '</code>），目前正在冷啟動預填充上下文，完成後即可恢復高速輸出。'
              : '<br/>長上下文預填充或後端排隊耗時較長，連線仍處於啟用狀態。');
        }
      }
    } else if (visualState === 'running') {
      if (effKind === 'compact') {
        chipText = '正在壓縮...';
        dotTitle = '會話狀態：執行中 · 正在壓縮上下文歷史';
      } else if (effKind === 'tool') {
        chipText = '工具執行中...';
        dotTitle = '會話狀態：執行中 · 正在執行工具呼叫';
      } else {
        chipText = '新步執行中...';
        dotTitle = '會話狀態：執行中 · 模型推理與輸出中';
      }
    } else {
      chipText = '';
      dotTitle = '會話狀態：就緒';
    }

    return {
      visualState,
      effKind,
      isExecuting,
      isModelWaiting,
      isRetrying,
      isStreamUnconnected,
      unconnSlow,
      dotTitle,
      chipText,
      chipClass,
      noteHtml,
      noteClass,
      shouldStartWaitTimer: Boolean(isExecuting || isStreamUnconnected)
    };
  }
