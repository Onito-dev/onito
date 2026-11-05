'use client';

import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { richTextExtensions } from './extensions';
import { normalizeMarkdown } from './normalize';
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Quote, Link2, Unlink,
  Undo2, Redo2, Minus, Table2, RemoveFormatting, Eye, Code2, Pencil, Maximize2, Minimize2 } from 'lucide-react';
import { RichText } from './viewer';
import s from './rich-text.module.css';

export interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
}

/** Markdown is the persisted format; the normal editing surface is visual. */
export function RichTextEditor({ value, onChange, label = 'ویرایشگر متن',
  placeholder = 'متن را اینجا بنویسید…', maxLength = 100000, disabled = false }: RichTextEditorProps) {
  const [mode, setMode] = useState<'edit' | 'preview' | 'source'>('edit');
  const [fullscreen, setFullscreen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const hintId = useId();
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const lastValue = useRef(value);
  const editor = useEditor({
    extensions: richTextExtensions(placeholder),
    content: normalizeMarkdown(value),
    contentType: 'markdown',
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { attributes: { dir: 'rtl', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', 'aria-describedby': hintId } },
    onUpdate: ({ editor }) => {
      const markdown = editor.getMarkdown();
      if (markdown.length > maxLength) {
        editor.commands.setContent(normalizeMarkdown(lastValue.current), { contentType: 'markdown', emitUpdate: false });
        setError(`متن نباید بیشتر از ${maxLength.toLocaleString('fa-IR')} نویسه باشد.`);
        return;
      }
      setError('');
      lastValue.current = markdown;
      changeRef.current(markdown);
    },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => editor ? {
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), underline: editor.isActive('underline'),
    strike: editor.isActive('strike'), bulletList: editor.isActive('bulletList'), orderedList: editor.isActive('orderedList'),
    blockquote: editor.isActive('blockquote'), link: editor.isActive('link'), table: editor.isActive('table'),
    heading: [1, 2, 3, 4].find(level => editor.isActive('heading', { level })) ?? 0,
    undo: editor.can().undo(), redo: editor.can().redo(),
  } : null });

  useEffect(() => {
    if (!editor || value === lastValue.current) return;
    lastValue.current = value;
    editor.commands.setContent(normalizeMarkdown(value), { contentType: 'markdown', emitUpdate: false });
  }, [editor, value]);
  useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);
  useEffect(() => {
    if (!fullscreen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setFullscreen(false); } };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); };
  }, [fullscreen]);

  const tool = (title: string, icon: ReactNode, action: () => void, active?: boolean, unavailable = false) =>
    <button type="button" className={s.tool} title={title} aria-label={title} aria-pressed={active}
      disabled={disabled || !editor || unavailable || mode !== 'edit'} onMouseDown={event => event.preventDefault()} onClick={action}>{icon}</button>;

  function applyLink() {
    if (!editor) return;
    const href = link.trim();
    if (!/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href)) {
      setError('پیوند را با https://، http:// یا مسیر داخلی سایت وارد کنید.'); return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setLinkOpen(false); setError('');
  }

  return <div dir="rtl" className={`${s.editor} ${fullscreen ? s.fullscreen : ''}`} aria-label={label}>
    <div className={s.toolbar} role="group" aria-label={`ابزارهای ${label}`}>
      <div className={s.group}>
        <select aria-label="نوع پاراگراف" disabled={!editor || disabled || mode !== 'edit'} value={state?.heading ?? 0}
          onChange={event => { const level = Number(event.target.value); if (level) editor?.chain().focus().setHeading({ level: level as 1 | 2 | 3 | 4 }).run(); else editor?.chain().focus().setParagraph().run(); }}>
          <option value={0}>متن معمولی</option><option value={1}>عنوان بزرگ</option><option value={2}>عنوان متوسط</option><option value={3}>عنوان کوچک</option><option value={4}>زیرعنوان</option>
        </select>
        {tool('پررنگ (Ctrl+B)', <Bold size={17}/>, () => { editor?.chain().focus().toggleBold().run(); }, state?.bold)}
        {tool('کج (Ctrl+I)', <Italic size={17}/>, () => { editor?.chain().focus().toggleItalic().run(); }, state?.italic)}
        {tool('زیرخط (Ctrl+U)', <Underline size={17}/>, () => { editor?.chain().focus().toggleUnderline().run(); }, state?.underline)}
        {tool('خط‌خورده', <Strikethrough size={17}/>, () => { editor?.chain().focus().toggleStrike().run(); }, state?.strike)}
      </div>
      <div className={s.group}>
        {tool('فهرست نشانه‌دار', <List size={18}/>, () => { editor?.chain().focus().toggleBulletList().run(); }, state?.bulletList)}
        {tool('فهرست شماره‌دار', <ListOrdered size={18}/>, () => { editor?.chain().focus().toggleOrderedList().run(); }, state?.orderedList)}
        {tool('نقل‌قول', <Quote size={17}/>, () => { editor?.chain().focus().toggleBlockquote().run(); }, state?.blockquote)}
        {tool('افزودن یا ویرایش پیوند', <Link2 size={17}/>, () => { setLink(editor?.getAttributes('link').href ?? ''); setLinkOpen(true); setError(''); }, state?.link)}
        {tool('حذف پیوند', <Unlink size={17}/>, () => { editor?.chain().focus().extendMarkRange('link').unsetLink().run(); }, undefined, !state?.link)}
        {tool('خط جداکننده', <Minus size={18}/>, () => { editor?.chain().focus().setHorizontalRule().run(); })}
        {tool('افزودن جدول', <Table2 size={17}/>, () => { editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }, state?.table)}
      </div>
      <div className={s.group}>
        {tool('پاک کردن قالب‌بندی', <RemoveFormatting size={17}/>, () => { editor?.chain().focus().clearNodes().unsetAllMarks().run(); })}
        {tool('واگرد (Ctrl+Z)', <Undo2 size={17}/>, () => { editor?.chain().focus().undo().run(); }, undefined, !state?.undo)}
        {tool('انجام دوباره (Ctrl+Shift+Z)', <Redo2 size={17}/>, () => { editor?.chain().focus().redo().run(); }, undefined, !state?.redo)}
      </div>
      <div className={s.group}>
        {([{ id: 'edit', title: 'ویرایش بصری', icon: Pencil }, { id: 'preview', title: 'پیش‌نمایش', icon: Eye }, { id: 'source', title: 'متن Markdown', icon: Code2 }] as const).map(item =>
          <button key={item.id} type="button" className={s.tool} aria-label={item.title} title={item.title} aria-pressed={mode === item.id} onClick={() => { setMode(item.id); setLinkOpen(false); }}><item.icon size={17}/></button>)}
        <button type="button" className={s.tool} title={fullscreen ? 'بستن تمام‌صفحه' : 'تمام‌صفحه'} aria-label={fullscreen ? 'بستن تمام‌صفحه' : 'تمام‌صفحه'} aria-pressed={fullscreen} onClick={() => setFullscreen(value => !value)}>{fullscreen ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>
      </div>
    </div>
    {state?.table && mode === 'edit' && <div className={s.toolbar} role="group" aria-label="ویرایش جدول">
      <button type="button" className={s.tool} disabled={disabled} onClick={() => editor?.chain().focus().addRowAfter().run()}>افزودن ردیف</button>
      <button type="button" className={s.tool} disabled={disabled} onClick={() => editor?.chain().focus().addColumnAfter().run()}>افزودن ستون</button>
      <button type="button" className={s.tool} disabled={disabled} onClick={() => editor?.chain().focus().deleteRow().run()}>حذف ردیف</button>
      <button type="button" className={s.tool} disabled={disabled} onClick={() => editor?.chain().focus().deleteColumn().run()}>حذف ستون</button>
      <button type="button" className={s.tool} disabled={disabled} onClick={() => editor?.chain().focus().deleteTable().run()}>حذف جدول</button>
    </div>}
    {linkOpen && <div className={s.linkForm}>
      <label>آدرس پیوند<input type="url" aria-label="آدرس پیوند" value={link} autoFocus placeholder="https://example.com" onChange={event => setLink(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); applyLink(); } if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setLinkOpen(false); } }}/></label>
      <button type="button" onClick={applyLink}>ثبت پیوند</button><button type="button" onClick={() => setLinkOpen(false)}>انصراف</button>
    </div>}
    {error && <p className={s.error} role="alert">{error}</p>}
    <div hidden={mode !== 'edit'} className={s.canvas}><EditorContent editor={editor} className={s.content}/>{!editor && <p role="status">در حال آماده‌سازی ویرایشگر…</p>}</div>
    {mode === 'preview' && <div className={s.preview}><RichText text={value}/>{!value && <p>متنی برای پیش‌نمایش وجود ندارد.</p>}</div>}
    {mode === 'source' && <textarea className={s.source} aria-label={`متن Markdown: ${label}`} value={value} disabled={disabled} maxLength={maxLength} onChange={event => { lastValue.current = ''; onChange(event.target.value); }} />}
    <div id={hintId} className={s.footer}><span>قالب‌بندی را از نوار ابزار انتخاب کنید؛ متن قالب‌دار را هم می‌توانید جای‌گذاری کنید.</span><span>{value.length.toLocaleString('fa-IR')} / {maxLength.toLocaleString('fa-IR')} نویسه</span></div>
  </div>;
}
