import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type Note = {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  updated_at: string;
};

export type Anniversary = {
  id: string;
  user_id?: string;
  title: string;
  date: string;
  calendar_type?: 'solar' | 'lunar';
  lunar_year?: number | null;
  lunar_month?: number | null;
  lunar_day?: number | null;
  note?: string;
  remind_days: number;
  repeat_yearly: boolean;
  created_at?: string;
};

const seedNotes: Note[] = [
  {
    id: 'product-idea',
    title: '个人知识库产品想法',
    category: '灵感',
    pinned: true,
    updated_at: '2026-10-09T10:24:00.000Z',
    content: `<h2>让记录回到内容本身</h2><p>一个轻量、安静、可以长期积累的个人知识库。比收藏更多一点，比项目管理更自由。</p><h3>三个关键词</h3><ul><li>快速捕捉：打开就能写</li><li>结构清晰：标签、分类、置顶</li><li>可持续：本地优先，Supabase 同步</li></ul><blockquote>好的笔记系统，不替你思考，只让思考更容易留下来。</blockquote>`
  },
  {
    id: 'release-checklist',
    title: '发布前检查清单',
    category: '工作',
    pinned: false,
    updated_at: '2026-10-08T09:15:00.000Z',
    content: `<h2>上线前 30 分钟</h2><table><thead><tr><th>模块</th><th>检查项</th><th>状态</th></tr></thead><tbody><tr><td>页面</td><td>移动端布局</td><td>已完成</td></tr><tr><td>数据</td><td>Supabase 表结构</td><td>待确认</td></tr><tr><td>部署</td><td>Cloudflare Pages 构建</td><td>已完成</td></tr></tbody></table>`
  },
  {
    id: 'js-snippet',
    title: '常用 JS 片段',
    category: '代码',
    pinned: false,
    updated_at: '2026-10-07T16:40:00.000Z',
    content: `<p>一个简单的防抖函数，适合搜索框和窗口监听：</p><pre><code class="language-javascript">export function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}</code></pre>`
  }
];

export const STORAGE_KEY = 'youdoc-note-notes';
export const ANNIVERSARY_STORAGE_KEY = 'youdoc-note-anniversaries';

export function getLocalNotes(): Note[] {
  if (typeof window === 'undefined') return seedNotes;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seedNotes));
    return seedNotes;
  }
  try { return JSON.parse(saved) as Note[]; } catch { return seedNotes; }
}

export function saveLocalNotes(notes: Note[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

let supabaseClient: SupabaseClient | null | undefined;

export function getSupabase() {
  if (supabaseClient !== undefined) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    supabaseClient = null;
    return supabaseClient;
  }
  supabaseClient = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  return supabaseClient;
}

export { seedNotes };
