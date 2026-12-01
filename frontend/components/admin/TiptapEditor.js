'use client';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { useEffect, useCallback, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { uploadToStorage } from '@/lib/storage';
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough,
  Heading1, Heading2, Heading3,
  List, ListOrdered, Quote, Minus, Link as LinkIcon,
  Image as ImageIcon, AlignLeft, AlignCenter, AlignRight,
  Undo, Redo, Code, RemoveFormatting, Table as TableIcon,
  Upload, Loader2, X, Trash2
} from 'lucide-react';

const ToolbarBtn = ({ onClick, active, disabled, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`p-1.5 rounded transition-colors ${
      active
        ? 'bg-primary-100 text-primary-700'
        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
    } disabled:opacity-30 disabled:cursor-not-allowed`}
  >
    {children}
  </button>
);

const Divider = () => <div className="w-px h-5 bg-gray-200 mx-1" />;

export default function TiptapEditor({ value, onChange, placeholder = 'Write your content here...' }) {
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageAltInput, setImageAltInput] = useState('');
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [withHeaderRow, setWithHeaderRow] = useState(true);

  const uploadAndInsertImage = useCallback(async (file, alt = '', insertPos = null) => {
    const activeEditor = editorRef.current;
    if (!file || !activeEditor) return;

    setUploadingImage(true);
    const toastId = toast.loading('Uploading image...');
    try {
      const result = await uploadToStorage(file, 'blogs');
      if (!result?.url) throw new Error('Image upload returned no URL');

      const attrs = {
        src: result.url,
        alt: alt.trim() || file.name.replace(/\.[^/.]+$/, ''),
      };

      if (typeof insertPos === 'number') {
        activeEditor.chain().focus().insertContentAt(insertPos, { type: 'image', attrs }).run();
      } else {
        activeEditor.chain().focus().setImage(attrs).run();
      }

      toast.success('Image added to blog', { id: toastId });
      setShowImageModal(false);
      setImageUrlInput('');
      setImageAltInput('');
    } catch (err) {
      toast.error(err?.message || 'Image upload failed', { id: toastId });
    } finally {
      setUploadingImage(false);
    }
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: { HTMLAttributes: { class: 'bg-gray-900 text-green-400 rounded-lg p-4 font-mono text-sm' } },
        blockquote: { HTMLAttributes: { class: 'border-l-4 border-primary-400 pl-4 italic text-gray-600' } },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'text-primary-600 underline hover:text-primary-800', target: '_blank', rel: 'noopener noreferrer' },
      }),
      Image.configure({
        inline: false,
        allowBase64: true,
        HTMLAttributes: { class: 'rounded-xl max-w-full my-4' },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({
        resizable: true,
        HTMLAttributes: { class: 'blog-table' },
      }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder }),
      CharacterCount,
    ],
    content: value || '',
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class: 'blog-content prose prose-sm max-w-none min-h-[400px] p-4 outline-none focus:outline-none',
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !event.dataTransfer?.files?.length) return false;
        const imageFile = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith('image/'));
        if (!imageFile) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        uploadAndInsertImage(imageFile, '', coords?.pos ?? null);
        return true;
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const imageItem = Array.from(items).find((item) => item.type.startsWith('image/'));
        if (!imageItem) return false;
        const file = imageItem.getAsFile();
        if (!file) return false;
        event.preventDefault();
        uploadAndInsertImage(file);
        return true;
      },
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Sync external value changes (e.g. loading from DB)
  useEffect(() => {
    if (editor && value !== undefined && editor.getHTML() !== value) {
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [value, editor]);

  const setLink = useCallback(() => {
    const prev = editor?.getAttributes('link').href;
    const url = window.prompt('Enter URL:', prev || 'https://');
    if (url === null) return;
    if (url === '') { editor?.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    editor?.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor]);

  const handleInsertImageUrl = (e) => {
    e.preventDefault();
    const url = imageUrlInput.trim();
    if (!url) {
      toast.error('Please enter an image URL or upload an image file');
      return;
    }
    editor?.chain().focus().setImage({ src: url, alt: imageAltInput.trim() || undefined }).run();
    setShowImageModal(false);
    setImageUrlInput('');
    setImageAltInput('');
  };

  const handleImageFileSelect = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAndInsertImage(file, imageAltInput);
  };

  const handleInsertTable = () => {
    const rows = Math.max(1, Math.min(20, Number(tableRows) || 3));
    const cols = Math.max(1, Math.min(12, Number(tableCols) || 3));
    editor?.chain().focus().insertTable({ rows, cols, withHeaderRow }).run();
    setShowTableModal(false);
  };

  if (!editor) return null;

  const words = editor.storage.characterCount?.words() ?? 0;
  const chars = editor.storage.characterCount?.characters() ?? 0;
  const inTable = editor.isActive('table');

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden bg-white relative">
      {/* Main Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 p-2 border-b border-gray-100 bg-gray-50">
        {/* History */}
        <ToolbarBtn onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Undo">
          <Undo className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Redo">
          <Redo className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Headings */}
        <ToolbarBtn onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title="Heading 1">
          <Heading1 className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="Heading 2">
          <Heading2 className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="Heading 3">
          <Heading3 className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Formatting */}
        <ToolbarBtn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Bold">
          <Bold className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Italic">
          <Italic className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline">
          <UnderlineIcon className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Strikethrough">
          <Strikethrough className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="Inline Code">
          <Code className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Lists */}
        <ToolbarBtn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Bullet List">
          <List className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Numbered List">
          <ListOrdered className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="Quote">
          <Quote className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Horizontal Rule">
          <Minus className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Alignment */}
        <ToolbarBtn onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Align Left">
          <AlignLeft className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Align Center">
          <AlignCenter className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="Align Right">
          <AlignRight className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Link, Image & Table */}
        <ToolbarBtn onClick={setLink} active={editor.isActive('link')} title="Insert Link">
          <LinkIcon className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => {
            setShowTableModal(false);
            setShowImageModal((prev) => !prev);
          }}
          active={showImageModal}
          disabled={uploadingImage}
          title="Insert / Upload Image"
        >
          {uploadingImage ? <Loader2 className="w-4 h-4 animate-spin text-primary-600" /> : <ImageIcon className="w-4 h-4" />}
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => {
            setShowImageModal(false);
            setShowTableModal((prev) => !prev);
          }}
          active={showTableModal || inTable}
          title="Insert Table"
        >
          <TableIcon className="w-4 h-4" />
        </ToolbarBtn>

        <Divider />

        {/* Clear formatting */}
        <ToolbarBtn onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()} title="Clear Formatting">
          <RemoveFormatting className="w-4 h-4" />
        </ToolbarBtn>

        {/* Word count */}
        <div className="ml-auto text-[10px] text-gray-400 pr-1">
          {words} words · {chars} chars
        </div>
      </div>

      {/* Inline Image Insert / Upload Panel */}
      {showImageModal && (
        <div className="p-3 bg-primary-50/60 border-b border-primary-200 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800">Insert Image inside Blog</span>
            <button type="button" onClick={() => setShowImageModal(false)} className="text-gray-400 hover:text-gray-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageFileSelect}
            />
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploadingImage ? 'Uploading...' : 'Upload from Device'}
            </button>
            <span className="text-[11px] text-gray-500">or paste / drag-and-drop image directly into the editor, or enter URL:</span>
          </div>
          <form onSubmit={handleInsertImageUrl} className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
              placeholder="https://example.com/image.jpg"
              className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-primary-500"
            />
            <input
              type="text"
              value={imageAltInput}
              onChange={(e) => setImageAltInput(e.target.value)}
              placeholder="Alt text (optional)"
              className="w-44 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              Insert URL
            </button>
          </form>
        </div>
      )}

      {/* Insert Table Options Panel */}
      {showTableModal && (
        <div className="p-3 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-gray-800">Insert Table:</span>
          <label className="flex items-center gap-1.5 text-xs text-gray-700">
            Rows
            <input
              type="number"
              min={1}
              max={20}
              value={tableRows}
              onChange={(e) => setTableRows(e.target.value)}
              className="w-14 px-2 py-1 border border-gray-300 rounded bg-white text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-gray-700">
            Columns
            <input
              type="number"
              min={1}
              max={12}
              value={tableCols}
              onChange={(e) => setTableCols(e.target.value)}
              className="w-14 px-2 py-1 border border-gray-300 rounded bg-white text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={withHeaderRow}
              onChange={(e) => setWithHeaderRow(e.target.checked)}
              className="rounded border-gray-300 text-primary-600"
            />
            Header Row
          </label>
          <button
            type="button"
            onClick={handleInsertTable}
            className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            Insert Table
          </button>
          <button type="button" onClick={() => setShowTableModal(false)} className="ml-auto text-gray-400 hover:text-gray-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Contextual Table Controls Bar (visible when cursor is inside a table) */}
      {inTable && (
        <div className="px-2.5 py-1.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center gap-1 text-[11px]">
          <span className="font-bold text-amber-800 mr-1">Table:</span>
          <button type="button" onClick={() => editor.chain().focus().addColumnBefore().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            + Col Left
          </button>
          <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            + Col Right
          </button>
          <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-red-50 text-red-600 font-medium">
            - Col
          </button>
          <span className="text-amber-300 mx-0.5">|</span>
          <button type="button" onClick={() => editor.chain().focus().addRowBefore().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            + Row Above
          </button>
          <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            + Row Below
          </button>
          <button type="button" onClick={() => editor.chain().focus().deleteRow().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-red-50 text-red-600 font-medium">
            - Row
          </button>
          <span className="text-amber-300 mx-0.5">|</span>
          <button type="button" onClick={() => editor.chain().focus().toggleHeaderRow().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            Toggle Header
          </button>
          <button type="button" onClick={() => editor.chain().focus().mergeOrSplit().run()} className="px-2 py-0.5 bg-white border border-amber-200 rounded hover:bg-amber-100 text-gray-700 font-medium">
            Merge / Split
          </button>
          <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 border border-red-200 rounded hover:bg-red-100 text-red-700 font-semibold">
            <Trash2 className="w-3 h-3" /> Delete Table
          </button>
        </div>
      )}

      {/* Editor area */}
      <EditorContent editor={editor} />
    </div>
  );
}
