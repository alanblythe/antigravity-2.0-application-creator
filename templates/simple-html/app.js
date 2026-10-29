(function attachCanvasRuntime(globalScope) {
  'use strict';

  const STORAGE_KEY = '{{APP_NAME_LOWER}}:prototype-state';
  const DEFAULT_STATE = Object.freeze({
    nodeCount: 8,
    orbitRadius: 110,
    phaseSteps: 0,
  });

  const memoryFallback = new Map();

  function readPersistedState() {
    try {
      const raw = globalScope.localStorage
        ? globalScope.localStorage.getItem(STORAGE_KEY)
        : memoryFallback.get(STORAGE_KEY);
      if (!raw) {
        return { state: { ...DEFAULT_STATE }, persistent: Boolean(globalScope.localStorage) };
      }
      const parsed = JSON.parse(raw);
      return {
        state: {
          nodeCount: clampNumber(parsed.nodeCount, 3, 24, DEFAULT_STATE.nodeCount),
          orbitRadius: clampNumber(parsed.orbitRadius, 40, 170, DEFAULT_STATE.orbitRadius),
          phaseSteps: clampNumber(parsed.phaseSteps, 0, 10000, DEFAULT_STATE.phaseSteps),
        },
        persistent: true,
      };
    } catch (_err) {
      return { state: { ...DEFAULT_STATE }, persistent: false };
    }
  }

  function writePersistedState(nextState) {
    const serialized = JSON.stringify(nextState);
    try {
      if (globalScope.localStorage) {
        globalScope.localStorage.setItem(STORAGE_KEY, serialized);
        return true;
      }
    } catch (_err) {
      // Sandboxed file:// contexts may restrict localStorage; fall back cleanly.
    }
    memoryFallback.set(STORAGE_KEY, serialized);
    return false;
  }

  function clampNumber(value, min, max, fallback) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, numeric));
  }

  function resolveThemePalette() {
    const rootStyles = getComputedStyle(document.documentElement);
    return {
      background: rootStyles.getPropertyValue('--background').trim(),
      foreground: rootStyles.getPropertyValue('--foreground').trim(),
      card: rootStyles.getPropertyValue('--card').trim(),
      primary: rootStyles.getPropertyValue('--primary').trim(),
      accent: rootStyles.getPropertyValue('--accent').trim(),
      border: rootStyles.getPropertyValue('--border').trim(),
    };
  }

  function boot() {
    const canvas = document.getElementById('app-canvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
      return null;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    const nodeCountInput = document.getElementById('node-count');
    const nodeCountLabel = document.getElementById('node-count-value');
    const orbitInput = document.getElementById('orbit-radius');
    const orbitLabel = document.getElementById('orbit-radius-value');
    const pulseBtn = document.getElementById('pulse-btn');
    const resetBtn = document.getElementById('reset-btn');
    const metricsEl = document.getElementById('canvas-metrics');
    const badgeEl = document.getElementById('storage-mode-badge');

    const loaded = readPersistedState();
    let state = loaded.state;

    function syncControls(isPersistent) {
      if (nodeCountInput instanceof HTMLInputElement) {
        nodeCountInput.value = String(state.nodeCount);
      }
      if (nodeCountLabel) {
        nodeCountLabel.textContent = String(state.nodeCount);
      }
      if (orbitInput instanceof HTMLInputElement) {
        orbitInput.value = String(state.orbitRadius);
      }
      if (orbitLabel) {
        orbitLabel.textContent = String(state.orbitRadius);
      }
      if (badgeEl) {
        badgeEl.textContent = isPersistent
          ? 'Prototype Mode: localStorage'
          : 'Prototype Mode: In-Memory';
      }
    }

    function render() {
      const rect = canvas.getBoundingClientRect();
      const logicalWidth = Math.max(Math.floor(rect.width) || 800, 240);
      const logicalHeight = Math.max(Math.floor(rect.height) || 420, 200);
      const dpr = Math.max(globalScope.devicePixelRatio || 1, 1);

      canvas.width = Math.floor(logicalWidth * dpr);
      canvas.height = Math.floor(logicalHeight * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      const palette = resolveThemePalette();
      ctx.fillStyle = palette.card;
      ctx.fillRect(0, 0, logicalWidth, logicalHeight);

      const centerX = logicalWidth / 2;
      const centerY = logicalHeight / 2;
      const phaseOffset = state.phaseSteps * (Math.PI / 12);

      // Orbit ring
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(centerX, centerY, state.orbitRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Hub node
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 10, 0, Math.PI * 2);
      ctx.fill();

      // Radial spokes and satellite nodes
      for (let idx = 0; idx < state.nodeCount; idx += 1) {
        const angle = phaseOffset + (idx / state.nodeCount) * Math.PI * 2;
        const x = centerX + Math.cos(angle) * state.orbitRadius;
        const y = centerY + Math.sin(angle) * state.orbitRadius;

        ctx.strokeStyle = palette.border;
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(x, y);
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = palette.foreground;
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillText('{{APP_NAME}} Canvas Ready', 20, 32);

      if (metricsEl) {
        metricsEl.textContent =
          `Logical ${logicalWidth}x${logicalHeight}px @ ${dpr.toFixed(2)}x DPR | Phase ${state.phaseSteps}`;
      }
    }

    function updateState(partial) {
      state = { ...state, ...partial };
      const persisted = writePersistedState(state);
      syncControls(persisted);
      render();
    }

    if (nodeCountInput instanceof HTMLInputElement) {
      nodeCountInput.addEventListener('input', () => {
        updateState({ nodeCount: clampNumber(nodeCountInput.value, 3, 24, 8) });
      });
    }

    if (orbitInput instanceof HTMLInputElement) {
      orbitInput.addEventListener('input', () => {
        updateState({ orbitRadius: clampNumber(orbitInput.value, 40, 170, 110) });
      });
    }

    if (pulseBtn instanceof HTMLButtonElement) {
      pulseBtn.addEventListener('click', () => {
        updateState({ phaseSteps: state.phaseSteps + 1 });
      });
    }

    if (resetBtn instanceof HTMLButtonElement) {
      resetBtn.addEventListener('click', () => {
        updateState({ ...DEFAULT_STATE });
      });
    }

    globalScope.addEventListener('resize', render);
    if (globalScope.matchMedia) {
      const darkQuery = globalScope.matchMedia('(prefers-color-scheme: dark)');
      if (typeof darkQuery.addEventListener === 'function') {
        darkQuery.addEventListener('change', render);
      }
    }

    syncControls(loaded.persistent);
    render();
    return { render, updateState };
  }

  globalScope.AppCreatorCanvas = { boot };
})(window);
