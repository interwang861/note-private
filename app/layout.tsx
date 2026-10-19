import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'YouDoc Note · 个人知识库',
  description: '一个安静、快速、可同步的个人笔记空间'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
