'use client';

import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Lunar } from 'lunar-javascript';
import { getSupabase, Anniversary } from '../lib/notes';

const STORAGE_KEY = 'youdoc-note-anniversaries';

type Props = { user: User; onToast: (message: string) => void; onBack: () => void };

type FormState = { title: string; calendar_type: 'solar' | 'lunar'; date: string; lunar_year: string; lunar_month: string; lunar_day: string; note: string; remind_days: string };
const emptyForm: FormState = { title: '', calendar_type: 'solar', date: '', lunar_year: String(new Date().getFullYear()), lunar_month: '1', lunar_day: '1', note: '', remind_days: '1' };

function localDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function solarDateForYear(item: Anniversary, year: number) {
  if (item.calendar_type === 'lunar' && item.lunar_month && item.lunar_day) {
    try { return localDate(Lunar.fromYmd(year, item.lunar_month, item.lunar_day).getSolar().toYmd()); } catch { /* use stored solar fallback */ }
  }
  const original = localDate(item.date);
  return new Date(year, original.getMonth(), original.getDate());
}

function nextDate(item: Anniversary) {
  const now = new Date();
  let next = solarDateForYear(item, now.getFullYear());
  if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) next = solarDateForYear(item, now.getFullYear() + 1);
  return next;
}

function daysUntil(item: Anniversary) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.max(0, Math.ceil((nextDate(item).getTime() - start) / 86400000));
}

function countdownFor(item: Anniversary, nowMs: number) {
  const target = nextDate(item).getTime();
  const totalSeconds = Math.floor(Math.max(0, target - nowMs) / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
}

function progressFor(item: Anniversary, nowMs: number) {
  const target = nextDate(item);
  const previous = solarDateForYear(item, target.getFullYear() - 1).getTime();
  const total = target.getTime() - previous;
  const remaining = Math.max(0, target.getTime() - nowMs);
  return Math.max(0, Math.min(100, (remaining / total) * 100));
}

function dateLabel(item: Anniversary) {
  const solar = localDate(item.date).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  return item.calendar_type === 'lunar' ? `农历${item.lunar_month}月${item.lunar_day}日 · ${solar}` : solar;
}

function lunarPreview(form: FormState) {
  try { return Lunar.fromYmd(Number(form.lunar_year), Number(form.lunar_month), Number(form.lunar_day)).getSolar().toYmd(); } catch { return ''; }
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
    const due = items.find((item) => daysUntil(item) <= (item.remind_days ?? 1));
    if (due) {
      new Notification(`纪念日提醒：${due.title}`, { body: daysUntil(due) === 0 ? '就是今天' : `还有 ${daysUntil(due)} 天` });
      window.localStorage.setItem(notifiedKey, '1');
    }
  }, [items, notificationState, remindersEnabled, now]);

  const sortedItems = useMemo(() => [...items].sort((a, b) => daysUntil(a) - daysUntil(b)), [items, now]);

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
  function openEdit(item: Anniversary) { setEditingId(item.id); setForm({ title: item.title, calendar_type: item.calendar_type || 'solar', date: item.date, lunar_year: String(item.lunar_year || new Date().getFullYear()), lunar_month: String(item.lunar_month || 1), lunar_day: String(item.lunar_day || 1), note: item.note || '', remind_days: String(item.remind_days ?? 1) }); setShowForm(true); }

  async function saveAnniversary(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || (form.calendar_type === 'solar' && !form.date)) return;
    const client = getSupabase();
    let solarDate = form.date;
    if (form.calendar_type === 'lunar') {
      try { solarDate = Lunar.fromYmd(Number(form.lunar_year), Number(form.lunar_month), Number(form.lunar_day)).getSolar().toYmd(); } catch { onToast('农历日期无效，请检查年月日'); return; }
    }
    const payload = { title: form.title.trim(), date: solarDate, calendar_type: form.calendar_type, lunar_year: form.calendar_type === 'lunar' ? Number(form.lunar_year) : null, lunar_month: form.calendar_type === 'lunar' ? Number(form.lunar_month) : null, lunar_day: form.calendar_type === 'lunar' ? Number(form.lunar_day) : null, note: form.note.trim(), remind_days: Math.max(0, Number(form.remind_days) || 0), repeat_yearly: true };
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
    {showForm && <form className="anniversary-form" onSubmit={saveAnniversary}><div className="form-heading"><div><p className="eyebrow">NEW MEMORY</p><h2>{editingId ? '编辑纪念日' : '记录一个重要日子'}</h2></div><button type="button" onClick={() => setShowForm(false)}>×</button></div><label>名称<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例如：结婚纪念日" required /></label><div className="calendar-switch"><span>日期类型</span><button type="button" className={form.calendar_type === 'solar' ? 'active' : ''} onClick={() => setForm({ ...form, calendar_type: 'solar' })}>阳历</button><button type="button" className={form.calendar_type === 'lunar' ? 'active' : ''} onClick={() => setForm({ ...form, calendar_type: 'lunar' })}>农历</button></div>{form.calendar_type === 'solar' ? <label>阳历日期<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></label> : <div className="lunar-fields"><label>农历年<input type="number" min="1900" max="2100" value={form.lunar_year} onChange={(e) => setForm({ ...form, lunar_year: e.target.value })} /></label><label>月<input type="number" min="1" max="12" value={form.lunar_month} onChange={(e) => setForm({ ...form, lunar_month: e.target.value })} /></label><label>日<input type="number" min="1" max="30" value={form.lunar_day} onChange={(e) => setForm({ ...form, lunar_day: e.target.value })} /></label><p>将转换为阳历：{lunarPreview(form) || '日期无效'}</p></div>}<div className="anniversary-form-grid"><label>提前提醒<input type="number" min="0" max="365" value={form.remind_days} onChange={(e) => setForm({ ...form, remind_days: e.target.value })} /><small>天</small></label></div><label>备注（可选）<textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="写点想记住的话……" /></label><div className="form-actions"><button type="button" onClick={() => setShowForm(false)}>取消</button><button className="primary-button">保存纪念日</button></div></form>}
    {loading ? <div className="anniversary-empty">正在加载纪念日…</div> : sortedItems.length === 0 ? <div className="anniversary-empty"><div className="empty-mark">✦</div><h2>还没有纪念日</h2><p>记录第一个重要日子，让倒计时从今天开始。</p><button className="primary-button" onClick={openNew}>创建第一个纪念日</button></div> : <div className="anniversary-grid">{sortedItems.map((item, index) => { const countdown = countdownFor(item, now); const progress = progressFor(item, now); const danger = progress <= 10; const health = progress <= 10 ? 'critical' : progress <= 40 ? 'low' : progress <= 70 ? 'warning' : 'healthy'; return <article className={`anniversary-card ${index === 0 ? 'is-next' : ''} ${countdown.days === 0 && countdown.hours === 0 && countdown.minutes === 0 ? 'is-today' : ''}`} key={item.id}><div className="anniversary-card-top"><span className="anniversary-date">{dateLabel(item)}</span><span className="annual-badge">{index === 0 ? '最近到来' : '每年'}</span></div><h2>{item.title}</h2><div className={`countdown countdown-${health}`}><div className="time-unit"><strong>{String(countdown.days).padStart(2, '0')}</strong><span>天</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.hours).padStart(2, '0')}</strong><span>时</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.minutes).padStart(2, '0')}</strong><span>分</span></div><b>:</b><div className="time-unit"><strong>{String(countdown.seconds).padStart(2, '0')}</strong><span>秒</span></div></div><div className={`countdown-health ${health}`}><div className="health-label"><span>时间进度</span><strong>{progress.toFixed(2)}%</strong></div><div className="health-track"><i style={{ width: `${progress}%` }} /></div>{danger && <em>即将到达</em>}</div>{item.note && <p>{item.note}</p>}<div className="anniversary-card-bottom"><span>下次：{nextDate(item).toLocaleDateString('zh-CN')}</span><div><button onClick={() => openEdit(item)}>编辑</button><button onClick={() => remove(item)}>删除</button></div></div></article>; })}</div>}
  </section>;
}
