'use client';

import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import { getLocalNotes, getSupabase, Note, saveLocalNotes, seedNotes } from '../lib/notes';
import AnniversaryPanel from '../components/AnniversaryPanel';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);

const defaultCategories = ['灵感', '工作', '代码'];
const CATEGORY_STORAGE_KEY = 'youdoc-note-categories';
const allowedEmail = process.env.NEXT_PUBLIC_ALLOWED_EMAIL || '824527861@qq.com';

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function highlightMarkup(html: string) {
  if (typeof window === 'undefined') return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('pre code').forEach((block) => {
    const language = Array.from(block.classList).find((item) => item.startsWith('language-'))?.replace('language-', '') || 'javascript';
    const result = hljs.highlight(block.textContent || '', { language, ignoreIllegals: true });
    block.innerHTML = result.value;
  });
  template.content.querySelectorAll('a').forEach((link) => {
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  });
  return template.innerHTML;
}

function LoginScreen({ onLogin, loading, error }: { onLogin: (email: string, password: string) => void; loading: boolean; error: string }) {
  const [email, setEmail] = useState(allowedEmail);
  const [password, setPassword] = useState('');
  return <main className="auth-shell"><div className="auth-card"><div className="brand auth-brand"><div className="brand-mark">Y</div><div><strong>YouDoc</strong><span>个人知识库</span></div></div><p className="eyebrow">PRIVATE NOTEBOOK</p><h1>欢迎回来</h1><p className="auth-intro">这是一个仅供个人使用的笔记空间。登录后才能访问你的内容。</p><form onSubmit={(event) => { event.preventDefault(); onLogin(email, password); }}><label>邮箱<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label><label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>{error && <p className="auth-error">{error}</p>}<button className="auth-submit" disabled={loading}>{loading ? '登录中…' : '登录笔记库'}</button></form><p className="auth-note">仅限指定账号使用 · 不提供注册入口</p></div></main>;
}

export default function Home() {
  const [notes, setNotes] = useState<Note[]>(seedNotes);
  const [selectedId, setSelectedId] = useState('product-idea');
  const [activeCategory, setActiveCategory] = useState('全部笔记');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [categoryList, setCategoryList] = useState<string[]>(defaultCategories);
  const [activeView, setActiveView] = useState<'notes' | 'anniversaries'>('notes');

  useEffect(() => {
    const client = getSupabase();
    if (!client) { setAuthReady(true); return; }
    client.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setAuthReady(true); });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    const localNotes = getLocalNotes();
    setNotes(localNotes);
    const client = getSupabase();
    if (!client) return;
    client.from('notes').select('*').order('updated_at', { ascending: false }).then(({ data, error }) => {
      if (error) {
        setToast(`云端笔记读取失败：${error.message}`);
        setTimeout(() => setToast(''), 2600);
        return;
      }
      if (!data || data.length === 0) return;
      const cloudNotes = data as Note[];
      setNotes(cloudNotes);
      saveLocalNotes(cloudNotes);
      setSelectedId((currentId) => cloudNotes.some((note) => note.id === currentId) ? currentId : cloudNotes[0].id);
    });
  }, [user]);

  useEffect(() => {
    const saved = window.localStorage.getItem(CATEGORY_STORAGE_KEY);
    if (!saved) return;
    try {
      const savedCategories = JSON.parse(saved) as string[];
      if (Array.isArray(savedCategories)) setCategoryList(Array.from(new Set([...defaultCategories, ...savedCategories])));
    } catch { /* ignore invalid local category data */ }
  }, []);

  useEffect(() => {
    if (!user) return;
    const client = getSupabase();
    if (!client) return;
    client.from('note_categories').select('name').order('created_at', { ascending: true }).then(({ data, error }) => {
      if (error || !data) return;
      const cloudCategories = data.map((row) => row.name as string);
      const merged = Array.from(new Set([...defaultCategories, ...cloudCategories]));
      setCategoryList(merged);
      window.localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(merged));
    });
  }, [user]);

  async function login(email: string, password: string) {
    const client = getSupabase();
    setAuthError('');
    if (!client) { setAuthError('尚未配置 Supabase，请先填写环境变量。'); return; }
    if (email.trim().toLowerCase() !== allowedEmail.toLowerCase()) { setAuthError('此账号不在允许登录的账号列表中。'); return; }
    setAuthLoading(true);
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    setAuthLoading(false);
    if (error) setAuthError('登录失败，请检查邮箱和密码。');
  }

  async function logout() {
    const client = getSupabase();
    if (client) await client.auth.signOut();
  }

  async function changePassword() {
    const client = getSupabase();
    if (!client || newPassword.length < 8) { setPasswordMessage('新密码至少需要 8 位。'); return; }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) setPasswordMessage(`修改失败：${error.message}`);
    else { setPasswordMessage('密码已修改成功'); setNewPassword(''); setTimeout(() => { setShowPassword(false); setPasswordMessage(''); }, 1000); }
  }

  const selected = notes.find((note) => note.id === selectedId) || notes[0];
  const filteredNotes = useMemo(() => notes.filter((note) => {
    const matchesCategory = activeCategory === '全部笔记' ? true : activeCategory === '收藏夹' ? note.pinned : note.category === activeCategory;
    const matchesQuery = `${note.title} ${note.content}`.toLowerCase().includes(query.toLowerCase());
    return matchesCategory && matchesQuery;
  }), [notes, activeCategory, query]);
  const renderedContent = useMemo(() => highlightMarkup(selected?.content || ''), [selected?.content]);

  function updateNote(patch: Partial<Note>) {
    const next = notes.map((note) => note.id === selectedId ? { ...note, ...patch, updated_at: new Date().toISOString() } : note);
    setNotes(next); saveLocalNotes(next);
  }

  function createNote() {
    const inheritedCategory = categoryList.includes(activeCategory) ? activeCategory : '未分类';
    const note: Note = { id: `note-${Date.now()}`, title: '未命名笔记', content: '<p>从这里开始记录……</p>', category: inheritedCategory, pinned: false, updated_at: new Date().toISOString() };
    const next = [note, ...notes]; setNotes(next); saveLocalNotes(next); setSelectedId(note.id); setEditing(true);
  }

  async function createCategory() {
    const name = window.prompt('请输入新分类名称');
    const trimmed = name?.trim();
    if (!trimmed) return;
    if (['全部笔记', '置顶', '未分类'].includes(trimmed) || categoryList.includes(trimmed)) {
      setToast('这个分类已经存在'); setTimeout(() => setToast(''), 1800); return;
    }
    const client = getSupabase();
    if (!client || !user) return;
    const { error } = await client.from('note_categories').insert({ user_id: user.id, name: trimmed });
    if (error) { setToast(`分类保存失败：${error.message}`); setTimeout(() => setToast(''), 2400); return; }
    const next = [...categoryList, trimmed];
    setCategoryList(next); window.localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(next));
    setActiveCategory(trimmed); setToast(`已创建分类：${trimmed}`); setTimeout(() => setToast(''), 1800);
  }

  async function deleteNote() {
    if (!selected) return;
    if (!window.confirm(`确定删除「${selected.title}」吗？删除后无法恢复。`)) return;
    const client = getSupabase();
    if (client) {
      setSyncing(true);
      const { error } = await client.from('notes').delete().eq('id', selected.id);
      setSyncing(false);
      if (error) {
        setToast(`云端删除失败：${error.message}`);
        setTimeout(() => setToast(''), 2600);
        return;
      }
    }
    const remaining = notes.filter((note) => note.id !== selected.id);
    if (remaining.length === 0) { setToast('至少保留一篇笔记，请先新建其他笔记'); setTimeout(() => setToast(''), 2200); return; }
    setNotes(remaining); saveLocalNotes(remaining); setSelectedId(remaining[0].id); setEditing(false); setToast('笔记已删除'); setTimeout(() => setToast(''), 1800);
  }

  function insertTable() {
    updateNote({ content: `${selected.content}<table><thead><tr><th>字段</th><th>内容</th><th>备注</th></tr></thead><tbody><tr><td>项目</td><td>填写内容</td><td>补充说明</td></tr><tr><td>状态</td><td>进行中</td><td>今天更新</td></tr></tbody></table>` });
    setToast('已插入 3 列表格'); setTimeout(() => setToast(''), 1800);
  }

  async function syncSupabase() {
    const client = getSupabase();
    if (!client) { setToast('未配置 Supabase，当前已使用本地存储'); setTimeout(() => setToast(''), 2200); return; }
    setSyncing(true);
    const { error } = await client.from('notes').upsert(notes);
    setSyncing(false); setToast(error ? `同步失败：${error.message}` : '已同步到 Supabase'); setTimeout(() => setToast(''), 2200);
  }

  if (!authReady) return <main className="auth-shell"><div className="auth-card auth-loading">正在检查登录状态…</div></main>;
  if (!getSupabase()) return <main className="auth-shell"><div className="auth-card"><div className="brand auth-brand"><div className="brand-mark">Y</div><div><strong>YouDoc</strong><span>个人知识库</span></div></div><h1>需要配置 Supabase</h1><p className="auth-intro">登录功能已启用。请先配置 NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_ANON_KEY。</p></div></main>;
  if (!user) return <LoginScreen onLogin={login} loading={authLoading} error={authError} />;
  if (!selected) return null;

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">Y</div><div><strong>YouDoc</strong><span>个人知识库</span></div></div>
      <button className="new-note" onClick={createNote}><span>＋</span> 新建笔记 <kbd>⌘ N</kbd></button>
      <nav className="primary-nav"><button className={`nav-item ${activeView === 'notes' && activeCategory === '全部笔记' ? 'active' : ''}`} onClick={() => { setActiveView('notes'); setActiveCategory('全部笔记'); setQuery(''); }}><span>▤</span> 我的笔记 <em>{notes.length}</em></button><button className={`nav-item ${activeView === 'notes' && activeCategory === '收藏夹' ? 'active' : ''}`} onClick={() => { setActiveView('notes'); setActiveCategory('收藏夹'); setQuery(''); }}><span>☆</span> 收藏夹 <em>{notes.filter((note) => note.pinned).length}</em></button><button className={`nav-item ${activeView === 'anniversaries' ? 'active' : ''}`} onClick={() => setActiveView('anniversaries')}><span>♢</span> 纪念日</button><button className="nav-item"><span>⌁</span> 最近编辑</button></nav>
      <div className="sidebar-label"><span>分类</span><button className="add-category" onClick={createCategory} aria-label="新增分类">＋</button></div>
      <nav className="category-nav">{categoryList.map((category) => <button key={category} className={`nav-item ${activeView === 'notes' && activeCategory === category ? 'selected' : ''}`} onClick={() => { setActiveView('notes'); setActiveCategory(category); }}><i className={`dot dot-${category}`} />{category}</button>)}</nav>
      <div className="sidebar-bottom"><button className="nav-item" onClick={() => setShowPassword(true)}><span>⚙</span> 账号设置</button><div className="storage-card"><div className="storage-title"><span>{user.email}</span><small>已登录</small></div><div className="storage-bar"><i /></div><p><button className="logout-link" onClick={logout}>退出登录</button></p></div></div>
    </aside>
    {activeView === 'anniversaries' ? <AnniversaryPanel user={user} onToast={setToast} onBack={() => setActiveView('notes')} /> : <><section className="note-column">
      <header className="column-head"><div><p className="eyebrow">我的笔记</p><h1>{activeCategory === '全部笔记' ? '所有笔记' : activeCategory}</h1></div><div className="column-head-actions"><button className="mobile-new-note" onClick={createNote} aria-label="新建笔记">＋</button><button className="icon-button" onClick={() => setQuery('')} aria-label="清空搜索">⌕</button></div></header>
      <div className="search-box"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索笔记" /><kbd>⌘ K</kbd></div>
      <div className="mobile-controls"><select value={activeCategory} onChange={(e) => { setActiveCategory(e.target.value); setQuery(''); }} aria-label="选择笔记分类"><option value="全部笔记">我的笔记（全部）</option><option value="收藏夹">收藏夹（已置顶）</option><option value="未分类">未分类</option>{categoryList.map((category) => <option key={category} value={category}>{category}</option>)}</select><button onClick={createCategory} aria-label="新增分类">＋ 分类</button><button onClick={syncSupabase} aria-label="同步云端">{syncing ? '同步中…' : '↗ 同步'}</button><button onClick={() => setActiveView('anniversaries')} aria-label="打开纪念日">纪念日</button></div>
      <div className="note-list">{filteredNotes.map((note) => <button key={note.id} onClick={() => { setSelectedId(note.id); setEditing(false); }} className={`note-item ${selectedId === note.id ? 'is-active' : ''}`}><div className="note-item-top"><span className="note-category">{note.category}</span>{note.pinned && <span className="pin">●</span>}</div><strong>{note.title}</strong><p>{note.content.replace(/<[^>]+>/g, '').slice(0, 78)}</p><time>{formatDate(note.updated_at)}</time></button>)}{filteredNotes.length === 0 && <div className="empty-state">没有找到匹配的笔记</div>}</div>
      <div className="list-footer"><span>{filteredNotes.length} 篇笔记</span><button onClick={syncSupabase}>{syncing ? '同步中…' : '↗ 同步云端'}</button></div>
    </section>
    <section className="editor-panel">
      <header className="editor-head"><div className="breadcrumbs"><span>{selected.category}</span><b>/</b><span>{selected.title}</span></div><div className="editor-actions"><span className="saved-status"><i /> {editing ? '编辑中' : '已保存'}</span><button className="ghost-button" onClick={() => updateNote({ pinned: !selected.pinned })}>{selected.pinned ? '★ 已置顶' : '☆ 置顶'}</button><button className="delete-button" onClick={deleteNote}>删除</button><button className="primary-button" onClick={() => setEditing(!editing)}>{editing ? '完成' : '编辑笔记'}</button></div></header>
      <article className={`editor-content ${editing ? 'editing' : ''}`}>
        {editing ? <><input className="title-input" value={selected.title} onChange={(e) => updateNote({ title: e.target.value })} /><div className="editor-meta"><label>分类<select value={selected.category} onChange={(e) => updateNote({ category: e.target.value })}><option value="未分类">未分类</option>{categoryList.map((category) => <option key={category} value={category}>{category}</option>)}</select></label></div><div className="editor-toolbar"><button onClick={() => updateNote({ content: `${selected.content}<strong>重点内容</strong>` })}><b>B</b></button><button onClick={() => updateNote({ content: `${selected.content}<em>斜体内容</em>` })}><i>I</i></button><button onClick={() => updateNote({ content: `${selected.content}<code>inline-code</code>` })}>⌘</button><span /><button onClick={insertTable}>▦ 表格</button><button onClick={() => updateNote({ content: `${selected.content}<pre><code class="language-javascript">const note = 'Keep thinking';</code></pre>` })}>▣ 代码</button></div><textarea className="raw-editor" value={selected.content} onChange={(e) => updateNote({ content: e.target.value })} /></> : <><div className="article-title-row"><div><span className="article-kicker">{selected.category} · {formatDate(selected.updated_at)}</span><h2>{selected.title}</h2></div><button className="more-button">···</button></div><div className="rendered-content" dangerouslySetInnerHTML={{ __html: renderedContent }} /></>}
      </article>
      <footer className="editor-footer"><span>Markdown / HTML 混合编辑</span><span>已登录 · 个人模式</span></footer>
    </section></>}
    {showPassword && <div className="modal-backdrop" onClick={() => setShowPassword(false)}><div className="password-modal" onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><p className="eyebrow">ACCOUNT SECURITY</p><h2>修改密码</h2></div><button onClick={() => setShowPassword(false)}>×</button></div><p>修改后，下次登录请使用新密码。</p><input type="password" placeholder="新密码（至少 8 位）" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><div className="modal-actions"><button onClick={() => setShowPassword(false)}>取消</button><button className="primary-button" onClick={changePassword}>保存新密码</button></div>{passwordMessage && <div className="auth-error">{passwordMessage}</div>}</div></div>}
    {toast && <div className="toast">{toast}</div>}
  </main>;
}
