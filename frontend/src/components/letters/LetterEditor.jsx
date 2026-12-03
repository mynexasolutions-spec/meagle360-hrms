import { createContext, useContext } from 'react';
import {
  Node,
  mergeAttributes,
  ReactNodeViewRenderer,
  NodeViewWrapper,
  useEditor,
  useEditorState,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import {
  Table as TableIcon,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Rows3,
  Columns3,
  Trash2,
  Bold,
  Italic,
  Underline,
  Heading3,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Undo2,
  Redo2,
  RotateCcw,
  Braces,
} from 'lucide-react';
import { fieldLabel } from './letterFields';

// { values, onFieldClick } for the chips. Node views are rendered inside
// <EditorContent>, so a provider around it reaches them.
// onFieldClick(key, rect) opens the studio's field popup next to the chip.
export const LetterValuesContext = createContext({ values: {} });

function VariableChip({ node, selected }) {
  const { values, onFieldClick } = useContext(LetterValuesContext);
  const key = node.attrs.key;
  const value = values[key];
  return (
    <NodeViewWrapper
      as="span"
      className={`lv-var${value ? '' : ' lv-var-empty'}${selected ? ' is-selected' : ''}`}
      title={`${fieldLabel(key)}: click to change`}
      contentEditable={false}
      onClick={(e) => onFieldClick?.(key, e.currentTarget.getBoundingClientRect())}
    >
      {value || `[${fieldLabel(key)}]`}
    </NodeViewWrapper>
  );
}

// Inline, non-editable placeholder: <span data-var="employee_name"></span>
export const LetterVariable = Node.create({
  name: 'letterVariable',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-var'),
        renderHTML: (attrs) => ({ 'data-var': attrs.key }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-var]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes)];
  },
  renderText({ node }) {
    return `{${node.attrs.key}}`;
  },
  addNodeView() {
    return ReactNodeViewRenderer(VariableChip, { as: 'span' });
  },
});

export function useLetterEditor(initialContent) {
  return useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: false,
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TableKit.configure({ table: { resizable: false } }),
      LetterVariable,
    ],
    content: initialContent,
    immediatelyRender: true,
    editorProps: { attributes: { class: 'lt-prose', spellcheck: 'true' } },
  });
}

// Field keys used in the document, so the studio can warn about empty ones.
export function useUsedFieldKeys(editor) {
  const joined = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed) return '';
      const keys = new Set();
      ed.state.doc.descendants((n) => {
        if (n.type.name === 'letterVariable') keys.add(n.attrs.key);
      });
      return [...keys].sort().join(',');
    },
  });
  return joined ? joined.split(',') : [];
}

const Btn = ({ active, disabled, onClick, title, children }) => (
  <button
    type="button"
    className={`lt-tb-btn${active ? ' active' : ''}`}
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    title={title}
    aria-label={title}
    aria-pressed={active || undefined}
  >
    {children}
  </button>
);

// fields: the fields this studio offers in "Insert field" (letterFields.js).
export function LetterToolbar({ editor, fields, onReset }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      bold: ed?.isActive('bold'),
      italic: ed?.isActive('italic'),
      underline: ed?.isActive('underline'),
      heading: ed?.isActive('heading', { level: 3 }),
      bullet: ed?.isActive('bulletList'),
      ordered: ed?.isActive('orderedList'),
      left: ed?.isActive({ textAlign: 'left' }),
      center: ed?.isActive({ textAlign: 'center' }),
      right: ed?.isActive({ textAlign: 'right' }),
      justify: ed?.isActive({ textAlign: 'justify' }),
      inTable: ed?.isActive('table'),
      canUndo: ed?.can().undo(),
      canRedo: ed?.can().redo(),
    }),
  });
  if (!editor || !s) return null;
  const run = () => editor.chain().focus();

  return (
    <div className="lt-toolbar no-print" role="toolbar" aria-label="Letter formatting">
      <Btn title="Undo" disabled={!s.canUndo} onClick={() => run().undo().run()}><Undo2 size={15} /></Btn>
      <Btn title="Redo" disabled={!s.canRedo} onClick={() => run().redo().run()}><Redo2 size={15} /></Btn>
      <span className="lt-tb-sep" />
      <Btn title="Bold" active={s.bold} onClick={() => run().toggleBold().run()}><Bold size={15} /></Btn>
      <Btn title="Italic" active={s.italic} onClick={() => run().toggleItalic().run()}><Italic size={15} /></Btn>
      <Btn title="Underline" active={s.underline} onClick={() => run().toggleUnderline().run()}><Underline size={15} /></Btn>
      <Btn title="Section heading" active={s.heading} onClick={() => run().toggleHeading({ level: 3 }).run()}><Heading3 size={15} /></Btn>
      <span className="lt-tb-sep" />
      <Btn title="Bullet list" active={s.bullet} onClick={() => run().toggleBulletList().run()}><List size={15} /></Btn>
      <Btn title="Numbered list" active={s.ordered} onClick={() => run().toggleOrderedList().run()}><ListOrdered size={15} /></Btn>
      <span className="lt-tb-sep" />
      <Btn title="Align left" active={s.left} onClick={() => run().setTextAlign('left').run()}><AlignLeft size={15} /></Btn>
      <Btn title="Align center" active={s.center} onClick={() => run().setTextAlign('center').run()}><AlignCenter size={15} /></Btn>
      <Btn title="Align right" active={s.right} onClick={() => run().setTextAlign('right').run()}><AlignRight size={15} /></Btn>
      <Btn title="Justify" active={s.justify} onClick={() => run().setTextAlign('justify').run()}><AlignJustify size={15} /></Btn>
      <span className="lt-tb-sep" />
      {s.inTable ? (
        <>
          <Btn title="Add row below" onClick={() => run().addRowAfter().run()}><BetweenHorizontalEnd size={15} /></Btn>
          <Btn title="Delete row" onClick={() => run().deleteRow().run()}><Rows3 size={15} /></Btn>
          <Btn title="Add column right" onClick={() => run().addColumnAfter().run()}><BetweenVerticalEnd size={15} /></Btn>
          <Btn title="Delete column" onClick={() => run().deleteColumn().run()}><Columns3 size={15} /></Btn>
          <Btn title="Delete table" onClick={() => run().deleteTable().run()}><Trash2 size={15} /></Btn>
        </>
      ) : (
        <Btn title="Insert table" onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={15} /></Btn>
      )}
      <span className="lt-tb-sep" />
      <label className="lt-tb-field" title="Insert an auto-filled field at the cursor">
        <Braces size={14} />
        <select
          value=""
          onChange={(e) => {
            const key = e.target.value;
            if (key) run().insertContent({ type: 'letterVariable', attrs: { key } }).run();
          }}
        >
          <option value="">Insert field</option>
          {fields.map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </select>
      </label>
      {onReset && (
        <>
          <span className="lt-tb-sep" />
          <Btn title="Reset text to the template" onClick={onReset}><RotateCcw size={15} /></Btn>
        </>
      )}
    </div>
  );
}
