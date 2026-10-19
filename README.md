# YouDoc Note

一个类似有道云笔记的个人知识库，使用 Next.js 静态导出，支持本地使用、Supabase 同步、表格插入和代码高亮，适合部署到 Cloudflare Pages。

## 本地运行

```bash
pnpm install
pnpm dev
```

## Supabase 配置

复制 `.env.example` 为 `.env.local`，填写：

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_ALLOWED_EMAIL=824527861@qq.com
```

创建表：

```sql
create table public.notes (
  id text primary key,
  title text not null,
  content text not null default '',
  category text not null default '未分类',
  pinned boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.notes enable row level security;
create policy "authenticated users can read notes" on public.notes for select to authenticated using (true);
create policy "authenticated users can insert notes" on public.notes for insert to authenticated with check (true);
create policy "authenticated users can update notes" on public.notes for update to authenticated using (true) with check (true);
create policy "authenticated users can delete notes" on public.notes for delete to authenticated using (true);

create table public.note_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

alter table public.note_categories enable row level security;
create policy "users can read their categories" on public.note_categories for select to authenticated using (user_id = auth.uid());
create policy "users can create their categories" on public.note_categories for insert to authenticated with check (user_id = auth.uid());
create policy "users can update their categories" on public.note_categories for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users can delete their categories" on public.note_categories for delete to authenticated using (user_id = auth.uid());

create table public.anniversaries (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  date date not null,
  note text not null default '',
  remind_days integer not null default 1,
  repeat_yearly boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.anniversaries enable row level security;
create policy "users can read their anniversaries" on public.anniversaries for select to authenticated using (user_id = auth.uid());
create policy "users can create their anniversaries" on public.anniversaries for insert to authenticated with check (user_id = auth.uid());
create policy "users can update their anniversaries" on public.anniversaries for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users can delete their anniversaries" on public.anniversaries for delete to authenticated using (user_id = auth.uid());
```

内置的“灵感、工作、代码”作为应用默认分类；通过侧边栏 `＋` 创建的自定义分类会写入 `note_categories`，登录后会从 Supabase 自动加载，并使用浏览器缓存作为离线兜底。

纪念日板块会将数据保存到 `anniversaries` 表，支持每年重复倒计时、提前提醒天数、编辑和删除。浏览器通知需要用户授权，且通常要求浏览器或页面仍在运行；网页不能可靠地直接设置手机系统闹钟。

### 创建唯一账号

在 Supabase Dashboard 进入 `Authentication → Users → Add user → Create new user`，手动创建：

- 邮箱：`824527861@qq.com`
- 密码：设置一个至少 8 位的强密码
- 不提供注册页面，只有这个账号可以通过应用登录

密码不要写入代码、不要提交到 Git，也不要发送到聊天中。之后可以在应用左侧的“账号设置”中修改密码。

### 登录说明

应用启动后会先显示登录页；未登录用户看不到笔记内容。前端只允许填写的 `NEXT_PUBLIC_ALLOWED_EMAIL` 登录，真正的数据权限由 Supabase Auth 和 RLS 共同控制。

## Cloudflare Pages

构建命令：`pnpm build`  
输出目录：`out`  

也可以使用：

```bash
npx wrangler pages deploy out --project-name youdoc-note
```

`templates/note.liquid` 是可复用的 Liquid 内容模板；主应用运行在 Next.js App Router 中。
