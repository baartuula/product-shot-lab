import type { EvalCase, EvalDataset, EvalModel, EvalSuite } from '../lib/eval-schema';

interface DashboardBootstrap {
  dataset: EvalDataset;
  images: Record<string, string>;
}

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
};

const esc = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const fmtNum = (value: unknown): string => {
  const num = Number(value);
  return Number.isFinite(num) ? esc(String(num)) : '-';
};

const formatJson = (raw: string): string => {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
};

function initDashboard() {
  const rawScript = document.getElementById('eval-bootstrap');
  if (!rawScript?.textContent) return;
  const { dataset, images } = JSON.parse(rawScript.textContent) as DashboardBootstrap;

  const tabsRoot = el<HTMLDivElement>('eval-tabs');
  const tabPanel = el<HTMLElement>('eval-tabpanel');
  const suiteTitle = el<HTMLHeadingElement>('suite-title');
  const suiteOrigin = el<HTMLSpanElement>('suite-origin');
  const suiteSubtitle = el<HTMLParagraphElement>('suite-subtitle');
  const suiteBanner = el<HTMLDivElement>('suite-banner');
  const tableNotice = el<HTMLParagraphElement>('table-notice');
  const summaryHead = el<HTMLTableSectionElement>('summary-head');
  const summaryBody = el<HTMLTableSectionElement>('summary-body');
  const methodologyList = el<HTMLUListElement>('methodology-list');
  const failToggle = el<HTMLButtonElement>('filter-fail');
  const categorySelect = el<HTMLSelectElement>('filter-category');
  const modelSelect = el<HTMLSelectElement>('filter-model');
  const filterCount = el<HTMLSpanElement>('filter-count');
  const filterReset = el<HTMLButtonElement>('filter-reset');
  const casesHead = el<HTMLTableSectionElement>('cases-head');
  const casesBody = el<HTMLTableSectionElement>('cases-body');
  const drilldown = el<HTMLElement>('case-drilldown');
  const drilldownId = el<HTMLSpanElement>('drilldown-id');
  const drilldownTitle = el<HTMLHeadingElement>('drilldown-title');
  const drilldownCategory = el<HTMLSpanElement>('drilldown-category');
  const drilldownClose = el<HTMLButtonElement>('drilldown-close');
  const drilldownBody = el<HTMLDivElement>('drilldown-body');

  let activeSuiteId = dataset.suites[0].id;
  const hashId = window.location.hash.replace(/^#/, '');
  if (dataset.suites.some((s) => s.id === hashId)) {
    activeSuiteId = hashId;
  }

  let onlyFail = false;
  let selectedCategory = 'all';
  let selectedModel = 'all';
  let selectedCaseId: string | null = null;

  const getSuite = (): EvalSuite => dataset.suites.find((s) => s.id === activeSuiteId) ?? dataset.suites[0];
  const getTabs = (): HTMLButtonElement[] =>
    Array.from(tabsRoot.querySelectorAll<HTMLButtonElement>('[role="tab"][data-suite]'));

  const getFilteredCases = (suite: EvalSuite): EvalCase[] =>
    suite.cases.filter((c) => {
      if (selectedCategory !== 'all' && c.category !== selectedCategory) return false;
      if (onlyFail) {
        if (selectedModel !== 'all') {
          return c.results[selectedModel]?.verdict === 'FAIL';
        }
        return suite.models.some((m) => c.results[m.id]?.verdict === 'FAIL');
      }
      return true;
    });

  // Update existing tab buttons in place so keyboard focus is preserved.
  const syncTabs = (focusActive = false) => {
    for (const btn of getTabs()) {
      const active = btn.dataset.suite === activeSuiteId;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
      if (active && focusActive) {
        btn.focus();
      }
    }
    tabPanel.setAttribute('aria-labelledby', `tab-${activeSuiteId}`);
  };

  const renderSummaryTable = (suite: EvalSuite) => {
    const costLabel = `Cost (${suite.costUnit})`;
    summaryHead.innerHTML = `<tr role="row">
      <th scope="col">Model</th>
      <th scope="col">Accuracy</th>
      <th scope="col">Critical errors</th>
      <th scope="col">Avg latency</th>
      <th scope="col">${esc(costLabel)}</th>
      <th scope="col">Commercial licence</th>
    </tr>`;

    summaryBody.innerHTML = suite.models
      .map((m: EvalModel) => {
        const critBadge =
          m.summary.criticalErrors === 0
            ? '<span class="badge badge-zero">0 critical</span>'
            : `<span class="badge badge-critical">${fmtNum(m.summary.criticalErrors)} critical</span>`;
        const vlmHtml = m.vlmScores
          ? `<div class="vlm-strip" aria-label="VLM judge means (GPT / Gemini)">
              <span>Realism ${fmtNum(m.vlmScores.realism[0])}/${fmtNum(m.vlmScores.realism[1])}</span>
              <span>Fidelity ${fmtNum(m.vlmScores.fidelity[0])}/${fmtNum(m.vlmScores.fidelity[1])}</span>
              <span>Layout ${fmtNum(m.vlmScores.layout[0])}/${fmtNum(m.vlmScores.layout[1])}</span>
            </div>`
          : '';
        const passPct = Number.isFinite(m.summary.passRatePct) ? m.summary.passRatePct : 0;
        const rowHighlight = selectedModel === m.id ? ' class="col-selected"' : '';
        return `<tr role="row" data-model-row="${esc(m.id)}"${rowHighlight}>
          <th scope="row">
            ${esc(m.name)}
            <span class="model-sub">${esc(m.summary.notes)}</span>
            ${vlmHtml}
          </th>
          <td data-label="Accuracy" class="acc-cell">
            <div class="acc-top">
              <span class="acc-pct">${esc(passPct.toFixed(1))}%</span>
              <span class="acc-ratio">${fmtNum(m.summary.passedCases)}/${fmtNum(m.summary.totalCases)}</span>
            </div>
            <div class="acc-bar" aria-hidden="true">
              <div class="acc-bar-fill" style="width:${esc(String(Math.max(0, Math.min(100, passPct))))}%"></div>
            </div>
          </td>
          <td data-label="Critical errors">${critBadge}</td>
          <td data-label="Avg latency">${esc(m.summary.latencyNote)}</td>
          <td data-label="${esc(costLabel)}">${esc(m.summary.costDisplay)}</td>
          <td data-label="Commercial licence">
            ${esc(m.licence)}
            <span class="licence-type">${esc(m.licenceType)}</span>
          </td>
        </tr>`;
      })
      .join('');
  };

  const renderFilterOptions = (suite: EvalSuite) => {
    const categories = Array.from(new Set(suite.cases.map((c) => c.category)));
    categorySelect.innerHTML =
      '<option value="all">All categories</option>' +
      categories.map((cat) => `<option value="${esc(cat)}">${esc(cat)}</option>`).join('');
    categorySelect.value = selectedCategory;

    modelSelect.innerHTML =
      '<option value="all">All models</option>' +
      suite.models.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    modelSelect.value = selectedModel;
  };

  const renderCases = (suite: EvalSuite) => {
    const filtered = getFilteredCases(suite);
    filterCount.textContent = `Showing ${filtered.length} of ${suite.cases.length} cases`;
    const isFiltered = onlyFail || selectedCategory !== 'all' || selectedModel !== 'all';
    filterReset.hidden = !isFiltered;
    failToggle.setAttribute('aria-pressed', String(onlyFail));

    casesHead.innerHTML = `<tr role="row">
      <th scope="col">Test case</th>
      <th scope="col">Category</th>
      ${suite.models
        .map((m) => {
          const highlight = selectedModel !== 'all' && selectedModel === m.id ? ' class="col-selected"' : '';
          return `<th scope="col"${highlight}>${esc(m.name)}</th>`;
        })
        .join('')}
    </tr>`;

    if (filtered.length === 0) {
      casesBody.innerHTML = `<tr><td colspan="${suite.models.length + 2}" class="empty-state">No cases match the active filters. Reset filters to view all ${suite.cases.length} cases.</td></tr>`;
      return;
    }

    casesBody.innerHTML = filtered
      .map((c) => {
        const isSelected = c.id === selectedCaseId;
        const cells = suite.models
          .map((m) => {
            const res = c.results[m.id];
            const highlight = selectedModel !== 'all' && selectedModel === m.id ? ' class="col-selected"' : '';
            const badgeClass = res.verdict === 'PASS' ? 'badge badge-pass' : 'badge badge-fail';
            const crit = res.criticalError ? `<span class="cell-crit-label">${esc(res.criticalError)}</span>` : '';
            return `<td${highlight}><span class="cell-verdict"><span class="${badgeClass}">${esc(res.verdict)}</span>${crit}</span></td>`;
          })
          .join('');
        return `<tr role="row" data-case-id="${esc(c.id)}" class="${isSelected ? 'is-selected' : ''}">
          <td>
            <button type="button" class="case-btn" data-open-case="${esc(c.id)}" aria-expanded="${isSelected}">
              <span class="case-id">${esc(c.id)}</span>
              <span>${esc(c.title)}</span>
            </button>
          </td>
          <td><span class="cat-tag">${esc(c.category)}</span></td>
          ${cells}
        </tr>`;
      })
      .join('');
  };

  const renderDrilldown = (suite: EvalSuite, focusPanel = false) => {
    const item = suite.cases.find((c) => c.id === selectedCaseId);
    if (!item) {
      drilldown.hidden = true;
      return;
    }

    drilldown.hidden = false;
    drilldownId.textContent = item.id;
    drilldownTitle.textContent = item.title;
    drilldownCategory.textContent = item.category;

    const isImageSuite = Boolean(item.input.originalImage && item.input.sceneImage);
    const honestyNoticeHtml = isImageSuite
      ? '<p class="data-notice" style="margin-top:0"><strong>Scope note:</strong> Images shown below are the real benchmark renders from <code>src/assets/benchmark/</code>. Per-product scores, PASS/FAIL verdicts and critical error flags are an illustrative decomposition fitted to the real 4-product means published in <code>src/data/benchmark.ts</code>.</p>'
      : '';

    const inputHtml = isImageSuite
      ? `<div class="drilldown-input-grid">
          <div class="drilldown-box">
            <h4>Input assets</h4>
            <div class="input-thumbs">
              <figure>
                <img src="${esc(images[item.input.originalImage!] ?? '')}" alt="Shop photo: ${esc(item.title)}" loading="lazy" />
                <figcaption>Shop photo</figcaption>
              </figure>
              <figure>
                <img src="${esc(images[item.input.sceneImage!] ?? '')}" alt="3D scene: ${esc(item.title)}" loading="lazy" />
                <figcaption>3D Blender scene</figcaption>
              </figure>
            </div>
            <p class="input-text">${esc(item.input.summary ?? '')}</p>
            <p class="input-text"><strong>Constraints:</strong> ${esc(item.input.constraints ?? '')}</p>
          </div>
          <div class="drilldown-box">
            <h4>Expected outcome</h4>
            <p class="input-text">${esc(item.expected)}</p>
          </div>
        </div>`
      : `<div class="drilldown-input-grid">
          <div class="drilldown-box">
            <h4>Synthetic email input</h4>
            <div class="email-meta">
              <div><strong>From:</strong> ${esc(item.input.sender ?? '')}</div>
              <div><strong>Subject:</strong> ${esc(item.input.subject ?? '')}</div>
            </div>
            <pre class="code-block">${esc(item.input.body ?? '')}</pre>
          </div>
          <div class="drilldown-box">
            <h4>Expected JSON extraction</h4>
            <pre class="code-block">${esc(formatJson(item.expected))}</pre>
          </div>
        </div>`;

    const visibleModels =
      selectedModel === 'all' ? suite.models : suite.models.filter((m) => m.id === selectedModel);

    const cardsHtml = visibleModels
      .map((m) => {
        const res = item.results[m.id];
        const isFail = res.verdict === 'FAIL';
        const isHighlighted = selectedModel === m.id;
        const cardClasses = ['model-card', isFail ? 'is-fail' : '', isHighlighted ? 'is-highlighted' : '']
          .filter(Boolean)
          .join(' ');
        const verdictBadge = `<span class="badge ${isFail ? 'badge-fail' : 'badge-pass'}">${esc(res.verdict)}</span>`;
        const critBadge = res.criticalError
          ? `<span class="badge badge-critical">${esc(res.criticalError)}</span>`
          : '';
        const latencyHtml =
          typeof res.latencySec === 'number' && Number.isFinite(res.latencySec)
            ? `<span class="latency-pill">${esc(res.latencySec.toFixed(1))} s</span>`
            : '';

        const outputBlock = res.imageKey
          ? `<img class="model-output-img" src="${esc(images[res.imageKey] ?? '')}" alt="${esc(item.title)} generated by ${esc(m.name)}" loading="lazy" />
             ${
               res.scores
                 ? `<div class="score-row">
                     <div class="score-chip"><span>Realism</span><strong>${fmtNum(res.scores.realism[0])} / ${fmtNum(res.scores.realism[1])}</strong></div>
                     <div class="score-chip"><span>Fidelity</span><strong>${fmtNum(res.scores.fidelity[0])} / ${fmtNum(res.scores.fidelity[1])}</strong></div>
                     <div class="score-chip"><span>Layout</span><strong>${fmtNum(res.scores.layout[0])} / ${fmtNum(res.scores.layout[1])}</strong></div>
                   </div>`
                 : ''
             }`
          : `<pre class="code-block">${esc(formatJson(res.outputSummary))}</pre>`;

        return `<article class="${cardClasses}" data-drilldown-model="${esc(m.id)}">
          <div class="model-card-head">
            <span class="model-card-name">${esc(m.name)}</span>
            <div class="model-card-badges">${latencyHtml}${verdictBadge}${critBadge}</div>
          </div>
          <div class="model-card-body">
            ${outputBlock}
            <div class="eval-note">
              <span class="eval-note-label">Evaluator verdict</span>
              ${esc(res.evaluatorNote)}
            </div>
          </div>
        </article>`;
      })
      .join('');

    drilldownBody.innerHTML = `${honestyNoticeHtml}${inputHtml}
      <div>
        <h4 style="margin:0 0 12px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--muted);">
          Model outputs side by side (${visibleModels.length})
        </h4>
        <div class="outputs-grid">${cardsHtml}</div>
      </div>`;

    if (focusPanel) {
      drilldown.focus({ preventScroll: true });
      drilldown.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const closeDrilldown = (restoreFocus = true) => {
    const previousCaseId = selectedCaseId;
    selectedCaseId = null;
    const suite = getSuite();
    renderCases(suite);
    renderDrilldown(suite, false);
    if (restoreFocus && previousCaseId) {
      const trigger = casesBody.querySelector<HTMLButtonElement>(`button[data-open-case="${CSS.escape(previousCaseId)}"]`);
      trigger?.focus();
    }
  };

  const activateSuite = (nextSuiteId: string, focusActiveTab = false) => {
    if (!nextSuiteId || nextSuiteId === activeSuiteId) return;
    activeSuiteId = nextSuiteId;
    onlyFail = false;
    selectedCategory = 'all';
    selectedModel = 'all';
    selectedCaseId = null;
    history.replaceState(null, '', `#${activeSuiteId}`);
    renderAll(focusActiveTab);
  };

  const renderAll = (focusActiveTab = false) => {
    const suite = getSuite();
    syncTabs(focusActiveTab);
    suiteTitle.textContent = suite.title;
    suiteOrigin.textContent = suite.dataBadge;
    suiteOrigin.className =
      suite.dataOrigin === 'synthetic-demo' ? 'origin-pill is-synthetic' : 'origin-pill is-real';
    suiteSubtitle.textContent = suite.subtitle;

    if (suite.dataOrigin === 'synthetic-demo') {
      suiteBanner.hidden = false;
      suiteBanner.innerHTML =
        '<strong>Synthetic / Demo dataset:</strong> All 20 RFQ emails and outputs are anonymized demonstration fixtures with zero customer data and zero live API calls.';
      tableNotice.hidden = true;
    } else {
      suiteBanner.hidden = true;
      tableNotice.hidden = false;
    }

    methodologyList.innerHTML = suite.methodologyNotes.map((n) => `<li>${esc(n)}</li>`).join('');
    renderSummaryTable(suite);
    renderFilterOptions(suite);
    renderCases(suite);
    renderDrilldown(suite, false);
  };

  tabsRoot.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-suite]');
    if (!btn?.dataset.suite) return;
    activateSuite(btn.dataset.suite, true);
  });

  tabsRoot.addEventListener('keydown', (e) => {
    const tabs = getTabs();
    const currentIdx = tabs.findIndex((t) => t.dataset.suite === activeSuiteId);
    if (currentIdx === -1) return;

    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetId = tabs[nextIdx].dataset.suite;
      if (targetId) activateSuite(targetId, true);
    }
  });

  failToggle.addEventListener('click', () => {
    onlyFail = !onlyFail;
    const suite = getSuite();
    const filtered = getFilteredCases(suite);
    if (selectedCaseId && !filtered.some((c) => c.id === selectedCaseId)) {
      selectedCaseId = null;
    }
    renderCases(suite);
    renderDrilldown(suite, false);
  });

  categorySelect.addEventListener('change', () => {
    selectedCategory = categorySelect.value;
    const suite = getSuite();
    const filtered = getFilteredCases(suite);
    if (selectedCaseId && !filtered.some((c) => c.id === selectedCaseId)) {
      selectedCaseId = null;
    }
    renderCases(suite);
    renderDrilldown(suite, false);
  });

  modelSelect.addEventListener('change', () => {
    selectedModel = modelSelect.value;
    const suite = getSuite();
    const filtered = getFilteredCases(suite);
    if (selectedCaseId && !filtered.some((c) => c.id === selectedCaseId)) {
      selectedCaseId = null;
    }
    renderSummaryTable(suite);
    renderCases(suite);
    renderDrilldown(suite, false);
  });

  filterReset.addEventListener('click', () => {
    onlyFail = false;
    selectedCategory = 'all';
    selectedModel = 'all';
    const suite = getSuite();
    categorySelect.value = 'all';
    modelSelect.value = 'all';
    renderSummaryTable(suite);
    renderCases(suite);
    renderDrilldown(suite, false);
  });

  casesBody.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-case-id]');
    if (!row?.dataset.caseId) return;
    selectedCaseId = row.dataset.caseId;
    const suite = getSuite();
    renderCases(suite);
    renderDrilldown(suite, true);
  });

  drilldownClose.addEventListener('click', () => {
    closeDrilldown(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selectedCaseId) {
      closeDrilldown(true);
    }
  });

  renderAll(false);
}

initDashboard();
