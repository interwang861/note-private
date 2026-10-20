'use client';

import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase, Anniversary } from '../lib/notes';

const STORAGE_KEY = 'youdoc-note-anniversaries';

type Props = { user: User; onToast: (message: string) => void; onBack: () => void };

type FormState = { title: string; date: string; note: string; remind_days: string };
const emptyForm: FormState = { title: '', date: '', note: '', remind_days: '1' };

function localDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function nextDate(date: string) {
  const original = localDate(date);
  const now = new Date();
  let next = new Date(now.getFullYear(), original.getMonth(), original.getDate());
  if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) next = new Date(now.getFullYear() + 1, original.getMonth(), original.getDate());
  return next;
}

function daysUntil(date: string) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.max(0, Math.ceil((nextDate(date).getTime() - start) / 86400000));
}

function countdownFor(date: string, nowMs: number) {
  const target = nextDate(date).getTime();
  const totalSeconds = Math.floor(Math.max(0, target - nowMs) / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
}

function progressFor(date: string, nowMs: number) {
  const target = nextDate(date);
  const previous = new Date(target.getFullYear() - 1, target.getMonth(), target.getDate()).getTime();
  const total = target.getTime() - previous;
  const remaining = Math.max(0, target.getTime() - nowMs);
  return Math.max(0, Math.min(100, Number(((remaining / total) * 100).toFixed(2))));
}

function dateLabel(date: string) {
  return localDate(date).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function AnniversaryPanel({ user, onToast, onBack }: Props) {
  const [items, setItems] = useState<Anniversary[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [notificationState, setNotificationState] = useState<NotificationPermission | 'unsupported'>('default');
  const [remindersEnabled, setRemindersEnabled] = useState(true);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) setNotificationState(Notification.permission);
    setRemindersEnabled(window.localStorage.getItem('youdoc-anniversary-reminders-enabled') !== '0');
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setItems(JSON.parse(saved) as Anniversary[]);
    } catch { /* ignore invalid local cache */ }
    const client = getSupabase();
    if (!client) { setLoading(false); return; }
    client.from('anniversaries').select('*').order('date', { ascending: true }).then(({ data, error }) => {
      setLoading(false);
      if (error) { onToast(`纪念日读取失败：${error.message}`); return; }
      const cloudItems = (data || []) as Anniversary[];
      setItems(cloudItems);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudItems));
    });
  }, [onToast]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!remindersEnabled || notificationState !== 'granted' || items.length === 0) return;
    const notifiedKey = `youdoc-anniversary-notified-${new Date().toISOString().slice(0, 10)}`;
    const notified = window.localStorage.getItem(notifiedKey) === '1';
    if (notified) return;
    const due = items.find((item) => daysUntil(item.date) <= (item.remind_days ?? 1));
    if (due) {
      new Notification(`纪念日提醒：${due.title}`, { body: daysUntil(due.date) === 0 ? '就是今天' : `还有 ${daysUntil(due.date)} 天` });
      window.localStorage.setItem(notifiedKey, '1');
    }
  }, [items, notificationState, remindersEnabled, now]);

  const sortedItems = useMemo(() => [...items].sort((a, b) => daysUntil(a.date) - daysUntil(b.date)), [items, now]);

  async function enableNotifications() {
    if (!('Notification' in window)) { setNotificationState('unsupported'); onToast('当前浏览器不支持通知'); return; }
    if (notificationState === 'granted') {
      const next = !remindersEnabled;
      setRemindersEnabled(next);
      window.localStorage.setItem('youdoc-anniversary-reminders-enabled', next ? '1' : '0');
      onToast(next ? '纪念日提醒已开启' : '纪念日提醒已关闭');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationState(permission);
    if (permission === 'granted') {
      setRemindersEnabled(true);
      window.localStorage.setItem('youdoc-anniversary-reminders-enabled', '1');
    }
    onToast(permission === 'granted' ? '纪念日提醒已开启' : '你没有允许浏览器通知');
  }

  function openNew() { setEditingId(null); setForm(emptyForm); setShowForm(true); }
  function openEdit(item: Anniversary) { setEditingId(item.id); setForm({ title: item.title, date: item.date, note: item.note || '', remind_days: String(item.remind_days ?? 1) }); setShowForm(true); }

  async function saveAnniversary(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || !form.date) return;
    const client = getSupabase();
    const payload = { title: form.title.trim(), date: form.date, note: form.note.trim(), remind_days: Math.max(0, Number(form.remind_days) || 0), repeat_yearly: true };
    let saved: Anniversary;
    if (editingId) {
      saved = { ...(items.find((item) => item.id === editingId) as Anniversary), ...payload };
      if (client) { const { error } = await client.from('anniversaries').update(payload).eq('id', editingId); if (error) { onToast(`保存失败：${error.message}`); return; } }
      setItems(items.map((item) => item.id === editingId ? saved : item));
    } else {
      saved = { id: `anniversary-${Date.now()}`, user_id: user.id, ...payload, created_at: new Date().toISOString() };
      if (client) { const { error } = await client.from('anniversaries').insert(saved); if (error) { onToast(`保存失败：${error.message}`); return; } }
      setItems([saved, ...items]);
    }
    const next = editingId ? items.map((item) => item.id === editingId ? saved : item) : [saved, ...items];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setShowForm(false); setForm(emptyForm); onToast(editingId ? '纪念日已更新' : '纪念日已保存');
  }

  async function remove(item: Anniversary) {
    if (!window.confirm(`确定删除「${item.title}」吗？`)) return;
    const client = getSupabase();
    if (client) { const { error } = await client.from('anniversaries').delete().eq('id', item.id); if (error) { onToast(`删除失败：${error.message}`); return; } }
    const next = items.filter((entry) => entry.id !== item.id);
    setItems(next); window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); onToast('纪念日已删除');
  }

  return <section className="anniversary-panel">
    <header className="anniversary-header"><div><button className="anniversary-back" onClick={onBack}>← 笔记</button><p className="eyebrow">MILESTONES</p><h1>纪念日</h1><p>把重要的日子留在这里，时间会替你记得。</p></div><div className="anniversary-head-actions"><button className={`notification-button ${remindersEnabled && notificationState === 'granted' ? 'is-on' : 'is-off'}`} onClick={enableNotifications}>{notificationState === 'unsupported' ? '不支持通知' : notificationState === 'denied' ? '通知被浏览器阻止' : notificationState === 'granted' ? remindersEnabled ? '◉ 提醒已开启' : '○ 提醒已关闭' : '开启浏览器提醒'}</button><button className="primary-button" onClick={openNew}>＋ 新建纪念日</button></div></header>
    <div className="anniversary-notice"><span>◷</span><div><strong>提醒说明</strong><p>浏览器通知需要允许权限，并且通常要求页面或浏览器仍在运行。网站无法直接设置手机系统闹钟；如需可靠的系统级闹铃，建议将日期同步到手机日历。</p></div></div>
    {showForm && <form className="anniversary-form" onSubmit={saveAnniversary}><div className="form-heading"><div><p className="eyebrow">NEW MEMORY</p><h2>{editingId ? '编辑纪念日' : '记录一个重要日子'}</h2></div><button type="button" onClick={() => setShowForm(false)}>×</button></div><label>名称<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例如：结婚纪念日" required /></label><div className="anniversary-form-grid"><label>日期<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></label><label>提前提醒<input type="number" min="0" max="365" value={form.remind_days} onChange={(e) => setForm({ ...form, remind_days: e.target.value })} /><small>天</small></label></div><label>备注（可选）<textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="写点想记住的话……" /></label><div className="form-actions"><button type="button" onClick={() => setShowForm(false)}>取消</button><button className="primary-button">保存纪念日</button></div></form>}
    {loading ? <div className="anniversary-empty">正在加载纪念日…</div> : sortedItems.length === 0 ? <div className="anniversary-empty"><div className="empty-mark">✦</div><h2>还没有纪念日</h2><p>记录第一个重要日子，让倒计时从今天开始。</p><button className="primary-button" onClick={openNew}>创建第一个纪念日</button></div> : <div className="anniversary-grid">{sortedItems.map((item, index) => { const countdown = countdownFor(item.date, now); const progress = progressFor(item.date, now); const danger = progress <= 10; const health = progress <= 10 ? 'critical' : progress <= 40 ? 'low' : progress <= 70 ? 'warning' : 'healthy'; return <article className={`anniversary-card ${index === 0 ? 'is-next' : ''} ${countdown.days === 0 && countdown.hours === 0 && countdown.minutes === 0 ? 'is-today' : ''}`} key={item.id}><div className="anniversary-card-top"><span className="anniversary-date">{dateLabel(item.date)}</span><span className="annual-badge">{index === 0 ? '最近到来' : '每年'}</span></div><h2>{item.title}</h2><div className={`countdown countdown-${health}`}><div className="time-unit"><strong>{String(countdown.days).padStart(2, '0')}</strong><span>天</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.hours).padStart(2, '0')}</strong><span>时</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.minutes).padStart(2, '0')}</strong><span>分</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.seconds).padStart(2, '0')}</strong><span>秒</span></div></div><div className={`countdown-health ${health}`}><div className="health-label"><span>时间进度</span><strong>{Math.round(progress)}%</strong></div><div className="health-track"><i style={{ width: `${progress}%` }} /></div>{danger && <em>即将到达</em>}</div>{item.note && <p>{item.note}</p>}<div className="anniversary-card-bottom"><span>下次：{nextDate(item.date).toLocaleDateString('zh-CN')}</span><div><button onClick={() => openEdit(item)}>编辑</button><button onClick={() => remove(item)}>删除</button></div></div></article>; })}</div>}
  </section>;
}
