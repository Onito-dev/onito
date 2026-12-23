'use client';

import { Bold, Heading2, Italic, List, ListOrdered, Link2, Quote, Code } from 'lucide-react';
import { useRef, useState } from 'react';
import { FormattedContent } from '@/community/components/formatted-content';
import styles from './creator-studio.module.css';

export function ChannelEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [link, setLink] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);

  function insert(before: string, after: string, fallback: string) {
    const target = input.current;
    const start = target?.selectionStart ?? value.length;
    const end = target?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    if (next.length > 12000) return;
    onChange(next);
    requestAnimationFrame(() => {
      target?.focus();
      target?.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  return <div className={styles.editor}>
    <div className={styles.toolbar} role="group" aria-label="قالب‌بندی متن">
      {[
        { Icon: Heading2, label: 'تیتر', before: '\n\n## ', after: '\n\n', sample: 'تیتر' },
        { Icon: Bold, label: 'ضخیم', before: '**', after: '**', sample: 'متن' },
        { Icon: Italic, label: 'مورب', before: '*', after: '*', sample: 'متن' },
        { Icon: List, label: 'فهرست', before: '\n\n- ', after: '\n\n', sample: 'مورد فهرست' },
        { Icon: ListOrdered, label: 'فهرست شماره‌دار', before: '\n\n1. ', after: '\n\n', sample: 'مورد فهرست' },
        { Icon: Quote, label: 'نقل‌قول', before: '\n\n> ', after: '\n\n', sample: 'نقل‌قول' },
        { Icon: Code, label: 'کد درون‌خطی', before: '`', after: '`', sample: 'کد' },
      ].map(({ Icon, label, before, after, sample }) => <button key={label} type="button" aria-label={label} title={label}
        disabled={preview} onClick={() => insert(before, after, sample)}><Icon size={17} aria-hidden="true"/></button>)}
      <button type="button" aria-label="افزودن لینک" disabled={preview} onClick={() => setLinkOpen(!linkOpen)}><Link2 size={17}/></button>
      <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'ویرایش متن' : 'پیش‌نمایش'}</button>
    </div>
    {linkOpen && <div className={styles.toolbar}>
      <input aria-label="نشانی لینک" type="url" value={link} dir="ltr" onChange={event => setLink(event.target.value)} placeholder="https://"/>
      <button type="button" disabled={!/^https:\/\/[^)\s]+$/.test(link)} onClick={() => { insert('[', '](' + link + ')', 'متن لینک'); setLink(''); setLinkOpen(false); }}>درج لینک</button>
    </div>}
    <textarea aria-label="متن محتوا" rows={12} maxLength={12000} ref={input} value={value}
      onChange={event => onChange(event.target.value)} hidden={preview} placeholder="متن آموزش یا توضیحات محتوا را بنویس…"/>
    {preview && <FormattedContent text={value} className={styles.preview}/>}
  </div>;
}
