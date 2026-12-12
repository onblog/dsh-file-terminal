// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Page strings. The language follows the host global setting: the panel passes the
 * active language to both pages through `?lang=`, and pages keep no preference.
 */
(function (global) {
  const SUPPORTED = ['zh', 'en'];
  const FALLBACK = 'en';

  const dictionaries = {
    zh: {
      'app.title': '文件 · dsh-file-terminal',
      'app.heading': '文件',
      'app.subtitle': '从用户目录开始，浏览你的文件。',
      'nav.back': '后退',
      'nav.forward': '前进',
      'nav.home': '用户目录',
      'nav.hidden.show': '显示隐藏文件',
      'nav.hidden.hide': '隐藏点文件',
      'action.newFolder': '新建文件夹',
      'action.upload': '上传文件',
      'action.refresh': '刷新',
      'action.rename': '重命名',
      'action.view': '查看',
      'action.edit': '编辑',
      'action.remove': '删除',
      'action.link': '链接',
      'action.extract': '解压',
      'view.group': '文件视图',
      'view.grid': '图标视图',
      'view.list': '列表视图',
      'search.placeholder': '搜索当前目录',
      'search.aria': '搜索当前目录',
      'heading.openHint': '双击打开文件或文件夹',
      'heading.focusCurrent': '聚焦此目录',
      'list.name': '名称',
      'list.date': '修改日期',
      'list.kind': '种类',
      'list.size': '大小',
      'tree.label': '目录',
      'tree.focusLabel': '聚焦目录',
      'tree.aria': '用户目录树',
      'tree.return': '返回用户目录',
      'tree.overflow': '显示中间路径',
      'tree.collapse': '收起',
      'tree.expand': '展开',
      'tree.focusAria': '聚焦{name}目录',
      'nav.homeTitle': '用户目录 ~',
      'home.location': '用户目录',
      'home.loading': '读取中…',
      'empty.folder': '此文件夹为空',
      'empty.search': '没有匹配的文件',
      'count.projects': '{count} 个项目',
      'count.selected': '已选择 1 项',
      'count.hidden': '已隐藏 {count} 项',
      'size.pending': '计算中…',
      'size.partial': '部分内容无法读取，显示下限',
      'reading': '正在读取…',
      'modal.save': '保存',
      'modal.cancel': '取消',
      'modal.done': '完成',
      'modal.newFolder.title': '新建文件夹',
      'modal.newFolder.placeholder': '文件夹名称',
      'modal.rename.title': '重命名',
      'modal.delete.title': '删除',
      'modal.delete.confirm': '确定删除{kind}“{name}”吗？此操作不可撤销。',
      'modal.delete.action': '删除',
      'modal.delete.folder': '文件夹及其内容',
      'modal.delete.file': '文件',
      'modal.upload.title': '上传文件',
      'modal.upload.hint': '把文件拖到这里',
      'modal.upload.detail': '支持多选；单个文件不超过 20 MB，同名文件不会覆盖。',
      'modal.upload.status': '从访达或资源管理器拖入 · 不会上传到第三方服务器',
      'modal.link.title': '文件链接',
      'modal.link.status': '点击链接在新标签页打开 · 无需登录 · 实时读取文件内容',
      'modal.link.invalid': '文件链接无效',
      'modal.image.status': '图片预览 · 只读',
      'modal.image.failed': '图片加载失败，请确认文件仍存在；若刚更新过插件，重启 DSH 后再试。',
      'toast.extracted': '已解压 {count} 个条目到 {path}',
      'toast.uploaded': '已上传 {count} 个文件',
      'modal.view.status': '{size} · UTF-8 文本',
      'modal.edit.status': '{size} · UTF-8 文本 · 保存时检查外部修改',
      'kind.folder': '文件夹',
      'kind.markdown': 'Markdown',
      'kind.code': '代码文件',
      'kind.json': 'JSON',
      'kind.image': '图片',
      'kind.pdf': 'PDF',
      'kind.archive': '压缩文件',
      'kind.data': '数据文件',
      'kind.doc': '文档',
      'error.generic': '操作失败',
      'error.badRequest': '请求无效',
      'error.forbidden': '没有权限访问该路径',
      'error.notFound': '文件或目录不存在',
      'error.conflict': '目标已存在或文件已被修改',
      'error.tooLarge': '文件超过大小限制',
      'error.unsupported': '不支持该文件类型',
      'error.highlight': '无法加载 {language} 语法模块',
      'aria.files': '文件列表',
      'aria.modal': '文件操作',
      'aria.resizeSidebar': '调整目录侧栏宽度',
      'aria.path': '当前路径',
      'aria.terminal': '终端',
      'panel.files': '文件管理器',
      'panel.terminal': '终端',
      'panel.resize': '调整终端高度',
      'panel.status.connecting': '正在连接…',
      'panel.encoding': 'UTF-8',
      'sidebar.label': '文件',
      'shortcut': '⌘K',
      'theme.auto': '自动',
      'theme.light': '浅色',
      'theme.dark': '深色',
      'sidebar.open': '显示侧边栏',
      'star.action': '给项目点个 Star',
      'star.title': '求个 Star',
      'star.message': '如果 FileTerminal 帮你省了一点时间，欢迎去 GitHub 点个 Star。你的支持是我继续维护它的动力。',
      'star.cancel': '以后再说',
      'star.confirm': '去 Star',
      'terminal.title': '终端 · dsh-file-terminal',
      'terminal.heading': '终端',
      'terminal.new': '新建终端',
      'terminal.close': '关闭终端',
      'terminal.clear': '清屏',
      'terminal.expand': '放大终端',
      'terminal.fold': '收起／展开终端',
      'terminal.state.starting': '正在启动…',
      'terminal.state.connecting': '正在连接…',
      'terminal.state.connected': '已连接',
      'terminal.state.closed': '连接已关闭',
      'terminal.state.failed': '连接失败',
      'terminal.session': '终端会话',
      'terminal.pane': 'bash 终端',
    },
    en: {
      'app.title': 'Files · dsh-file-terminal',
      'app.heading': 'Files',
      'app.subtitle': 'Browse your files, starting from the home directory.',
      'nav.back': 'Back',
      'nav.forward': 'Forward',
      'nav.home': 'Home',
      'nav.hidden.show': 'Show hidden files',
      'nav.hidden.hide': 'Hide dotfiles',
      'action.newFolder': 'New folder',
      'action.upload': 'Upload',
      'action.refresh': 'Refresh',
      'action.rename': 'Rename',
      'action.view': 'View',
      'action.edit': 'Edit',
      'action.remove': 'Delete',
      'action.link': 'Link',
      'action.extract': 'Extract',
      'view.group': 'File view',
      'view.grid': 'Grid view',
      'view.list': 'List view',
      'search.placeholder': 'Search this folder',
      'search.aria': 'Search this folder',
      'heading.openHint': 'Double-click to open a file or folder',
      'heading.focusCurrent': 'Focus this folder',
      'list.name': 'Name',
      'list.date': 'Modified',
      'list.kind': 'Kind',
      'list.size': 'Size',
      'tree.label': 'Folders',
      'tree.focusLabel': 'Focused folder',
      'tree.aria': 'Home directory tree',
      'tree.return': 'Back to home',
      'tree.overflow': 'Show intermediate folders',
      'tree.collapse': 'Collapse',
      'tree.expand': 'Expand',
      'tree.focusAria': 'Focus the {name} folder',
      'nav.homeTitle': 'Home ~',
      'home.location': 'Home',
      'home.loading': 'Loading…',
      'empty.folder': 'This folder is empty',
      'empty.search': 'No matching files',
      'count.projects': '{count} items',
      'count.selected': '1 selected',
      'count.hidden': '{count} hidden',
      'size.pending': 'Calculating…',
      'size.partial': 'Some entries could not be read; showing a lower bound.',
      'reading': 'Reading…',
      'modal.save': 'Save',
      'modal.cancel': 'Cancel',
      'modal.done': 'Done',
      'modal.newFolder.title': 'New folder',
      'modal.newFolder.placeholder': 'Folder name',
      'modal.rename.title': 'Rename',
      'modal.delete.title': 'Delete',
      'modal.delete.confirm': 'Delete {kind} “{name}”? This cannot be undone.',
      'modal.delete.action': 'Delete',
      'modal.delete.folder': 'the folder and its contents',
      'modal.delete.file': 'the file',
      'modal.upload.title': 'Upload files',
      'modal.upload.hint': 'Drop files here',
      'modal.upload.detail': 'Multiple files allowed; each up to 20 MB. Existing names are never overwritten.',
      'modal.upload.status': 'Drag from Finder or Explorer · files stay on this machine',
      'modal.link.title': 'File link',
      'modal.link.status': 'Open in a new tab · no login required · reads the live file',
      'modal.link.invalid': 'Invalid file link',
      'modal.image.status': 'Image preview · read-only',
      'modal.image.failed': 'Could not load the image. Check that the file still exists, and restart DSH if the plugin was just updated.',
      'toast.extracted': 'Extracted {count} entries to {path}',
      'toast.uploaded': 'Uploaded {count} files',
      'modal.view.status': '{size} · UTF-8 text',
      'modal.edit.status': '{size} · UTF-8 text · external changes checked on save',
      'kind.folder': 'Folder',
      'kind.markdown': 'Markdown',
      'kind.code': 'Code',
      'kind.json': 'JSON',
      'kind.image': 'Image',
      'kind.pdf': 'PDF',
      'kind.archive': 'Archive',
      'kind.data': 'Data',
      'kind.doc': 'Document',
      'error.generic': 'Operation failed',
      'error.badRequest': 'Invalid request',
      'error.forbidden': 'Path is outside the allowed directory',
      'error.notFound': 'File or folder not found',
      'error.conflict': 'Target already exists or the file changed',
      'error.tooLarge': 'File exceeds the size limit',
      'error.unsupported': 'Unsupported file type',
      'error.highlight': 'Could not load the {language} syntax module',
      'aria.files': 'Files',
      'aria.modal': 'File actions',
      'aria.resizeSidebar': 'Resize the folder sidebar',
      'aria.path': 'Current path',
      'aria.terminal': 'Terminal',
      'panel.files': 'File manager',
      'panel.terminal': 'Terminal',
      'panel.resize': 'Resize the terminal',
      'panel.status.connecting': 'Connecting…',
      'panel.encoding': 'UTF-8',
      'sidebar.label': 'Files',
      'shortcut': 'Ctrl K',
      'theme.auto': 'Auto',
      'theme.light': 'Light',
      'theme.dark': 'Dark',
      'sidebar.open': 'Show sidebar',
      'star.action': 'Star this project',
      'star.title': 'A quick favor',
      'star.message': 'If FileTerminal saves you a little time, a GitHub star helps me keep improving it.',
      'star.cancel': 'Not now',
      'star.confirm': 'Open GitHub',
      'terminal.title': 'Terminal · dsh-file-terminal',
      'terminal.heading': 'Terminal',
      'terminal.new': 'New terminal',
      'terminal.close': 'Close terminal',
      'terminal.clear': 'Clear',
      'terminal.expand': 'Expand terminal',
      'terminal.fold': 'Collapse or expand terminal',
      'terminal.state.starting': 'Starting…',
      'terminal.state.connecting': 'Connecting…',
      'terminal.state.connected': 'Connected',
      'terminal.state.closed': 'Connection closed',
      'terminal.state.failed': 'Connection failed',
      'terminal.session': 'Terminal sessions',
      'terminal.pane': 'bash terminal',
    },
  };

  /** Normalize any BCP 47 tag to a supported language; unknown falls back to English. */
  function normalize(language) {
    const tag = String(language || '').toLowerCase();
    return SUPPORTED.find((item) => tag === item || tag.startsWith(`${item}-`)) ?? FALLBACK;
  }

  function detect() {
    const query = new URLSearchParams(global.location?.search || '').get('lang');
    if (query) return normalize(query);
    for (const tag of global.navigator?.languages ?? []) {
      const match = SUPPORTED.find((item) => String(tag).toLowerCase().startsWith(item));
      if (match) return match;
    }
    return normalize(global.navigator?.language);
  }

  const lang = detect();

  /** Look up a string and replace `{name}` placeholders. */
  function t(key, params) {
    const template = dictionaries[lang]?.[key] ?? dictionaries[FALLBACK][key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  }

  const ERROR_KEYS = {
    400: 'error.badRequest',
    401: 'error.forbidden',
    403: 'error.forbidden',
    404: 'error.notFound',
    409: 'error.conflict',
    413: 'error.tooLarge',
    415: 'error.unsupported',
  };

  /** Server messages are shown as-is in Chinese; other languages use a status-code message. */
  function localizeError(status, message) {
    if (lang === 'zh' && message) return message;
    return t(ERROR_KEYS[status] ?? 'error.generic');
  }

  /** Fill static text from data-i18n* attributes and sync <html lang>. */
  function apply(root = global.document) {
    if (!root) return;
    global.document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
    for (const element of root.querySelectorAll('[data-i18n]')) {
      element.textContent = t(element.dataset.i18n);
    }
    for (const element of root.querySelectorAll('[data-i18n-title]')) {
      element.setAttribute('title', t(element.dataset.i18nTitle));
    }
    for (const element of root.querySelectorAll('[data-i18n-aria]')) {
      element.setAttribute('aria-label', t(element.dataset.i18nAria));
    }
    for (const element of root.querySelectorAll('[data-i18n-placeholder]')) {
      element.setAttribute('placeholder', t(element.dataset.i18nPlaceholder));
    }
  }

  global.DshFtI18n = { lang, t, apply, localizeError, supported: SUPPORTED, dictionaries };
})(globalThis);
