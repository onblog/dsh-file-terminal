// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Host sidebar entry and persistent workbench: the file manager on top, an
 * independent terminal below, and a draggable splitter between them.
 *
 * The host renders the `main` slot as a keyed slot and unmounts the active panel
 * when another sidebar entry is selected. A workbench mounted there would reload
 * both iframes and lose the terminal on every switch, so the real UI lives in the
 * always-mounted `shell.overlay` slot. A lightweight placeholder in `main` reports
 * the workbench area; the overlay layer is shown only while this panel is active
 * and hidden (but kept alive) otherwise.
 */
window.__ModuleLoader__.load({
  id: 'dsh-file-terminal',
  factory: (require) => {
    const { jsx, jsxs } = require('react/jsx-runtime');
    const { useRef, useState, useEffect, useLayoutEffect, useSyncExternalStore } = require('react');

    const NS = 'dsh-file-terminal';
    const PANEL_ID = 'dsh-file-terminal';
    const OVERLAY_ID = 'dsh-file-terminal-workbench';
    const PAGE = '/dsh-file-terminal';
    const TERMINAL_PAGE = '/dsh-file-terminal/terminal';
    const DEFAULTS = { height: 262, min: 130, folded: 41 };

    const MESSAGES = {
      zh: {
        'sidebar.label': '文件',
        'panel.files': '文件管理器',
        'panel.terminal': '终端',
        'panel.resize': '调整终端高度',
        'panel.status.connecting': '正在连接…',
        'panel.encoding': 'UTF-8',
      },
      en: {
        'sidebar.label': 'Files',
        'panel.files': 'File manager',
        'panel.terminal': 'Terminal',
        'panel.resize': 'Resize the terminal',
        'panel.status.connecting': 'Connecting…',
        'panel.encoding': 'UTF-8',
      },
    };

    /** Terminal height survives sidebar page switches within the session. */
    const layout = { height: DEFAULTS.height, saved: DEFAULTS.height };
    let activeLang = 'en';
    /** Translation function once the host locale service is bound; English until then. */
    let translate = (key) => MESSAGES.en[key] ?? key;

    /** Viewport rectangle of the main panel, published by the placeholder. */
    const geometry = (() => {
      const EMPTY = { left: 0, top: 0, width: 0, height: 0 };
      let snapshot = EMPTY;
      const listeners = new Set();
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        publish(rect) {
          const next = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
          if (next.left === snapshot.left && next.top === snapshot.top && next.width === snapshot.width && next.height === snapshot.height) return;
          snapshot = next;
          for (const listener of listeners) listener();
        },
      };
    })();

    function clampHeight(value) {
      const ceiling = Math.max(DEFAULTS.min, window.innerHeight - 220);
      return Math.max(DEFAULTS.min, Math.min(ceiling, value));
    }

    /** Page URLs carry the active language; pages keep no preference themselves. */
    function pageUrl(base, lang) {
      return `${base}?lang=${encodeURIComponent(lang)}`;
    }

    function FolderGlyph({ size = 16 } = {}) {
      const dimension = Number.isFinite(size) ? Math.max(12, Math.min(24, size)) : 16;
      return jsx('svg', {
        viewBox: '0 0 24 24',
        width: dimension,
        height: dimension,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        children: jsx('path', { d: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3Z' }),
      });
    }

    /** Placeholder in the host `main` slot; only reports where the workbench goes. */
    function PanelSlot() {
      useLayoutEffect(() => {
        // The slot renderer wraps entries in zero-sized boundary elements; walk up
        // to the first ancestor that actually occupies the main panel area.
        let panel = document.querySelector('[data-dsh-file-terminal-slot]')?.parentElement;
        while (panel && panel !== document.body) {
          const rect = panel.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) break;
          panel = panel.parentElement;
        }
        if (!panel || panel === document.body) return undefined;
        // On a drawer layout the host gives the global main panel a top padding
        // for its leading sidebar seat. The overlay must start below that strip,
        // otherwise it paints over the host opener; desktop padding is zero.
        const hostPanel = panel.closest('[data-global-panel]') ?? panel;
        const publish = () => {
          const rect = hostPanel.getBoundingClientRect();
          const style = getComputedStyle(hostPanel);
          const top = parseFloat(style.paddingTop) || 0;
          const right = parseFloat(style.paddingRight) || 0;
          const bottom = parseFloat(style.paddingBottom) || 0;
          const left = parseFloat(style.paddingLeft) || 0;
          geometry.publish({
            left: rect.left + left,
            top: rect.top + top,
            width: Math.max(0, rect.width - left - right),
            height: Math.max(0, rect.height - top - bottom),
          });
        };
        publish();
        if (typeof ResizeObserver !== 'function') {
          window.addEventListener('resize', publish);
          return () => window.removeEventListener('resize', publish);
        }
        const observer = new ResizeObserver(publish);
        observer.observe(hostPanel);
        window.addEventListener('resize', publish);
        return () => {
          observer.disconnect();
          window.removeEventListener('resize', publish);
        };
      }, []);
      return jsx('div', { className: 'dsh-file-terminal-slot', 'data-dsh-file-terminal-slot': true, 'aria-hidden': true });
    }

    function Workbench(props) {
      const browserFrame = useRef(null);
      const t = props?.t ?? translate;

      const applyHeight = (value) => {
        const section = browserFrame.current?.nextElementSibling?.nextElementSibling;
        if (!section) return;
        layout.height = clampHeight(value);
        layout.saved = layout.height;
        section.classList.remove('is-folded');
        section.style.height = `${layout.height}px`;
      };

      return jsxs('main', {
        className: 'dsh-file-terminal-workbench',
        children: [
          jsx('iframe', {
            ref: browserFrame,
            id: 'dsh-file-terminal-browser-frame',
            className: 'dsh-file-terminal-browser-frame',
            title: t('panel.files'),
            src: pageUrl(PAGE, activeLang),
          }),
          jsx('div', {
            className: 'dsh-file-terminal-splitter',
            role: 'separator',
            tabIndex: 0,
            'aria-label': t('panel.resize'),
            onPointerDown: (event) => {
              const grip = event.currentTarget;
              const section = grip.nextElementSibling;
              const startY = event.clientY;
              const startHeight = section.getBoundingClientRect().height;
              grip.setPointerCapture(event.pointerId);
              grip.onpointermove = (move) => {
                layout.height = clampHeight(startHeight + startY - move.clientY);
                layout.saved = layout.height;
                section.classList.remove('is-folded');
                section.style.height = `${layout.height}px`;
              };
              const stop = () => {
                grip.onpointermove = null;
                grip.onpointerup = null;
                grip.onpointercancel = null;
              };
              grip.onpointerup = stop;
              grip.onpointercancel = stop;
            },
            onKeyDown: (event) => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              applyHeight(layout.height + (event.key === 'ArrowUp' ? 16 : -16));
            },
          }),
          jsx('section', {
            className: 'dsh-file-terminal-console',
            children: jsx('iframe', {
              id: 'dsh-file-terminal-shell-frame',
              className: 'dsh-file-terminal-console-frame',
              title: t('panel.terminal'),
              src: pageUrl(TERMINAL_PAGE, activeLang),
            }),
          }),
          jsxs('footer', {
            className: 'dsh-file-terminal-statusbar',
            children: [
              jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, children: jsx('path', { d: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3Z' }) }),
              jsx('span', { id: 'dsh-file-terminal-status-path', children: '~' }),
              jsx('span', { className: 'dsh-file-terminal-status-spacer' }),
              jsx('span', { children: t('panel.encoding') }),
              jsx('span', { id: 'dsh-file-terminal-status-note', children: t('panel.status.connecting') }),
            ],
          }),
        ],
      });
    }

    /**
     * Persistent layer in `shell.overlay`: mounted for the whole app lifetime, so
     * both iframes and the terminal WebSocket survive sidebar switches. It is
     * hidden and inert while another panel is active.
     */
    function WorkbenchLayer({ panelInfo, t }) {
      const active = useSyncExternalStore(
        (listener) => panelInfo.subscribe(listener),
        () => panelInfo.getSnapshot().activePanelId === PANEL_ID,
        () => false,
      );
      const rect = useSyncExternalStore(geometry.subscribe, geometry.getSnapshot, geometry.getSnapshot);
      const [opened, setOpened] = useState(false);

      useEffect(() => {
        if (active) setOpened(true);
      }, [active]);

      if (!opened) return null;

      const visible = active && rect.width > 0 && rect.height > 0;
      return jsx('div', {
        className: 'dsh-file-terminal-layer',
        'data-dsh-file-terminal-layer': visible ? 'visible' : 'hidden',
        'aria-hidden': visible ? undefined : 'true',
        inert: visible ? undefined : '',
        style: {
          position: 'fixed',
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          zIndex: -1,
          visibility: visible ? 'visible' : 'hidden',
          pointerEvents: visible ? 'auto' : 'none',
        },
        children: jsx(Workbench, { t }),
      });
    }

    const STYLES = `.dsh-file-terminal-workbench{--dsh-file-terminal-bg:var(--dsw-alias-bg-base,#fff);--dsh-file-terminal-fg:var(--dsw-alias-label-primary,#242528);--dsh-file-terminal-line:var(--dsw-alias-border-l2,#e2e3e6);height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsh-file-terminal-bg);color:var(--dsh-file-terminal-fg)}body[data-ds-dark-theme] .dsh-file-terminal-workbench{--dsh-file-terminal-bg:var(--dsw-alias-bg-base,#202022);--dsh-file-terminal-fg:var(--dsw-alias-label-primary,#ececee);--dsh-file-terminal-line:var(--dsw-alias-border-l2,#39393d);color-scheme:dark}.dsh-file-terminal-slot{height:100%;min-height:0}.dsh-file-terminal-layer{box-sizing:border-box;overflow:hidden;background:var(--dsw-alias-bg-base,#fff)}body[data-ds-dark-theme] .dsh-file-terminal-layer{background:var(--dsw-alias-bg-base,#202022)}.dsh-file-terminal-browser-frame{width:100%;flex:1;min-height:230px;border:0}.dsh-file-terminal-splitter{height:5px;flex:none;cursor:row-resize;touch-action:none;position:relative;border-top:1px solid var(--dsh-file-terminal-line)}.dsh-file-terminal-splitter:after{content:'';position:absolute;width:29px;height:2px;background:var(--dsh-file-terminal-line);left:50%;top:0;transform:translateX(-50%)}.dsh-file-terminal-splitter:hover{background:color-mix(in srgb,var(--dsh-file-terminal-line) 55%,transparent)}.dsh-file-terminal-console{height:${DEFAULTS.height}px;min-height:${DEFAULTS.min}px;display:flex;flex:none;flex-direction:column;background:var(--dsh-file-terminal-bg);border-top:1px solid var(--dsh-file-terminal-line)}.dsh-file-terminal-console.is-folded{height:${DEFAULTS.folded}px!important;min-height:${DEFAULTS.folded}px!important}.dsh-file-terminal-console-frame{width:100%;height:100%;border:0;color-scheme:light}body[data-ds-dark-theme] .dsh-file-terminal-console-frame{color-scheme:dark}.dsh-file-terminal-statusbar{height:25px;flex:none;display:flex;align-items:center;gap:8px;padding:0 22px;border-top:1px solid var(--dsh-file-terminal-line);background:var(--dsh-file-terminal-bg);color:var(--dsw-alias-label-secondary,#898b90);font:9px -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}.dsh-file-terminal-statusbar svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}.dsh-file-terminal-status-spacer{flex:1}body[data-ds-dark-theme] .dsh-file-terminal-statusbar{color:var(--dsw-alias-label-secondary,#8f9096)}@media(max-height:520px){.dsh-file-terminal-console{height:190px;min-height:${DEFAULTS.min}px}.dsh-file-terminal-browser-frame{min-height:160px}}`;

    function mountStyles() {
      if (document.getElementById('dsh-file-terminal-panel-style')) return;
      const style = document.createElement('style');
      style.id = 'dsh-file-terminal-panel-style';
      style.textContent = STYLES;
      document.head.appendChild(style);
    }

    /** Reload both iframes after a language change; pages render from the `lang` query. */
    function syncFrames(lang) {
      if (lang === activeLang) return;
      activeLang = lang;
      for (const [id, base] of [['dsh-file-terminal-browser-frame', PAGE], ['dsh-file-terminal-shell-frame', TERMINAL_PAGE]]) {
        const frame = document.getElementById(id);
        if (frame) frame.src = pageUrl(base, lang);
      }
    }

    function installBridge() {
      if (window.__dshFtBridge) return;
      window.__dshFtBridge = true;

      window.addEventListener('message', (event) => {
        if (event.origin !== location.origin) return;
        const message = event.data;
        if (!message || typeof message !== 'object') return;

        const browser = document.getElementById('dsh-file-terminal-browser-frame');
        const terminal = document.getElementById('dsh-file-terminal-shell-frame');
        const consoleSection = terminal?.parentElement;
        const pathLabel = document.getElementById('dsh-file-terminal-status-path');

        if (event.source === browser?.contentWindow && message.source === 'dsh-file-terminal' && message.type === 'path') {
          if (pathLabel && typeof message.path === 'string') pathLabel.textContent = message.path;
          return;
        }

        if (event.source !== terminal?.contentWindow || message.source !== 'dsh-file-terminal-shell') return;

        if (message.type === 'path') {
          if (pathLabel && typeof message.path === 'string') pathLabel.textContent = message.path;
        }
        if (message.type === 'status') {
          const note = document.getElementById('dsh-file-terminal-status-note');
          if (note && typeof message.status === 'string') note.textContent = message.status;
        }
        if (message.type === 'terminal-size' && consoleSection) {
          if (message.action === 'fold') {
            layout.saved = layout.height;
            consoleSection.classList.add('is-folded');
            consoleSection.style.height = '';
            return;
          }
          consoleSection.classList.remove('is-folded');
          if (message.action === 'expand') {
            layout.saved = layout.height;
            layout.height = clampHeight(Math.max(200, window.innerHeight * 0.48));
          } else {
            layout.height = clampHeight(layout.saved);
          }
          consoleSection.style.height = `${layout.height}px`;
        }
      });
    }

    /**
     * Bind to the host locale service: register the namespace dictionary, rebuild
     * the sidebar entry on language changes (the label is evaluated at registration)
     * and reload both iframes with the new language.
     */
    function registerLocale(ctx) {
      const locale = ctx.locale;
      activeLang = locale.getSnapshot().active;

      ctx.effect(() => {
        try {
          return locale.register(NS, MESSAGES);
        } catch (error) {
          console.warn('[dsh-file-terminal] locale dictionary already registered', error);
          return () => {};
        }
      }, 'dsh-file-terminal: locale dictionary');

      translate = locale.bind(NS);
      const t = translate;

      ctx.effect(() => {
        let sidebar = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 46,
          label: t('sidebar.label'),
        }, FolderGlyph));
        const unsubscribe = locale.subscribe(() => {
          try {
            sidebar?.();
            sidebar = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 46,
              label: locale.bind(NS)('sidebar.label'),
            }, FolderGlyph));
          } catch (error) {
            console.warn('[dsh-file-terminal] sidebar re-registration failed', error);
          }
          syncFrames(locale.getSnapshot().active);
        });
        return () => {
          unsubscribe();
          sidebar?.();
        };
      }, 'dsh-file-terminal: sidebar entry');
    }

    function register(ctx) {
      mountStyles();
      installBridge();
      registerLocale(ctx);

      const panelInfo = ctx.layout.panelInfo;
      // Keep the workbench alive outside the keyed `main` slot.
      ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: OVERLAY_ID,
        locale: NS,
        inject: () => ({ panelInfo }),
      }, WorkbenchLayer)), 'dsh-file-terminal: persistent workbench');
      // The keyed main slot only marks the area and reports its rectangle.
      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, PanelSlot)), 'dsh-file-terminal: main placeholder');
    }

    return { apply: register, inject: ['slots', 'locale', 'layout'] };
  },
});
